import SasListClient from "./SasListClient";
import { getTodayBirthdays } from "@/lib/birthdays";

export const dynamic = "force-dynamic";

export default async function Page() {
  const birthdays = await getTodayBirthdays();

  return <SasListClient birthdays={birthdays} />;
}
