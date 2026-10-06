"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx-js-style";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import CalendarInput from "@/components/CalendarInput";
import type { DaRateOrder } from "@/lib/da-rates";

type AmountField = "drawnBasic" | "drawnDaPercent" | "drawnHraPercent" | "drawnGpf" | "drawnSi" | "drawnItax" | "drawnRghs" | "dueBasic" | "dueDaPercent" | "dueHraPercent" | "dueGpf" | "dueSi" | "dueItax" | "dueRghs";
type MonthlyAmounts = Record<AmountField, string>;
type PayInputMode = "same" | "monthly";
type Commission = "none" | "sixth" | "seventh";
type Props = { sixthOrders: DaRateOrder[]; seventhOrders: DaRateOrder[] };
type SalaryRow = MonthlyAmounts & { month: string; payableDays: number; daysInMonth: number; drawnBasicAmount: number; dueBasicAmount: number; drawnDa: number; drawnHra: number; dueDa: number; dueHra: number; drawnTotal: number; dueTotal: number; drawnGpfAmount: number; drawnSiAmount: number; drawnItaxAmount: number; drawnRghsAmount: number; dueGpfAmount: number; dueSiAmount: number; dueItaxAmount: number; dueRghsAmount: number; drawnDeductions: number; dueDeductions: number; drawnNet: number; dueNet: number; arrear: number; netArrear: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const blankAmounts = (): MonthlyAmounts => ({ drawnBasic: "", drawnDaPercent: "", drawnHraPercent: "", drawnGpf: "", drawnSi: "", drawnItax: "", drawnRghs: "", dueBasic: "", dueDaPercent: "", dueHraPercent: "", dueGpf: "", dueSi: "", dueItax: "", dueRghs: "" });
const numericInput = (value: string) => value.replace(/[^\d.,+\-−–*/×÷xX()\s=]/g, "").replace(/(?!^)\=/g, "");

function evaluateFormula(value: string): number {
  const source = value.trim().replace(/^=/, "").replace(/,/g, "").replace(/[−–]/g, "-").replace(/[×x]/gi, "*").replace(/÷/g, "/");
  if (!source) return 0;
  if (!/^[\d\s.+*/()\-]+$/.test(source)) return 0;
  const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+|[()+*/-])/g) ?? [];
  let index = 0;
  const parseExpression = (): number => {
    let result = parseTerm();
    while (tokens[index] === "+" || tokens[index] === "-") {
      const operator = tokens[index++];
      const right = parseTerm();
      result = operator === "+" ? result + right : result - right;
    }
    return result;
  };
  const parseTerm = (): number => {
    let result = parseUnary();
    while (tokens[index] === "*" || tokens[index] === "/") {
      const operator = tokens[index++];
      const right = parseUnary();
      if (operator === "/" && right === 0) throw new Error("Division by zero");
      result = operator === "*" ? result * right : result / right;
    }
    return result;
  };
  const parseUnary = (): number => {
    if (tokens[index] === "+") { index += 1; return parseUnary(); }
    if (tokens[index] === "-") { index += 1; return -parseUnary(); }
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    const token = tokens[index++];
    if (token === "(") {
      const result = parseExpression();
      if (tokens[index++] !== ")") throw new Error("Missing closing parenthesis");
      return result;
    }
    if (!token || !/^\d+(?:\.\d*)?$|^\.\d+$/.test(token)) throw new Error("Invalid formula");
    return Number(token);
  };
  try {
    const result = parseExpression();
    if (index !== tokens.length || !Number.isFinite(result)) return 0;
    return result;
  } catch {
    return 0;
  }
}

const toAmount = (value: string) => Math.max(0, Math.round(evaluateFormula(value)));
const toRate = (value: string) => Math.max(0, evaluateFormula(value));
const money = (value: number) => Math.round(value).toLocaleString("en-IN");
const monthLabel = (value: string) => {
  const [year, month] = value.split("-");
  return `${MONTHS[Number(month) - 1]}-${year.slice(-2)}`;
};
const fileTimestamp = () => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(now.getDate())}${pad(now.getMonth() + 1)}${now.getFullYear()}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
};

function monthRange(fromDate: string, toDate: string): string[] {
  if (!fromDate || !toDate || fromDate > toDate) return [];
  const from = fromDate.slice(0, 7);
  const to = toDate.slice(0, 7);
  const start = new Date(`${from}-01T00:00:00Z`);
  const end = new Date(`${to}-01T00:00:00Z`);
  const result: string[] = [];
  for (const current = start; current <= end; current.setUTCMonth(current.getUTCMonth() + 1)) {
    result.push(`${current.getUTCFullYear()}-${String(current.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return result;
}

function monthDays(month: string, fromDate: string, toDate: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const monthStart = Date.UTC(year, monthNumber - 1, 1);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const monthEnd = Date.UTC(year, monthNumber - 1, daysInMonth);
  const rangeStart = new Date(`${fromDate}T00:00:00Z`).getTime();
  const rangeEnd = new Date(`${toDate}T00:00:00Z`).getTime();
  const coveredStart = Math.max(monthStart, rangeStart);
  const coveredEnd = Math.min(monthEnd, rangeEnd);
  const payableDays = coveredEnd < coveredStart ? 0 : Math.floor((coveredEnd - coveredStart) / 86_400_000) + 1;
  return { payableDays, daysInMonth };
}

const prorate = (monthlyAmount: number, payableDays: number, daysInMonth: number) =>
  Math.round(monthlyAmount * payableDays / daysInMonth);
const displayDate = (value: string) => {
  const [year, month, day] = value.split("-");
  return `${day}-${month}-${year}`;
};

function activeRate(orders: DaRateOrder[], month: string): number {
  const monthStart = new Date(`${month}-01T00:00:00Z`).getTime();
  let rate = orders[0]?.rate ?? 0;
  for (const order of orders) {
    if (new Date(`${order.effectiveFrom}T00:00:00Z`).getTime() <= monthStart) rate = order.rate;
    else break;
  }
  return rate;
}

export default function SalaryArrearSheetClient({ sixthOrders, seventhOrders }: Props) {
  const sheetRef = useRef<HTMLElement>(null);
  const [salutation, setSalutation] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [designation, setDesignation] = useState("");
  const [officeName, setOfficeName] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [monthlyAmounts, setMonthlyAmounts] = useState<Record<string, MonthlyAmounts>>({});
  const [sameAmounts, setSameAmounts] = useState<MonthlyAmounts>(blankAmounts());
  const [inputMode, setInputMode] = useState<PayInputMode>("same");
  const [drawnCommission, setDrawnCommission] = useState<Commission>("none");
  const [dueCommission, setDueCommission] = useState<Commission>("none");

  const months = useMemo(() => monthRange(from, to), [from, to]);
  useEffect(() => {
    if (inputMode !== "monthly" || months.length === 0) return;
    setMonthlyAmounts((current) => {
      let changed = false;
      const next = { ...current };
      for (const month of months) {
        if (!next[month]) {
          const monthAmounts = { ...sameAmounts };
          if (drawnCommission !== "none") monthAmounts.drawnDaPercent = String(activeRate(drawnCommission === "sixth" ? sixthOrders : seventhOrders, month));
          if (dueCommission !== "none") monthAmounts.dueDaPercent = String(activeRate(dueCommission === "sixth" ? sixthOrders : seventhOrders, month));
          next[month] = monthAmounts;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [inputMode, months, sameAmounts, drawnCommission, dueCommission, sixthOrders, seventhOrders]);

  const updateCommission = (side: "drawn" | "due", nextCommission: Commission) => {
    if (side === "drawn") setDrawnCommission(nextCommission);
    else setDueCommission(nextCommission);
    if (nextCommission === "none") return;
    setInputMode("monthly");
    const orders = nextCommission === "sixth" ? sixthOrders : seventhOrders;
    const field: AmountField = side === "drawn" ? "drawnDaPercent" : "dueDaPercent";
    setMonthlyAmounts((current) => {
      const next = { ...current };
      for (const month of months) {
        next[month] = { ...(next[month] ?? sameAmounts), [field]: String(activeRate(orders, month)) };
      }
      return next;
    });
  };

  const rows: SalaryRow[] = months.map((month) => {
    const amounts = inputMode === "same" ? sameAmounts : monthlyAmounts[month] ?? blankAmounts();
    const { payableDays, daysInMonth } = monthDays(month, from, to);
    const monthlyDrawnBasic = toAmount(amounts.drawnBasic);
    const monthlyDueBasic = toAmount(amounts.dueBasic);
    const dueDaRate = toRate(amounts.dueDaPercent);
    const drawnBasic = prorate(monthlyDrawnBasic, payableDays, daysInMonth);
    const dueBasic = prorate(monthlyDueBasic, payableDays, daysInMonth);
    const drawnDa = Math.round(drawnBasic * toRate(amounts.drawnDaPercent) / 100);
    const drawnHra = Math.round(drawnBasic * toRate(amounts.drawnHraPercent) / 100);
    const dueDa = Math.round(dueBasic * dueDaRate / 100);
    const dueHra = Math.round(dueBasic * toRate(amounts.dueHraPercent) / 100);
    const drawnGpfAmount = prorate(toAmount(amounts.drawnGpf), payableDays, daysInMonth);
    const drawnSiAmount = prorate(toAmount(amounts.drawnSi), payableDays, daysInMonth);
    const drawnItaxAmount = prorate(toAmount(amounts.drawnItax), payableDays, daysInMonth);
    const drawnRghsAmount = prorate(toAmount(amounts.drawnRghs), payableDays, daysInMonth);
    const dueGpfAmount = prorate(toAmount(amounts.dueGpf), payableDays, daysInMonth);
    const dueSiAmount = prorate(toAmount(amounts.dueSi), payableDays, daysInMonth);
    const dueItaxAmount = prorate(toAmount(amounts.dueItax), payableDays, daysInMonth);
    const dueRghsAmount = prorate(toAmount(amounts.dueRghs), payableDays, daysInMonth);
    const drawnTotal = drawnBasic + drawnDa + drawnHra;
    const dueTotal = dueBasic + dueDa + dueHra;
    const drawnDeductions = drawnGpfAmount + drawnSiAmount + drawnItaxAmount + drawnRghsAmount;
    const dueDeductions = dueGpfAmount + dueSiAmount + dueItaxAmount + dueRghsAmount;
    const drawnNet = drawnTotal - drawnDeductions;
    const dueNet = dueTotal - dueDeductions;
    return { month, ...amounts, payableDays, daysInMonth, drawnBasicAmount: drawnBasic, dueBasicAmount: dueBasic, drawnDa, drawnHra, dueDa, dueHra, drawnTotal, dueTotal, drawnGpfAmount, drawnSiAmount, drawnItaxAmount, drawnRghsAmount, dueGpfAmount, dueSiAmount, dueItaxAmount, dueRghsAmount, drawnDeductions, dueDeductions, drawnNet, dueNet, arrear: dueTotal - drawnTotal, netArrear: dueNet - drawnNet };
  });
  const totals = rows.reduce((sum, row) => ({
    drawnBasic: sum.drawnBasic + row.drawnBasicAmount,
    drawnDa: sum.drawnDa + row.drawnDa,
    drawnHra: sum.drawnHra + row.drawnHra,
    drawnTotal: sum.drawnTotal + row.drawnTotal,
    dueBasic: sum.dueBasic + row.dueBasicAmount,
    dueDa: sum.dueDa + row.dueDa,
    dueHra: sum.dueHra + row.dueHra,
    dueTotal: sum.dueTotal + row.dueTotal,
    drawnGpf: sum.drawnGpf + row.drawnGpfAmount,
    drawnSi: sum.drawnSi + row.drawnSiAmount,
    drawnItax: sum.drawnItax + row.drawnItaxAmount,
    drawnRghs: sum.drawnRghs + row.drawnRghsAmount,
    dueGpf: sum.dueGpf + row.dueGpfAmount,
    dueSi: sum.dueSi + row.dueSiAmount,
    dueItax: sum.dueItax + row.dueItaxAmount,
    dueRghs: sum.dueRghs + row.dueRghsAmount,
    drawnDeductions: sum.drawnDeductions + row.drawnDeductions,
    dueDeductions: sum.dueDeductions + row.dueDeductions,
    drawnNet: sum.drawnNet + row.drawnNet,
    dueNet: sum.dueNet + row.dueNet,
    arrear: sum.arrear + row.arrear,
    netArrear: sum.netArrear + row.netArrear,
  }), { drawnBasic: 0, drawnDa: 0, drawnHra: 0, drawnTotal: 0, dueBasic: 0, dueDa: 0, dueHra: 0, dueTotal: 0, drawnGpf: 0, drawnSi: 0, drawnItax: 0, drawnRghs: 0, dueGpf: 0, dueSi: 0, dueItax: 0, dueRghs: 0, drawnDeductions: 0, dueDeductions: 0, drawnNet: 0, dueNet: 0, arrear: 0, netArrear: 0 });
  const activeAmounts = inputMode === "same" ? [sameAmounts] : months.map((month) => monthlyAmounts[month]).filter((amounts): amounts is MonthlyAmounts => Boolean(amounts));
  const deductionColumns = [
    { key: "Gpf", label: "GPF", drawn: "drawnGpf", due: "dueGpf", drawnValue: "drawnGpfAmount", dueValue: "dueGpfAmount", totalDrawn: "drawnGpf", totalDue: "dueGpf" },
    { key: "Si", label: "SI", drawn: "drawnSi", due: "dueSi", drawnValue: "drawnSiAmount", dueValue: "dueSiAmount", totalDrawn: "drawnSi", totalDue: "dueSi" },
    { key: "Itax", label: "ITax", drawn: "drawnItax", due: "dueItax", drawnValue: "drawnItaxAmount", dueValue: "dueItaxAmount", totalDrawn: "drawnItax", totalDue: "dueItax" },
    { key: "Rghs", label: "RGHS", drawn: "drawnRghs", due: "dueRghs", drawnValue: "drawnRghsAmount", dueValue: "dueRghsAmount", totalDrawn: "drawnRghs", totalDue: "dueRghs" },
  ].filter((column) => activeAmounts.some((amounts) => String(amounts[column.drawn as AmountField] ?? "").trim() !== "" || String(amounts[column.due as AmountField] ?? "").trim() !== ""));
  const hasDeductionInput = deductionColumns.length > 0;
  const columnWeight = (label: string, values: string[], min = 4) =>
    Math.max(min, ...label.split(/\s+/).map((part) => part.length), ...values.map((value) => value.length)) + 1;
  const groupColumnWeights = (columns: Array<{ label: string; value: (row: SalaryRow) => number; total: number }>) =>
    columns.map((column) => columnWeight(column.label, [...rows.map((row) => money(column.value(row))), money(column.total)]));
  const drawnColumnSpecs = [
    { label: "Basic", value: (row: SalaryRow) => row.drawnBasicAmount, total: totals.drawnBasic },
    { label: "DA", value: (row: SalaryRow) => row.drawnDa, total: totals.drawnDa },
    { label: "HRA", value: (row: SalaryRow) => row.drawnHra, total: totals.drawnHra },
    { label: "Gross Total", value: (row: SalaryRow) => row.drawnTotal, total: totals.drawnTotal },
  ];
  const dueColumnSpecs = [
    { label: "Basic", value: (row: SalaryRow) => row.dueBasicAmount, total: totals.dueBasic },
    { label: "DA", value: (row: SalaryRow) => row.dueDa, total: totals.dueDa },
    { label: "HRA", value: (row: SalaryRow) => row.dueHra, total: totals.dueHra },
    { label: "Gross Total", value: (row: SalaryRow) => row.dueTotal, total: totals.dueTotal },
  ];
  const differenceColumnSpecs = [
    { label: "Basic", value: (row: SalaryRow) => row.dueBasicAmount - row.drawnBasicAmount, total: totals.dueBasic - totals.drawnBasic },
    { label: "DA", value: (row: SalaryRow) => row.dueDa - row.drawnDa, total: totals.dueDa - totals.drawnDa },
    { label: "HRA", value: (row: SalaryRow) => row.dueHra - row.drawnHra, total: totals.dueHra - totals.drawnHra },
    { label: "Gross Total", value: (row: SalaryRow) => row.arrear, total: totals.arrear },
  ];
  if (hasDeductionInput) {
    drawnColumnSpecs.push(...deductionColumns.map((column) => ({ label: column.label, value: (row: SalaryRow) => row[column.drawnValue as keyof SalaryRow] as number, total: totals[column.totalDrawn as keyof typeof totals] as number })));
    drawnColumnSpecs.push({ label: "Total Ded.", value: (row) => row.drawnDeductions, total: totals.drawnDeductions }, { label: "Net Pay", value: (row) => row.drawnNet, total: totals.drawnNet });
    dueColumnSpecs.push(...deductionColumns.map((column) => ({ label: column.label, value: (row: SalaryRow) => row[column.dueValue as keyof SalaryRow] as number, total: totals[column.totalDue as keyof typeof totals] as number })));
    dueColumnSpecs.push({ label: "Total Ded.", value: (row) => row.dueDeductions, total: totals.dueDeductions }, { label: "Net Pay", value: (row) => row.dueNet, total: totals.dueNet });
    differenceColumnSpecs.push(...deductionColumns.map((column) => ({ label: column.label, value: (row: SalaryRow) => (row[column.dueValue as keyof SalaryRow] as number) - (row[column.drawnValue as keyof SalaryRow] as number), total: (totals[column.totalDue as keyof typeof totals] as number) - (totals[column.totalDrawn as keyof typeof totals] as number) })));
    differenceColumnSpecs.push({ label: "Total Ded.", value: (row) => row.dueDeductions - row.drawnDeductions, total: totals.dueDeductions - totals.drawnDeductions }, { label: "Net Arrear", value: (row) => row.netArrear, total: totals.netArrear });
  }
  const dynamicColumnWeights = [
    columnWeight("क्र.स.", rows.map((_, index) => String(index + 1)), 5),
    columnWeight("माह", rows.map((row) => monthLabel(row.month)), 5),
    columnWeight("Days", [...rows.map((row) => `${row.payableDays}/${row.daysInMonth}`), String(rows.reduce((sum, row) => sum + row.payableDays, 0))], 5),
    ...groupColumnWeights(drawnColumnSpecs),
    ...groupColumnWeights(dueColumnSpecs),
    ...groupColumnWeights(differenceColumnSpecs),
  ];
  const totalDynamicColumnWeight = dynamicColumnWeights.reduce((sum, weight) => sum + weight, 0);
  const employeeDisplayName = [salutation, employeeName, designation ? `(${designation})` : ""].filter(Boolean).join(" ");
  const officeDisplayName = officeName ? `कार्यालय ${officeName}` : "कार्यालय";

  const updateAmount = (month: string, field: AmountField, value: string) => {
    setMonthlyAmounts((current) => {
      const next = { ...current };
      for (const laterMonth of months) {
        if (laterMonth < month) continue;
        next[laterMonth] = { ...(current[laterMonth] ?? blankAmounts()), [field]: value };
      }
      return next;
    });
  };
  const updateSameAmount = (field: AmountField, value: string) => {
    setSameAmounts((current) => ({ ...current, [field]: value }));
  };

  const downloadExcel = () => {
    const headings = ["क्र.स.", "माह", "Payable Days", "Drawn Basic", "Drawn DA", "Drawn HRA", "Drawn Gross Total", ...(hasDeductionInput ? [...deductionColumns.map((column) => `Drawn ${column.label}`), "Drawn Total Deductions", "Drawn Net Pay"] : []), "Due Basic", "Due DA", "Due HRA", "Due Gross Total", ...(hasDeductionInput ? [...deductionColumns.map((column) => `Due ${column.label}`), "Due Total Deductions", "Due Net Pay"] : []), "Difference Basic", "Difference DA", "Difference HRA", "Difference Gross Total", ...(hasDeductionInput ? [...deductionColumns.map((column) => `Difference ${column.label}`), "Difference Total Deductions", "Net Arrear"] : [])];
    const data = [
      [officeDisplayName],
      [`SALARY ARREAR SHEET${from && to ? ` (${displayDate(from)} TO ${displayDate(to)})` : ""}`],
      [employeeDisplayName],
      headings,
      ...rows.map((row, index) => [index + 1, monthLabel(row.month), `${row.payableDays}/${row.daysInMonth}`, row.drawnBasicAmount, row.drawnDa, row.drawnHra, row.drawnTotal, ...(hasDeductionInput ? [...deductionColumns.map((column) => row[column.drawnValue as keyof SalaryRow]), row.drawnDeductions, row.drawnNet] : []), row.dueBasicAmount, row.dueDa, row.dueHra, row.dueTotal, ...(hasDeductionInput ? [...deductionColumns.map((column) => row[column.dueValue as keyof SalaryRow]), row.dueDeductions, row.dueNet] : []), row.dueBasicAmount - row.drawnBasicAmount, row.dueDa - row.drawnDa, row.dueHra - row.drawnHra, row.arrear, ...(hasDeductionInput ? [...deductionColumns.map((column) => (row[column.dueValue as keyof SalaryRow] as number) - (row[column.drawnValue as keyof SalaryRow] as number)), row.dueDeductions - row.drawnDeductions, row.netArrear] : [])]),
      ["TOTAL", "", rows.reduce((sum, row) => sum + row.payableDays, 0), totals.drawnBasic, totals.drawnDa, totals.drawnHra, totals.drawnTotal, ...(hasDeductionInput ? [...deductionColumns.map((column) => totals[column.totalDrawn as keyof typeof totals]), totals.drawnDeductions, totals.drawnNet] : []), totals.dueBasic, totals.dueDa, totals.dueHra, totals.dueTotal, ...(hasDeductionInput ? [...deductionColumns.map((column) => totals[column.totalDue as keyof typeof totals]), totals.dueDeductions, totals.dueNet] : []), totals.dueBasic - totals.drawnBasic, totals.dueDa - totals.drawnDa, totals.dueHra - totals.drawnHra, totals.arrear, ...(hasDeductionInput ? [...deductionColumns.map((column) => (totals[column.totalDue as keyof typeof totals] as number) - (totals[column.totalDrawn as keyof typeof totals] as number)), totals.dueDeductions - totals.drawnDeductions, totals.netArrear] : [])],
    ];
    const sheet = XLSX.utils.aoa_to_sheet(data);
    sheet["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: headings.length - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: headings.length - 1 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: headings.length - 1 } },
    ];
    sheet["!cols"] = [{ wch: 6 }, { wch: 10 }, { wch: 12 }, ...Array.from({ length: headings.length - 3 }, () => ({ wch: 11 }))];
    sheet["!rows"] = [{ hpt: 28 }, { hpt: 26 }, { hpt: 24 }, { hpt: 30 }];
    const border = { top: { style: "thin", color: { rgb: "000000" } }, bottom: { style: "thin", color: { rgb: "000000" } }, left: { style: "thin", color: { rgb: "000000" } }, right: { style: "thin", color: { rgb: "000000" } } };
    for (let row = 0; row < data.length; row += 1) {
      for (let column = 0; column < headings.length; column += 1) {
        const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
        if (!cell) continue;
        const fill = row === 0 ? "D35BCB" : row === 1 ? "45D45C" : row === 3 ? "39B5D8" : row === data.length - 1 ? "D9EEF7" : "FFFFFF";
        cell.s = { font: { bold: row < 4 || row === data.length - 1, color: { rgb: "000000" } }, alignment: { horizontal: "center", vertical: "center", wrapText: true }, fill: { patternType: "solid", fgColor: { rgb: fill } }, border };
      }
    }
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Salary Arrear");
    XLSX.writeFile(workbook, `salary-arrear-sheet-${fileTimestamp()}.xlsx`);
  };

  const downloadPdf = async () => {
    if (!sheetRef.current) return;
    const pdfFont = new FontFace("DVOT-Yogesh", "url('/fonts/DVOTYOGESH_N_SHIP.TTF') format('truetype')");
    await pdfFont.load();
    document.fonts.add(pdfFont);
    await document.fonts.ready;
    const pdfWidth = 1400;
    const pdfContentWidth = pdfWidth;
    const sourceBounds = sheetRef.current.getBoundingClientRect();
    const descendantBottom = Array.from(sheetRef.current.querySelectorAll<HTMLElement>("*"))
      .reduce((bottom, element) => Math.max(bottom, element.getBoundingClientRect().bottom - sourceBounds.top), sourceBounds.height);
    const pdfCaptureHeight = Math.ceil(Math.max(sheetRef.current.scrollHeight, descendantBottom) + 256);
    let pdfTitleHeight = 0;
    let pdfTables: Array<{ sectionTop: number; headerHeight: number; rows: Array<{ top: number; bottom: number }>; footer: { top: number; bottom: number } | null }> = [];
    const canvas = await html2canvas(sheetRef.current, {
      backgroundColor: "#ffffff",
      scale: 2,
      width: pdfWidth,
      height: pdfCaptureHeight,
      windowWidth: pdfWidth,
      windowHeight: pdfCaptureHeight,
      scrollX: 0,
      scrollY: 0,
      useCORS: true,
      onclone: async (clonedDocument) => {
        const clonedRoot = clonedDocument.querySelector<HTMLElement>("[data-salary-arrear-sheet]");
        if (!clonedRoot) return;
        const sourceRoot = sheetRef.current;
        if (sourceRoot) {
          const sourceElements = [sourceRoot, ...Array.from(sourceRoot.querySelectorAll<HTMLElement>("*"))];
          const clonedElements = [clonedRoot, ...Array.from(clonedRoot.querySelectorAll<HTMLElement>("*"))];
          sourceElements.forEach((sourceElement, index) => {
            const clonedElement = clonedElements[index];
            if (!clonedElement) return;
            const computed = window.getComputedStyle(sourceElement);
            for (let propertyIndex = 0; propertyIndex < computed.length; propertyIndex += 1) {
              const property = computed[propertyIndex];
              const value = computed.getPropertyValue(property).replace(/\b(?:lab|lch|oklab|oklch)\([^)]*\)/gi, "rgb(0 0 0)");
              clonedElement.style.setProperty(property, value, computed.getPropertyPriority(property));
            }
          });
        }
        clonedDocument.querySelectorAll("style, link[rel='stylesheet']").forEach((stylesheet) => stylesheet.remove());
        const fontStyle = clonedDocument.createElement("style");
        fontStyle.textContent = "@font-face { font-family: 'DVOT-Yogesh'; src: url('/fonts/DVOTYOGESH_N_SHIP.TTF') format('truetype'); font-weight: 400 800; font-style: normal; }";
        clonedDocument.head.appendChild(fontStyle);
        await clonedDocument.fonts.load("25px DVOT-Yogesh");
        [clonedRoot, ...Array.from(clonedRoot.querySelectorAll<HTMLElement>("*"))].forEach((element) => {
          element.style.fontFamily = "DVOT-Yogesh, sans-serif";
        });
        clonedRoot.style.width = `${pdfWidth}px`;
        clonedRoot.style.minWidth = `${pdfWidth}px`;
        clonedRoot.style.maxWidth = `${pdfWidth}px`;
        clonedRoot.style.boxSizing = "border-box";
        clonedRoot.style.height = "auto";
        clonedRoot.style.minHeight = "0";
        clonedRoot.style.maxHeight = "none";
        clonedRoot.style.margin = "0";
        clonedRoot.style.padding = "0";
        clonedRoot.style.backgroundColor = "#ffffff";
        clonedRoot.style.color = "#000000";
        clonedRoot.style.boxShadow = "none";
        clonedRoot.style.overflow = "visible";
        clonedRoot.style.overflowY = "visible";
        const content = clonedRoot.firstElementChild as HTMLElement | null;
        if (content) {
          content.style.setProperty("width", `${pdfContentWidth}px`, "important");
          content.style.setProperty("min-width", `${pdfContentWidth}px`, "important");
          content.style.setProperty("max-width", `${pdfContentWidth}px`, "important");
          content.style.boxSizing = "border-box";
          content.style.height = "auto";
          content.style.minHeight = "0";
          content.style.maxHeight = "none";
          Array.from(content.children).forEach((child) => {
            const section = child as HTMLElement;
            section.style.setProperty("width", `${pdfContentWidth}px`, "important");
            section.style.setProperty("min-width", `${pdfContentWidth}px`, "important");
            section.style.setProperty("max-width", `${pdfContentWidth}px`, "important");
            section.style.boxSizing = "border-box";
          });
        }
        clonedRoot.querySelectorAll<HTMLElement>("*").forEach((element) => {
          element.style.color = "#000000";
          element.style.overflow = "visible";
          element.style.boxShadow = "none";
          element.style.textShadow = "none";
          element.style.height = "auto";
          element.style.minHeight = "0";
        });
        const titleOffice = content?.children[0] as HTMLElement | undefined;
        const titleSheet = content?.children[1] as HTMLElement | undefined;
        if (titleOffice) {
          titleOffice.style.setProperty("background-color", "#d05acb", "important");
          titleOffice.style.height = "52px";
          titleOffice.style.minHeight = "52px";
          titleOffice.style.display = "flex";
          titleOffice.style.alignItems = "center";
          titleOffice.style.justifyContent = "center";
          titleOffice.style.textAlign = "center";
          titleOffice.style.fontSize = "25px";
          titleOffice.style.lineHeight = "1.2";
          titleOffice.style.fontWeight = "700";
        }
        if (titleSheet) {
          titleSheet.style.setProperty("background-color", "#3fd35a", "important");
          titleSheet.style.height = "50px";
          titleSheet.style.minHeight = "50px";
          titleSheet.style.display = "flex";
          titleSheet.style.alignItems = "center";
          titleSheet.style.justifyContent = "center";
          titleSheet.style.textAlign = "center";
          titleSheet.style.fontSize = "22px";
          titleSheet.style.lineHeight = "1.2";
          titleSheet.style.fontWeight = "700";
        }
        clonedRoot.querySelectorAll<HTMLElement>("th, td").forEach((cell) => {
          cell.style.border = "1px solid #000000";
          cell.style.padding = "1px 2px";
          cell.style.textAlign = "center";
          cell.style.verticalAlign = "middle";
          cell.style.fontWeight = "700";
          cell.style.fontSize = "10px";
          cell.style.lineHeight = "normal";
          cell.style.boxSizing = "border-box";
          cell.style.whiteSpace = "normal";
          cell.style.setProperty("display", "table-cell", "important");
          if (cell.closest("thead")) {
            cell.style.backgroundColor = "#43b5d8";
          } else if (cell.closest("tfoot")) {
            cell.style.backgroundColor = "#d9eef7";
          } else if (!cell.style.backgroundColor || cell.style.backgroundColor === "transparent" || cell.style.backgroundColor === "rgba(0, 0, 0, 0)") {
            cell.style.backgroundColor = "#ffffff";
          }
          const centeredContent = clonedDocument.createElement("div");
          centeredContent.innerHTML = cell.innerHTML;
          centeredContent.style.display = "flex";
          centeredContent.style.alignItems = "center";
          centeredContent.style.justifyContent = "center";
          centeredContent.style.textAlign = "center";
          centeredContent.style.width = "100%";
          centeredContent.style.minHeight = cell.closest("thead") ? "30px" : "28px";
          centeredContent.style.boxSizing = "border-box";
          centeredContent.style.lineHeight = "normal";
          centeredContent.style.transform = "translateY(-3px)";
          cell.textContent = "";
          cell.appendChild(centeredContent);
        });
        clonedRoot.querySelectorAll<HTMLElement>("tr").forEach((row) => {
          row.style.setProperty("display", "table-row", "important");
          row.style.height = "auto";
          row.style.minHeight = "0";
        });
        clonedRoot.querySelectorAll<HTMLElement>("table").forEach((table) => {
          table.style.setProperty("width", `${pdfContentWidth}px`, "important");
          table.style.setProperty("min-width", `${pdfContentWidth}px`, "important");
          table.style.setProperty("max-width", `${pdfContentWidth}px`, "important");
          table.style.setProperty("table-layout", "fixed", "important");
          table.style.borderCollapse = "collapse";
          table.style.textAlign = "center";
          table.style.verticalAlign = "middle";
          table.style.border = "1px solid #000000";
          table.querySelectorAll<HTMLElement>("thead").forEach((header) => {
            header.style.setProperty("width", `${pdfContentWidth}px`, "important");
            header.style.setProperty("table-layout", "fixed", "important");
          });
          table.querySelectorAll<HTMLElement>("tr > :first-child").forEach((cell) => { cell.style.borderLeft = "1px solid #000000"; });
          table.querySelectorAll<HTMLElement>("tr > :last-child").forEach((cell) => { cell.style.borderRight = "1px solid #000000"; });
          table.querySelectorAll<HTMLElement>("thead > tr:first-child > th").forEach((cell) => { cell.style.borderTop = "1px solid #000000"; });
          table.querySelectorAll<HTMLElement>("tfoot > tr:last-child > td").forEach((cell) => { cell.style.borderBottom = "1px solid #000000"; });
        });
        clonedRoot.querySelectorAll<HTMLElement>("caption").forEach((caption) => {
          caption.style.setProperty("display", "table-caption", "important");
          caption.style.setProperty("width", `${pdfContentWidth}px`, "important");
          caption.style.setProperty("min-width", `${pdfContentWidth}px`, "important");
          caption.style.setProperty("max-width", `${pdfContentWidth}px`, "important");
          caption.style.boxSizing = "border-box";
          caption.style.captionSide = "top";
          caption.style.textAlign = "center";
          caption.style.verticalAlign = "middle";
          caption.style.fontSize = "13px";
          caption.style.fontWeight = "800";
          caption.style.padding = "6px 4px";
          caption.style.backgroundColor = "#d9eef7";
          caption.style.color = "#000000";
          caption.style.border = "1px solid #000000";
        });
        clonedRoot.querySelectorAll<HTMLElement>("[data-salary-pdf-header]").forEach((header) => {
          header.style.setProperty("display", "table-cell", "important");
          header.style.setProperty("visibility", "visible", "important");
          header.style.setProperty("background-color", "#43b5d8", "important");
          header.style.setProperty("color", "#000000", "important");
          header.style.setProperty("text-align", "center", "important");
          header.style.setProperty("vertical-align", "middle", "important");
          header.style.setProperty("border-top", "1px solid #000000", "important");
          header.style.setProperty("border-right", "1px solid #000000", "important");
          header.style.setProperty("border-bottom", "1px solid #000000", "important");
          header.style.setProperty("border-left", "1px solid #000000", "important");
          header.style.setProperty("height", `${Number(header.dataset.salaryPdfHeight) || (hasDeductionInput ? 90 : 60)}px`, "important");
          header.style.position = "relative";
          header.style.overflow = "visible";
          const label = header.dataset.salaryPdfLabel ?? header.textContent ?? "";
          header.textContent = "";
          const labelElement = clonedDocument.createElement("span");
          labelElement.textContent = label;
          labelElement.style.position = "absolute";
          labelElement.style.inset = "0";
          labelElement.style.display = "flex";
          labelElement.style.alignItems = "center";
          labelElement.style.justifyContent = "center";
          labelElement.style.textAlign = "center";
          labelElement.style.color = "#000000";
          labelElement.style.fontWeight = "800";
          labelElement.style.fontSize = "10px";
          labelElement.style.lineHeight = "normal";
          header.appendChild(labelElement);
        });
        const mainResultsTable = clonedRoot.querySelector<HTMLElement>("[data-salary-pdf-main-table]");
        if (mainResultsTable) {
          const columns = Array.from(mainResultsTable.querySelectorAll<HTMLElement>("colgroup col"));
          const weights = columns.map((column) => Number(column.dataset.salaryPdfColWeight) || 1);
          const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
          columns.forEach((column, index) => {
            column.style.setProperty("width", `${weights[index] / totalWeight * 100}%`, "important");
          });
          mainResultsTable.style.setProperty("width", `${pdfContentWidth}px`, "important");
          mainResultsTable.style.setProperty("min-width", `${pdfContentWidth}px`, "important");
          mainResultsTable.style.setProperty("max-width", `${pdfContentWidth}px`, "important");
          mainResultsTable.style.setProperty("table-layout", "fixed", "important");
        }
        mainResultsTable?.querySelectorAll<HTMLElement>("th, td").forEach((cell) => { cell.style.fontSize = "11px"; });
        mainResultsTable?.querySelectorAll<HTMLElement>("[data-salary-pdf-header] span").forEach((label) => { label.style.fontSize = "11px"; });
        clonedRoot.querySelectorAll<HTMLElement>("thead th").forEach((header) => {
          header.style.setProperty("border", "1px solid #000000", "important");
          header.style.setProperty("box-sizing", "border-box", "important");
        });
        if (mainResultsTable) {
          mainResultsTable.style.setProperty("border-collapse", "separate", "important");
          mainResultsTable.style.setProperty("border-spacing", "0", "important");
          mainResultsTable.style.setProperty("border", "0", "important");
          mainResultsTable.style.setProperty("border-left", "1px solid #000000", "important");
          Array.from(mainResultsTable.querySelectorAll<HTMLTableRowElement>("thead tr, tbody tr, tfoot tr")).forEach((row, rowIndex) => {
            Array.from(row.cells).forEach((cell) => {
              cell.style.setProperty("border", "0", "important");
              cell.style.setProperty("border-right", "1px solid #000000", "important");
              cell.style.setProperty("border-bottom", "1px solid #000000", "important");
              if (rowIndex === 0 && !mainResultsTable.querySelector("caption")) cell.style.setProperty("border-top", "1px solid #000000", "important");
              cell.style.setProperty("box-sizing", "border-box", "important");
            });
          });
        }
        clonedRoot.querySelectorAll<HTMLElement>("tbody tr, tfoot tr").forEach((row) => {
          row.style.height = "auto";
          row.style.minHeight = "30px";
        });
        clonedRoot.querySelectorAll<HTMLElement>("tfoot td").forEach((cell) => { cell.style.backgroundColor = "#d9eef7"; });
        clonedRoot.querySelectorAll<HTMLElement>("tbody td.bg-slate-50").forEach((cell) => { cell.style.backgroundColor = "#f1f5f9"; });
        const resultsTables = Array.from(clonedRoot.querySelectorAll<HTMLElement>("table"));
        resultsTables.forEach((table) => table.querySelectorAll<HTMLTableRowElement>("tbody tr, tfoot tr").forEach((row) => {
          const differenceCells = Array.from(row.cells).slice(hasDeductionInput ? -(6 + deductionColumns.length) : -4);
          differenceCells.forEach((cell, index) => {
            cell.style.backgroundColor = index === differenceCells.length - 1 ? "#fef08a" : "#fefce8";
          });
        }));
        const rootBounds = clonedRoot.getBoundingClientRect();
        const canvasScale = 1;
        pdfTables = resultsTables.map((table) => {
          const firstBodyRow = table.querySelector<HTMLElement>("tbody tr");
          const sectionStart = (table.querySelector<HTMLElement>("caption") ?? table).getBoundingClientRect().top;
          const headerBottom = firstBodyRow?.getBoundingClientRect().top ?? sectionStart;
          const rows = Array.from(table.querySelectorAll<HTMLElement>("tbody tr")).map((row) => {
            const bounds = row.getBoundingClientRect();
            return { top: (bounds.top - rootBounds.top) * canvasScale, bottom: (bounds.bottom - rootBounds.top) * canvasScale };
          });
          const footerRow = table.querySelector<HTMLElement>("tfoot tr");
          const footerBounds = footerRow?.getBoundingClientRect();
          return {
            sectionTop: (sectionStart - rootBounds.top) * canvasScale,
            headerHeight: (headerBottom - sectionStart) * canvasScale,
            rows,
            footer: footerBounds ? { top: (footerBounds.top - rootBounds.top) * canvasScale, bottom: (footerBounds.bottom - rootBounds.top) * canvasScale } : null,
          };
        });
        if (resultsTables[0]) {
          const firstTableStart = (resultsTables[0].querySelector<HTMLElement>("caption") ?? resultsTables[0]).getBoundingClientRect().top;
          pdfTitleHeight = (firstTableStart - rootBounds.top) * canvasScale;
        }
        clonedRoot.querySelectorAll<HTMLElement>("input").forEach((input) => {
          input.style.display = "none";
        });
        clonedRoot.querySelectorAll<HTMLElement>("[data-pdf-value]").forEach((value) => {
          value.style.display = "inline";
        });
      },
    });
    const canvasScale = canvas.height / pdfCaptureHeight;
    pdfTitleHeight *= canvasScale;
    pdfTables = pdfTables.map((table) => ({
      ...table,
      sectionTop: table.sectionTop * canvasScale,
      headerHeight: table.headerHeight * canvasScale,
      rows: table.rows.map((row) => ({ top: row.top * canvasScale, bottom: row.bottom * canvasScale })),
      footer: table.footer ? { top: table.footer.top * canvasScale, bottom: table.footer.bottom * canvasScale } : null,
    }));
    const pageMargin = 20;
    const signatureSpace = 72;
    const a4Landscape = { width: 841.89, height: 595.28 };
    const a4Portrait = { width: 595.28, height: 841.89 };
    const landscapeUsableWidth = a4Landscape.width - pageMargin * 2;
    const fullContentBottom = pdfTables.reduce((bottom, table) => Math.max(bottom, table.footer?.bottom ?? 0, table.rows.at(-1)?.bottom ?? 0), pdfTitleHeight);
    const contentHeightAtLandscapeWidth = fullContentBottom * landscapeUsableWidth / canvas.width;
    const orientation = contentHeightAtLandscapeWidth + signatureSpace > landscapeUsableWidth ? "portrait" : "landscape";
    const pageSize = orientation === "landscape" ? a4Landscape : a4Portrait;
    const doc = new jsPDF({ orientation, unit: "pt", format: "a4" });
    const usableWidth = pageSize.width - pageMargin * 2;
    const usableHeight = pageSize.height - pageMargin * 2;
    const signatureCanvasHeight = signatureSpace * canvas.width / usableWidth;
    const contentPageHeight = usableHeight - signatureSpace;
    const maxCanvasPageHeight = canvas.width * contentPageHeight / usableWidth;
    const pageBottomPadding = 12;
    const cropCanvas = (top: number, height: number) => {
      const crop = document.createElement("canvas");
      crop.width = canvas.width;
      crop.height = Math.max(1, Math.round(height));
      crop.getContext("2d")?.drawImage(canvas, 0, Math.round(top), canvas.width, crop.height, 0, 0, crop.width, crop.height);
      return crop;
    };
    const pageCanvases: HTMLCanvasElement[] = [];
    if (pdfTables.length === 0 || pdfTitleHeight <= 0) {
      pageCanvases.push(canvas);
    } else {
      const titleCanvas = cropCanvas(0, pdfTitleHeight);
      for (const table of pdfTables) {
        const tableHeaderCanvas = cropCanvas(table.sectionTop, table.headerHeight);
        const footerHeight = table.footer ? table.footer.bottom - table.footer.top + 2 : 0;
        const rowSpace = Math.max(1, maxCanvasPageHeight - titleCanvas.height - tableHeaderCanvas.height - footerHeight - pageBottomPadding - 4);
        const rowGroups: Array<Array<{ top: number; bottom: number }>> = [];
        let currentRows: Array<{ top: number; bottom: number }> = [];
        let currentHeight = 0;
        table.rows.forEach((row) => {
          const rowHeight = row.bottom - row.top;
          if (currentRows.length && currentHeight + rowHeight > rowSpace) {
            rowGroups.push(currentRows);
            currentRows = [];
            currentHeight = 0;
          }
          currentRows.push(row);
          currentHeight += rowHeight;
        });
        if (currentRows.length) rowGroups.push(currentRows);
        if (rowGroups.length === 0) rowGroups.push([]);
        rowGroups.forEach((group, index) => {
          const isLastPage = index === rowGroups.length - 1;
          const bodyBottom = group.length
            ? Math.max(group[group.length - 1].bottom, isLastPage && table.footer ? table.footer.bottom : 0) + 2
            : 0;
          const bodyCanvas = group.length ? cropCanvas(group[0].top, bodyBottom - group[0].top) : null;
          const pageCanvas = document.createElement("canvas");
          pageCanvas.width = canvas.width;
          pageCanvas.height = titleCanvas.height + tableHeaderCanvas.height + (bodyCanvas?.height ?? 0) + signatureCanvasHeight + pageBottomPadding;
          const context = pageCanvas.getContext("2d");
          if (context) {
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          }
          let top = 0;
          context?.drawImage(titleCanvas, 0, top);
          top += titleCanvas.height;
          context?.drawImage(tableHeaderCanvas, 0, top);
          top += tableHeaderCanvas.height;
          if (bodyCanvas) {
            context?.drawImage(bodyCanvas, 0, top);
            top += bodyCanvas.height;
          }
          pageCanvases.push(pageCanvas);
        });
      }
    }
    pageCanvases.forEach((pageCanvas, index) => {
      if (index > 0) doc.addPage("a4", orientation);
      const fitScale = Math.min(usableWidth / pageCanvas.width, usableHeight / pageCanvas.height);
      const imageWidth = pageCanvas.width * fitScale;
      const imageHeight = pageCanvas.height * fitScale;
      const x = pageMargin + (usableWidth - imageWidth) / 2;
      doc.addImage(pageCanvas.toDataURL("image/png"), "PNG", x, pageMargin, imageWidth, imageHeight);
    });
    doc.save(`salary-arrear-sheet-${fileTimestamp()}.pdf`);
  };

  const sharedInput = (field: AmountField, label: string, suffix = "") => (
    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
      {label}
      <span className="mt-1 flex items-center gap-2">
        <input
          aria-label={label}
          type="text"
          inputMode="decimal"
          placeholder={suffix ? "e.g. 50" : "0 or formula"}
          value={sameAmounts[field]}
          onChange={(event) => updateSameAmount(field, numericInput(event.target.value))}
          className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:ring-sky-400/30"
        />
        {suffix && <span className="font-normal">{suffix}</span>}
      </span>
    </label>
  );

  const rateInput = (month: string, field: AmountField, label: string, suffix = "") => {
    const isBasicPay = field === "drawnBasic" || field === "dueBasic";
    return (
      <td className="border p-1">
        <label className={`flex items-center gap-1 ${isBasicPay ? "" : "justify-center"}`}>
          <span className="sr-only">{label}</span>
          <input
            aria-label={`${monthLabel(month)} ${label}`}
            type="text"
            inputMode="decimal"
            placeholder={suffix ? "50" : "0"}
            value={monthlyAmounts[month]?.[field] ?? ""}
            onChange={(event) => updateAmount(month, field, numericInput(event.target.value))}
            className={`${isBasicPay ? "w-full min-w-0 px-2" : suffix ? "min-w-0 flex-1 px-1" : "w-full min-w-0 px-1"} rounded border border-slate-300 bg-white py-2 text-center text-xs font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:ring-sky-400/30 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:disabled:bg-slate-700 dark:disabled:text-slate-300`}
          />
          {suffix && <span className="text-xs">{suffix}</span>}
        </label>
      </td>
    );
  };

  const compactRateInput = (month: string, field: AmountField, label: string, suffix = "") => (
    <label className="block min-w-0 text-[11px] font-medium leading-tight text-slate-700 dark:text-slate-200">
      <span className="block truncate">{label}</span>
      <span className="mt-1 flex min-w-0 items-center gap-1">
        <input
          aria-label={`${monthLabel(month)} ${label}`}
          type="text"
          inputMode="decimal"
          placeholder={suffix ? "0" : "0 or formula"}
          value={monthlyAmounts[month]?.[field] ?? ""}
          onChange={(event) => updateAmount(month, field, numericInput(event.target.value))}
          className="w-full min-w-0 rounded border border-slate-300 bg-white px-1.5 py-1.5 text-xs font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
        />
        {suffix && <span className="shrink-0 text-[10px]">{suffix}</span>}
      </span>
    </label>
  );

  return (
    <div className="not-prose mx-auto max-w-[1400px] space-y-4 p-2 sm:p-4">
      <section className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 via-white to-cyan-50 p-4 shadow-lg dark:border-blue-900 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-blue-700 dark:text-blue-300">Salary arrears tool</p>
        <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">Salary Arrear Sheet</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Enter the exact From and To dates. Each month’s pay is prorated for the inclusive covered days: monthly amount × payable days ÷ calendar days in that month. DA and HRA are percentages of Basic Pay; amounts are rounded to the nearest rupee.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[6rem_repeat(3,minmax(0,1fr))]">
          <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">Salutation<select value={salutation} onChange={(event) => setSalutation(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"><option value="">Select</option><option value="श्री">श्री</option><option value="श्रीमती">श्रीमती</option><option value="सुश्री">सुश्री</option></select></label>
          <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">Employee name<input value={employeeName} onChange={(event) => setEmployeeName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:ring-sky-400/30" /></label>
          <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">Designation<input value={designation} onChange={(event) => setDesignation(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:ring-sky-400/30" /></label>
          <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">Office name<input value={officeName} onChange={(event) => setOfficeName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:ring-sky-400/30" /></label>
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
          <div className="w-full sm:max-w-64"><CalendarInput id="salary-arrear-from-date" label="From date" type="date" value={from} onChange={setFrom} /></div>
          <div className="w-full sm:max-w-64"><CalendarInput id="salary-arrear-to-date" label="To date" type="date" value={to} onChange={setTo} /></div>
          <div className="w-full sm:max-w-64">
            <label htmlFor="salary-drawn-da-commission" className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200">Drawn pay commission (optional)</label>
            <select id="salary-drawn-da-commission" value={drawnCommission} onChange={(event) => updateCommission("drawn", event.target.value as Commission)} className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
              <option value="none">Enter Drawn DA rate manually</option>
              <option value="sixth">Sixth Pay Commission</option>
              <option value="seventh">Seventh Pay Commission</option>
            </select>
          </div>
          <div className="w-full sm:max-w-64">
            <label htmlFor="salary-due-da-commission" className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200">Due pay commission (optional)</label>
            <select id="salary-due-da-commission" value={dueCommission} onChange={(event) => updateCommission("due", event.target.value as Commission)} className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
              <option value="none">Enter Due DA rate manually</option>
              <option value="sixth">Sixth Pay Commission</option>
              <option value="seventh">Seventh Pay Commission</option>
            </select>
          </div>
        </div>
        <fieldset className="mt-4">
          <legend className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Pay input method</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700 dark:text-slate-200">
            <label className="inline-flex items-center gap-2"><input type="radio" name="salary-pay-input-mode" value="same" checked={inputMode === "same"} disabled={drawnCommission !== "none" || dueCommission !== "none"} onChange={() => setInputMode("same")} className="accent-blue-600" />Use the same values for every month</label>
            <label className="inline-flex items-center gap-2"><input type="radio" name="salary-pay-input-mode" value="monthly" checked={inputMode === "monthly"} onChange={() => setInputMode("monthly")} className="accent-blue-600" />Enter values month by month</label>
          </div>
        </fieldset>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={downloadExcel} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800">Download Excel</button>
          <button type="button" onClick={downloadPdf} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800">Download PDF</button>
        </div>
      </section>

      {inputMode === "same" ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Monthly pay values</h2>
          <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">These drawn and due values will be used for every month in the selected date range. DA and HRA are percentages of Basic Pay. Enter GPF, SI, Income Tax, and RGHS as monthly deduction amounts; partial months are prorated.</p>
          <div className="grid grid-cols-2 gap-2 sm:gap-4">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <h3 className="mb-3 font-bold text-slate-800 dark:text-slate-100">Drawn</h3>
              <div className="grid gap-3 sm:grid-cols-3">{sharedInput("drawnBasic", "Basic Pay")}{sharedInput("drawnDaPercent", "DA", "%")}{sharedInput("drawnHraPercent", "HRA", "%")}</div>
              <h4 className="mb-2 mt-4 text-sm font-bold text-slate-700 dark:text-slate-200">Monthly deductions</h4>
              <div className="grid gap-3 sm:grid-cols-2">{sharedInput("drawnGpf", "GPF")}{sharedInput("drawnSi", "SI")}{sharedInput("drawnItax", "Income Tax")}{sharedInput("drawnRghs", "RGHS")}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <h3 className="mb-3 font-bold text-slate-800 dark:text-slate-100">Due</h3>
              <div className="grid gap-3 sm:grid-cols-3">{sharedInput("dueBasic", "Basic Pay")}{sharedInput("dueDaPercent", "DA", "%")}{sharedInput("dueHraPercent", "HRA", "%")}</div>
              <h4 className="mb-2 mt-4 text-sm font-bold text-slate-700 dark:text-slate-200">Monthly deductions</h4>
              <div className="grid gap-3 sm:grid-cols-2">{sharedInput("dueGpf", "GPF")}{sharedInput("dueSi", "SI")}{sharedInput("dueItax", "Income Tax")}{sharedInput("dueRghs", "RGHS")}</div>
            </div>
          </div>
        </section>
      ) : (
        <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <h2 className="mb-2 text-lg font-bold text-slate-900 dark:text-slate-100">Monthly pay and deduction inputs</h2>
          <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">Set drawn and due Basic Pay, DA/HRA rates, and monthly GPF, SI, Income Tax, and RGHS amounts separately for each month. Deduction amounts are prorated for partial months.{drawnCommission !== "none" || dueCommission !== "none" ? " Selected commissions prefill the corresponding DA rates for each month; you can edit those rates." : ""}</p>
          <div className="grid gap-3 lg:hidden">{rows.map((row, index) => <article key={row.month} className="min-w-0 rounded-lg border border-slate-200 p-2 dark:border-slate-700"><div className="mb-2 flex items-center justify-between gap-2 text-xs"><h3 className="font-bold text-slate-900 dark:text-slate-100">{index + 1}. {monthLabel(row.month)}</h3><span className="shrink-0 text-slate-600 dark:text-slate-300">{row.payableDays}/{row.daysInMonth} days</span></div><div className="grid grid-cols-2 gap-2"><section className="min-w-0 rounded-md bg-slate-50 p-2 dark:bg-slate-800/70"><h4 className="mb-2 text-center text-xs font-bold text-slate-900 dark:text-slate-100">Drawn</h4><div className="grid gap-2">{compactRateInput(row.month, "drawnBasic", "Basic Pay")}{compactRateInput(row.month, "drawnDaPercent", "DA", "%")}{compactRateInput(row.month, "drawnHraPercent", "HRA", "%")}{compactRateInput(row.month, "drawnGpf", "GPF")}{compactRateInput(row.month, "drawnSi", "SI")}{compactRateInput(row.month, "drawnItax", "Income Tax")}{compactRateInput(row.month, "drawnRghs", "RGHS")}</div></section><section className="min-w-0 rounded-md bg-slate-50 p-2 dark:bg-slate-800/70"><h4 className="mb-2 text-center text-xs font-bold text-slate-900 dark:text-slate-100">Due</h4><div className="grid gap-2">{compactRateInput(row.month, "dueBasic", "Basic Pay")}{compactRateInput(row.month, "dueDaPercent", "DA", "%")}{compactRateInput(row.month, "dueHraPercent", "HRA", "%")}{compactRateInput(row.month, "dueGpf", "GPF")}{compactRateInput(row.month, "dueSi", "SI")}{compactRateInput(row.month, "dueItax", "Income Tax")}{compactRateInput(row.month, "dueRghs", "RGHS")}</div></section></div></article>)}{rows.length === 0 && <p className="rounded-lg border border-slate-200 p-4 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">Choose a valid from and to date to enter salary and deduction values.</p>}</div>
          <div className="hidden overflow-x-auto lg:block">
          <table className="w-full table-fixed border-collapse text-center text-xs tabular-nums text-slate-800 dark:text-slate-100">
            <colgroup><col style={{ width: "3.541%" }} /><col style={{ width: "4.890%" }} /><col style={{ width: "5.228%" }} /><col style={{ width: "8.094%" }} /><col style={{ width: "5.733%" }} /><col style={{ width: "5.733%" }} /><col style={{ width: "5.733%" }} /><col style={{ width: "5.733%" }} /><col style={{ width: "6.408%" }} /><col style={{ width: "5.733%" }} /><col style={{ width: "8.094%" }} /><col style={{ width: "5.733%" }} /><col style={{ width: "5.733%" }} /><col style={{ width: "5.733%" }} /><col style={{ width: "5.733%" }} /><col style={{ width: "6.408%" }} /><col style={{ width: "5.733%" }} /></colgroup>
            <thead><tr className="bg-[#43b5d8] font-bold text-slate-950"><th rowSpan={2} className="border px-2 py-2">क्र.स.</th><th rowSpan={2} className="border px-1 py-2">माह</th><th rowSpan={2} className="border px-1 py-2">Payable days</th><th colSpan={7} className="border px-2 py-2">DRAWN INPUTS</th><th colSpan={7} className="border px-2 py-2">DUE INPUTS</th></tr><tr className="bg-[#43b5d8] font-bold text-slate-950"><th className="border px-2 py-2">Basic Pay</th><th className="border px-2 py-2">DA %</th><th className="border px-2 py-2">HRA %</th><th className="border px-2 py-2">GPF</th><th className="border px-2 py-2">SI</th><th className="border px-2 py-2">Income Tax</th><th className="border px-2 py-2">RGHS</th><th className="border px-2 py-2">Basic Pay</th><th className="border px-2 py-2">DA %</th><th className="border px-2 py-2">HRA %</th><th className="border px-2 py-2">GPF</th><th className="border px-2 py-2">SI</th><th className="border px-2 py-2">Income Tax</th><th className="border px-2 py-2">RGHS</th></tr></thead>
            <tbody>{rows.map((row, index) => <tr key={row.month}><td className="border p-1">{index + 1}</td><td className="border p-1">{monthLabel(row.month)}</td><td className="border p-1">{row.payableDays}/{row.daysInMonth}</td>{rateInput(row.month, "drawnBasic", "Drawn Basic Pay")}{rateInput(row.month, "drawnDaPercent", "Drawn DA rate", "%")}{rateInput(row.month, "drawnHraPercent", "Drawn HRA rate", "%")}{rateInput(row.month, "drawnGpf", "Drawn GPF")}{rateInput(row.month, "drawnSi", "Drawn SI")}{rateInput(row.month, "drawnItax", "Drawn Income Tax")}{rateInput(row.month, "drawnRghs", "Drawn RGHS")}{rateInput(row.month, "dueBasic", "Due Basic Pay")}{rateInput(row.month, "dueDaPercent", "Due DA rate", "%")}{rateInput(row.month, "dueHraPercent", "Due HRA rate", "%")}{rateInput(row.month, "dueGpf", "Due GPF")}{rateInput(row.month, "dueSi", "Due SI")}{rateInput(row.month, "dueItax", "Due Income Tax")}{rateInput(row.month, "dueRghs", "Due RGHS")}</tr>)}
            {rows.length === 0 && <tr><td colSpan={17} className="border p-6 text-slate-500 dark:text-slate-400">Choose a valid from and to date to enter salary and deduction values.</td></tr>}</tbody>
          </table></div>
        </section>
      )}

      <section ref={sheetRef} data-salary-arrear-sheet className="overflow-x-auto rounded-xl bg-white p-0 shadow">
        <div className={`${hasDeductionInput ? "min-w-[1600px]" : "min-w-[1050px]"} text-center text-black`}>
          <div className="flex min-h-[42px] items-center justify-center bg-fuchsia-500 px-2 py-1 text-xl font-bold">{officeDisplayName}</div>
          <div className="flex min-h-[40px] items-center justify-center bg-green-500 px-2 py-1 text-xl font-bold">SALARY ARREAR SHEET{from && to && months.length ? ` — ${displayDate(from)} TO ${displayDate(to)}` : ""}</div>
          {employeeDisplayName && <div className="border-b border-black px-2 py-2 text-left text-lg font-semibold">{employeeDisplayName}</div>}
          <table data-salary-pdf-main-table className="mx-auto w-full table-fixed border-collapse text-center align-middle text-[10px] tabular-nums [&_th]:align-middle [&_th]:text-center" style={{ width: "100%", tableLayout: "fixed" }}>
            <caption className="caption-top bg-sky-100 px-2 py-1 font-bold" style={{ width: "100%", boxSizing: "border-box" }}>SALARY ARREAR, DEDUCTIONS AND NET AMOUNTS</caption>
            <colgroup>{dynamicColumnWeights.map((weight, index) => <col key={index} data-salary-pdf-col-weight={weight} style={{ width: `${weight / totalDynamicColumnWeight * 100}%` }} />)}</colgroup>
            <thead className="w-full">
              <tr className="bg-[#43b5d8] text-center font-bold text-slate-950"><th data-salary-pdf-header data-salary-pdf-label="क्र.स." rowSpan={hasDeductionInput ? 3 : 2} className="border px-1 py-1">क्र.स.</th><th data-salary-pdf-header data-salary-pdf-label="माह" rowSpan={hasDeductionInput ? 3 : 2} className="border px-1 py-1">माह</th><th data-salary-pdf-header data-salary-pdf-label="Days" rowSpan={hasDeductionInput ? 3 : 2} className="border px-1 py-1">Days</th><th colSpan={hasDeductionInput ? 6 + deductionColumns.length : 4} className="border px-1 py-1">DRAWN</th><th colSpan={hasDeductionInput ? 6 + deductionColumns.length : 4} className="border px-1 py-1">DUE</th><th colSpan={hasDeductionInput ? 6 + deductionColumns.length : 4} className="border px-1 py-1">DIFFERENCE (DUE − DRAWN)</th></tr>
              {hasDeductionInput ? (
                <>
                  <tr className="bg-[#43b5d8] text-center font-bold">
                    <th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="Basic" data-salary-pdf-height="60" className="border px-1 py-1">Basic</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="DA" data-salary-pdf-height="60" className="border px-1 py-1">DA</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="HRA" data-salary-pdf-height="60" className="border px-1 py-1">HRA</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="Gross Total" data-salary-pdf-height="60" className="border px-1 py-1">Gross Total</th><th colSpan={deductionColumns.length + 1} className="border px-1 py-1">DEDUCTIONS</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="Net Pay" data-salary-pdf-height="60" className="border px-1 py-1">Net Pay</th>
                    <th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="Basic" data-salary-pdf-height="60" className="border px-1 py-1">Basic</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="DA" data-salary-pdf-height="60" className="border px-1 py-1">DA</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="HRA" data-salary-pdf-height="60" className="border px-1 py-1">HRA</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="Gross Total" data-salary-pdf-height="60" className="border px-1 py-1">Gross Total</th><th colSpan={deductionColumns.length + 1} className="border px-1 py-1">DEDUCTIONS</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="Net Pay" data-salary-pdf-height="60" className="border px-1 py-1">Net Pay</th>
                    <th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="Basic" data-salary-pdf-height="60" className="border px-1 py-1">Basic</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="DA" data-salary-pdf-height="60" className="border px-1 py-1">DA</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="HRA" data-salary-pdf-height="60" className="border px-1 py-1">HRA</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="Gross Total" data-salary-pdf-height="60" className="border px-1 py-1">Gross Total</th><th colSpan={deductionColumns.length + 1} className="border px-1 py-1">DEDUCTIONS</th><th rowSpan={2} data-salary-pdf-header data-salary-pdf-label="Net Arrear" data-salary-pdf-height="60" className="border px-1 py-1">Net Arrear</th>
                  </tr>
                  <tr className="bg-[#43b5d8] text-center font-bold">{deductionColumns.map((column) => <th key={`drawn-${column.key}`} className="whitespace-normal break-words border px-1 py-1">{column.label}</th>)}<th className="whitespace-normal break-words border px-1 py-1">Total Ded.</th>{deductionColumns.map((column) => <th key={`due-${column.key}`} className="whitespace-normal break-words border px-1 py-1">{column.label}</th>)}<th className="whitespace-normal break-words border px-1 py-1">Total Ded.</th>{deductionColumns.map((column) => <th key={`difference-${column.key}`} className="whitespace-normal break-words border px-1 py-1">{column.label}</th>)}<th className="whitespace-normal break-words border px-1 py-1">Total Ded.</th></tr>
                </>
              ) : (
                <tr className="bg-[#43b5d8] text-center font-bold"><th className="border px-1 py-1">Basic</th><th className="border px-1 py-1">DA</th><th className="border px-1 py-1">HRA</th><th className="border px-1 py-1">Gross Total</th><th className="border px-1 py-1">Basic</th><th className="border px-1 py-1">DA</th><th className="border px-1 py-1">HRA</th><th className="border px-1 py-1">Gross Total</th><th className="border px-1 py-1">Basic</th><th className="border px-1 py-1">DA</th><th className="border px-1 py-1">HRA</th><th className="border px-1 py-1">Gross Total</th></tr>
              )}
            </thead>
            <tbody>{rows.map((row, index) => <tr key={row.month}>
              <td className="border p-1">{index + 1}</td><td className="whitespace-nowrap border p-1">{monthLabel(row.month)}</td><td className="border p-1">{row.payableDays}/{row.daysInMonth}</td>
              <td className="border p-1">{money(row.drawnBasicAmount)}</td><td className="border p-1">{money(row.drawnDa)}</td><td className="border p-1">{money(row.drawnHra)}</td><td className="border bg-slate-50 p-1 font-semibold">{money(row.drawnTotal)}</td>{hasDeductionInput && <>{deductionColumns.map((column) => <td key={`drawn-${column.key}`} className="border p-1">{money(row[column.drawnValue as keyof SalaryRow] as number)}</td>)}<td className="border bg-slate-50 p-1 font-semibold">{money(row.drawnDeductions)}</td><td className="border bg-slate-50 p-1 font-semibold">{money(row.drawnNet)}</td></>}
              <td className="border p-1">{money(row.dueBasicAmount)}</td><td className="border p-1">{money(row.dueDa)}</td><td className="border p-1">{money(row.dueHra)}</td><td className="border bg-slate-50 p-1 font-semibold">{money(row.dueTotal)}</td>{hasDeductionInput && <>{deductionColumns.map((column) => <td key={`due-${column.key}`} className="border p-1">{money(row[column.dueValue as keyof SalaryRow] as number)}</td>)}<td className="border bg-slate-50 p-1 font-semibold">{money(row.dueDeductions)}</td><td className="border bg-slate-50 p-1 font-semibold">{money(row.dueNet)}</td></>}
              <td className="border bg-yellow-50 p-1">{money(row.dueBasicAmount - row.drawnBasicAmount)}</td><td className="border bg-yellow-50 p-1">{money(row.dueDa - row.drawnDa)}</td><td className="border bg-yellow-50 p-1">{money(row.dueHra - row.drawnHra)}</td><td className="border bg-yellow-50 p-1">{money(row.arrear)}</td>{hasDeductionInput && <>{deductionColumns.map((column) => <td key={`difference-${column.key}`} className="border bg-yellow-50 p-1">{money((row[column.dueValue as keyof SalaryRow] as number) - (row[column.drawnValue as keyof SalaryRow] as number))}</td>)}<td className="border bg-yellow-50 p-1">{money(row.dueDeductions - row.drawnDeductions)}</td><td className="border bg-yellow-100 p-1 font-bold">{money(row.netArrear)}</td></>}
            </tr>)}
            {rows.length === 0 && <tr><td colSpan={hasDeductionInput ? 21 + deductionColumns.length * 3 : 15} className="border p-6 text-slate-500">Choose a valid from and to date to create the salary arrear rows.</td></tr>}</tbody>
            <tfoot className="bg-blue-100 font-bold"><tr><td colSpan={2} className="border px-1 py-1">TOTAL</td><td className="border px-1 py-1">{rows.reduce((sum, row) => sum + row.payableDays, 0)}</td>
              <td className="border px-1 py-1">{money(totals.drawnBasic)}</td><td className="border px-1 py-1">{money(totals.drawnDa)}</td><td className="border px-1 py-1">{money(totals.drawnHra)}</td><td className="border px-1 py-1">{money(totals.drawnTotal)}</td>{hasDeductionInput && <>{deductionColumns.map((column) => <td key={`drawn-total-${column.key}`} className="border px-1 py-1">{money(totals[column.totalDrawn as keyof typeof totals] as number)}</td>)}<td className="border px-1 py-1">{money(totals.drawnDeductions)}</td><td className="border px-1 py-1">{money(totals.drawnNet)}</td></>}
              <td className="border px-1 py-1">{money(totals.dueBasic)}</td><td className="border px-1 py-1">{money(totals.dueDa)}</td><td className="border px-1 py-1">{money(totals.dueHra)}</td><td className="border px-1 py-1">{money(totals.dueTotal)}</td>{hasDeductionInput && <>{deductionColumns.map((column) => <td key={`due-total-${column.key}`} className="border px-1 py-1">{money(totals[column.totalDue as keyof typeof totals] as number)}</td>)}<td className="border px-1 py-1">{money(totals.dueDeductions)}</td><td className="border px-1 py-1">{money(totals.dueNet)}</td></>}
              <td className="border px-1 py-1">{money(totals.dueBasic - totals.drawnBasic)}</td><td className="border px-1 py-1">{money(totals.dueDa - totals.drawnDa)}</td><td className="border px-1 py-1">{money(totals.dueHra - totals.drawnHra)}</td><td className="border px-1 py-1">{money(totals.arrear)}</td>{hasDeductionInput && <>{deductionColumns.map((column) => <td key={`difference-total-${column.key}`} className="border px-1 py-1">{money((totals[column.totalDue as keyof typeof totals] as number) - (totals[column.totalDrawn as keyof typeof totals] as number))}</td>)}<td className="border px-1 py-1">{money(totals.dueDeductions - totals.drawnDeductions)}</td><td className="border px-1 py-1">{money(totals.netArrear)}</td></>}</tr></tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
