import SearchableTable, { type RsacsInitialData } from "./SearchableTable";
import { applyAcceptedEditsToRows, readAcceptedEditsList } from "@/lib/accepted-edits-store";
import { readMergedRsacsData } from "@/lib/rsacs-data";

export default async function SearchableTableBootstrap() {
  const [mergedSheet, acceptedEdits] = await Promise.all([
    readMergedRsacsData(),
    readAcceptedEditsList(),
  ]);

  const rows = applyAcceptedEditsToRows(mergedSheet.rows, acceptedEdits);

  const initialData: RsacsInitialData = {
    name: mergedSheet.name,
    headers: mergedSheet.headers,
    rows,
    totalRows: rows.length,
    matchedRows: rows.length,
    counts: { aao1: 0, aao2: 0, jra: 0 },
  };

  return <SearchableTable initialData={initialData} />;
}