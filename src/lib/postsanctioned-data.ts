import fs from "node:fs/promises";
import path from "node:path";
import { cache } from "react";

const SNAPSHOT_FILE = "postsanctioned/postsanctioned-snapshot.json";

export type PostSanctionedRow = Record<string, string>;

export type PostSanctionedData = {
  name: string;
  headers: string[];
  displayHeaders: string[];
  rows: PostSanctionedRow[];
  totalRows: number;
  totalCounts: { aao1: number; aao2: number; jra: number };
};

export const readPostSanctionedData = cache(async function readPostSanctionedData(): Promise<PostSanctionedData> {
  const fullPath = path.join(process.cwd(), "public", SNAPSHOT_FILE);
  const content = await fs.readFile(fullPath, "utf-8");
  const snapshot = JSON.parse(content);
  return {
    name: snapshot.name,
    headers: snapshot.headers,
    displayHeaders: snapshot.displayHeaders,
    rows: snapshot.rows,
    totalRows: snapshot.rows.length,
    totalCounts: snapshot.totalCounts,
  };
});