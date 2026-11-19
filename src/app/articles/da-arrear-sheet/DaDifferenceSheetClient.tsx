"use client";

import { useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx-js-style";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import CalendarInput from "@/components/CalendarInput";
import type { DaRateOrder } from "@/lib/da-rates";

type Props = { sixthOrders: DaRateOrder[]; seventhOrders: DaRateOrder[] };
type Commission = "sixth" | "seventh";
type Employee = {
  id: number;
  salutation: string;
  name: string;
  designation: string;
  basicPay: string;
  ecpenRate: string;
  gpfRate: string;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const toNumber = (value: string) => Math.max(0, Number(value) || 0);
const money = (value: number) => Math.round(value).toLocaleString("en-IN");
const fileTimestamp = () => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(now.getDate())}${pad(now.getMonth() + 1)}${now.getFullYear()}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
};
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
  const [employees, setEmployees] = useState<Employee[]>([{ id: 1, salutation: "", name: "", designation: "", basicPay: "", ecpenRate: "", gpfRate: "100" }]);
  const [activeEmployeeId, setActiveEmployeeId] = useState(1);
  const [officeName, setOfficeName] = useState("");
  const [dueRateInput, setDueRateInput] = useState("");
  const [drawnRate, setDrawnRate] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selectedOrderKey, setSelectedOrderKey] = useState("");

  const orders = commission === "sixth" ? sixthOrders : seventhOrders;
  const updateEmployee = (employeeId: number, field: keyof Omit<Employee, "id">, value: string) => {
    setEmployees((current) => current.map((employee) => employee.id === employeeId ? { ...employee, [field]: value } : employee));
  };
  const addEmployee = () => {
    const id = Math.max(...employees.map((employee) => employee.id), 0) + 1;
    setEmployees((current) => [...current, { id, salutation: "", name: "", designation: "", basicPay: "", ecpenRate: "", gpfRate: "100" }]);
    setActiveEmployeeId(id);
  };
  const removeEmployee = (id: number) => {
    if (employees.length === 1) return;
    const remaining = employees.filter((employee) => employee.id !== id);
    setEmployees(remaining);
    if (id === activeEmployeeId) setActiveEmployeeId(remaining[0].id);
  };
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
  const employeeTableData = employees.map((employee) => {
    const employeeRows = months.map((month) => {
      const dueRate = toNumber(dueRateInput) || activeRate(orders, month);
      const rowDrawnRate = toNumber(drawnRate);
      const dueDa = Math.round(toNumber(employee.basicPay) * dueRate / 100);
      const drawnDa = Math.round(toNumber(employee.basicPay) * rowDrawnRate / 100);
      return { month, dueRate, drawnRate: rowDrawnRate, dueDa, drawnDa, differenceDa: Math.round(dueDa - drawnDa) };
    });
    const employeeTotals = employeeRows.reduce((sum, row) => ({
      dueBasic: sum.dueBasic + toNumber(employee.basicPay), dueDa: sum.dueDa + row.dueDa,
      dueTotal: sum.dueTotal + toNumber(employee.basicPay) + row.dueDa, drawnBasic: sum.drawnBasic + toNumber(employee.basicPay),
      drawnDa: sum.drawnDa + row.drawnDa, drawnTotal: sum.drawnTotal + toNumber(employee.basicPay) + row.drawnDa,
      differenceBasic: sum.differenceBasic, differenceDa: sum.differenceDa + row.differenceDa,
    }), { dueBasic: 0, dueDa: 0, dueTotal: 0, drawnBasic: 0, drawnDa: 0, drawnTotal: 0, differenceBasic: 0, differenceDa: 0 });
    return { employee, employeeRows, employeeTotals };
  });

  const headers = ["क्र.स.", "माह", "Basic Pay", `D.A${dueRateInput ? ` @${dueRateInput}%` : ""}`, "TOTAL", "Basic Pay", `D.A${drawnRate ? ` @${drawnRate}%` : ""}`, "TOTAL", "Basic Pay", "D.A", "TOTAL", "E.CPEN.F", "GPF", "Net Amount"];
  const exportTitle = from && to ? `DA ARREAR ${displayDate(`${from}-01`)} TO ${displayDate(lastDayOfMonth(to))}` : "DA ARREAR";

  const downloadExcel = () => {
    const workbook = XLSX.utils.book_new();
    const sheetRows: (string | number)[][] = [
      [officeDisplayName],
      [`${drawnRate ? `${drawnRate}%` : ""}`, exportTitle, ...Array(11).fill(""), `${dueRateInput ? `${dueRateInput}%` : ""}`],
    ];
    const employeeSections: Array<{ identityRow: number; groupHeaderRow: number; columnHeaderRow: number; firstDataRow: number; lastDataRow: number; totalRow: number }> = [];
    const formulaCache = new Map<string, number>();

    employeeTableData.forEach(({ employee, employeeRows }, employeeIndex) => {
      if (employeeIndex > 0) sheetRows.push([]);
      const employeeDisplayName = [employee.salutation, employee.name, employee.designation ? `(${employee.designation})` : ""].filter(Boolean).join(" ");
      const identityRow = sheetRows.length;
      sheetRows.push([employeeDisplayName, ...Array(13).fill("")]);
      const groupHeaderRow = sheetRows.length;
      sheetRows.push(["क्र.स.", "माह", "DUE", "", "", "DRAWN", "", "", "DIFFERENCE", "", "", "DEDUCTIONS", "", "Net Amount"]);
      const columnHeaderRow = sheetRows.length;
      sheetRows.push(["", "", ...headers.slice(2, -1), ""]);
      const firstDataRow = sheetRows.length;
      const totalValues = Array(12).fill(0) as number[];
      employeeRows.forEach((row, index) => {
        const excelRow = sheetRows.length + 1;
        const basicPay = toNumber(employee.basicPay);
        const dueDa = Math.round(basicPay * row.dueRate / 100);
        const drawnDa = Math.round(basicPay * row.drawnRate / 100);
        const differenceDa = Math.round(dueDa - drawnDa);
        const ecpen = Math.round(differenceDa * toNumber(employee.ecpenRate) / 100);
        const gpf = Math.round(differenceDa * toNumber(employee.gpfRate) / 100);
        const rowValues = [basicPay, dueDa, basicPay + dueDa, basicPay, drawnDa, basicPay + drawnDa, 0, differenceDa, differenceDa, ecpen, gpf, differenceDa - ecpen - gpf];
        rowValues.forEach((value, column) => { totalValues[column] += value; });
        for (const column of [3, 4, 6, 7, 8, 9, 10, 11, 12, 13]) {
          formulaCache.set(XLSX.utils.encode_cell({ r: excelRow - 1, c: column }), rowValues[column - 2]);
        }
        sheetRows.push([
          index + 1, monthLabel(row.month), toNumber(employee.basicPay), `=ROUND(C${excelRow}*${row.dueRate}/100,0)`, `=C${excelRow}+D${excelRow}`,
          toNumber(employee.basicPay), `=ROUND(F${excelRow}*${row.drawnRate}/100,0)`, `=F${excelRow}+G${excelRow}`,
          `=C${excelRow}-F${excelRow}`, `=ROUND(D${excelRow}-G${excelRow},0)`, `=E${excelRow}-H${excelRow}`,
          `=ROUND(J${excelRow}*${toNumber(employee.ecpenRate)}%,0)`, `=ROUND(J${excelRow}*${toNumber(employee.gpfRate)}%,0)`, `=K${excelRow}-L${excelRow}-M${excelRow}`,
        ]);
      });
      const lastDataRow = sheetRows.length - 1;
      const totalRow = sheetRows.length;
      sheetRows.push(["TOTAL", "", ...Array.from({ length: 12 }, (_, index) => {
        const column = String.fromCharCode(67 + index);
        return employeeRows.length ? `=SUM(${column}${firstDataRow + 1}:${column}${lastDataRow + 1})` : "=0";
      })]);
      totalValues.forEach((value, index) => {
        formulaCache.set(XLSX.utils.encode_cell({ r: totalRow, c: index + 2 }), value);
      });
      employeeSections.push({ identityRow, groupHeaderRow, columnHeaderRow, firstDataRow, lastDataRow, totalRow });
    });

    const sheet = XLSX.utils.aoa_to_sheet(sheetRows);
    for (const [address, value] of formulaCache) {
      const cell = sheet[address];
      if (cell && typeof cell.v === "string" && cell.v.startsWith("=")) {
        cell.f = cell.v.slice(1);
        cell.v = value;
        cell.t = "n";
      }
    }
    const workbookWithCalculation = workbook as unknown as { Workbook?: Record<string, unknown> };
    workbookWithCalculation.Workbook = {
      ...workbookWithCalculation.Workbook,
      CalcPr: { calcMode: "auto", fullCalcOnLoad: true, forceFullCalc: true },
    };
    sheet["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 13 } },
      { s: { r: 1, c: 1 }, e: { r: 1, c: 12 } },
      ...employeeSections.flatMap(({ identityRow, groupHeaderRow }) => [
        { s: { r: identityRow, c: 0 }, e: { r: identityRow, c: 13 } },
        { s: { r: groupHeaderRow, c: 0 }, e: { r: groupHeaderRow + 1, c: 0 } },
        { s: { r: groupHeaderRow, c: 1 }, e: { r: groupHeaderRow + 1, c: 1 } },
        { s: { r: groupHeaderRow, c: 2 }, e: { r: groupHeaderRow, c: 4 } },
        { s: { r: groupHeaderRow, c: 5 }, e: { r: groupHeaderRow, c: 7 } },
        { s: { r: groupHeaderRow, c: 8 }, e: { r: groupHeaderRow, c: 10 } },
        { s: { r: groupHeaderRow, c: 11 }, e: { r: groupHeaderRow, c: 12 } },
        { s: { r: groupHeaderRow, c: 13 }, e: { r: groupHeaderRow + 1, c: 13 } },
      ]),
    ];
    sheet["!cols"] = [{ wch: 8 }, { wch: 11 }, ...Array.from({ length: 12 }, () => ({ wch: 12 }))];
    sheet["!views"] = [{ showGridLines: false }];
    const employeeTables = Array.from(sheetRef.current?.querySelectorAll<HTMLElement>("[data-pdf-employee-table]") ?? []);
    const firstEmployeeTable = employeeTables[0]?.getBoundingClientRect();
    const lastEmployeeTable = employeeTables[employeeTables.length - 1]?.getBoundingClientRect();
    const employeeTablesHeight = firstEmployeeTable && lastEmployeeTable ? lastEmployeeTable.bottom - firstEmployeeTable.top : 0;
    const employeeTablesWidth = employeeTables[0]?.querySelector<HTMLElement>("table")?.getBoundingClientRect().width ?? firstEmployeeTable?.width ?? 0;
    const excelOrientation = employeeTablesHeight > employeeTablesWidth ? "portrait" : "landscape";
    sheet["!pageSetup"] = { orientation: excelOrientation, paperSize: 9, fitToWidth: 1, fitToHeight: 0 };
    const cellBorder = { top: { style: "thin", color: { rgb: "000000" } }, bottom: { style: "thin", color: { rgb: "000000" } }, left: { style: "thin", color: { rgb: "000000" } }, right: { style: "thin", color: { rgb: "000000" } } };
    const styleRows = (start: number, end: number, fill: string, bold = true) => {
      for (let row = start; row <= end; row += 1) {
        for (let column = 0; column < 14; column += 1) {
          const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
          if (cell) cell.s = { font: { bold, color: { rgb: "000000" } }, alignment: { horizontal: "center", vertical: "center", wrapText: true }, fill: { patternType: "solid", fgColor: { rgb: fill } }, border: cellBorder };
        }
      }
    };
    styleRows(0, 0, "D35BCB");
    styleRows(1, 1, "FFFFFF");
    const periodCell = sheet[XLSX.utils.encode_cell({ r: 1, c: 1 })];
    if (periodCell) periodCell.s.fill = { patternType: "solid", fgColor: { rgb: "45D45C" } };
    for (let row = 0; row <= 1; row += 1) {
      for (let column = 0; column < 14; column += 1) {
        const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
        if (cell) cell.s.border = {};
      }
    }
    for (const section of employeeSections) {
      styleRows(section.identityRow, section.identityRow, "FFFFFF");
      styleRows(section.groupHeaderRow, section.columnHeaderRow, "39B5D8");
      styleRows(section.firstDataRow, section.lastDataRow, "FFFFFF", false);
      styleRows(section.totalRow, section.totalRow, "D9EEF7");
      for (let column = 0; column < 14; column += 1) {
        const cell = sheet[XLSX.utils.encode_cell({ r: section.identityRow, c: column })];
        if (cell) cell.s = { font: { bold: true, sz: 15, color: { rgb: "000000" } }, alignment: { horizontal: "center", vertical: "center", wrapText: true }, fill: { patternType: "solid", fgColor: { rgb: "FFFFFF" } }, border: { bottom: cellBorder.bottom } };
      }
      for (let row = section.firstDataRow; row <= section.lastDataRow; row += 1) {
        const monthCell = sheet[XLSX.utils.encode_cell({ r: row, c: 1 })];
        if (monthCell) monthCell.s.fill = { patternType: "solid", fgColor: { rgb: "F24B4B" } };
        for (const column of [8, 9, 10]) {
          const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
          if (cell) cell.s.fill = { patternType: "solid", fgColor: { rgb: "FFF500" } };
        }
      }
    }
    for (const [row, size] of [[0, 18], [1, 13]] as const) {
      for (let column = 0; column < 14; column += 1) {
        const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
        if (cell) cell.s.font = { ...cell.s.font, sz: size, bold: true, color: { rgb: "000000" } };
      }
    }
    XLSX.utils.book_append_sheet(workbook, sheet, "DA Difference");
    XLSX.writeFile(workbook, `da-arrear-sheet-${fileTimestamp()}.xlsx`);
  };

  const downloadPdf = async () => {
    if (!sheetRef.current) return;
    const pdfFont = new FontFace("DVOT-Yogesh", "url('/fonts/DVOTYOGESH_N_SHIP.TTF') format('truetype')");
    await pdfFont.load();
    document.fonts.add(pdfFont);
    await document.fonts.ready;
    const pdfScale = 2;
    const pdfWidth = 1400;
    const pdfContentWidth = 1352;
    let pdfEmployeeBounds: Array<{ top: number; bottom: number }> = [];
    let pdfHeaderHeight = 0;
    const canvas = await html2canvas(sheetRef.current, {
      backgroundColor: "#ffffff",
      scale: pdfScale,
      width: pdfWidth,
      windowWidth: pdfWidth,
      scrollX: 0,
      scrollY: 0,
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
        clonedRoot.style.width = `${pdfWidth}px`;
        clonedRoot.style.minWidth = `${pdfWidth}px`;
        clonedRoot.style.maxWidth = `${pdfWidth}px`;
        clonedRoot.style.boxSizing = "border-box";
        clonedRoot.style.margin = "0";
        clonedRoot.style.paddingLeft = `${(pdfWidth - pdfContentWidth) / 2}px`;
        clonedRoot.style.paddingRight = `${(pdfWidth - pdfContentWidth) / 2}px`;
        [clonedRoot, ...Array.from(clonedRoot.querySelectorAll<HTMLElement>("*"))].forEach((element) => {
          element.scrollLeft = 0;
          element.style.overflowX = "visible";
        });
        const pdfWidthElements = [
          ...(Array.from(clonedRoot.children) as HTMLElement[]),
          ...Array.from(clonedRoot.querySelectorAll<HTMLElement>("[data-pdf-employee-table], [data-pdf-office], [data-pdf-period], table")),
        ];
        pdfWidthElements.forEach((element) => {
          element.scrollLeft = 0;
          element.style.setProperty("overflow", "visible", "important");
          element.style.setProperty("width", `${pdfContentWidth}px`, "important");
          element.style.setProperty("min-width", `${pdfContentWidth}px`, "important");
          element.style.setProperty("max-width", `${pdfContentWidth}px`, "important");
          element.style.boxSizing = "border-box";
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
            periodBand.style.left = "50%";
            periodBand.style.right = "auto";
            periodBand.style.width = "80%";
            periodBand.style.height = "auto";
            periodBand.style.display = "flex";
            periodBand.style.alignItems = "center";
            periodBand.style.justifyContent = "center";
            periodBand.style.textAlign = "center";
            periodBand.style.transform = "translateX(-50%)";
            periodBand.style.boxSizing = "border-box";
            periodBand.style.padding = "0 8px";
            const periodText = periodBand.querySelector<HTMLElement>("[data-pdf-period-text]");
            if (periodText) {
              const periodLabel = periodText.textContent ?? "";
              periodBand.textContent = periodLabel;
              periodBand.style.transform = "translate(-50%, -3px)";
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
          cell.style.lineHeight = "normal";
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
          centeredContent.style.height = "auto";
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
          row.style.height = "auto";
          row.style.minHeight = "34px";
        });
        clonedRoot.querySelectorAll<HTMLElement>("table").forEach((table) => {
          table.style.setProperty("width", `${pdfContentWidth}px`, "important");
          table.style.setProperty("min-width", `${pdfContentWidth}px`, "important");
          table.style.setProperty("max-width", `${pdfContentWidth}px`, "important");
          table.style.setProperty("table-layout", "fixed", "important");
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
        clonedRoot.querySelectorAll<HTMLElement>("thead > tr:nth-child(2) > th").forEach((header) => {
          header.style.fontSize = "11px";
          header.style.whiteSpace = "nowrap";
          header.style.lineHeight = "normal";
          header.style.height = "auto";
          header.style.minHeight = "30px";
          header.style.padding = "0 2px";
          header.style.overflow = "visible";
          const headerContent = header.querySelector<HTMLElement>("div");
          if (headerContent) {
            headerContent.style.fontSize = "11px";
            headerContent.style.whiteSpace = "nowrap";
            headerContent.style.overflow = "visible";
          }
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
        clonedRoot.querySelectorAll<HTMLElement>("tbody td:nth-child(9), tbody td:nth-child(10), tbody td:nth-child(11)").forEach((cell) => {
          cell.style.backgroundColor = "#ffff00";
        });
        const rootRect = clonedRoot.getBoundingClientRect();
        const canvasScale = pdfScale;
        const measuredPeriodHeader = clonedRoot.querySelector<HTMLElement>("[data-pdf-period]");
        if (measuredPeriodHeader) pdfHeaderHeight = (measuredPeriodHeader.getBoundingClientRect().bottom - rootRect.top) * canvasScale;
        pdfEmployeeBounds = Array.from(clonedRoot.querySelectorAll<HTMLElement>("[data-pdf-employee-table]")).map((block) => {
          const rect = block.getBoundingClientRect();
          return { top: (rect.top - rootRect.top) * canvasScale, bottom: (rect.bottom - rootRect.top) * canvasScale };
        });
      },
    });
    const cropCanvas = (top: number, height: number) => {
      const crop = document.createElement("canvas");
      crop.width = canvas.width;
      crop.height = Math.max(1, Math.round(height));
      const context = crop.getContext("2d");
      context?.drawImage(canvas, 0, Math.round(top), canvas.width, crop.height, 0, 0, crop.width, crop.height);
      return crop;
    };
    const signatureSpace = 72;
    const portraitUsableWidth = 595.28 - 40;
    const portraitContentHeight = 841.89 - 40 - signatureSpace;
    const landscapeUsableWidth = 841.89 - 40;
    const landscapeContentHeight = 595.28 - 40 - signatureSpace;
    const allEmployeesHeight = pdfEmployeeBounds.length > 0
      ? pdfEmployeeBounds[pdfEmployeeBounds.length - 1].bottom
      : canvas.height;
    const landscapeMaxCanvasPageHeight = canvas.width * landscapeContentHeight / landscapeUsableWidth;
    const portraitMaxCanvasPageHeight = canvas.width * portraitContentHeight / portraitUsableWidth;
    const firstOrientation = allEmployeesHeight <= landscapeMaxCanvasPageHeight ? "landscape" : "portrait";
    const maxCanvasPageHeight = firstOrientation === "landscape" ? landscapeMaxCanvasPageHeight : portraitMaxCanvasPageHeight;
    const pageRanges: Array<{ top: number; height: number; repeatHeader: boolean }> = [];
    if (pdfEmployeeBounds.length === 0) {
      pageRanges.push({ top: 0, height: canvas.height, repeatHeader: false });
    } else {
      let pageTop = 0;
      let pageBottom = pdfEmployeeBounds[0].bottom;
      for (const block of pdfEmployeeBounds.slice(1)) {
        const repeatHeader = pageTop > 0;
        const candidateHeight = (repeatHeader ? pdfHeaderHeight : 0) + block.bottom - pageTop;
        if (candidateHeight > maxCanvasPageHeight) {
          pageRanges.push({ top: pageTop, height: pageBottom - pageTop, repeatHeader: pageTop > 0 });
          pageTop = block.top;
        }
        pageBottom = block.bottom;
      }
      pageRanges.push({ top: pageTop, height: pageBottom - pageTop, repeatHeader: pageTop > 0 });
    }
    const pageCanvases = pageRanges.map(({ top, height, repeatHeader }) => {
      const employeeCanvas = cropCanvas(top, height);
      if (!repeatHeader || pdfHeaderHeight <= 0) return employeeCanvas;
      const pageCanvas = document.createElement("canvas");
      pageCanvas.width = canvas.width;
      pageCanvas.height = Math.round(pdfHeaderHeight) + employeeCanvas.height;
      const context = pageCanvas.getContext("2d");
      context?.drawImage(canvas, 0, 0, canvas.width, Math.round(pdfHeaderHeight), 0, 0, canvas.width, Math.round(pdfHeaderHeight));
      context?.drawImage(employeeCanvas, 0, Math.round(pdfHeaderHeight));
      return pageCanvas;
    });
    const doc = new jsPDF({ orientation: firstOrientation, unit: "pt", format: "a4" });
    pageCanvases.forEach((pageCanvas, index) => {
      if (index > 0) doc.addPage("a4", firstOrientation);
      const imageData = pageCanvas.toDataURL("image/png");
      const usableWidth = doc.internal.pageSize.getWidth() - 40;
      const usableHeight = doc.internal.pageSize.getHeight() - 40 - signatureSpace;
      const scale = Math.min(usableWidth / pageCanvas.width, usableHeight / pageCanvas.height);
      doc.addImage(imageData, "PNG", 20, 20, pageCanvas.width * scale, pageCanvas.height * scale);
    });
    doc.save(`da-arrear-sheet-${fileTimestamp()}.pdf`);
  };

  return (
    <div className="not-prose mx-auto max-w-[1400px] space-y-4 p-2 sm:p-4">
      <section className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 via-white to-cyan-50 p-4 shadow-lg dark:border-blue-900 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-blue-700 dark:text-blue-300">DA arrears tool</p>
        <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">DA Arrear Difference Sheet</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Due DA follows the effective dates in the selected DA rate orders. Adjust the drawn rate for any month before downloading the statement.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[auto_1fr_1.5fr_1fr]">
          <label className="text-sm font-semibold">Office name<input value={officeName} onChange={(e) => setOfficeName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
          <label className="text-sm font-semibold">Pay commission<select value={commission} onChange={(e) => setCommission(e.target.value as Commission)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"><option value="seventh">Seventh Pay Commission</option><option value="sixth">Sixth Pay Commission</option></select></label>
          <label className="text-sm font-semibold">DA order / arrear period<select value={activeOrderKey} onChange={(e) => handleOrderChange(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"><option value="">Select an order</option>{orderOptions.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label>
          <div><CalendarInput id="da-arrear-from-month" label="From month" type="month" value={from} onChange={setFrom} /></div>
          <div><CalendarInput id="da-arrear-to-month" label="To month" type="month" value={to} onChange={setTo} /></div>
          <label className="text-sm font-semibold">Default due DA (%)<input type="number" min="0" value={dueRateInput} onChange={(e) => setDueRateInput(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
          <label className="text-sm font-semibold">Default drawn DA (%)<input type="number" min="0" value={drawnRate} onChange={(e) => setDrawnRate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label>
        </div>
        <div className="mt-4 space-y-3">
          {employees.map((employee, index) => (
            <div key={employee.id} className={`rounded-xl border p-3 ${employee.id === activeEmployeeId ? "border-blue-500 bg-blue-50 dark:border-blue-400 dark:bg-slate-800" : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900"}`}>
              <div className="mb-2 flex items-center justify-between"><button type="button" onClick={() => setActiveEmployeeId(employee.id)} className="font-bold text-slate-900 dark:text-slate-100">Employee {index + 1}</button>{employees.length > 1 && <button type="button" onClick={() => removeEmployee(employee.id)} className="text-sm font-semibold text-red-700 dark:text-red-300">Remove</button>}</div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(6rem,0.55fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(6rem,0.65fr)_minmax(5.5rem,0.55fr)_minmax(5.5rem,0.55fr)]"><label className="text-sm font-semibold">Salutation<select value={employee.salutation} onChange={(e) => updateEmployee(employee.id, "salutation", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"><option value="">Select</option><option value="श्री">श्री</option><option value="श्रीमती">श्रीमती</option><option value="सुश्री">सुश्री</option></select></label><label className="text-sm font-semibold">Name<input value={employee.name} onChange={(e) => updateEmployee(employee.id, "name", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label><label className="text-sm font-semibold">Designation<input value={employee.designation} onChange={(e) => updateEmployee(employee.id, "designation", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label><label className="text-sm font-semibold">Basic pay<input type="number" min="0" value={employee.basicPay} onChange={(e) => updateEmployee(employee.id, "basicPay", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label><label className="text-sm font-semibold">E.CPEN.F (%)<input type="number" min="0" value={employee.ecpenRate} onChange={(e) => updateEmployee(employee.id, "ecpenRate", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label><label className="text-sm font-semibold">GPF (%)<input type="number" min="0" value={employee.gpfRate} onChange={(e) => updateEmployee(employee.id, "gpfRate", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></label></div>
            </div>
          ))}
          <button type="button" onClick={addEmployee} className="rounded-lg border border-blue-600 px-3 py-2 text-sm font-bold text-blue-700 dark:border-blue-400 dark:text-blue-300">+ Add employee</button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={downloadExcel} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800">Download Excel</button><button type="button" onClick={downloadPdf} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800">Download PDF</button></div>
      </section>

      <section ref={sheetRef} data-pdf-sheet className="overflow-x-auto rounded-xl bg-white shadow">
        <div className="m-0 min-w-[900px] p-0 text-center font-bold leading-none text-black">
          <div data-pdf-office className="m-0 flex min-h-[42px] items-center justify-center overflow-visible bg-fuchsia-500 px-2 py-0 text-[28px] font-bold leading-tight"><span data-pdf-office-text>{officeDisplayName}</span></div>
          <div data-pdf-period className="m-0 grid min-h-[36px] grid-cols-[1fr_8fr_1fr] items-center overflow-visible bg-white px-0 py-0 text-[26px] font-semibold leading-tight text-black [color-scheme:light]"><span className="!bg-white text-sm font-normal !text-black" style={{ backgroundColor: "#ffffff", color: "#000000" }}>{drawnRate}</span><span className="flex self-stretch items-center justify-center bg-green-500 px-2 py-0"><span data-pdf-period-text>{exportTitle}</span></span><span className="!bg-white text-sm font-normal !text-black" style={{ backgroundColor: "#ffffff", color: "#000000" }}>{dueRateInput}</span></div>
        </div>
        {employeeTableData.map(({ employee, employeeRows, employeeTotals }, index) => <div key={employee.id} data-pdf-employee-table className="min-w-[900px]">
        <div data-pdf-identity className="grid min-h-[42px] grid-cols-[1fr_9fr] items-center border-b border-black bg-white px-1 py-2 text-lg leading-7 text-black"><span></span><span className="px-2 text-left">{[employee.salutation, employee.name, employee.designation ? `(${employee.designation})` : ""].filter(Boolean).join(" ")}</span></div>
        <table className="w-full min-w-[900px] table-fixed border-collapse text-center text-xs tabular-nums align-middle [&_tfoot>tr:last-child>td]:border-b-0 [&_tr>td:first-child]:border-l-0 [&_tr>td:last-child]:border-r-0 [&_tr>th:first-child]:border-l-0 [&_tr>th:last-child]:border-r-0">
          <thead className="text-center font-bold"><tr className="bg-[#43b5d8] text-black"><th rowSpan={2} data-pdf-header="serial" data-pdf-label="क्र.स." className="border bg-[#43b5d8] p-2 text-center align-middle" style={{ backgroundColor: "#43b5d8", color: "#000000", verticalAlign: "middle" }}>क्र.स.</th><th rowSpan={2} data-pdf-header="month" data-pdf-label="माह" className="border bg-[#43b5d8] p-2 text-center align-middle" style={{ backgroundColor: "#43b5d8", color: "#000000", verticalAlign: "middle" }}>माह</th><th colSpan={3} className="border bg-[#43b5d8] p-2">DUE</th><th colSpan={3} className="border bg-[#43b5d8] p-2">DRAWN</th><th colSpan={3} className="border bg-[#43b5d8] p-2">DIFFERENCE</th><th colSpan={2} className="border bg-[#43b5d8] p-2">DEDUCTIONS</th><th rowSpan={2} data-pdf-header="net" data-pdf-label="Net Amount" className="border bg-[#43b5d8] p-2 text-center align-middle" style={{ backgroundColor: "#43b5d8", color: "#000000", verticalAlign: "middle" }}>Net Amount</th></tr><tr className="bg-[#43b5d8] text-black">{headers.slice(2, -1).map((heading, index) => <th key={`${heading}-${index}`} className="border bg-[#43b5d8] p-2">{heading}</th>)}</tr></thead>
          <tbody>{employeeRows.map((row, index) => { const rowEcpen = Math.round(row.differenceDa * toNumber(employee.ecpenRate) / 100); const rowGpf = Math.round(row.differenceDa * toNumber(employee.gpfRate) / 100); return <tr key={row.month} className="bg-white text-black"><td className="border p-2 text-center">{index + 1}</td><td className="border bg-red-500 p-2 text-center">{monthLabel(row.month)}</td><td className="border p-2">{money(toNumber(employee.basicPay))}</td><td className="border p-2">{money(row.dueDa)}</td><td className="border p-2">{money(toNumber(employee.basicPay) + row.dueDa)}</td><td className="border p-2">{money(toNumber(employee.basicPay))}</td><td className="border p-2">{money(row.drawnDa)}</td><td className="border p-2">{money(toNumber(employee.basicPay) + row.drawnDa)}</td><td className="border bg-yellow-300 p-2">0</td><td className="border bg-yellow-300 p-2">{money(row.differenceDa)}</td><td className="border bg-yellow-300 p-2">{money(row.differenceDa)}</td><td className="border p-2">{money(rowEcpen)}</td><td className="border p-2">{money(rowGpf)}</td><td className="border p-2">{money(row.differenceDa - rowEcpen - rowGpf)}</td></tr>; })}</tbody>
          <tfoot className="bg-blue-100 font-bold text-blue-950"><tr><td colSpan={2} className="border p-2 text-center">TOTAL</td><td className="border p-2">{money(employeeTotals.dueBasic)}</td><td className="border p-2">{money(employeeTotals.dueDa)}</td><td className="border p-2">{money(employeeTotals.dueTotal)}</td><td className="border p-2">{money(employeeTotals.drawnBasic)}</td><td className="border p-2">{money(employeeTotals.drawnDa)}</td><td className="border p-2">{money(employeeTotals.drawnTotal)}</td><td className="border p-2">0</td><td className="border p-2">{money(employeeTotals.differenceDa)}</td><td className="border p-2">{money(employeeTotals.differenceDa)}</td><td className="border p-2">{money(Math.round(employeeTotals.differenceDa * toNumber(employee.ecpenRate) / 100))}</td><td className="border p-2">{money(Math.round(employeeTotals.differenceDa * toNumber(employee.gpfRate) / 100))}</td><td className="border p-2">{money(employeeTotals.differenceDa - Math.round(employeeTotals.differenceDa * (toNumber(employee.ecpenRate) + toNumber(employee.gpfRate)) / 100))}</td></tr></tfoot>
        </table>
        {index < employeeTableData.length - 1 && <div aria-hidden="true" className="h-8 bg-white" />}
        </div>)}
      </section>
    </div>
  );
}
