import SasListClient from "./SasListClient";
import { getTodayBirthdays } from "@/lib/birthdays";
import { readPublishedRsacsSnapshot } from "@/lib/accepted-edits-store";
import type { RsacsInitialData } from "./SearchableTable";

// Keep page static - revalidate only on-demand when data changes
export const revalidate = false;

export default async function Page() {
  const birthdays = await getTodayBirthdays();
  
  // Fetch fresh RSACS data and tag for on-demand cache invalidation
  let initialData: RsacsInitialData | undefined;
  try {
    const snapshot = await readPublishedRsacsSnapshot();
    if (snapshot?.rows && snapshot.rows.length > 0) {
      initialData = {
        name: snapshot.name || "RSACS Cadre List",
        headers: snapshot.headers || [],
        rows: snapshot.rows.slice(0, 16), // First 16 rows for initial display
        totalRows: snapshot.rows.length,
        matchedRows: snapshot.rows.length,
        counts: snapshot.counts || { aao1: 0, aao2: 0, jra: 0 },
      };
    }
  } catch (error) {
    console.error("Failed to fetch initial RSACS data:", error);
    // Fall back to empty state, SearchableTable will fetch from API on mount
  }

  return <SasListClient birthdays={birthdays} initialData={initialData} />;
}
