import SearchableTable, { type RsacsInitialData } from "./SearchableTable";
import { applyAcceptedEditsToRows, readAcceptedEditsList } from "@/lib/accepted-edits-store";
import { readMergedRsacsData } from "@/lib/rsacs-data";

const INITIAL_PAGE_SIZE = 40;

type RsacsCounts = RsacsInitialData["counts"];

function normalizePostValue(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function getCountKey(postValue: string): keyof RsacsCounts | null {
  if (/\baao\s*[- ]?i\b|\baao\s*[- ]?1\b/.test(postValue)) {
    return "aao1";
  }

  if (/\baao\s*[- ]?ii\b|\baao\s*[- ]?2\b/.test(postValue)) {
    return "aao2";
  }

  if (/\bjra\b|junior accountant/.test(postValue)) {
    return "jra";
  }

  return null;
}

export default async function SearchableTableBootstrap() {
  const [mergedSheet, acceptedEdits] = await Promise.all([
    readMergedRsacsData(),
    readAcceptedEditsList(),
  ]);

  const rows = applyAcceptedEditsToRows(mergedSheet.rows, acceptedEdits);
  const pageRows = rows.slice(0, INITIAL_PAGE_SIZE);
  const postHeader = mergedSheet.headers.find(
    (header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "post"
  ) ?? null;
  const counts: RsacsCounts = { aao1: 0, aao2: 0, jra: 0 };

  if (postHeader) {
    for (const row of rows) {
      const postValue = normalizePostValue(row[postHeader] || "");
      const key = getCountKey(postValue);
      if (key) {
        counts[key] += 1;
      }
    }
  }

  const initialData: RsacsInitialData = {
    name: mergedSheet.name,
    headers: mergedSheet.headers,
    rows: pageRows,
    totalRows: rows.length,
    matchedRows: rows.length,
    counts,
  };

  return <SearchableTable initialData={initialData} />;
}