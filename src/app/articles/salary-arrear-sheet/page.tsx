import SalaryArrearSheetClient from "./SalaryArrearSheetClient";

export const metadata = {
  title: "Salary Arrear Sheet | Junior Accountant's Companion",
  description: "Prepare a month-wise salary arrear sheet by comparing drawn and due Basic Pay, DA, and HRA.",
};

export default function SalaryArrearSheetPage() {
  return (
    <article className="max-w-none w-full">
      <SalaryArrearSheetClient />
    </article>
  );
}
