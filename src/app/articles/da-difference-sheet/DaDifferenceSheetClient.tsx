"use client";

import { useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx-js-style";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import type { DaRateOrder } from "@/lib/da-rates";

type Props = { sixthOrders: DaRateOrder[]; seventhOrders: DaRateOrder[] };
type Commission = "sixth" | "seventh";
type Row = {
  month: string;
  dueRate: number;
  drawnRate: number;
  dueDa: number;
  drawnDa: number;
  differenceDa: number;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const toNumber = (value: string) => Math.max(0, Number(value) || 0);
const money = (value: number) => Math.round(value).toLocaleString("en-IN");
const monthValue = (date: Date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
const monthLabel = (value: string) => {
  const [year, month] = value.split("-");
  return `${MONTHS[Number(month) - 1]}-${year.slice(-2)}`;
};

function monthRange(from: string, to: string): string[] {
  const start = new Date(`${from}-01T00:00:00Z`);
  const end = new Date(`${to}-01T00:00:00Z`);
  const result: string[] = [];
  for (const current = start; current <= end; current.setUTCMonth(current.getUTCMonth() + 1)) {
    result.push(monthValue(current));
  }
  return result;
}

function monthBefore(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return monthValue(date);
}

function dayBefore(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function displayDate(value: string): string {
  const [year, month, day] = value.split("-");
  return `${day}-${month}-${year}`;
}

function lastDayOfMonth(value: string): string {
  const [year, month] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month, 0));
  return date.toISOString().slice(0, 10);
}

function activeRate(orders: DaRateOrder[], month: string): number {
  const date = new Date(`${month}-01T00:00:00Z`).getTime();
  let rate = orders[0]?.rate ?? 0;
  for (const order of orders) {
    if (new Date(`${order.effectiveFrom}T00:00:00Z`).getTime() <= date) rate = order.rate;
    else break;
  }
  return rate;
}

export default function DaDifferenceSheetClient({ sixthOrders, seventhOrders }: Props) {
  const sheetRef = useRef<HTMLElement>(null);
  const [commission, setCommission] = useState<Commission>("seventh");
  const [salutation, setSalutation] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [designation, setDesignation] = useState("");
  const [officeName, setOfficeName] = useState("");
  const [basicPay, setBasicPay] = useState("");
  const [dueRateInput, setDueRateInput] = useState("");
  const [drawnRate, setDrawnRate] = useState("");
  const [ecpenRate, setEcpenRate] = useState("");
  const [gpfRate, setGpfRate] = useState("100");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selectedOrderKey, setSelectedOrderKey] = useState("");

  const orders = commission === "sixth" ? sixthOrders : seventhOrders;
  const employeeDisplayName = [salutation, employeeName, designation ? `(${designation})` : ""].filter(Boolean).join(" ");
  const officeDisplayName = officeName ? `कार्यालय ${officeName}` : "कार्यालय";
  const orderOptions = useMemo(() => orders
    .filter((order) => order.cashPayableOn)
    .slice()
    .sort((left, right) => right.orderDate.localeCompare(left.orderDate) || right.effectiveFrom.localeCompare(left.effectiveFrom))
    .map((order) => {
      const previousRate = orders[orders.indexOf(order) - 1]?.rate ?? null;
      return {
        key: `${order.effectiveFrom}|${order.orderDate}|${order.rate}`,
        label: `Order: ${displayDate(order.orderDate)} (${previousRate ?? "-"}=>${order.rate}) (${displayDate(order.effectiveFrom)} to ${displayDate(dayBefore(order.cashPayableOn))})`,
        order,
        previousRate,
      };
    }), [orders]);
  const activeOrderKey = orderOptions.some((option) => option.key === selectedOrderKey) ? selectedOrderKey : "";
  const handleOrderChange = (key: string) => {
    const option = orderOptions.find((item) => item.key === key);
    if (!option) return;
    setSelectedOrderKey(key);
    setFrom(option.order.effectiveFrom.slice(0, 7));
    setTo(monthBefore(option.order.cashPayableOn));
    setDueRateInput(String(option.order.rate));
    setDrawnRate(option.previousRate === null ? "" : String(option.previousRate));
  };
  const months = useMemo(() => {
    if (!from || !to) return [];
    return monthRange(from <= to ? from : to, from <= to ? to : from);
  }, [from, to]);
  const rows = useMemo<Row[]>(() => months.map((month) => {
    const dueRate = toNumber(dueRateInput) || activeRate(orders, month);
    const rowDrawnRate = toNumber(drawnRate);
    const dueDa = Math.round(toNumber(basicPay) * dueRate / 100);
    const drawnDa = Math.round(toNumber(basicPay) * rowDrawnRate / 100);
    return { month, dueRate, drawnRate: rowDrawnRate, dueDa, drawnDa, differenceDa: dueDa - drawnDa };
  }), [months, orders, basicPay, dueRateInput, drawnRate]);

  const totals = useMemo(() => rows.reduce((sum, row) => ({
    dueBasic: sum.dueBasic + toNumber(basicPay), dueDa: sum.dueDa + row.dueDa,
    dueTotal: sum.dueTotal + toNumber(basicPay) + row.dueDa, drawnBasic: sum.drawnBasic + toNumber(basicPay),
    drawnDa: sum.drawnDa + row.drawnDa, drawnTotal: sum.drawnTotal + toNumber(basicPay) + row.drawnDa,
    differenceBasic: sum.differenceBasic, differenceDa: sum.differenceDa + row.differenceDa,
  }), { dueBasic: 0, dueDa: 0, dueTotal: 0, drawnBasic: 0, drawnDa: 0, drawnTotal: 0, differenceBasic: 0, differenceDa: 0 }), [rows, basicPay]);
  const ecpen = Math.round(totals.differenceDa * toNumber(ecpenRate) / 100);
  const gpf = Math.round(totals.differenceDa * toNumber(gpfRate) / 100);
  const netAmount = totals.differenceDa - ecpen - gpf;

  const headers = ["क्र.स.", "माह", "Basic Pay", `D.A${dueRateInput ? ` @${dueRateInput}%` : ""}`, "TOTAL", "Basic Pay", `D.A${drawnRate ? ` @${drawnRate}%` : ""}`, "TOTAL", "Basic Pay", "D.A", "TOTAL", "E.CPEN.F", "GPF", "Net Amount"];
  const exportTitle = from && to ? `DA ARREAR ${displayDate(`${from}-01`)} TO ${displayDate(lastDayOfMonth(to))}` : "DA ARREAR";
  const exportRates = `${drawnRate || ""}                                      ${dueRateInput || ""}`;

  const downloadExcel = () => {
    const dataStartRow = 7;
    const excelRows = rows.map((row, index) => {
      const excelRow = dataStartRow + index;
      return [index + 1, monthLabel(row.month), toNumber(basicPay), `=C${excelRow}*${toNumber(dueRateInput)}%`, `=C${excelRow}+D${excelRow}`, toNumber(basicPay), `=F${excelRow}*${toNumber(drawnRate)}%`, `=F${excelRow}+G${excelRow}`, `=C${excelRow}-F${excelRow}`, `=D${excelRow}-G${excelRow}`, `=E${excelRow}-H${excelRow}`, `=J${excelRow}*${toNumber(ecpenRate)}%`, `=J${excelRow}*${toNumber(gpfRate)}%`, `=K${excelRow}-L${excelRow}-M${excelRow}`];
    });
    const totalRow = dataStartRow + excelRows.length;
    const excelTotals = ["TOTAL", "", ...Array.from({ length: 12 }, (_, index) => `=SUM(${String.fromCharCode(67 + index)}${dataStartRow}:${String.fromCharCode(67 + index)}${totalRow - 1})`)];
    const sheet = XLSX.utils.aoa_to_sheet([[officeDisplayName], [exportTitle], [exportRates], [employeeDisplayName], ["क्र.स.", "माह", "DUE", "", "", "DRAWN", "", "", "DIFFERENCE", "", "", "DEDUCTIONS", "", "Net Amount"], [...headers.slice(0, -1), ""], ...excelRows, excelTotals]);
    sheet["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 13 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 13 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 13 } },
      { s: { r: 3, c: 0 }, e: { r: 3, c: 13 } },
    ];
    sheet["!cols"] = [{ wch: 8 }, { wch: 11 }, ...Array.from({ length: 12 }, () => ({ wch: 12 }))];
    const cellBorder = { top: { style: "thin", color: { rgb: "000000" } }, bottom: { style: "thin", color: { rgb: "000000" } }, left: { style: "thin", color: { rgb: "000000" } }, right: { style: "thin", color: { rgb: "000000" } } };
    const styleRows = (start: number, end: number, fill: string) => {
      for (let row = start; row <= end; row += 1) {
        for (let column = 0; column < 14; column += 1) {
          const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
          if (cell) cell.s = { font: { bold: true, color: { rgb: "000000" } }, alignment: { horizontal: "center", vertical: "center", wrapText: true }, fill: { patternType: "solid", fgColor: { rgb: fill } }, border: cellBorder };
        }
      }
    };
    sheet["!rows"] = [{ hpt: 28 }, { hpt: 24 }, { hpt: 22 }, { hpt: 28 }];
    const setRowFont = (row: number, size: number, bold: boolean) => {
      for (let column = 0; column < 14; column += 1) {
        const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
        if (cell) cell.s.font = { ...cell.s.font, sz: size, bold, color: { rgb: "000000" } };
      }
    };
    styleRows(0, 0, "D35BCB");
    styleRows(1, 1, "D35BCB");
    styleRows(2, 2, "45D45C");
    styleRows(3, 3, "FFFFFF");
    styleRows(4, 5, "39B5D8");
    styleRows(6, 5 + excelRows.length, "FFFFFF");
    styleRows(6 + excelRows.length, 6 + excelRows.length, "D9EEF7");
    setRowFont(0, 18, true);
    setRowFont(1, 16, true);
    setRowFont(2, 13, true);
    setRowFont(3, 15, true);
    for (let row = 6; row < 6 + excelRows.length; row += 1) {
      const monthCell = sheet[XLSX.utils.encode_cell({ r: row, c: 1 })];
      if (monthCell) monthCell.s.fill = { patternType: "solid", fgColor: { rgb: "F24B4B" } };
      for (const column of [9, 10, 11]) {
        const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
        if (cell) cell.s.fill = { patternType: "solid", fgColor: { rgb: "FFF500" } };
      }
    }
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "DA Difference");
    XLSX.writeFile(workbook, `da-difference-${from}-${to}.xlsx`);
  };

  const downloadPdf = async () => {
    if (!sheetRef.current) return;
    const pdfFont = new FontFace("DVOT-Yogesh", "url('/fonts/DVOTYOGESH_N_SHIP.TTF') format('truetype')");
    await pdfFont.load();
    document.fonts.add(pdfFont);
    await document.fonts.ready;
    const canvas = await html2canvas(sheetRef.current, {
      backgroundColor: "#ffffff",
      scale: 2,
      useCORS: true,
      onclone: async (clonedDocument) => {
        const clonedRoot = clonedDocument.querySelector<HTMLElement>("[data-pdf-sheet]");
        const sourceRoot = sheetRef.current;
        if (!clonedRoot || !sourceRoot) return;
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
        clonedDocument.querySelectorAll("style, link[rel='stylesheet']").forEach((stylesheet) => stylesheet.remove());
        const fontStyle = clonedDocument.createElement("style");
        fontStyle.textContent = "@font-face { font-family: 'DVOT-Yogesh'; src: url('/fonts/DVOTYOGESH_N_SHIP.TTF') format('truetype'); font-weight: 400 800; font-style: normal; }";
        clonedDocument.head.appendChild(fontStyle);
        await clonedDocument.fonts.load("25px DVOT-Yogesh");
        [clonedRoot, ...Array.from(clonedRoot.querySelectorAll<HTMLElement>("*"))].forEach((element) => {
          element.style.fontFamily = "DVOT-Yogesh, sans-serif";
        });
        [clonedRoot, ...Array.from(clonedRoot.querySelectorAll<HTMLElement>("*"))].forEach((element) => {
          element.style.backgroundColor = "#ffffff";
          element.style.color = "#000000";
          element.style.borderColor = "#000000";
          element.style.boxShadow = "none";
          element.style.textShadow = "none";
          element.style.height = "auto";
          element.style.minHeight = "0";
          element.style.overflow = "visible";
        });
        const officeHeader = clonedRoot.querySelector<HTMLElement>("[data-pdf-office]");
        const headerWrapper = officeHeader?.parentElement;
        if (headerWrapper) {
          headerWrapper.style.display = "block";
          headerWrapper.style.margin = "0"; 
          headerWrapper.style.padding = "0";
          headerWrapper.style.lineHeight = "0";
          headerWrapper.style.fontSize = "0";
        }
        if (officeHeader) {
          officeHeader.style.backgroundColor = "#d05acb";
          officeHeader.style.fontSize = "25px";
          officeHeader.style.lineHeight = "1.25";
          officeHeader.style.fontWeight = "700";
          officeHeader.style.padding = "0 8px";
          officeHeader.style.minHeight = "52px";
          officeHeader.style.height = "52px";
          officeHeader.style.boxSizing = "border-box";
          officeHeader.style.padding = "0 8px";
          officeHeader.style.overflow = "visible";
          officeHeader.style.display = "flex";
          officeHeader.style.alignItems = "center";
          officeHeader.style.justifyContent = "center";
          officeHeader.style.margin = "0";
          const officeText = officeHeader.querySelector<HTMLElement>("[data-pdf-office-text]");
          if (officeText) {
            const officeLabel = officeText.textContent ?? "";
            officeHeader.textContent = officeLabel;
            const officeLabelElement = clonedDocument.createElement("span");
            officeLabelElement.textContent = officeLabel;
            officeLabelElement.style.transform = "translateY(-3px)";
            officeLabelElement.style.lineHeight = "1.1";
            officeLabelElement.style.backgroundColor = "transparent";
            officeHeader.textContent = "";
            officeHeader.appendChild(officeLabelElement);
            officeHeader.style.transform = "none";
          }
        }
        const periodHeader = clonedRoot.querySelector<HTMLElement>("[data-pdf-period]");
        if (periodHeader) {
          periodHeader.style.setProperty("background-color", "#ffffff", "important");
          periodHeader.style.setProperty("color", "#000000", "important");
          periodHeader.style.setProperty("color-scheme", "light", "important");
          periodHeader.style.display = "block";
          periodHeader.style.position = "relative"; 
          periodHeader.style.fontSize = "23px";
          periodHeader.style.lineHeight = "1.25";
          periodHeader.style.fontWeight = "600";
          periodHeader.style.minHeight = "50px";
          periodHeader.style.height = "50px";
          periodHeader.style.boxSizing = "border-box";
          periodHeader.style.padding = "0";
          periodHeader.style.overflow = "visible";
          periodHeader.style.marginTop = "3px";
          periodHeader.style.marginBottom = "0px";
          const periodBand = periodHeader.querySelector<HTMLElement>("span:nth-child(2)");
          if (periodBand) {
            periodBand.style.backgroundColor = "#3fd35a";
            periodBand.style.position = "absolute";
            periodBand.style.top = "0";
            periodBand.style.bottom = "0";
            periodBand.style.left = "10%";
            periodBand.style.right = "10%";
            periodBand.style.height = "auto";
            periodBand.style.display = "flex";
            periodBand.style.alignItems = "center";
            periodBand.style.justifyContent = "center";
            periodBand.style.boxSizing = "border-box";
            periodBand.style.padding = "0 8px";
            const periodText = periodBand.querySelector<HTMLElement>("[data-pdf-period-text]");
            if (periodText) {
              const periodLabel = periodText.textContent ?? "";
              periodBand.textContent = periodLabel;
              periodBand.style.transform = "translateY(-3px)";
            }
          }
          periodHeader.querySelectorAll<HTMLElement>("span:first-child, span:last-child").forEach((rate, index) => {
            rate.style.setProperty("background-color", "#ffffff", "important");
            rate.style.setProperty("color", "#000000", "important");
            rate.style.fontSize = "14px";
            rate.style.fontWeight = "400";
            rate.style.position = "absolute";
            rate.style.top = "50%";
            rate.style.transform = "translateY(-50%)";
            rate.style.width = "10%";
            rate.style.left = index === 0 ? "0" : "90%";
            rate.style.display = "flex";
            rate.style.alignItems = "center";
            rate.style.justifyContent = "center";
          });
        }
        const identityHeader = clonedRoot.querySelector<HTMLElement>("[data-pdf-identity]");
        if (identityHeader) {
          identityHeader.style.fontSize = "22px";
          identityHeader.style.lineHeight = "1.4";
          identityHeader.style.fontWeight = "700";
          identityHeader.style.minHeight = "48px";
        }
        clonedRoot.querySelectorAll<HTMLElement>("th, td").forEach((cell) => {
          cell.style.backgroundColor = "#ffffff";
          cell.style.color = "#000000";
          cell.style.border = "1px solid #000000";
          cell.style.fontWeight = "700";
          cell.style.setProperty("display", "table-cell", "important");
          cell.style.height = "auto"; 
          cell.style.maxHeight = "none";
          cell.style.fontSize = "13px";
          cell.style.lineHeight = "30px";
          cell.style.padding = "0 4px";
          cell.style.whiteSpace = "normal";
          cell.style.setProperty("text-align", "center", "important");
          cell.style.setProperty("vertical-align", "middle", "important");
          const cellContent = cell.innerHTML;
          const centeredContent = clonedDocument.createElement("div");
          centeredContent.innerHTML = cellContent;
          centeredContent.style.display = "flex";
          centeredContent.style.alignItems = "center";
          centeredContent.style.justifyContent = "center";
          centeredContent.style.width = "100%";
          centeredContent.style.height = "30px";
          centeredContent.style.minHeight = "30px";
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
        clonedRoot.querySelectorAll<HTMLElement>("tbody tr, tfoot tr").forEach((row) => {
          row.style.height = "34px";
        });
        clonedRoot.querySelectorAll<HTMLElement>("table").forEach((table) => {
          table.style.textAlign = "center";
          table.style.verticalAlign = "middle";
          table.style.border = "1px solid #000000";
          table.style.borderCollapse = "collapse";
          table.querySelectorAll<HTMLElement>("tr > :first-child").forEach((cell) => { cell.style.borderLeft = "1px solid #000000"; });
          table.querySelectorAll<HTMLElement>("tr > :last-child").forEach((cell) => { cell.style.borderRight = "1px solid #000000"; });
          table.querySelectorAll<HTMLElement>("thead > tr:first-child > th").forEach((cell) => { cell.style.borderTop = "1px solid #000000"; });
          table.querySelectorAll<HTMLElement>("tfoot > tr:last-child > td").forEach((cell) => { cell.style.borderBottom = "1px solid #000000"; });
        });
        const identityRow = clonedRoot.querySelector<HTMLElement>("[data-pdf-identity]");
        if (identityRow) {
          identityRow.style.minHeight = "48px";
          identityRow.style.height = "auto";
          identityRow.style.padding = "8px 4px";
          identityRow.style.fontSize = "22px";
          identityRow.style.lineHeight = "1.4";
          identityRow.style.display = "grid";
          identityRow.style.alignItems = "center";
          identityRow.style.borderLeft = "0";
          identityRow.style.borderRight = "0";
          identityRow.querySelectorAll<HTMLElement>("span").forEach((span) => { span.style.border = "0"; });
        }
        clonedRoot.querySelectorAll<HTMLElement>("thead > tr:first-child > th").forEach((header) => {
          header.style.setProperty("background-color", "#43b5d8", "important");
          header.style.color = "#000000";
          header.style.fontWeight = "800";
        });
        clonedRoot.querySelectorAll<HTMLElement>("thead > tr:nth-child(2) > th").forEach((header) => {
          header.style.setProperty("background-color", "#43b5d8", "important");
          header.style.color = "#000000";
          header.style.fontWeight = "800";
        });
        clonedRoot.querySelectorAll<HTMLElement>("thead > tr:first-child > th:nth-child(1), thead > tr:first-child > th:nth-child(2), thead > tr:first-child > th:last-child").forEach((header) => {
          header.style.display = "table-cell";
          header.style.visibility = "visible";
          header.style.setProperty("background-color", "#43b5d8", "important");
          header.style.color = "#000000";
          header.style.fontSize = "13px";
          header.style.lineHeight = "1.5";
          header.style.textAlign = "center";
          header.style.verticalAlign = "middle";
        });
        clonedRoot.querySelectorAll<HTMLElement>("[data-pdf-header]").forEach((header) => {
          header.style.setProperty("display", "table-cell", "important");
          header.style.setProperty("visibility", "visible", "important");
          header.style.setProperty("background-color", "#43b5d8", "important");
          header.style.setProperty("color", "#000000", "important");
          header.style.setProperty("text-align", "center", "important");
          header.style.setProperty("vertical-align", "middle", "important");
          header.style.setProperty("height", "56px", "important");
          const label = header.dataset.pdfLabel;
          if (label) {
            header.textContent = "";
            const labelElement = clonedDocument.createElement("span");
            labelElement.textContent = label;
            labelElement.style.position = "absolute";
            labelElement.style.inset = "0";
            labelElement.style.display = "flex";
            labelElement.style.alignItems = "center";
            labelElement.style.justifyContent = "center";
            labelElement.style.color = "#000000";
            labelElement.style.fontWeight = "800";
            labelElement.style.fontSize = "13px";
            labelElement.style.lineHeight = "1.5";
            header.style.position = "relative";
            header.appendChild(labelElement);
          }
        });
        clonedRoot.querySelectorAll<HTMLElement>("tbody td:nth-child(2)").forEach((cell) => {
          cell.style.backgroundColor = "#ff0000";
        });
        clonedRoot.querySelectorAll<HTMLElement>("tbody td:nth-child(10), tbody td:nth-child(11), tbody td:nth-child(12)").forEach((cell) => {
          cell.style.backgroundColor = "#ffff00";
        });
      },
    });
    const orientation = canvas.width > canvas.height ? "landscape" : "portrait";
    const doc = new jsPDF({ orientation, unit: "pt", format: "a4" });
    const imageData = canvas.toDataURL("image/png");
    const pageWidth = doc.internal.pageSize.getWidth() - 40;
    const pageHeight = doc.internal.pageSize.getHeight() - 40;
    const scale = Math.min(pageWidth / canvas.width, pageHeight / canvas.height);
    doc.addImage(imageData, "PNG", 20, 20, canvas.width * scale, canvas.height * scale);
    doc.save(`da-difference-${from}-${to}.pdf`);
  };

  return (
    <div className="not-prose mx-auto max-w-[1400px] space-y-4 p-2 sm:p-4">
      <section className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 via-white to-cyan-50 p-4 shadow-lg dark:border-blue-900 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-blue-700 dark:text-blue-300">DA arrears tool</p>
        <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">DA Difference Sheet</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Due DA follows the effective dates in the selected DA rate orders. Adjust the drawn rate for any month before downloading the statement.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[auto_1fr_1.5fr_1fr]">
          <label className="text-sm font-semibold">Salutation<select value={salutation} onChange={(e) => setSalutation(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"><option value="">Select</option><option value="श्री">श्री</option><option value="श्रीमती">श्रीमती</option><option value="सुश्री">सुश्री</option></select></label>
          <label className="text-sm font-semibold">Name<input value={employeeName} onChange={(e) => setEmployeeName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
          <label className="text-sm font-semibold">Designation<input value={designation} onChange={(e) => setDesignation(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
                    <label className="text-sm font-semibold">Office name<input value={officeName} onChange={(e) => setOfficeName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
          <label className="text-sm font-semibold">Pay commission<select value={commission} onChange={(e) => setCommission(e.target.value as Commission)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"><option value="seventh">Seventh Pay Commission</option><option value="sixth">Sixth Pay Commission</option></select></label>
          <label className="text-sm font-semibold">Basic pay<input type="number" min="0" value={basicPay} onChange={(e) => setBasicPay(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
          <label className="text-sm font-semibold">DA order / arrear period<select value={activeOrderKey} onChange={(e) => handleOrderChange(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"><option value="">Select an order</option>{orderOptions.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label>
          <label className="text-sm font-semibold">From month<input type="month" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
          <label className="text-sm font-semibold">To month<input type="month" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
          <label className="text-sm font-semibold">Default due DA (%)<input type="number" min="0" value={dueRateInput} onChange={(e) => setDueRateInput(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
          <label className="text-sm font-semibold">Default drawn DA (%)<input type="number" min="0" value={drawnRate} onChange={(e) => setDrawnRate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
          <label className="text-sm font-semibold">E.CPEN.F (%)<input type="number" min="0" value={ecpenRate} onChange={(e) => setEcpenRate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
          <label className="text-sm font-semibold">GPF (%)<input type="number" min="0" value={gpfRate} onChange={(e) => setGpfRate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={downloadExcel} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800">Download Excel</button><button type="button" onClick={downloadPdf} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800">Download PDF</button></div>
      </section>

      <section ref={sheetRef} data-pdf-sheet className="overflow-x-auto rounded-xl bg-white shadow">
        <div className="m-0 min-w-[900px] p-0 text-center font-bold leading-none text-black">
          <div data-pdf-office className="m-0 flex min-h-[42px] items-center justify-center overflow-visible bg-fuchsia-500 px-2 py-0 text-[28px] font-bold leading-tight"><span data-pdf-office-text>{officeDisplayName}</span></div>
          <div data-pdf-period className="m-0 grid min-h-[36px] grid-cols-[1fr_8fr_1fr] items-center overflow-visible bg-white px-0 py-0 text-[26px] font-semibold leading-tight text-black [color-scheme:light]"><span className="!bg-white text-sm font-normal !text-black" style={{ backgroundColor: "#ffffff", color: "#000000" }}>{drawnRate}</span><span className="flex self-stretch items-center justify-center bg-green-500 px-2 py-0"><span data-pdf-period-text>{exportTitle}</span></span><span className="!bg-white text-sm font-normal !text-black" style={{ backgroundColor: "#ffffff", color: "#000000" }}>{dueRateInput}</span></div>
          {employeeDisplayName && <div data-pdf-identity className="grid min-h-[42px] grid-cols-[1fr_9fr] items-center border-b border-black bg-white px-1 py-2 text-lg leading-7 text-black"><span></span><span className="px-2 text-left">{employeeDisplayName}</span></div>}
        </div>
        <table className="w-full min-w-[900px] table-fixed border-collapse text-center text-xs tabular-nums align-middle [&_tfoot>tr:last-child>td]:border-b-0 [&_tr>td:first-child]:border-l-0 [&_tr>td:last-child]:border-r-0 [&_tr>th:first-child]:border-l-0 [&_tr>th:last-child]:border-r-0">
          <thead className="text-center font-bold"><tr className="bg-[#43b5d8] text-black"><th rowSpan={2} data-pdf-header="serial" data-pdf-label="क्र.स." className="border bg-[#43b5d8] p-2 text-center align-middle" style={{ backgroundColor: "#43b5d8", color: "#000000", verticalAlign: "middle" }}>क्र.स.</th><th rowSpan={2} data-pdf-header="month" data-pdf-label="माह" className="border bg-[#43b5d8] p-2 text-center align-middle" style={{ backgroundColor: "#43b5d8", color: "#000000", verticalAlign: "middle" }}>माह</th><th colSpan={3} className="border bg-[#43b5d8] p-2">DUE</th><th colSpan={3} className="border bg-[#43b5d8] p-2">DRAWN</th><th colSpan={3} className="border bg-[#43b5d8] p-2">DIFFERENCE</th><th colSpan={2} className="border bg-[#43b5d8] p-2">DEDUCTIONS</th><th rowSpan={2} data-pdf-header="net" data-pdf-label="Net Amount" className="border bg-[#43b5d8] p-2 text-center align-middle" style={{ backgroundColor: "#43b5d8", color: "#000000", verticalAlign: "middle" }}>Net Amount</th></tr><tr className="bg-[#43b5d8] text-black">{headers.slice(2, -1).map((heading, index) => <th key={`${heading}-${index}`} className="border bg-[#43b5d8] p-2">{heading}</th>)}</tr></thead>
          <tbody>{rows.map((row, index) => { const rowEcpen = Math.round(row.differenceDa * toNumber(ecpenRate) / 100); const rowGpf = Math.round(row.differenceDa * toNumber(gpfRate) / 100); return <tr key={row.month} className="bg-white text-black"><td className="border p-2 text-center">{index + 1}</td><td className="border bg-red-500 p-2 text-center">{monthLabel(row.month)}</td><td className="border p-2">{money(toNumber(basicPay))}</td><td className="border p-2">{money(row.dueDa)}</td><td className="border p-2">{money(toNumber(basicPay) + row.dueDa)}</td><td className="border p-2">{money(toNumber(basicPay))}</td><td className="border p-2">{money(row.drawnDa)}</td><td className="border p-2">{money(toNumber(basicPay) + row.drawnDa)}</td><td className="border p-2">0</td><td className="border bg-yellow-300 p-2">{money(row.differenceDa)}</td><td className="border bg-yellow-300 p-2">{money(row.differenceDa)}</td><td className="border bg-yellow-300 p-2">{money(rowEcpen)}</td><td className="border p-2">{money(rowGpf)}</td><td className="border p-2">{money(row.differenceDa - rowEcpen - rowGpf)}</td></tr>; })}</tbody>
          <tfoot className="bg-blue-100 font-bold text-blue-950"><tr><td colSpan={2} className="border p-2 text-center">TOTAL</td><td className="border p-2">{money(totals.dueBasic)}</td><td className="border p-2">{money(totals.dueDa)}</td><td className="border p-2">{money(totals.dueTotal)}</td><td className="border p-2">{money(totals.drawnBasic)}</td><td className="border p-2">{money(totals.drawnDa)}</td><td className="border p-2">{money(totals.drawnTotal)}</td><td className="border p-2">0</td><td className="border p-2">{money(totals.differenceDa)}</td><td className="border p-2">{money(totals.differenceDa)}</td><td className="border p-2">{money(ecpen)}</td><td className="border p-2">{money(gpf)}</td><td className="border p-2">{money(netAmount)}</td></tr></tfoot>
        </table>
      </section>
    </div>
  );
}