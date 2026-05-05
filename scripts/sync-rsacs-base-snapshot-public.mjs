#!/usr/bin/env node

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const sourcePath = path.join(process.cwd(), "data", "rsacs-base-snapshot.json");
const outputDir = path.join(process.cwd(), "public", "rsacs");
const outputPath = path.join(outputDir, "rsacs-base-snapshot.json");

async function main() {
  let raw;

  try {
    raw = await readFile(sourcePath, "utf-8");
  } catch {
    console.log("[sync-rsacs-base-snapshot-public] Source snapshot not found, skipping public sync.");
    return;
  }

  try {
    JSON.parse(raw);
  } catch {
    throw new Error("[sync-rsacs-base-snapshot-public] Source snapshot is not valid JSON.");
  }

  await mkdir(outputDir, { recursive: true });
  await writeFile(outputPath, raw, "utf-8");
  console.log("[sync-rsacs-base-snapshot-public] Synced:", outputPath);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});