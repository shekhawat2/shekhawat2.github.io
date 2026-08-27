import type { Metadata } from "next";
import { getDaRateOrders } from "@/lib/da-rates";
import GratuityAndPensionCalculatorClient, { type DaRateSelectOption } from "./GratuityAndPensionCalculatorClient";

export const metadata: Metadata = {
  title: "Gratuity and Pension Calculator | Junior Accountant's Companion",
  description:
    "Calculate retirement/death gratuity and estimated monthly pension or family pension as per Rajasthan Civil Services (Pension) Rules, 1996.",
};

function toDdMmYyyy(isoDate: string): string {
  if (!isoDate) return "";
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export default function GratuityCalculatorPage() {
  const orders = getDaRateOrders();

  // Build select options from the DA rates workbook (deduped by rate, keeping the latest effective entry).
  const daRateOptions: DaRateSelectOption[] = Array.from(
    new Map(
      orders.map((order) => [
        String(order.rate),
        {
          value: String(order.rate),
          label: `DR ${order.rate}%`,
          detail: `eff. ${toDdMmYyyy(order.effectiveFrom)}`,
        },
      ]),
    )
      .entries(),
  ).map(([, option]) => option);

  // Pick the currently-active DA rate as a sensible default.
  const now = new Date();
  let activeRate = daRateOptions[daRateOptions.length - 1]?.value ?? "";
  if (!activeRate) {
    activeRate = "";
  } else {
    for (const order of orders) {
      if (new Date(`${order.effectiveFrom}T00:00:00Z`) <= now) {
        activeRate = String(order.rate);
      } else {
        break;
      }
    }
  }

  return <GratuityAndPensionCalculatorClient daRateOptions={daRateOptions} defaultDaRate={activeRate} />;
}