#!/usr/bin/env node

import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const sourcePath = path.join(process.cwd(), "public", "rsacs", "published-accepted-edits.json");
const outputPath = path.join(process.cwd(), "public", "rsacs", "published-accepted-edits.json");

async function main() {
  try {
    const raw = await readFile(sourcePath, "utf-8");
    JSON.parse(raw);

    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, raw, "utf-8");

    console.log("[sync-published-accepted-edits-public] Public file is present:", outputPath);
  } catch (error) {
    console.error("[sync-published-accepted-edits-public] Public accepted-edits file is missing or invalid.");
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

main();
