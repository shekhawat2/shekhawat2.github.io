import { getDaRateOrders } from "@/lib/da-rates";
import SalaryArrearSheetClient from "./SalaryArrearSheetClient";

export const metadata = {
  title: "Salary Arrear Sheet | Junior Accountant's Companion",
  description: "Prepare a month-wise salary arrear sheet by comparing drawn and due Basic Pay, DA, and HRA.",
};

export const runtime = "nodejs";

export default function SalaryArrearSheetPage() {
  const sixthOrders = getDaRateOrders("da-rates/da-rates-sixth.xlsx", "sixth");
  const seventhOrders = getDaRateOrders("da-rates/da-rates-seventh.xlsx", "seventh");
  return (
    <article className="max-w-none w-full">
      <SalaryArrearSheetClient sixthOrders={sixthOrders} seventhOrders={seventhOrders} />
    </article>
  );
}
