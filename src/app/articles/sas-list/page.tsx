import SasListClient from "./SasListClient";
import { getTodayBirthdays } from "@/lib/birthdays";
import { getRsacsInitialData } from "@/lib/rsacs-data";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [birthdays, initialData] = await Promise.all([getTodayBirthdays(), getRsacsInitialData()]);

  return <SasListClient birthdays={birthdays} initialData={initialData} />;
}
