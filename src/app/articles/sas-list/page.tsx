import SasListClient from "./SasListClient";
import { getTodayBirthdays } from "@/lib/birthdays";

export const revalidate = 86400;

export default async function Page() {
  const birthdays = await getTodayBirthdays();

  return <SasListClient birthdays={birthdays} />;
}
