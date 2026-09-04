import "server-only";

import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";

export type DaRateOrder = {
  orderDate: string;
  effectiveFrom: string;
  effectiveTo: string;
  rate: number;
  increase: number | null;
  gpfUpTo: string;
  cashPayableOn: string;
  sourcePdf: string;
  sourceHref: string;
  summary: string;
  year: number;
};

const WORKBOOK_DIR = path.join(process.cwd(), "public/files/data");

function parseIsoDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function excelSerialToDate(serial: number): Date {
  // Excel serial date: serial 1 = 1900-01-01, but with the Lotus 1-2-3 leap-year bug
  // (serial 60 = 1900-02-29, which doesn't exist). For serials >= 61, subtract 1 day.
  const epoch = new Date(Date.UTC(1899, 11, 30));
  return new Date(epoch.getTime() + serial * 86_400_000);
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function subtractOneDay(isoDate: string): string {
  const date = parseIsoDate(isoDate);
  if (!date) return "";
  date.setUTCDate(date.getUTCDate() - 1);
  return toIsoDate(date);
}

function parseExcelDateValue(value: string | number): string {
  // If it's already an ISO date string, return as-is
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  // If it's an Excel serial number (number or numeric string), convert it
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isNaN(num) && num > 1 && Number.isInteger(num)) {
    return toIsoDate(excelSerialToDate(num));
  }
  // Fallback: treat as a display label
  return String(value);
}

function formatSummary(orderDate: string, effectiveFrom: string, rate: number, previousRate: number | null, gpfUpTo: string, cashPayableOn: string): string {
  let lead = `DA ${rate}%`;
  if (previousRate === null) {
    lead = `${lead} introduced`;
  } else if (rate > previousRate) {
    lead = `${lead} increased from ${previousRate}%`;
  } else if (rate < previousRate) {
    lead = `${lead} revised down from ${previousRate}%`;
  } else {
    lead = `${lead} continued at the same rate`;
  }

  const parts = [
    lead,
    `order date ${orderDate}`,
    `effective from ${effectiveFrom}`,
  ];

  if (gpfUpTo) {
    parts.push(`GPF up to ${gpfUpTo}`);
  }

  if (cashPayableOn) {
    parts.push(`cash payable on ${cashPayableOn}`);
  }

  return parts.join("; ");
}

export function getDaRateOrders(workbookFile = "da-rates/da-rates-seventh.xlsx", sourceFolder = "seventh"): DaRateOrder[] {
  const workbookPath = path.join(WORKBOOK_DIR, workbookFile);
  if (!fs.existsSync(workbookPath)) {
    return [];
  }

  const workbook = XLSX.read(fs.readFileSync(workbookPath), { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  // Read with raw: true to get numeric values unsderneath date-formatted cells
  const rows = XLSX.utils.sheet_to_json<Record<string, string | number>>(sheet, { defval: "", raw: true });

  const orders = rows
    .map((row) => {
      const sourcePdf = String(row["Source PDF"] || "").trim();
      const orderDate = String(row["Order Date"] || "").trim();
      const effectiveFrom = String(row["Effective From"] || "").trim();
      const gpfUpTo = parseExcelDateValue(row["GPF UpTo"] ?? "");
      const cashPayableOn = parseExcelDateValue(row["Cash Payable On"] ?? "");
      const rate = Number(String(row["DA Rate (%)"] || "").replace(/%/g, ""));

      if (!sourcePdf || !orderDate || !effectiveFrom || Number.isNaN(rate)) {
        return null;
      }

      return {
        orderDate,
        effectiveFrom,
        rate,
        gpfUpTo,
        cashPayableOn,
        sourcePdf,
        sourceHref: `/files/data/da-rates/${sourceFolder ? `${encodeURIComponent(sourceFolder)}/` : ""}${encodeURIComponent(sourcePdf)}`,
        effectiveSort: parseIsoDate(effectiveFrom)?.getTime() ?? 0,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .sort((left, right) => {
      if (left.effectiveSort !== right.effectiveSort) return left.effectiveSort - right.effectiveSort;
      if (left.orderDate !== right.orderDate) return left.orderDate.localeCompare(right.orderDate);
      return left.sourcePdf.localeCompare(right.sourcePdf);
    });

  return orders.map((order, index) => {
    const previousRate = index > 0 ? orders[index - 1].rate : null;
    const nextEffectiveFrom = orders[index + 1]?.effectiveFrom ?? "";

    return {
      orderDate: order.orderDate,
      effectiveFrom: order.effectiveFrom,
      effectiveTo: nextEffectiveFrom ? subtractOneDay(nextEffectiveFrom) : "",
      rate: order.rate,
      increase: previousRate === null ? null : order.rate - previousRate,
      gpfUpTo: order.gpfUpTo,
      cashPayableOn: order.cashPayableOn,
      sourcePdf: order.sourcePdf,
      sourceHref: order.sourceHref,
      summary: formatSummary(order.orderDate, order.effectiveFrom, order.rate, previousRate, order.gpfUpTo, order.cashPayableOn),
      year: Number(order.effectiveFrom.slice(0, 4)),
    };
  });
}
