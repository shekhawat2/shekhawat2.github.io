#!/usr/bin/env node

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const sourcePath = path.join(process.cwd(), "data", "published-accepted-edits.json");
const outputDir = path.join(process.cwd(), "public", "rsacs");
const outputPath = path.join(outputDir, "published-accepted-edits.json");

async function main() {
  let raw;

  try {
    raw = await readFile(sourcePath, "utf-8");
  } catch {
    console.log("[sync-published-accepted-edits-public] Source snapshot not found, skipping public sync.");
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error("[sync-published-accepted-edits-public] Source snapshot must be an array.");
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("[sync-published-accepted-edits-public]")) {
      throw error;
    }

    throw new Error("[sync-published-accepted-edits-public] Source snapshot is not valid JSON.");
  }

  await mkdir(outputDir, { recursive: true });
  await writeFile(outputPath, raw, "utf-8");
  console.log("[sync-published-accepted-edits-public] Synced:", outputPath);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});