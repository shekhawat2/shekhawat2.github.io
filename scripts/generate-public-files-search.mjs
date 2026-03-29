import fs from "node:fs";
import path from "node:path";
import chokidar from "chokidar";

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, "public");
const FILES_DIR = path.join(PUBLIC_DIR, "files");
const OUTPUT_PATH = path.join(ROOT, "data", "public-files-search.json");

const ALLOWED_EXTENSIONS = new Set([".pdf", ".doc", ".docx", ".xls", ".xlsx", ".json", ".txt"]);

function walkFiles(dirPath, output = []) {
  if (!fs.existsSync(dirPath)) return output;

  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, output);
    } else {
      output.push(fullPath);
    }
  }

  return output;
}

function toHref(relativePath) {
  return "/" + relativePath.split(path.sep).join("/").split("/").map(encodeURIComponent).join("/");
}

function buildItems() {
  const files = walkFiles(FILES_DIR);

  return files
    .filter((fullPath) => ALLOWED_EXTENSIONS.has(path.extname(fullPath).toLowerCase()))
    .sort((a, b) => a.localeCompare(b))
    .map((fullPath) => {
      const relativeToPublic = path.relative(PUBLIC_DIR, fullPath);
      const ext = path.extname(fullPath);
      const baseName = path.basename(fullPath, ext);
      const title = baseName.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim() || baseName;
      const relativeText = relativeToPublic.split(path.sep).join(" ");

      return {
        title,
        href: toHref(relativeToPublic),
        content: `${title} ${relativeText}`,
      };
    });
}

function writeManifest() {
  const items = buildItems();
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(items, null, 2)}\n`, "utf-8");
  console.log(`[search-sync] wrote ${items.length} items to ${path.relative(ROOT, OUTPUT_PATH)}`);
}

function runWatchMode() {
  writeManifest();

  let timer = null;
  const scheduleWrite = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      writeManifest();
      timer = null;
    }, 300);
  };

  const watcher = chokidar.watch(FILES_DIR, {
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 200,
      pollInterval: 50,
    },
  });

  watcher.on("all", (_event, changedPath) => {
    console.log(`[search-sync] change detected: ${path.relative(ROOT, changedPath)}`);
    scheduleWrite();
  });

  watcher.on("error", (error) => {
    console.error("[search-sync] watcher error", error);
  });
}

const watchMode = process.argv.includes("--watch");
if (watchMode) {
  runWatchMode();
} else {
  writeManifest();
}
