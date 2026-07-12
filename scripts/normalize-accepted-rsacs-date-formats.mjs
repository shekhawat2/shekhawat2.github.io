#!/usr/bin/env node

/** Normalize accepted-edit DOB and joining dates to DD/MM/YYYY. */
import fs from "node:fs";
import path from "node:path";
import { kv } from "@vercel/kv";

const ACCEPTED_EDITS_KEY = "accepted-edits";
const DATE_HEADERS = new Set(["dob", "joiningatpresentposting"]);
const shouldWrite = process.argv.includes("--write");
const shouldRefresh = shouldWrite || process.argv.includes("--refresh");

function loadDotenv(fileName) {
  try {
    for (const line of fs.readFileSync(path.join(process.cwd(), fileName), "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!match || process.env[match[1]]) continue;
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
    }
  } catch {
    // The file is optional in deployed environments.
  }
}

function normalizeHeader(value) {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function toDisplayDate(value) {
  const match = String(value ?? "").trim().match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;

  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

function normalizeUpdatedRow(updatedRow) {
  let changed = false;
  const normalized = { ...updatedRow };

  for (const [header, value] of Object.entries(updatedRow ?? {})) {
    if (!DATE_HEADERS.has(normalizeHeader(header))) continue;
    const formatted = toDisplayDate(value);
    if (formatted && formatted !== value) {
      normalized[header] = formatted;
      changed = true;
    }
  }

  return { normalized, changed };
}

async function refreshWorker() {
  const baseUrl = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim().replace(/\/+$/, "");
  const secret = (process.env.RSACS_WORKER_REFRESH_SECRET || "").trim();
  if (!baseUrl || !secret) return "skipped (worker URL or refresh secret is not configured)";

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const response = await fetch(`${baseUrl}/internal/rsacs/refresh`, {
      method: "POST",
      headers: { "x-rsacs-refresh-secret": secret },
    });
    if (response.ok) return "refreshed";
    if (response.status !== 503 || attempt === 3) throw new Error(`Worker refresh failed (${response.status}).`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 1_000));
  }
}

async function main() {
  loadDotenv(".env");
  loadDotenv(".env.local");

  const edits = await kv.get(ACCEPTED_EDITS_KEY);
  if (!Array.isArray(edits)) throw new Error(`KV key \"${ACCEPTED_EDITS_KEY}\" is not an array.`);

  let changedCount = 0;
  const normalizedEdits = edits.map((edit) => {
    if (!edit || typeof edit !== "object") return edit;
    const { normalized, changed } = normalizeUpdatedRow(edit.updatedRow);
    if (!changed) return edit;
    changedCount += 1;
    return { ...edit, updatedRow: normalized };
  });

  console.log(`${changedCount} accepted edit${changedCount === 1 ? "" : "s"} need date normalization.`);
  if (shouldWrite && changedCount > 0) {
    await kv.set(ACCEPTED_EDITS_KEY, normalizedEdits);
    console.log("Updated accepted edits in Vercel KV.");
  }

  if (shouldRefresh) console.log(`RSACS worker cache: ${await refreshWorker()}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
