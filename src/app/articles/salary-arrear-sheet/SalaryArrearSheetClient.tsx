"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx-js-style";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import CalendarInput from "@/components/CalendarInput";
import type { DaRateOrder } from "@/lib/da-rates";

type AmountField = "drawnBasic" | "drawnDaPercent" | "drawnHraPercent" | "dueBasic" | "dueDaPercent" | "dueHraPercent";
type MonthlyAmounts = Record<AmountField, string>;
type PayInputMode = "same" | "monthly";
type Commission = "none" | "sixth" | "seventh";
type Props = { sixthOrders: DaRateOrder[]; seventhOrders: DaRateOrder[] };
type SalaryRow = MonthlyAmounts & { month: string; payableDays: number; daysInMonth: number; drawnBasicAmount: number; dueBasicAmount: number; drawnDa: number; drawnHra: number; dueDa: number; dueHra: number; drawnTotal: number; dueTotal: number; arrear: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const blankAmounts = (): MonthlyAmounts => ({ drawnBasic: "", drawnDaPercent: "", drawnHraPercent: "", dueBasic: "", dueDaPercent: "", dueHraPercent: "" });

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
    const monthlyDrawnDa = Math.round(monthlyDrawnBasic * toRate(amounts.drawnDaPercent) / 100);
    const monthlyDrawnHra = Math.round(monthlyDrawnBasic * toRate(amounts.drawnHraPercent) / 100);
    const monthlyDueBasic = toAmount(amounts.dueBasic);
    const dueDaRate = toRate(amounts.dueDaPercent);
    const monthlyDueDa = Math.round(monthlyDueBasic * dueDaRate / 100);
    const monthlyDueHra = Math.round(monthlyDueBasic * toRate(amounts.dueHraPercent) / 100);
    const drawnBasic = prorate(monthlyDrawnBasic, payableDays, daysInMonth);
    const drawnDa = prorate(monthlyDrawnDa, payableDays, daysInMonth);
    const drawnHra = prorate(monthlyDrawnHra, payableDays, daysInMonth);
    const dueBasic = prorate(monthlyDueBasic, payableDays, daysInMonth);
    const dueDa = prorate(monthlyDueDa, payableDays, daysInMonth);
    const dueHra = prorate(monthlyDueHra, payableDays, daysInMonth);
    const drawnTotal = drawnBasic + drawnDa + drawnHra;
    const dueTotal = dueBasic + dueDa + dueHra;
    return { month, ...amounts, payableDays, daysInMonth, drawnBasicAmount: drawnBasic, dueBasicAmount: dueBasic, drawnDa, drawnHra, dueDa, dueHra, drawnTotal, dueTotal, arrear: dueTotal - drawnTotal };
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
    arrear: sum.arrear + row.arrear,
  }), { drawnBasic: 0, drawnDa: 0, drawnHra: 0, drawnTotal: 0, dueBasic: 0, dueDa: 0, dueHra: 0, dueTotal: 0, arrear: 0 });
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
    const headings = ["क्र.स.", "माह", "Payable Days", "Drawn Basic", "Drawn DA", "Drawn HRA", "Drawn Total", "Due Basic", "Due DA", "Due HRA", "Due Total", "Difference Basic", "Difference DA", "Difference HRA", "Difference Total"];
    const data = [
      [officeDisplayName],
      [`SALARY ARREAR SHEET${from && to ? ` (${displayDate(from)} TO ${displayDate(to)})` : ""}`],
      [employeeDisplayName],
      headings,
      ...rows.map((row, index) => [index + 1, monthLabel(row.month), `${row.payableDays}/${row.daysInMonth}`, row.drawnBasicAmount, row.drawnDa, row.drawnHra, row.drawnTotal, row.dueBasicAmount, row.dueDa, row.dueHra, row.dueTotal, row.dueBasicAmount - row.drawnBasicAmount, row.dueDa - row.drawnDa, row.dueHra - row.drawnHra, row.arrear]),
      ["TOTAL", "", rows.reduce((sum, row) => sum + row.payableDays, 0), totals.drawnBasic, totals.drawnDa, totals.drawnHra, totals.drawnTotal, totals.dueBasic, totals.dueDa, totals.dueHra, totals.dueTotal, totals.dueBasic - totals.drawnBasic, totals.dueDa - totals.drawnDa, totals.dueHra - totals.drawnHra, totals.arrear],
    ];
    const sheet = XLSX.utils.aoa_to_sheet(data);
    sheet["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 14 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 14 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 14 } },
    ];
    sheet["!cols"] = [{ wch: 8 }, { wch: 12 }, { wch: 16 }, ...Array.from({ length: 12 }, () => ({ wch: 15 }))];
    sheet["!rows"] = [{ hpt: 28 }, { hpt: 26 }, { hpt: 24 }, { hpt: 30 }];
    const border = { top: { style: "thin", color: { rgb: "000000" } }, bottom: { style: "thin", color: { rgb: "000000" } }, left: { style: "thin", color: { rgb: "000000" } }, right: { style: "thin", color: { rgb: "000000" } } };
    for (let row = 0; row < data.length; row += 1) {
      for (let column = 0; column < 15; column += 1) {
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
    const pdfWidth = 1400;
    const pdfContentWidth = 1352;
    let pdfHeaderHeight = 0;
    let pdfRows: Array<{ top: number; bottom: number }> = [];
    let pdfFooter: { top: number; bottom: number } | null = null;
    const canvas = await html2canvas(sheetRef.current, {
      backgroundColor: "#ffffff",
      scale: 2,
      width: pdfWidth,
      windowWidth: pdfWidth,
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
        clonedRoot.style.width = `${pdfWidth}px`;
        clonedRoot.style.minWidth = `${pdfWidth}px`;
        clonedRoot.style.maxWidth = `${pdfWidth}px`;
        clonedRoot.style.boxSizing = "border-box";
        clonedRoot.style.margin = "0";
        clonedRoot.style.padding = `0 ${(pdfWidth - pdfContentWidth) / 2}px`;
        clonedRoot.style.backgroundColor = "#ffffff";
        clonedRoot.style.color = "#000000";
        clonedRoot.style.boxShadow = "none";
        clonedRoot.style.overflow = "visible";
        const content = clonedRoot.firstElementChild as HTMLElement | null;
        if (content) {
          content.style.setProperty("width", `${pdfContentWidth}px`, "important");
          content.style.setProperty("min-width", `${pdfContentWidth}px`, "important");
          content.style.setProperty("max-width", `${pdfContentWidth}px`, "important");
          content.style.boxSizing = "border-box";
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
          cell.style.padding = "3px 4px";
          cell.style.textAlign = "center";
          cell.style.verticalAlign = "middle";
          cell.style.fontWeight = "700";
          cell.style.fontSize = "11px";
          cell.style.lineHeight = "normal";
          cell.style.whiteSpace = "normal";
          cell.style.setProperty("display", "table-cell", "important");
          cell.style.backgroundColor = cell.closest("thead") ? "#43b5d8" : "#ffffff";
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
          cell.textContent = "";
          cell.appendChild(centeredContent);
        });
        clonedRoot.querySelectorAll<HTMLElement>("table").forEach((table) => {
          table.style.setProperty("width", `${pdfContentWidth}px`, "important");
          table.style.setProperty("min-width", `${pdfContentWidth}px`, "important");
          table.style.setProperty("max-width", `${pdfContentWidth}px`, "important");
          table.style.setProperty("table-layout", "fixed", "important");
          table.style.borderCollapse = "collapse";
          table.style.textAlign = "center";
          table.style.verticalAlign = "middle";
        });
        clonedRoot.querySelectorAll<HTMLElement>("tbody tr, tfoot tr").forEach((row) => {
          row.style.height = "auto";
          row.style.minHeight = "30px";
        });
        const resultsTable = clonedRoot.querySelector("table");
        resultsTable?.querySelectorAll<HTMLElement>("tbody tr, tfoot tr").forEach((row) => {
          Array.from(row.cells).slice(-4).forEach((cell, index) => {
            cell.style.backgroundColor = index === 3 ? "#fef08a" : "#fefce8";
          });
        });
        const rootBounds = clonedRoot.getBoundingClientRect();
        const canvasScale = 2;
        const firstBodyRow = clonedRoot.querySelector<HTMLElement>("tbody tr");
        if (firstBodyRow) pdfHeaderHeight = (firstBodyRow.getBoundingClientRect().top - rootBounds.top) * canvasScale;
        pdfRows = Array.from(clonedRoot.querySelectorAll<HTMLElement>("tbody tr")).map((row) => {
          const bounds = row.getBoundingClientRect();
          return { top: (bounds.top - rootBounds.top) * canvasScale, bottom: (bounds.bottom - rootBounds.top) * canvasScale };
        });
        const footerRow = clonedRoot.querySelector<HTMLElement>("tfoot tr");
        if (footerRow) {
          const bounds = footerRow.getBoundingClientRect();
          pdfFooter = { top: (bounds.top - rootBounds.top) * canvasScale, bottom: (bounds.bottom - rootBounds.top) * canvasScale };
        }
        clonedRoot.querySelectorAll<HTMLElement>("input").forEach((input) => {
          input.style.display = "none";
        });
        clonedRoot.querySelectorAll<HTMLElement>("[data-pdf-value]").forEach((value) => {
          value.style.display = "inline";
        });
      },
    });
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    const pageMargin = 20;
    const usableWidth = doc.internal.pageSize.getWidth() - pageMargin * 2;
    const usableHeight = doc.internal.pageSize.getHeight() - pageMargin * 2;
    const maxCanvasPageHeight = canvas.width * usableHeight / usableWidth;
    const cropCanvas = (top: number, height: number) => {
      const crop = document.createElement("canvas");
      crop.width = canvas.width;
      crop.height = Math.max(1, Math.round(height));
      crop.getContext("2d")?.drawImage(canvas, 0, Math.round(top), canvas.width, crop.height, 0, 0, crop.width, crop.height);
      return crop;
    };
    const pageCanvases: HTMLCanvasElement[] = [];
    if (pdfRows.length === 0 || pdfHeaderHeight <= 0) {
      pageCanvases.push(canvas);
    } else {
      const footerHeight = pdfFooter ? pdfFooter.bottom - pdfFooter.top : 0;
      const rowSpace = Math.max(1, maxCanvasPageHeight - pdfHeaderHeight - footerHeight);
      const rowGroups: Array<Array<{ top: number; bottom: number }>> = [];
      let currentRows: Array<{ top: number; bottom: number }> = [];
      let currentHeight = 0;
      pdfRows.forEach((row) => {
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
      rowGroups.forEach((group, index) => {
        const first = group[0];
        const last = group[group.length - 1];
        const headerCanvas = cropCanvas(0, pdfHeaderHeight);
        const bodyCanvas = cropCanvas(first.top, last.bottom - first.top);
        const isLastPage = index === rowGroups.length - 1;
        const pageCanvas = document.createElement("canvas");
        pageCanvas.width = canvas.width;
        pageCanvas.height = headerCanvas.height + bodyCanvas.height + (isLastPage && pdfFooter ? Math.round(footerHeight) : 0);
        const context = pageCanvas.getContext("2d");
        context?.drawImage(headerCanvas, 0, 0);
        context?.drawImage(bodyCanvas, 0, headerCanvas.height);
        if (isLastPage && pdfFooter) {
          const totalCanvas = cropCanvas(pdfFooter.top, footerHeight);
          context?.drawImage(totalCanvas, 0, headerCanvas.height + bodyCanvas.height);
        }
        pageCanvases.push(pageCanvas);
      });
    }
    pageCanvases.forEach((pageCanvas, index) => {
      if (index > 0) doc.addPage("a4", "landscape");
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
          placeholder={suffix ? "e.g. 50" : "e.g. 29200+600"}
          value={sameAmounts[field]}
          onChange={(event) => updateSameAmount(field, event.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:ring-sky-400/30"
        />
        {suffix && <span className="font-normal">{suffix}</span>}
      </span>
    </label>
  );

  const rateInput = (month: string, field: AmountField, label: string, suffix = "") => (
    <td className="border p-1">
      <label className="flex items-center gap-1">
        <span className="sr-only">{label}</span>
        <input
          aria-label={`${monthLabel(month)} ${label}`}
          type="text"
          inputMode="decimal"
          placeholder={suffix ? "e.g. 50" : "e.g. 29200+600"}
          value={monthlyAmounts[month]?.[field] ?? ""}
          onChange={(event) => updateAmount(month, field, event.target.value)}
          className="w-full min-w-16 rounded border border-slate-300 bg-white px-1 py-1 text-center text-xs font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:ring-sky-400/30 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:disabled:bg-slate-700 dark:disabled:text-slate-300"
        />
        {suffix && <span className="text-xs">{suffix}</span>}
      </label>
    </td>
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
          <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">These drawn and due values will be used for every month in the selected date range. DA and HRA are percentages of Basic Pay.</p>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <h3 className="mb-3 font-bold text-slate-800 dark:text-slate-100">Drawn</h3>
              <div className="grid gap-3 sm:grid-cols-3">{sharedInput("drawnBasic", "Basic Pay")}{sharedInput("drawnDaPercent", "DA", "%")}{sharedInput("drawnHraPercent", "HRA", "%")}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <h3 className="mb-3 font-bold text-slate-800 dark:text-slate-100">Due</h3>
              <div className="grid gap-3 sm:grid-cols-3">{sharedInput("dueBasic", "Basic Pay")}{sharedInput("dueDaPercent", "DA", "%")}{sharedInput("dueHraPercent", "HRA", "%")}</div>
            </div>
          </div>
        </section>
      ) : (
        <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <h2 className="mb-2 text-lg font-bold text-slate-900 dark:text-slate-100">Monthly pay inputs</h2>
          <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">Set drawn and due Basic Pay and DA/HRA rates separately for each month.{drawnCommission !== "none" || dueCommission !== "none" ? " Selected commissions prefill the corresponding DA rates for each month; you can edit those rates." : ""}</p>
          <table className="w-full min-w-[900px] table-fixed border-collapse text-center text-xs tabular-nums text-slate-800 dark:text-slate-100">
            <thead><tr className="bg-[#43b5d8] font-bold text-slate-950"><th rowSpan={2} className="border p-2">क्र.स.</th><th rowSpan={2} className="border p-2">माह</th><th rowSpan={2} className="border p-2">Payable days</th><th colSpan={3} className="border p-2">DRAWN INPUTS</th><th colSpan={3} className="border p-2">DUE INPUTS</th></tr><tr className="bg-[#43b5d8] font-bold text-slate-950"><th className="border p-2">Basic Pay</th><th className="border p-2">DA %</th><th className="border p-2">HRA %</th><th className="border p-2">Basic Pay</th><th className="border p-2">DA %</th><th className="border p-2">HRA %</th></tr></thead>
            <tbody>{rows.map((row, index) => <tr key={row.month}><td className="border p-1">{index + 1}</td><td className="border p-1">{monthLabel(row.month)}</td><td className="border p-1">{row.payableDays}/{row.daysInMonth}</td>{rateInput(row.month, "drawnBasic", "Drawn Basic Pay")}{rateInput(row.month, "drawnDaPercent", "Drawn DA rate", "%")}{rateInput(row.month, "drawnHraPercent", "Drawn HRA rate", "%")}{rateInput(row.month, "dueBasic", "Due Basic Pay")}{rateInput(row.month, "dueDaPercent", "Due DA rate", "%")}{rateInput(row.month, "dueHraPercent", "Due HRA rate", "%")}</tr>)}
            {rows.length === 0 && <tr><td colSpan={9} className="border p-6 text-slate-500 dark:text-slate-400">Choose a valid from and to date to enter the salary details.</td></tr>}</tbody>
          </table>
        </section>
      )}

      <section ref={sheetRef} data-salary-arrear-sheet className="overflow-x-auto rounded-xl bg-white p-0 shadow">
        <div className="min-w-[1500px] text-center text-black">
          <div className="flex min-h-[42px] items-center justify-center bg-fuchsia-500 px-2 py-1 text-xl font-bold">{officeDisplayName}</div>
          <div className="flex min-h-[40px] items-center justify-center bg-green-500 px-2 py-1 text-xl font-bold">SALARY ARREAR SHEET{from && to && months.length ? ` — ${displayDate(from)} TO ${displayDate(to)}` : ""}</div>
          {employeeDisplayName && <div className="border-b border-black px-2 py-2 text-left text-lg font-semibold">{employeeDisplayName}</div>}
          <table className="mx-auto w-full table-fixed border-collapse text-center align-middle text-xs tabular-nums [&_th]:align-middle [&_th]:text-center">
            <colgroup>
              <col style={{ width: "5.333333%" }} />
              <col style={{ width: "8.333333%" }} />
              <col style={{ width: "7.666667%" }} />
              {Array.from({ length: 12 }, (_, index) => <col key={index} style={{ width: "6.5555556%" }} />)}
            </colgroup>
            <thead>
              <tr className="bg-[#43b5d8] text-center font-bold text-slate-950"><th rowSpan={2} className="border p-2 text-center">क्र.स.</th><th rowSpan={2} className="border p-2 text-center">माह</th><th rowSpan={2} className="border p-2 text-center">Days</th><th colSpan={4} className="border p-2 text-center">DRAWN</th><th colSpan={4} className="border p-2 text-center">DUE</th><th colSpan={4} className="border p-2 text-center">DIFFERENCE (DUE − DRAWN)</th></tr>
              <tr className="bg-[#43b5d8] text-center font-bold"><th className="border p-2 text-center">Basic</th><th className="border p-2 text-center">DA</th><th className="border p-2 text-center">HRA</th><th className="border p-2 text-center">Total</th><th className="border p-2 text-center">Basic</th><th className="border p-2 text-center">DA</th><th className="border p-2 text-center">HRA</th><th className="border p-2 text-center">Total</th><th className="border p-2 text-center">Basic</th><th className="border p-2 text-center">DA</th><th className="border p-2 text-center">HRA</th><th className="border p-2 text-center">Total</th></tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.month}>
                  <td className="border p-1">{index + 1}</td><td className="border p-1">{monthLabel(row.month)}</td><td className="border p-1">{row.payableDays}/{row.daysInMonth}</td>
                  <td className="border p-1">{money(row.drawnBasicAmount)}</td><td className="border p-1">{money(row.drawnDa)}</td><td className="border p-1">{money(row.drawnHra)}</td>
                  <td className="border bg-slate-50 p-1 font-semibold">{money(row.drawnTotal)}</td>
                  <td className="border p-1">{money(row.dueBasicAmount)}</td><td className="border p-1">{money(row.dueDa)}</td><td className="border p-1">{money(row.dueHra)}</td>
                  <td className="border bg-slate-50 p-1 font-semibold">{money(row.dueTotal)}</td>
                  <td className="border bg-yellow-50 p-1">{money(row.dueBasicAmount - row.drawnBasicAmount)}</td><td className="border bg-yellow-50 p-1">{money(row.dueDa - row.drawnDa)}</td><td className="border bg-yellow-50 p-1">{money(row.dueHra - row.drawnHra)}</td><td className="border bg-yellow-100 p-1 font-bold">{money(row.arrear)}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={15} className="border p-6 text-slate-500">Choose a valid from and to date to create the salary arrear rows.</td></tr>}
            </tbody>
            <tfoot className="bg-blue-100 font-bold"><tr><td colSpan={2} className="border p-2">TOTAL</td><td className="border p-2">{rows.reduce((sum, row) => sum + row.payableDays, 0)}</td><td className="border p-2">{money(totals.drawnBasic)}</td><td className="border p-2">{money(totals.drawnDa)}</td><td className="border p-2">{money(totals.drawnHra)}</td><td className="border p-2">{money(totals.drawnTotal)}</td><td className="border p-2">{money(totals.dueBasic)}</td><td className="border p-2">{money(totals.dueDa)}</td><td className="border p-2">{money(totals.dueHra)}</td><td className="border p-2">{money(totals.dueTotal)}</td><td className="border p-2">{money(totals.dueBasic - totals.drawnBasic)}</td><td className="border p-2">{money(totals.dueDa - totals.drawnDa)}</td><td className="border p-2">{money(totals.dueHra - totals.drawnHra)}</td><td className="border p-2">{money(totals.arrear)}</td></tr></tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
