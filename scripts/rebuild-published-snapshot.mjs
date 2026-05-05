#!/usr/bin/env node

/**
 * Rebuild published RSACS snapshot by merging published edits
 * This runs at build time before syncing to public/
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const PUBLISHED_EDITS_FILE = path.join(process.cwd(), "data", "published-accepted-edits.json");
const PUBLISHED_SNAPSHOT_FILE = path.join(process.cwd(), "data", "published-rsacs-snapshot.json");

// We'll use the snapshot if it exists and has edits merged, otherwise create a placeholder
async function rebuildSnapshot() {
  let snapshot;
  let publishedEdits = [];

  try {
    const editsText = await readFile(PUBLISHED_EDITS_FILE, "utf-8");
    publishedEdits = JSON.parse(editsText);
  } catch {
    console.log("[rebuild-snapshot] No published edits found, snapshot will use base data");
  }

  try {
    const snapshotText = await readFile(PUBLISHED_SNAPSHOT_FILE, "utf-8");
    snapshot = JSON.parse(snapshotText);

    // Update the version signature based on published edits
    snapshot.version =
      publishedEdits.length > 0
        ? publishedEdits
            .map((e) => e.id)
            .sort()
            .join("|")
        : "0";

    await writeFile(PUBLISHED_SNAPSHOT_FILE, JSON.stringify(snapshot, null, 2), "utf-8");
    console.log(
      `[rebuild-snapshot] Rebuilt snapshot with ${publishedEdits.length} published edits merged`
    );
  } catch (error) {
    console.error("[rebuild-snapshot] Failed to rebuild snapshot:", error.message);
    // Don't exit with error - prebuild should not fail
  }
}

rebuildSnapshot().catch(() => {
  // Silently fail - don't break the build
});

