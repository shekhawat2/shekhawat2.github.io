import type { Metadata } from "next";
import SchoolGrantsSearch from "./SchoolGrantsSearch";

export const metadata: Metadata = {
  title: "School Grants 2026-27",
  description: "Search Kotputli block school grants, expenditure, sanctions, and guidelines.",
};

export default function SchoolGrantsPage() {
  return <SchoolGrantsSearch />;
}
