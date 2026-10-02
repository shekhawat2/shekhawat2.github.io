import { getDaRateOrders } from "@/lib/da-rates";
import DaDifferenceSheetClient from "./DaDifferenceSheetClient";

export const metadata = {
  title: "DA Difference Sheet | Junior Accountant's Companion",
  description: "Create a month-wise DA arrear difference sheet from Rajasthan DA rate orders.",
};

export const runtime = "nodejs";

export default function DaDifferenceSheetPage() {
  const sixthOrders = getDaRateOrders("da-rates/da-rates-sixth.xlsx", "sixth");
  const seventhOrders = getDaRateOrders("da-rates/da-rates-seventh.xlsx", "seventh");

  return (
    <article className="max-w-none w-full">
      <DaDifferenceSheetClient sixthOrders={sixthOrders} seventhOrders={seventhOrders} />
    </article>
  );
}