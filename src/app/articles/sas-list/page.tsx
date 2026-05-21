import SasListClient from "./SasListClient";
import { getTodayBirthdays } from "@/lib/birthdays";

// Keep page static - revalidate only on-demand when data changes
export const revalidate = false;

export default async function Page() {
  const birthdays = await getTodayBirthdays();

  return <SasListClient birthdays={birthdays} />;
}
