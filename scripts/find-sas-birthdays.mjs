#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import XLSX from "xlsx";

const RSACS_RELATIVE_DIR = "public/files/rsacs";
// Use the current system date (local timezone)
const now = new Date();
const targetYear = now.getFullYear();
const targetMonth = now.getMonth() + 1; // months are 0-based in JS Date
const targetDay = now.getDate();
const dateLabel = `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;

function normalizeHeader(h) {
  return String(h || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findKey(keys, predicates) {
  for (const p of predicates) {
    const key = keys.find((k) => normalizeHeader(k).includes(p));
    if (key) return key;
  }
  return null;
}

function parseDob(dobStr) {
  if (!dobStr) return null;
  const s = String(dobStr).trim();
  // dd/mm/yyyy or d/m/yyyy
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let d = Number(m[1]);
    let mo = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 1900;
    return { d, mo, y };
  }

  // yyyy-mm-dd
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    return { d, mo, y };
  }

  // mm/dd/yyyy (ambiguous but try)
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    const mo = Number(m[1]);
    const d = Number(m[2]);
    const y = Number(m[3]) < 100 ? Number(m[3]) + 1900 : Number(m[3]);
    return { d, mo, y };
  }

  // Try to parse as Date
  const sd = Date.parse(s);
  if (!Number.isNaN(sd)) {
    const date = new Date(sd);
    return { d: date.getUTCDate(), mo: date.getUTCMonth() + 1, y: date.getUTCFullYear() };
  }

  return null;
}

async function main() {
  const dir = path.join(process.cwd(), RSACS_RELATIVE_DIR);
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    console.error('Could not read directory', dir, err);
    process.exit(2);
  }

  const files = entries.filter((e) => e.isFile() && /\.(xlsx|xls)$/i.test(e.name)).map((e) => path.join(dir, e.name));
  const matches = [];

  for (const file of files) {
    const buffer = await fs.readFile(file);
    const workbook = XLSX.read(buffer, { type: "buffer" });
    for (const sheetName of workbook.SheetNames) {
      const worksheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(worksheet, { defval: "", raw: false });
      if (!rows || rows.length === 0) continue;

      for (const row of rows) {
        const keys = Object.keys(row);
        if (keys.length === 0) continue;

        const dobKey = findKey(keys, ["dob", "dateofbirth", "birthdate", "birth"]); 
        if (!dobKey) continue;

        const dobVal = row[dobKey];
        const parsed = parseDob(dobVal);
        if (!parsed) continue;

        if (parsed.d === targetDay && parsed.mo === targetMonth) {
          const nameKey = findKey(keys, ["name", "fullname", "employee"]) || keys[0];
          const postKey = findKey(keys, ["post", "designation"]); 
          const presentPostingKey = findKey(keys, ["presentposting", "present", "posting", "present_posting"]);
          const linkKey = findKey(keys, ["linkno", "link", "link_number"]);
          const mobileKey = findKey(keys, ["mobile", "phone", "contact"]);

          matches.push({
            file: path.basename(file),
            sheet: sheetName,
            name: String(row[nameKey] || "").trim(),
            dob: String(dobVal || "").trim(),
            post: postKey ? String(row[postKey] || "").trim() : "",
            presentPosting: presentPostingKey ? String(row[presentPostingKey] || "").trim() : "",
            linkno: linkKey ? String(row[linkKey] || "").trim() : "",
            mobile: mobileKey ? String(row[mobileKey] || "").trim() : "",
          });
        }
      }
    }
  }

  if (matches.length === 0) {
    console.log(`No birthdays found for ${dateLabel}.`);
    return;
  }

  console.log(`Birthdays on ${dateLabel} (${matches.length}):\n`);
  for (const r of matches) {
    console.log(`${r.name} — DOB: ${r.dob} — Post: ${r.post} — Present Posting: ${r.presentPosting} — Link: ${r.linkno} — Mobile: ${r.mobile}  (${r.file} / ${r.sheet})`);
  }
}

main().catch((err) => {
  console.error('Error running birthday scan:', err);
  process.exit(1);
});
