import { getDaRateOrders } from "@/lib/da-rates";
import DaRatesClient from "./DaRatesClient";

export const metadata = {
  title: "DA Rates | Junior Accountant's Companion",
  description: "Month-wise DA rates for Rajasthan with PDF view and download links.",
};

export const runtime = "nodejs";

export default function DaRatesPage() {
  const orders = getDaRateOrders();
  const defaultMonth = new Date().toISOString().slice(0, 7);

  return (
    <article className="max-w-none w-full">
      <DaRatesClient orders={orders} defaultMonth={defaultMonth} />
    </article>
  );
}
