#!/usr/bin/env node

/**
 * Rebuild the published RSACS snapshot by merging all published accepted edits
 * Run this after publishing new edits or when the snapshot is out of sync
 * 
 * This script uses the same logic as the application code to ensure consistency.
 */

import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, "..");

// Create a Node.js script that can import the TypeScript modules
const rebuilderCode = `
import { readPublishedRsacsSnapshot, writePublishedRsacsSnapshot, readPublishedAcceptedEditsList, buildPublishedRsacsSnapshot } from "@/lib/accepted-edits-store";

async function rebuild() {
  console.log("🔄 Rebuilding published RSACS snapshot...\n");
  
  try {
    const publishedEdits = await readPublishedAcceptedEditsList();
    const snapshot = await buildPublishedRsacsSnapshot(publishedEdits);
    await writePublishedRsacsSnapshot(snapshot);
    
    console.log("✅ Snapshot rebuild complete!");
    console.log(\`   - Total rows: \${snapshot.rows.length}\`);
    console.log(\`   - Published edits merged: \${publishedEdits.length}\`);
    console.log(\`   - AAO-1: \${snapshot.counts.aao1}, AAO-2: \${snapshot.counts.aao2}, JRA: \${snapshot.counts.jra}\`);
  } catch (error) {
    console.error("❌ Error rebuilding snapshot:", error.message);
    process.exit(1);
  }
}

rebuild();
`;

// Write the rebuilder code to a temp file and run it via tsx/node with tsx loader
const tempFile = path.join(projectRoot, ".temp-rebuild.mjs");

console.log("🔄 Rebuilding published RSACS snapshot...\n");

import("fs/promises").then(async (fs) => {
  try {
    // Write temp rebuilder file
    await fs.writeFile(tempFile, rebuilderCode);
    
    // Run with tsx if available, otherwise try node
    const command = process.platform === "win32" ? "npx.cmd" : "npx";
    const args = ["tsx", tempFile];
    
    const child = spawn(command, args, {
      cwd: projectRoot,
      stdio: "inherit",
      shell: true,
    });
    
    child.on("close", async (code) => {
      try {
        await fs.unlink(tempFile);
      } catch {}
      process.exit(code);
    });
  } catch (error) {
    console.error("❌ Error:", error.message);
    process.exit(1);
  }
});

