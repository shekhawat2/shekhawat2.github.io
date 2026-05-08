import SasListClient from "./SasListClient";
import { getTodayBirthdays } from "@/lib/birthdays";

// Revalidate every 60 seconds so new RSACS data appears quickly
export const revalidate = 60;

export default async function Page() {
  const birthdays = await getTodayBirthdays();

  return <SasListClient birthdays={birthdays} />;
}
