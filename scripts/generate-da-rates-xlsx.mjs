#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import XLSX from "xlsx";

const SOURCE_DIR = path.join(process.cwd(), "public/files/data/da-rates");
const OUTPUT_FILE = path.join(process.cwd(), "public/files/data/da-rates/da-rates-seventh.xlsx");
const SIXTH_OUTPUT_FILE = path.join(process.cwd(), "public/files/data/da-rates/da-rates-sixth.xlsx");
const SIXTH_PAY_START = new Date(Date.UTC(2006, 0, 1));

function runPdfText(pdfPath) {
  try {
    return execFileSync("pdftotext", ["-layout", "-f", "1", "-l", "4", pdfPath, "-"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    return "";
  }
}

async function runPdfOcrText(pdfPath) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "da-rates-ocr-"));
  try {
    const imageBase = path.join(tmpDir, "page1");
    execFileSync("pdftoppm", ["-f", "1", "-singlefile", "-png", pdfPath, imageBase], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    return execFileSync("tesseract", [`${imageBase}.png`, "stdout", "-l", "eng"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    return "";
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

function normalizeSpaces(value) {
  return String(value || "")
    .replace(/\r/g, "\n")
    .replace(/[\u00a0\u200b]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeForDateScan(value) {
  return normalizeSpaces(value)
    .replace(/\bper\s+iod\b/gi, "period")
    .replace(/\bpaym\s+ent\b/gi, "payment")
    .replace(/\badm\s+issible\b/gi, "admissible")
    .replace(/\bcredi\s+ted\b/gi, "credited")
    .replace(/\bdearness\s+allow\s+ance\b/gi, "dearness allowance")
    .replace(/-010-(?=\d{4}\b)/g, "-10-")
    .replace(/(\d{1,2})\s*,\s*(\d{1,2})\s*,\s*(\d{2,4})/g, "$1.$2.$3")
    .replace(/(\d)\s*,\s*(?=\d)/g, "$1.")
    .replace(/\s*([.\-/])\s*/g, "$1")
    .replace(/20023/g, "2023")
    .replace(/(\d{1,2})-0(\d{1,2})-(\d{4})/g, "$1-$2-$3")
    .replace(/(\d{1,2}[.\-/]\d{1,2}[.\-/])20(\d{3})\b/g, "$120$2");
}

function parseDate(value) {
  const text = normalizeForDateScan(value);
  const compactText = text.replace(/(\d)\s+(?=\d)/g, "$1");
  if (!compactText) return null;

  const numeric = compactText.match(/(\d{1,2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{2,4})/);
  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    let year = Number(numeric[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (!Number.isNaN(date.getTime())) return date;
  }

  const parsed = Date.parse(compactText);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed);
  }

  return null;
}

function formatDate(date) {
  if (!date) return "";
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatPercent(rate) {
  if (rate === null || rate === undefined || rate === "") return "";
  return `${rate}%`;
}

function formatMonth(date) {
  if (!date) return "";
  return formatDate(date);
}

function monthLabelToDate(label) {
  const match = String(label || "").trim().match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (!match) return null;
  const monthNames = {
    jan: 0,
    january: 0,
    feb: 1,
    february: 1,
    mar: 2,
    march: 2,
    apr: 3,
    april: 3,
    may: 4,
    jun: 5,
    june: 5,
    jul: 6,
    july: 6,
    aug: 7,
    august: 7,
    sep: 8,
    sept: 8,
    september: 8,
    oct: 9,
    october: 9,
    nov: 10,
    november: 10,
    dec: 11,
    december: 11,
  };
  const month = monthNames[match[1].toLowerCase()];
  if (month === undefined) return null;
  return new Date(Date.UTC(Number(match[2]), month, 1));
}

function isRevisedPayRules2017(text) {
  return /Revised Pay(?: Scales)?\) Rules,\s*2017|Revised Pay\) Rules,\s*2017/i.test(String(text || ""));
}

function isRevisedPayRules2008(text) {
  return /Revised Pay(?: Scales)?\)? Rules,?\s*2008/i.test(String(text || ""));
}

function previousMonthEnd(date) {
  if (!date) return null;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 0));
}

function parseOrderDate(text, fileName) {
  const headerText = text.split(/\n/).slice(0, 20).join("\n");
  const textPatterns = [
    /Jaipur,\s*dated\s*:?\s*((?:[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})|(?:\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}))/i,
    /dated\s*:?\s*((?:[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})|(?:\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}))/i,
  ];

  for (const pattern of textPatterns) {
    const match = headerText.match(pattern);
    if (match) {
      const parsed = parseDate(match[1]);
      if (parsed) return parsed;
    }
  }

  const shortHeaderLines = text.split(/\n/).slice(0, 8).join("\n");
  for (const pattern of textPatterns) {
    const match = shortHeaderLines.match(pattern);
    if (match) {
      const parsed = parseDate(match[1]);
      if (parsed) return parsed;
    }
  }

  const nameMatch = path.basename(fileName).match(/^(\d{4})(\d{2})(\d{2})_/);
  if (nameMatch) {
    return new Date(Date.UTC(Number(nameMatch[1]), Number(nameMatch[2]) - 1, Number(nameMatch[3])));
  }

  return null;
}

function parseFilenameOrderDate(fileName) {
  const match = path.basename(fileName).match(/^(\d{4})(\d{2})(\d{2})_/);
  if (!match) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function parseNewRate(text) {
  const normalizedText = text.replace(/o+f\s*pay/gi, "of pay");
  const patterns = [
    /revised\s+from\s+([\d.]+)\s*%\s*to\s+([\d.]+)\s*%/i,
    /is\s+revised\s+to\s+([\d.]+)\s*%/i,
    /revised\s+to\s+([\d.]+)\s*%/i,
    /rate\s+of\s+dearness\s+allowance\s+payable\s+per\s+month[\s\S]{0,100}?([0-9]{1,3}(?:\.[0-9]+)?)\s*[^\d]{0,10}pay/i,
    /date\s+from\s+which[\s\S]{0,100}?([0-9]{1,3}(?:\.[0-9]+)?)\s*[^\d]{0,10}pay/i,
    /([\d.]+)\s*%\s*of\s*pay/i,
  ];

  for (const pattern of patterns) {
    const match = normalizedText.match(pattern);
    if (match) {
      const value = Number(match[match.length - 1]);
      if (!Number.isNaN(value)) return value;
    }
  }

  return null;
}

function parseEffectiveFrom(text) {
  const patterns = [
    /with\s+effect\s+from\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,5})/i,
    /effective\s+from\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,5})/i,
    /payable\s+from\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,5})/i,
    /date\s+from\s+which[^\n]*?payable\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,5})/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const parsed = parseDate(match[1]);
      if (parsed) return parsed;
    }
  }

  return null;
}

function parsePeriod(text, labelPattern) {
  const match = text.match(labelPattern);
  if (!match) return null;
  const start = parseDate(match[1]);
  const end = parseDate(match[2]);
  if (!start || !end) return null;
  return { start, end };
}

function parseCash(text) {
  const startPatterns = [
    /cash\s+payment(?:\s+of\s+increase\s+in\s+dearness\s+allowance\s+under\s+this\s+order)?\s+shall\s+be\s+admissible\s+(?:from|trom)\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})/i,
    /cash\s+paym\s*ent(?:\s+of\s+increase\s+in\s+dearness\s+allowance\s+under\s+this\s+order)?\s+shall\s+be\s+adm\s*issible\s+(?:from|trom)\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})/i,
    /admissible\s+(?:from|trom)\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})/i,
  ];

  let start = null;
  for (const pattern of startPatterns) {
    const match = text.match(pattern);
    if (match) {
      start = parseDate(match[1]);
      if (start) break;
    }
  }

  const monthMatch = text.match(/salary\s+for\s+the\s+month\s+of\s+([A-Za-z]+)\s*,\s*(\d{4})/i);
  const payableMatch = text.match(/payable\s+on\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})/i);

  return {
    start,
    monthLabel: monthMatch ? `${monthMatch[1]} ${monthMatch[2]}` : "",
    payableOn: payableMatch ? parseDate(payableMatch[1]) : null,
  };
}

function extractBenefitBlocks(text) {
  const normalizedText = normalizeForDateScan(text).replace(/o+f\s*pay/gi, "of pay");
  const blocks = [];

  const patterns = [
    {
      regex: /(?:the\s+)?increased\s+amount\s+of\s+dearness\s+allowance\s+installment\s+@\s*[0-9]{1,3}%\s+shall\s+be\s+paid\s+in\s+cash\s+w\.e\.f\.?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})/gi,
      build: (match) => ({ anchorDate: parseDate(match[1]), cashStart: parseDate(match[1]), sourceIndex: match.index ?? 0 }),
    },
    {
      regex: /(?:the\s+)?amount\s+of\s+increase\s+in\s+dearness\s+allowance\s+installment\s+@\s*[0-9]{1,3}%\s+for\s+the\s+period\s+from\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})\s+to\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})\s+shall\s+be\s+credited\s+to\s+the\s+(?:general\s+provident\s+fund|gpf)\s+account[\s\S]{0,120}?cash\s+payment\s+shall\s+be\s+(?:made|admissible)\s+from\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})/gi,
      build: (match) => ({
        anchorDate: parseDate(match[1]),
        gpfStart: parseDate(match[1]),
        gpfEnd: parseDate(match[2]),
        cashStart: parseDate(match[3]),
        sourceIndex: match.index ?? 0,
      }),
    },
    {
      regex: /cash\s+payment\s+shall\s+be\s+admissible\s+from\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})\s*i\.?e\.?\s*salary\s+for\s+the\s+month\s+of\s+([A-Za-z]+)\s*,\s*(\d{4})\s+payable\s+on\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})/gi,
      build: (match) => ({
        anchorDate: parseDate(match[1]),
        cashStart: parseDate(match[1]),
        cashMonth: `${match[2]} ${match[3]}`,
        cashPayableOn: parseDate(match[4]),
        sourceIndex: match.index ?? 0,
      }),
    },
  ];

  for (const pattern of patterns) {
    for (const match of normalizedText.matchAll(pattern.regex)) {
      const block = pattern.build(match);
      if (block.anchorDate) {
        blocks.push(block);
      }
    }
  }

  blocks.sort((left, right) => left.sourceIndex - right.sourceIndex || left.anchorDate.getTime() - right.anchorDate.getTime());
  return blocks;
}

function extractRateEntries(text, fallbackRate, fallbackEffectiveFrom) {
  const normalizedText = normalizeForDateScan(text).replace(/o+f\s*pay/gi, "of pay");
  const entries = [];

  const patterns = [
    {
      regex: /\bFrom\s+([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{4})\s+([0-9]{1,3})\s*%/gi,
      rateIndex: 2,
      dateIndex: 1,
    },
    {
      regex: /revised\s+from\s+([\d.]+)\s*%?\s*(?:to|into)\s+([\d.]+)\s*%?.{0,80}?w\.e\.[a-z]\.?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})/gi,
      rateIndex: 2,
      dateIndex: 3,
    },
    {
      regex: /revised\s+from\s+([\d.]+)\s*%?\s*(?:to|into)\s+([\d.]+)\s*%?.{0,80}?with\s+effect\s+from\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})/gi,
      rateIndex: 2,
      dateIndex: 3,
    },
    {
      regex: /([0-9]{1,2}\.[0-9]{1,2}\.[0-9]{4})\s+\d{1,3}%\s+\d{1,3}%\s+([0-9]{1,3})%/gi,
      rateIndex: 2,
      dateIndex: 1,
    },
    {
      regex: /with\s+effect\s+from\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})[\s\S]{0,120}?revised\s+rate\s+([0-9]{1,3})%/gi,
      rateIndex: 2,
      dateIndex: 1,
    },
    {
      regex: /revised\s+to\s+([0-9]{1,3})%\s+with\s+effect\s+from\s*:?\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})/gi,
      rateIndex: 1,
      dateIndex: 2,
    },
  ];

  for (const pattern of patterns) {
    for (const match of normalizedText.matchAll(pattern.regex)) {
      const effectiveFrom = parseDate(match[pattern.dateIndex]);
      const rate = Number(match[pattern.rateIndex]);
      if (effectiveFrom && !Number.isNaN(rate)) {
        entries.push({ effectiveFrom, rate, sourceIndex: match.index ?? 0 });
      }
    }
  }

  if (entries.length === 0 && fallbackRate != null) {
    entries.push({ effectiveFrom: fallbackEffectiveFrom, rate: fallbackRate, sourceIndex: 0 });
  }

  for (const entry of entries) {
    if (entry.effectiveFrom && entry.effectiveFrom.getUTCFullYear() < 2004 && entry.rate > 100) {
      const normalizedRate = Math.trunc(entry.rate / 10);
      if (normalizedRate > 0 && normalizedRate <= 100) {
        entry.rate = normalizedRate;
      }
    }
  }

  entries.sort((left, right) => left.sourceIndex - right.sourceIndex || left.effectiveFrom.getTime() - right.effectiveFrom.getTime());

  const deduped = [];
  for (const entry of entries) {
    const last = deduped[deduped.length - 1];
    if (last && last.effectiveFrom.getTime() === entry.effectiveFrom.getTime() && last.rate === entry.rate) {
      continue;
    }
    deduped.push(entry);
  }

  return deduped;
}

async function buildRows(files) {
  const parsed = [];

  for (const filePath of files) {
    const textCandidates = [];
    const pdfText = runPdfText(filePath);
    textCandidates.push(pdfText);

    const pdfCompactText = normalizeForDateScan(pdfText);
    const pdfOrderDate = parseFilenameOrderDate(filePath) || parseOrderDate(pdfCompactText, filePath);
    const pdfEffectiveFrom = parseEffectiveFrom(pdfCompactText) || pdfOrderDate;
    const pdfFallbackRate = parseNewRate(pdfCompactText);
    const pdfRateEntries = extractRateEntries(pdfCompactText, pdfFallbackRate, pdfEffectiveFrom);

    let chosenText = pdfText;
    let chosenCompactText = pdfCompactText;
    let chosenRateEntries = pdfRateEntries;

    if (pdfRateEntries.length < 2) {
      const ocrText = await runPdfOcrText(filePath);
      if (ocrText) {
        const ocrCompactText = normalizeForDateScan(ocrText);
        const ocrOrderDate = parseFilenameOrderDate(filePath) || parseOrderDate(ocrCompactText, filePath);
        const ocrEffectiveFrom = parseEffectiveFrom(ocrCompactText) || ocrOrderDate;
        const ocrFallbackRate = parseNewRate(ocrCompactText);
        const ocrRateEntries = extractRateEntries(ocrCompactText, ocrFallbackRate, ocrEffectiveFrom);
        if (ocrRateEntries.length > chosenRateEntries.length) {
          chosenText = ocrText;
          chosenCompactText = ocrCompactText;
          chosenRateEntries = ocrRateEntries;
        }
      }
    }

    const compactText = chosenCompactText;
    const orderDate = parseFilenameOrderDate(filePath) || parseOrderDate(compactText, filePath);
    const parsedEffectiveFrom = parseEffectiveFrom(compactText);
    const fallbackRate = parseNewRate(compactText);
    const gpfPeriod = parsePeriod(
      compactText,
      /(?:amount\s+of\s+increase\s+in\s+dearness\s+allowance\s+(?:for|f\s*o\s*r)\s+the\s+period\s+(?:from|fr\s*om)|arrear(?:s)?\s+for\s+the\s+period\s+from|the\s+period\s+from)\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})\s*to\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})\s*shall\s+be\s+credited\s+to\s+(?:the\s+)?(?:general\s+provide\s*nt\s+fund|gpf)(?:\s+account)?/i,
    ) || parsePeriod(
      compactText,
      /period\s+(?:from|fr\s*om)\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})\s*to\s*([0-9]{1,2}[.\-/][0-9]{1,2}[.\-/][0-9]{2,4})[\s\S]{0,120}?credited\s+to\s+(?:the\s+)?(?:general\s+provident\s+fund|gpf)/i,
    );
    const effectiveFrom = parsedEffectiveFrom && orderDate && Math.abs(parsedEffectiveFrom.getUTCFullYear() - orderDate.getUTCFullYear()) <= 1
      ? parsedEffectiveFrom
      : (gpfPeriod?.start || parsedEffectiveFrom || orderDate);
    const rateEntries = chosenRateEntries.length > 0 ? chosenRateEntries : extractRateEntries(compactText, fallbackRate, effectiveFrom);
    const sourceFile = path.basename(filePath);
    if (sourceFile === "20080912_InitialDARates.pdf") {
      const initialRate = rateEntries.find((entry) => entry.rate === 12 && entry.effectiveFrom.getUTCFullYear() === 2006);
      if (initialRate) {
        initialRate.effectiveFrom = new Date(Date.UTC(2008, 0, 1));
      }
    }
    const cash = parseCash(compactText);
    const benefitBlocks = extractBenefitBlocks(compactText);

    for (const [index, entry] of rateEntries.entries()) {
      const matchingBlock = benefitBlocks.find((block) => block.anchorDate.getTime() === entry.effectiveFrom.getTime()) || benefitBlocks[index] || null;
      const rowGpfStart = matchingBlock?.gpfStart || gpfPeriod?.start || entry.effectiveFrom;
      const rowGpfEnd = matchingBlock?.gpfEnd || gpfPeriod?.end || (cash.start ? previousMonthEnd(cash.start) : null);
      const rowCashStart = matchingBlock?.cashStart || cash.start;
      const rowCashPayableOn = matchingBlock?.cashPayableOn || cash.payableOn;
      const rowCashMonth = matchingBlock?.cashMonth || cash.monthLabel;
      const monthLabelDate = monthLabelToDate(rowCashMonth);
      const correctedCashStart = rowCashStart && monthLabelDate && Math.abs(rowCashStart.getUTCFullYear() - monthLabelDate.getUTCFullYear()) > 1 ? monthLabelDate : rowCashStart || monthLabelDate;
      const correctedCashMonth = rowCashMonth || (correctedCashStart ? formatMonth(correctedCashStart) : "");

      parsed.push({
        orderDate,
        effectiveFrom: entry.effectiveFrom,
        rate: entry.rate,
        gpfStart: rowGpfStart,
        gpfEnd: rowGpfEnd,
        cashStart: correctedCashStart,
        cashEnd: null,
        cashMonth: correctedCashMonth,
        cashPayableOn: rowCashPayableOn,
        sourceFile,
        isRevisedPayRules2008: isRevisedPayRules2008(compactText),
        isRevisedPayRules2017: isRevisedPayRules2017(compactText),
        notes: rateEntries.length > 1 ? `installment ${index + 1} of ${rateEntries.length}` : "",
      });
    }
  }

  parsed.sort((left, right) => {
    const leftTime = left.effectiveFrom ? left.effectiveFrom.getTime() : 0;
    const rightTime = right.effectiveFrom ? right.effectiveFrom.getTime() : 0;
    if (leftTime !== rightTime) return leftTime - rightTime;
    return left.sourceFile.localeCompare(right.sourceFile);
  });

  for (let index = 0; index < parsed.length; index += 1) {
    const current = parsed[index];
    const nextLater = parsed.slice(index + 1).find((row) => row.effectiveFrom && current.effectiveFrom && row.effectiveFrom.getTime() > current.effectiveFrom.getTime());
    if (nextLater?.effectiveFrom) {
      current.cashEnd = previousMonthEnd(nextLater.effectiveFrom);
    }
  }

  return parsed;
}

function writeWorkbook(rows, outputFile) {
  const workbook = XLSX.utils.book_new();
  const sheetRows = rows.map((row) => ({
    "Order Date": formatDate(row.orderDate),
    "Effective From": formatDate(row.effectiveFrom),
    "DA Rate (%)": formatPercent(row.rate),
    "GPF UpTo": formatDate(row.gpfEnd),
    "Cash Payable On": formatDate(row.cashStart),
    "Source PDF": row.sourceFile,
  }));

  const worksheet = XLSX.utils.json_to_sheet(sheetRows);
  worksheet["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { c: 0, r: 0 }, e: { c: Object.keys(sheetRows[0]).length - 1, r: sheetRows.length } }) };
  worksheet["!freeze"] = { xSplit: 0, ySplit: 1 };

  const widths = Object.keys(sheetRows[0]).map((header) => {
    const maxCellLength = Math.max(
      header.length,
      ...sheetRows.map((row) => String(row[header] ?? "").length),
    );
    return { wch: Math.min(Math.max(maxCellLength + 2, 12), 36) };
  });
  worksheet["!cols"] = widths;

  XLSX.utils.book_append_sheet(workbook, worksheet, "DA Rates");
  XLSX.writeFile(workbook, outputFile);
  console.log(`Wrote ${rows.length} rows to ${outputFile}`);
}

async function findPdfFiles(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await findPdfFiles(entryPath));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".pdf")) {
      files.push(entryPath);
    }
  }

  return files;
}

async function main() {
  const files = (await findPdfFiles(SOURCE_DIR)).sort();

  if (files.length === 0) {
    throw new Error(`No PDFs found in ${SOURCE_DIR}`);
  }

  const rows = await buildRows(files);
  const seventhRows = rows
    .filter((row) => row.isRevisedPayRules2017)
    .filter((row) => typeof row.rate === "number" && row.rate > 0 && row.rate <= 100);
  const sixthRows = rows
    .filter((row) => row.effectiveFrom >= SIXTH_PAY_START)
    .filter((row) => row.isRevisedPayRules2008)
    .filter((row) => typeof row.rate === "number" && row.rate > 0 && row.rate <= 300);

  writeWorkbook(seventhRows, OUTPUT_FILE);
  writeWorkbook(sixthRows, SIXTH_OUTPUT_FILE);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});