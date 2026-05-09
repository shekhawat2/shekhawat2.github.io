#!/usr/bin/env node

import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const dataDir = path.join(process.cwd(), "data");
const sourcePath = path.join(dataDir, "rsacs-base-snapshot.json");
const publicPath = path.join(process.cwd(), "public", "rsacs", "rsacs-base-snapshot.json");

async function main() {
  try {
    const raw = await readFile(sourcePath, "utf-8");
    JSON.parse(raw);

    await mkdir(path.dirname(publicPath), { recursive: true });
    await writeFile(publicPath, raw, "utf-8");

    console.log("[rebuild-rsacs-base-snapshot] Using existing snapshot:", sourcePath);
    console.log("[rebuild-rsacs-base-snapshot] Synced public copy:", publicPath);
    return;
  } catch (error) {
    console.error("[rebuild-rsacs-base-snapshot] Unable to read the existing snapshot.");
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

main();
