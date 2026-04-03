import fs from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import * as XLSX from "xlsx";

export type ExcelCell = string | number | boolean | null;
export type ExcelRow = Record<string, ExcelCell>;

export type ExcelSheetData = {
  name: string;
  rows: ExcelRow[];
  headers: string[];
};

export const readWorkbookFromPublic = cache(async function readWorkbookFromPublic(
  relativePath: string
): Promise<ExcelSheetData[]> {
  const fullPath = path.join(process.cwd(), "public", relativePath);
  const fileBuffer = await fs.readFile(fullPath);
  const workbook = XLSX.read(fileBuffer, { type: "buffer" });

  return workbook.SheetNames.map((sheetName) => {
    const worksheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<ExcelRow>(worksheet, {
      defval: "",
      raw: false,
    });

    const headers = Array.from(
      new Set(rows.flatMap((row) => Object.keys(row).filter((key) => key.trim().length > 0)))
    );

    return {
      name: sheetName,
      rows,
      headers,
    };
  });
});