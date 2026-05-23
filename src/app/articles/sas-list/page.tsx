import SasListClient from "./SasListClient";
import { getTodayBirthdays } from "@/lib/birthdays";
import { getRsacsInitialData } from "@/lib/rsacs-data";

export const dynamic = "force-dynamic";
const RSACS_PREVIEW_ROWS = 12;

export default async function Page() {
  const [birthdays, initialData] = await Promise.all([getTodayBirthdays(), getRsacsInitialData(RSACS_PREVIEW_ROWS)]);

  return <SasListClient birthdays={birthdays} initialData={initialData} />;
}
