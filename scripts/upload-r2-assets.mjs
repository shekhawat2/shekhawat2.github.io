import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = path.join(projectRoot, "public", "files");
const bucket = process.env.R2_BUCKET_NAME || "shekhawat2";
const workerBaseUrl = (process.env.RSACS_WORKER_BASE_URL || "")
  .trim()
  .replace(/\/+$/, "");
const assetsBaseUrl = workerBaseUrl ? `${workerBaseUrl}/assets` : "";
const cacheControl = "public, max-age=3600, s-maxage=2592000, stale-while-revalidate=86400";

if (!assetsBaseUrl) {
  throw new Error("Set RSACS_WORKER_BASE_URL to the deployed Worker URL, for example https://<worker-host>.");
}

function contentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return ({
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".json": "application/json; charset=utf-8",
    ".zip": "application/zip",
  })[extension] || "application/octet-stream";
}

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectFiles(fullPath));
    else if (entry.isFile()) files.push(fullPath);
  }
  return files;
}

function getFileMd5(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash("md5");
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

const offloadedExtensions = new Set([".pdf", ".docx", ".xlsx"]);
const files = (await collectFiles(sourceRoot)).filter((filePath) => offloadedExtensions.has(path.extname(filePath).toLowerCase()));
let uploaded = 0;
let skipped = 0;
for (const [index, filePath] of files.entries()) {
  const key = path.relative(path.join(projectRoot, "public"), filePath).split(path.sep).join("/");
  const assetPath = key.replace(/^files\//, "").split("/").map(encodeURIComponent).join("/");
  const assetUrl = `${assetsBaseUrl}/${assetPath}`;
  const forceUpload = process.env.R2_FORCE_UPLOAD === "1";
  const localMd5 = await getFileMd5(filePath);

  if (!forceUpload) {
    const existing = await fetch(assetUrl, { method: "HEAD" });
    if (existing.ok) {
      const remoteEtag = (existing.headers.get("etag") || "").replace(/^"|"$/g, "").toLowerCase();
      if (remoteEtag === localMd5) {
        console.log(`[${index + 1}/${files.length}] skip unchanged ${key}`);
        skipped += 1;
        continue;
      }
      console.log(`[${index + 1}/${files.length}] changed ${key}; uploading updated content`);
    }
    if (!existing.ok && existing.status !== 404) {
      throw new Error(`Could not check ${key} (${existing.status} ${existing.statusText}) at ${assetUrl}`);
    }
  }

  const args = [
    "wrangler", "r2", "object", "put", `${bucket}/${key}`,
    `--file=${filePath}`,
    `--content-type=${contentType(filePath)}`,
    `--cache-control=${cacheControl}`,
    "--remote", "--force",
  ];
  console.log(`[${index + 1}/${files.length}] upload ${key} (${(await stat(filePath)).size} bytes)`);
  execFileSync("npx", args, { cwd: path.join(projectRoot, "cloudflare", "rsacs-rows-worker"), stdio: "inherit" });
  uploaded += 1;
}

console.log(`Done. Uploaded ${uploaded} files and skipped ${skipped} existing files in R2 bucket ${bucket}.`);
