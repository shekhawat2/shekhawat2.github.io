"use client";

import { useMemo, useState, useEffect, useRef, useCallback } from "react";
import { dateToIso, formatDateInput, getTodayInInputFormat, isoToDisplayDate, parseLocalDate, validateDateInput } from "@/lib/date-utils";
import { calculateSixthFitmentPay, calculateSixthIncrementAmount, findClosestLowerEntry, getBasicsFromTables } from "@/lib/pay-utils";
import { formatCurrency } from "@/lib/format";

type PayFixationResult = {
  basicPay: number;
  revisedPay: number;
  gradePay: number;
  totalPay: number;
  revisedScaleNo: string;
};

type InitialFixationMatch = {
  tableNo: string;
  basicPay: number;
  gradePay: number;
  totalPay: number;
};

type AnnualIncrementRow = {
  date: string;
  openingTotalPay: number;
  increment: number;
  gpDiff: number;
  revisedTotalPay: number;
  iso?: string;
};

type PayAsOnDate = "2006-09-01" | "2006-01-01" | "initial";

const PAY_AS_ON_DATE_OPTIONS: Array<{ value: PayAsOnDate; label: string }> = [
  { value: "2006-09-01", label: "01.09.2006" },
  { value: "2006-01-01", label: "01.01.2006" },
  { value: "initial", label: "Initial Fixation" },
];

type SixthPayTableData = {
  [scaleNo: string]: {
    existingScale?: string;
    range: string;
    revisedScale: string;
    revisedRange: string;
    gradePay: string;
    entries: Array<{
      basicPay: number;
      revisedPay: number;
      gradePay: number;
      totalPay: number;
    }>;
  };
};

// Sixth Pay table data
let fixationTables: SixthPayTableData = {};

// Grade pay mapping effective from 01.07.2013 (pre-2013 -> post-01.07.2013)
const GRADE_PAY_MAP: Record<number, number> = {
  1300: 1700,
  1400: 1700,
  1650: 1750,
  1800: 1900,
  1850: 2000,
  1900: 2000,
  2000: 2400,
  2100: 2400,
  2400: 2800,
  2800: 3600,
  3200: 4200,
  4200: 4800,
};

// The Sixth CPC increment projection window follows the selected basis:
// the 01.01.2006 basis (Fourth Amendment, deemed effective 01.01.2006) runs up
// to the 2017 increment, while the original 01.09.2006 basis stops with the
// 2012 increment.
const SIXTH_PROJECTION_LAST_INCREMENT_YEAR: Record<"2006-01-01" | "2006-09-01", number> = {
  "2006-01-01": 2017,
  "2006-09-01": 2012,
};

// Initial-fixation projections keep the earlier 01.01.2016 (Seventh CPC) ceiling.
const INITIAL_FIXATION_PROJECTION_CUTOFF = new Date(2016, 0, 1);

function getProjectionCutoff(payAsOnDate: PayAsOnDate): Date {
  // The cutoff is inclusive, so the 2012/2017 July increment itself is shown.
  if (payAsOnDate === "initial") return INITIAL_FIXATION_PROJECTION_CUTOFF;
  return new Date(SIXTH_PROJECTION_LAST_INCREMENT_YEAR[payAsOnDate], 6, 1);
}

async function loadFixationTables() {
  if (Object.keys(fixationTables).length > 0) {
    return; // Already loaded
  }

  try {
    // `cache: "no-store"` so corrected fixation-table values are used even if the
    // browser still holds an older copy from the /files/ cache window.
    const response = await fetch("/files/rules/pay-scale-rules/sixth/fixation-tables.json", { cache: "no-store" });
    fixationTables = await response.json();
  } catch (error) {
    console.error('Failed to load fixation tables:', error);
  }
}

function getValidBasicPayAmounts(scaleNo: string): number[] | null {
  // Valid inputs are the unique basicPay values present in the selected table.
  const scaleData = fixationTables[scaleNo];
  if (!scaleData || !scaleData.entries || scaleData.entries.length === 0) {
    return null;
  }

  // Get unique basic pay amounts and sort them
  return getBasicsFromTables(fixationTables, (_table, key) => key === scaleNo, (entry) => Number(entry.basicPay));
}

function calculateFixation(tableNo: string, basicPay: number): PayFixationResult | null {
  // Sixth fixation is table-driven: use an exact basicPay entry, or the closest lower entry.
  const sixthPayTable = fixationTables[tableNo];
  if (!sixthPayTable || !sixthPayTable.entries) {
    return null;
  }

  const match = findClosestLowerEntry(sixthPayTable.entries, basicPay);

  if (!match) {
    return null;
  }

  return {
    basicPay: match.basicPay,
    revisedPay: match.revisedPay,
    gradePay: match.gradePay,
    totalPay: match.totalPay,
    revisedScaleNo: tableNo
  };
}

function findInitialFixationMatches(totalPay: number): InitialFixationMatch[] {
  // Initial fixation searches every table for rows where Basic + Grade Pay equals totalPay.
  const matches: InitialFixationMatch[] = [];

  for (const [tableNo, sixthPayTable] of Object.entries(fixationTables)) {
    for (const row of sixthPayTable.entries ?? []) {
      if (row.totalPay === totalPay) {
        matches.push({
          tableNo,
          basicPay: row.basicPay,
          gradePay: row.gradePay,
          totalPay: row.totalPay,
        });
      }
    }
  }

  return matches.sort((left, right) => {
    const tableDiff = Number(left.tableNo) - Number(right.tableNo);
    if (tableDiff !== 0) return tableDiff;
    return left.basicPay - right.basicPay;
  });
}

function formatIncrementDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function parsePayAsOnDate(value: PayAsOnDate): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function parseDateInput(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function addMonths(date: Date, months: number): Date {
  // Calendar-month addition used by the six-month initial-fixation eligibility rule.
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setMonth(next.getMonth() + months);
  return next;
}

function getFirstAnnualIncrementDate(baseDate: Date): Date {
  // The normal Sixth annual increment date is the next 1 July on or after baseDate.
  const firstJuly = new Date(baseDate.getFullYear(), 6, 1);
  return firstJuly < baseDate ? new Date(baseDate.getFullYear() + 1, 6, 1) : firstJuly;
}

function getInitialFixationFirstAnnualIncrementDate(initialFixationDate: Date): Date {
  // Initial fixation requires both the July cycle and six completed months; use the later date.
  const sameYearJuly = new Date(initialFixationDate.getFullYear(), 6, 1);
  const candidate = sameYearJuly < initialFixationDate ? new Date(initialFixationDate.getFullYear() + 1, 6, 1) : sameYearJuly;
  const sixMonthsLater = addMonths(initialFixationDate, 6);
  return candidate < sixMonthsLater ? new Date(candidate.getFullYear() + 1, 6, 1) : candidate;
}

function buildSixthPayIncrementProjection(
  totalPay: number,
  baseDate: Date,
  isInitialFixation = false,
  originalGradePay?: number,
  cutoffDate: Date = INITIAL_FIXATION_PROJECTION_CUTOFF
): AnnualIncrementRow[] {
  // Each row uses the previous total pay as the next base and applies the shared 3% rule.
  const rows: AnnualIncrementRow[] = [];
  const gradePayChangeDate = new Date(2013, 6, 1);
  let incrementDate = isInitialFixation
    ? getInitialFixationFirstAnnualIncrementDate(baseDate)
    : getFirstAnnualIncrementDate(baseDate);
  let currentTotalPay = totalPay;
  let gpApplied = false;

  while (incrementDate <= cutoffDate) {
    // Calculate grade pay difference if change applies on this date (01.07.2013)
    let gpDiff = 0;
    if (originalGradePay != null && !gpApplied && incrementDate >= gradePayChangeDate) {
      const mappedGp = GRADE_PAY_MAP[originalGradePay];
      if (mappedGp && mappedGp !== originalGradePay) {
        gpDiff = mappedGp - originalGradePay;
      }
      gpApplied = true;
    }

    // Use the shared Sixth CPC 3% rounding rule for every projected year.
    const increment = calculateSixthIncrementAmount(currentTotalPay);
    const revisedTotalPay = currentTotalPay + increment + gpDiff;

    rows.push({
      date: formatIncrementDate(incrementDate),
      iso: incrementDate.toISOString(),
      openingTotalPay: currentTotalPay,
      increment,
      gpDiff,
      revisedTotalPay,
    });

    currentTotalPay = revisedTotalPay;
    incrementDate = new Date(incrementDate.getFullYear() + 1, 6, 1);
  }

  return rows;
}

export default function SixthPayCommissionCalculator() {
  const todayDisplayDate = getTodayInInputFormat();
  const [scaleNo, setScaleNo] = useState("1");
  const [basicPay, setBasicPay] = useState("");
  const [payAsOnDate, setPayAsOnDate] = useState<PayAsOnDate>("2006-09-01");
  const [scalesLoaded, setScalesLoaded] = useState(false);
  const [availableScales, setAvailableScales] = useState<string[]>([]);
  const [tablesSectionVisible, setTablesSectionVisible] = useState(false);
  const [expandedTables, setExpandedTables] = useState<Set<string>>(new Set());
  const tablesSectionRef = useRef<HTMLDivElement>(null);
  const [showFitment, setShowFitment] = useState(false);
  const [initialFixationDate, setInitialFixationDate] = useState<string>(() => {
    const parsedToday = parseLocalDate(todayDisplayDate);
    return parsedToday ? dateToIso(parsedToday) : "";
  });
  const [initialFixationDateInput, setInitialFixationDateInput] = useState(todayDisplayDate);
  const [initialFixationDateError, setInitialFixationDateError] = useState("");
  const [initialTotalPay, setInitialTotalPay] = useState("");
  const initialFixationDatePickerRef = useRef<HTMLInputElement>(null);
  const initialFixationDateInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadFixationTables().then(() => {
      const scales = Object.keys(fixationTables).sort((a, b) => parseInt(a) - parseInt(b));
      setAvailableScales(scales);
      setScalesLoaded(true);
    });
  }, []);

  // When user selects Initial Fixation, make sure tables section is visible for reference
  useEffect(() => {
    if (payAsOnDate === 'initial') {
      setTablesSectionVisible(true);

      // clear normal mode values
      setBasicPay("");
      setScaleNo("");
    } else {
      // clear initial fixation values
      setInitialTotalPay("");
    }
  }, [payAsOnDate]);

  // Intersection Observer for lazy loading tables section
  useEffect(() => {
    let observer: IntersectionObserver | null = null;

    const timer = setTimeout(() => {
      if (!tablesSectionRef.current) {
        setTablesSectionVisible(true);
        return;
      }

      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            setTablesSectionVisible(true);
            if (observer) observer.disconnect();
          }
        },
        { rootMargin: "100px" }
      );

      observer.observe(tablesSectionRef.current);
    }, 50);

    return () => {
      clearTimeout(timer);
      if (observer) observer.disconnect();
    };
  }, []);

  const toggleTableExpanded = useCallback((scaleKey: string) => {
    setExpandedTables((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(scaleKey)) {
        newSet.delete(scaleKey);
      } else {
        newSet.add(scaleKey);
      }
      return newSet;
    });
  }, []);

  const handleInitialFixationDateInputChange = (value: string) => {
    const cursorPosition = initialFixationDateInputRef.current?.selectionStart || 0;
    const formatted = formatDateInput(value, initialFixationDateInput);
    const parsedDate = formatted.length === 10 ? parseLocalDate(formatted) : null;

    setInitialFixationDateInput(formatted);
    setInitialFixationDate(parsedDate ? dateToIso(parsedDate) : "");

    setTimeout(() => {
      if (initialFixationDateInputRef.current) {
        const diff = formatted.length - value.length;
        const newPosition = Math.min(cursorPosition + diff, formatted.length);
        initialFixationDateInputRef.current.setSelectionRange(newPosition, newPosition);
      }
    }, 0);
  };

  const handleInitialFixationDateBlur = () => {
    const error = validateDateInput(initialFixationDateInput);
    setInitialFixationDateError(error.replace("Joining date", "Initial fixation date"));
  };

    const validBasicPayAmounts = useMemo(() => {
      if (!scaleNo || !scalesLoaded) return null;
      return getValidBasicPayAmounts(scaleNo);
    }, [scaleNo, scalesLoaded]);

    const calculation = useMemo(() => {
    // Normal flow only; initial fixation is handled separately.
    if (payAsOnDate === 'initial') {
      return { error: null, result: null };
    }

    const basicPayNum = parseFloat(basicPay);

    if (!scaleNo) {
      return { error: "Please select a pay scale number.", result: null };
    }

    if (!basicPay || isNaN(basicPayNum) || basicPayNum <= 0) {
      return { error: "Please enter a valid basic pay amount.", result: null };
    }

    // Check if the entered amount is a valid basic pay for this scale
    if (validBasicPayAmounts && !validBasicPayAmounts.includes(basicPayNum)) {
      const validAmountsStr = validBasicPayAmounts.map(a => `₹${a.toLocaleString('en-IN')}`).join(", ");
      return { error: `Basic pay ₹${basicPayNum.toLocaleString('en-IN')} is not valid for Scale ${scaleNo}. Valid amounts are: ${validAmountsStr}`, result: null };
    }

    const result = calculateFixation(scaleNo, basicPayNum);

    if (!result) {
      return { error: `Basic pay ₹${basicPayNum.toLocaleString('en-IN')} not found in Scale ${scaleNo}. Please enter a valid amount.`, result: null };
    }

    return { error: null, result };
  }, [payAsOnDate, scaleNo, basicPay, validBasicPayAmounts]);

  const initialFixationLookup = useMemo(() => {
    if (payAsOnDate !== 'initial') return null;
    const total = Number(initialTotalPay);
    if (!initialTotalPay || Number.isNaN(total) || total <= 0) {
      return { error: 'Please enter a valid total pay amount.', match: null, matches: [] as InitialFixationMatch[] };
    }

    const matches = findInitialFixationMatches(total);
    if (!matches.length) {
      return { error: `Total pay ₹${total.toLocaleString('en-IN')} not found in fixation tables.`, match: null, matches };
    }

    return { error: null, match: matches[0], matches };
  }, [payAsOnDate, initialTotalPay]);

  const initialFixationMatch = initialFixationLookup?.match ?? null;
  const initialFixationError = payAsOnDate === 'initial' ? (initialFixationLookup?.error ?? null) : null;
  const initialFixationMatches = payAsOnDate === 'initial' ? (initialFixationLookup?.matches ?? []) : [];

  const incrementProjection = useMemo(() => {
    if (payAsOnDate === 'initial') {
      const total = Number(initialTotalPay || 0);
      if (!total || !initialFixationDate || initialFixationLookup?.error) return [];
      return buildSixthPayIncrementProjection(
        total,
        parseDateInput(initialFixationDate),
        true,
        initialFixationMatch?.gradePay,
        INITIAL_FIXATION_PROJECTION_CUTOFF
      );
    }

    if (!calculation.result) return [];
    return buildSixthPayIncrementProjection(
      calculation.result.totalPay,
      parsePayAsOnDate(payAsOnDate),
      false,
      calculation.result.gradePay,
      getProjectionCutoff(payAsOnDate)
    );
  }, [calculation.result, payAsOnDate, initialTotalPay, initialFixationDate, initialFixationLookup?.error, initialFixationMatch?.gradePay]);

  // Fitment calculation: 1.86 × basic, paise rounded off to the nearest rupee,
  // then taken to the next ₹10 (Rule 12(1)(A)(i) of the RCS (Revised Pay) Rules,
  // 2008), and finally Grade Pay is added.
  const fitmentCalc = useMemo(() => {
    if (!calculation.result) return null;
    const fitmentFactor = 1.86;
    const basic = Number(calculation.result.basicPay ?? 0);
    const gp = Number(calculation.result.gradePay ?? 0);
    const multiplied = basic * fitmentFactor;
    const roundedFitment = calculateSixthFitmentPay(basic, fitmentFactor);
    const revisedWithGp = roundedFitment + gp;
    return {
      fitmentFactor,
      multiplied,
      roundedFitment,
      revisedWithGp,
      gp,
      basic,
    };
  }, [calculation.result]);

  const payAsOnDateLabel = PAY_AS_ON_DATE_OPTIONS.find((option) => option.value === payAsOnDate)?.label ?? "01.09.2006";
  const showInitialFixationError = payAsOnDate === 'initial' && Boolean(initialFixationError);

  // The projection heading, the effective grade-pay column and the "shown" range
  // follow the years that are actually projected for the selected basis.
  const projectionLastRow = incrementProjection.length ? incrementProjection[incrementProjection.length - 1] : null;
  const projectionFirstRow = incrementProjection.length ? incrementProjection[0] : null;
  const projectionShowsGpChange = projectionLastRow ? new Date(projectionLastRow.iso!).getFullYear() >= 2013 : false;

  return (
    <article className="prose prose-sm sm:prose-base prose-slate dark:prose-invert max-w-4xl mx-auto">
      <div className="space-y-2">
        <div>
          <h1>Sixth Pay Commission Pay Fixation Calculator</h1>
          <p className="text-gray-600 dark:text-gray-400">
            Calculate your pay fixation under the Sixth Pay Commission for Rajasthan government employees. Choose the pay-as-on date, then enter the pay scale/table number and basic pay to get your Revised Pay and Grade Pay.
          </p>
        </div>

        <div className="not-prose rounded-xl bg-blue-50 dark:bg-blue-950 border-l-4 border-blue-500 p-3 shadow-md">
          <p className="text-blue-900 dark:text-blue-100 font-medium text-base">
            ℹ️ This calculator is based on the {" "}
            <a href="/files/rules/pay-scale-rules/sixth/RCS_RevisedPayRules2008.pdf" className="font-bold underline">
              Rajasthan Civil Services (Revised Pay Rules) 2008
            </a>
            {" "} - Schedule III (Fixation of Pay in Running Pay Band and Grade Pay)
          </p>
        </div>

        <div className="not-prose space-y-1">
          <h3 className="text-xl font-bold mb-2 text-gray-900 dark:text-gray-50">Pay Details as on {payAsOnDateLabel}</h3>
          <div className="flex flex-col gap-2 xl:flex-row xl:flex-wrap xl:items-start">
            <div className="min-w-0 w-full xl:flex-[1_1_18rem] xl:min-w-[18rem]">
              <label htmlFor="pay-as-on-date" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                Pay As On Date <span className="text-red-500">*</span>
              </label>
              <select
                id="pay-as-on-date"
                value={payAsOnDate}
                onChange={(e) => setPayAsOnDate(e.target.value as PayAsOnDate)}
                className="w-full px-3 py-1.5 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
              >
                {PAY_AS_ON_DATE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                01.01.2006 is the revised basis applied later from 01.07.2013.
              </p>
            </div>

            {payAsOnDate === 'initial' ? (
              <>
                <div className="min-w-0 w-full xl:flex-[1_1_22rem] xl:min-w-[22rem]">
                  <label htmlFor="initial-fixation-date" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                    Initial Fixation Date <span className="text-red-500">*</span>
                  </label>
                  <div className="relative group">
                    <input
                      ref={initialFixationDateInputRef}
                      id="initial-fixation-date"
                      type="text"
                      value={initialFixationDateInput}
                      onChange={(e) => handleInitialFixationDateInputChange(e.target.value)}
                      onBlur={handleInitialFixationDateBlur}
                      onFocus={() => setInitialFixationDateError("")}
                      placeholder="DD/MM/YYYY"
                      maxLength={10}
                      className="w-full px-0 py-1.5 pr-10 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-sm focus:outline-none transition-[border-color,border-width] duration-300 focus:border-blue-600 dark:focus:border-blue-400 focus:border-b-4 appearance-none [&:-webkit-autofill]:[-webkit-text-fill-color:rgb(17_24_39)] dark:[&:-webkit-autofill]:[-webkit-text-fill-color:rgb(243_244_246)] [&:-webkit-autofill]:shadow-[0_0_0_1000px_white_inset] dark:[&:-webkit-autofill]:shadow-[0_0_0_1000px_rgb(31_41_55)_inset] [&:-webkit-autofill]:bg-transparent"
                    />
                    <input
                      ref={initialFixationDatePickerRef}
                      type="date"
                      value={initialFixationDate}
                      className="absolute opacity-0 w-0 h-0 pointer-events-none"
                      onChange={(event) => {
                        if (event.target.value) {
                          setInitialFixationDate(event.target.value);
                          setInitialFixationDateInput(isoToDisplayDate(event.target.value));
                          setInitialFixationDateError("");
                        }
                      }}
                      style={{ colorScheme: 'light dark' }}
                    />
                    <button
                      type="button"
                      onClick={() => initialFixationDatePickerRef.current?.showPicker?.()}
                      className="absolute right-0 bottom-1.5 text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                      aria-label="Open calendar"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </button>
                    <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-blue-600 to-blue-400 dark:from-blue-400 dark:to-blue-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
                  </div>
                  {initialFixationDateError ? (
                    <p className="text-xs text-red-600 dark:text-red-400 mt-1 font-medium">⚠️ {initialFixationDateError}</p>
                  ) : (
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Use DD/MM/YYYY or pick from the calendar.</p>
                  )}
                </div>

                <div className="min-w-0 w-full xl:flex-[2_1_28rem] xl:min-w-[28rem]">
                  <label htmlFor="initial-total-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                    Total Pay (Basic Pay + Grade Pay) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-1 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 font-medium">₹</span>
                    <input
                      id="initial-total-pay"
                      type="text"
                      inputMode="numeric"
                      value={initialTotalPay}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === "") { setInitialTotalPay(""); return; }
                        if (!/^\d+$/.test(value)) return;
                        setInitialTotalPay(value);
                      }}
                      placeholder="Enter total pay amount"
                      className="w-full px-3 py-1.5 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
                    />
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">The table will derive Basic Pay and Grade Pay from this total pay.</p>
                </div>
              </>
            ) : (
              <>
                <div className="min-w-0 w-full xl:flex-[2_1_28rem] xl:min-w-[28rem]">
                  <label htmlFor="scale-no" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                    Existing Pay Scale No. <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="scale-no"
                    value={scaleNo}
                    onChange={(e) => setScaleNo(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
                  >
                    <option value="">-- Select Scale --</option>
                    {scalesLoaded ? (
                      availableScales.map((key) => {
                        const tableData = fixationTables[key];
                        const existingScale = tableData.existingScale || key;
                        return (
                          <option key={key} value={key}>
                            Existing Scale {existingScale} (Table {key}): {tableData.range} ⇒ {tableData.gradePay} GradePay
                          </option>
                        );
                      })
                    ) : (
                      <option>Loading tables...</option>
                    )}
                  </select>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    Select the Sixth Pay table number
                  </p>
                </div>

                <div className="relative min-w-0 w-full xl:flex-[1_1_22rem] xl:min-w-[22rem] xl:self-end">
                  <label htmlFor="basic-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                    Basic Pay ({payAsOnDateLabel}) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-1 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 font-medium">₹</span>
                    <input
                      id="basic-pay"
                      type="text"
                      inputMode="numeric"
                      value={basicPay}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === "") { setBasicPay(""); return; }
                        if (!/^\d+$/.test(value)) return;
                        setBasicPay(value);
                      }}
                      placeholder="Enter basic pay amount"
                      list="basic-pay-options"
                      required
                      className="w-full px-3 py-1.5 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
                    />
                  </div>
                  <datalist id="basic-pay-options">
                    {validBasicPayAmounts?.map((amount) => (
                      <option key={amount} value={amount} />
                    ))}
                  </datalist>
                  {validBasicPayAmounts && validBasicPayAmounts.length > 0 && (
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      Valid amounts: {validBasicPayAmounts.map(a => a.toLocaleString('en-IN')).join(", ")}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {showInitialFixationError ? (
          <div className="not-prose rounded-xl bg-red-50 dark:bg-red-950 border-l-4 border-red-500 p-3 shadow-md">
            <p className="text-red-900 dark:text-red-100 font-medium text-base flex items-center gap-3">
              <span className="text-xl">⚠️</span>
              {initialFixationError}
            </p>
          </div>
        ) : calculation.error ? (
          <div className="not-prose rounded-xl bg-red-50 dark:bg-red-950 border-l-4 border-red-500 p-3 shadow-md">
            <p className="text-red-900 dark:text-red-100 font-medium text-base flex items-center gap-3">
              <span className="text-xl">⚠️</span>
              {calculation.error}
            </p>
          </div>
        ) : (
          (calculation.result || initialFixationMatch) && (
            <section className="not-prose space-y-2">
              {/* Main Result Card */}
              {calculation.result && (
                <div className="rounded-xl bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950 border-2 border-green-500 p-3 sm:p-4 shadow-lg">
                  <p className="text-gray-600 dark:text-gray-300 font-medium mb-0">TOTAL PAY (Running Pay Band + Grade Pay)</p>
                  <h2 className="text-4xl sm:text-5xl font-bold text-green-700 dark:text-green-300 leading-tight">
                    {formatCurrency(calculation.result.totalPay)}
                  </h2>
                  <p className="text-gray-600 dark:text-gray-300 mt-1">
                    Table {calculation.result.revisedScaleNo} | Revised Pay: <span className="font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.revisedPay)}</span>
                    {fixationTables[calculation.result.revisedScaleNo]?.revisedRange ? (
                      <span className="text-xs text-gray-600 dark:text-gray-400 ml-2">({fixationTables[calculation.result.revisedScaleNo].revisedRange})</span>
                    ) : null}
                    {' '}+ Grade Pay: <span className="font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.gradePay)}</span>
                  </p>
                </div>
              )}

              {payAsOnDate === 'initial' && initialFixationMatch && (
                <div className="rounded-xl bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950 border-2 border-green-500 p-3 sm:p-4 shadow-lg">
                  <p className="text-gray-600 dark:text-gray-300 font-medium mb-0">TOTAL PAY (Basic Pay + Grade Pay)</p>
                  <h2 className="text-4xl sm:text-5xl font-bold text-green-700 dark:text-green-300 leading-tight">
                    {formatCurrency(initialFixationMatch.totalPay)}
                  </h2>
                  <p className="text-gray-600 dark:text-gray-300 mt-1">
                    Table {initialFixationMatch.tableNo} | Basic Pay: <span className="font-bold text-gray-900 dark:text-gray-50">{formatCurrency(initialFixationMatch.basicPay)}</span> + Grade Pay: <span className="font-bold text-gray-900 dark:text-gray-50">{formatCurrency(initialFixationMatch.gradePay)}</span>
                  </p>
                  {initialFixationMatches.length > 1 && (
                    <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                      Multiple exact matches found; using Table {initialFixationMatch.tableNo} as the first match.
                    </p>
                  )}
                </div>
              )}

              <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-2 shadow-md">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between mb-1">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50">
                      {projectionShowsGpChange ? "Next increments with grade pay change from 01.07.2013" : "Next increments"}
                    </h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Annual increment is 3% of total pay, rounded up to next ₹10 on 01 July each year.
                      {projectionShowsGpChange ? " Grade pay difference is added to total pay from 01.07.2013 onwards." : ""}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                    {incrementProjection.length} shown
                    {projectionFirstRow && projectionLastRow ? ` (${projectionFirstRow.date} – ${projectionLastRow.date})` : ""}
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                        <th className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-left font-semibold">Increment Date</th>
                        <th className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-semibold">Total Pay Before</th>
                        <th className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-semibold">Increment</th>
                        <th className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-semibold">GP Diff</th>
                        <th className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-semibold">Total Pay After</th>
                        <th className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-semibold">Grade Pay (effective)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {incrementProjection.map((row, index) => {
                        const dt = new Date(row.iso!);
                        const gradePayChangeFrom = new Date(2013, 6, 1); // 01.07.2013
                        const originalGp = payAsOnDate === 'initial'
                          ? (initialFixationMatch ? Number(initialFixationMatch.gradePay) : undefined)
                          : (calculation.result ? Number(calculation.result.gradePay) : undefined);
                        const mapped = originalGp ? GRADE_PAY_MAP[originalGp] : undefined;
                        // The revised grade pay stays in force for the remaining
                        // projection years, matching the gpDiff added by the builder.
                        const effective = originalGp == null ? undefined : (dt >= gradePayChangeFrom && mapped ? mapped : originalGp);
                        return (
                        <tr key={row.date} className={index % 2 === 0 ? "bg-white dark:bg-gray-900" : "bg-gray-50 dark:bg-gray-800"}>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap">{row.date}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-mono text-gray-800 dark:text-gray-200 whitespace-nowrap">{formatCurrency(row.openingTotalPay)}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-mono text-gray-800 dark:text-gray-200 whitespace-nowrap">{formatCurrency(row.increment)}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-mono text-gray-800 dark:text-gray-200 whitespace-nowrap">{row.gpDiff > 0 ? `+${formatCurrency(row.gpDiff)}` : '-'}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-mono font-bold text-green-700 dark:text-green-300 whitespace-nowrap">{formatCurrency(row.revisedTotalPay)}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-mono text-gray-800 dark:text-gray-200 whitespace-nowrap">
                            {effective != null ? formatCurrency(effective) : '-'}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              {/* Details Grid */}
              {calculation.result ? (
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-1">
                  <div className="rounded-lg bg-white dark:bg-gray-900 p-2 border border-gray-200 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-0.5">Basic Pay (01.09.06)</p>
                    <p className="text-2xl font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.basicPay)}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">From Table {scaleNo}</p>
                  </div>

                  <div className="rounded-lg bg-white dark:bg-gray-900 p-2 border border-gray-200 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-0.5">Revised Pay</p>
                    <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{formatCurrency(calculation.result.revisedPay)}</p>
                    {fixationTables[calculation.result.revisedScaleNo]?.revisedRange ? (
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Pay band: {fixationTables[calculation.result.revisedScaleNo].revisedRange}</p>
                    ) : (
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Revised pay in pay band</p>
                    )}
                  </div>

                  <div className="rounded-lg bg-white dark:bg-gray-900 p-2 border border-gray-200 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-0.5">Grade Pay</p>
                    <p className="text-2xl font-bold text-purple-600 dark:text-purple-400">{formatCurrency(calculation.result.gradePay)}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Fixed based on scale</p>
                  </div>

                  <div className="rounded-lg bg-white dark:bg-gray-900 p-2 border border-gray-200 dark:border-gray-700 col-span-1 sm:col-span-2 lg:col-span-3 text-center">
                    <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-0.5">Total Pay</p>
                    <p className="text-2xl font-bold text-green-600 dark:text-green-400">{formatCurrency(calculation.result.totalPay)}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Running Pay Band + Grade Pay</p>
                  </div>
                </div>
              ) : initialFixationMatch ? (
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-1">
                  <div className="rounded-lg bg-white dark:bg-gray-900 p-2 border border-gray-200 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-0.5">Basic Pay</p>
                    <p className="text-2xl font-bold text-gray-900 dark:text-gray-50">{formatCurrency(initialFixationMatch.basicPay)}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">From Table {initialFixationMatch.tableNo}</p>
                  </div>

                  <div className="rounded-lg bg-white dark:bg-gray-900 p-2 border border-gray-200 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-0.5">Grade Pay</p>
                    <p className="text-2xl font-bold text-purple-600 dark:text-purple-400">{formatCurrency(initialFixationMatch.gradePay)}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Matched from table row</p>
                  </div>

                  <div className="rounded-lg bg-white dark:bg-gray-900 p-2 border border-gray-200 dark:border-gray-700 text-center col-span-2 lg:col-span-1">
                    <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-0.5">Total Pay</p>
                    <p className="text-2xl font-bold text-green-600 dark:text-green-400">{formatCurrency(initialFixationMatch.totalPay)}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Basic Pay + Grade Pay</p>
                  </div>
                </div>
              ) : null}

              {fitmentCalc && (
                <div className="not-prose">
                  <button
                    onClick={() => setShowFitment(!showFitment)}
                    className="flex items-center gap-2 text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-medium"
                  >
                    <span className="text-xl">{showFitment ? "−" : "+"}</span>
                    View calculation formula
                  </button>

                  {showFitment && (
                    <div className="mt-2 p-3 bg-amber-50 dark:bg-amber-950 rounded-lg border border-amber-200 dark:border-amber-700">
                      <p className="font-semibold text-gray-800 dark:text-gray-100 mb-1">Calculation formula</p>
                      <div className="bg-white dark:bg-gray-800 p-2 rounded font-mono text-sm space-y-1">
                        <div className="flex justify-between">
                          <span>Existing Basic Pay</span>
                          <span className="font-semibold">{formatCurrency(fitmentCalc.basic)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>× Fitment Factor</span>
                          <span className="font-semibold">{fitmentCalc.fitmentFactor}</span>
                        </div>
                        <div className="flex justify-between border-t border-gray-200 dark:border-gray-700 pt-1">
                          <span>Multiplied amount</span>
                          <span className="font-semibold">₹{fitmentCalc.multiplied.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Paise rounded off, then next ₹10 (Revised Pay)</span>
                          <span className="font-semibold">{formatCurrency(fitmentCalc.roundedFitment)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>+ Grade Pay</span>
                          <span className="font-semibold">{formatCurrency(fitmentCalc.gp)}</span>
                        </div>
                        <div className="flex justify-between font-bold border-t border-gray-200 dark:border-gray-700 pt-1">
                          <span>Final fixation (Revised Pay + Grade Pay)</span>
                          <span className="font-semibold text-green-700 dark:text-green-300">{formatCurrency(fitmentCalc.revisedWithGp)}</span>
                        </div>
                      </div>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">Note: Fitment factor 1.86 — multiply basic, round the paise off to the nearest rupee, then take the figure to the next ₹10 and add Grade Pay.</p>
                    </div>
                  )}
                </div>
              )}
            </section>
          )
        )}

        {/* Information Cards */}
        <div className="not-prose grid grid-cols-1 md:grid-cols-2 gap-3 mt-5">
          <div className="rounded-xl bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950 dark:to-orange-950 p-4 border-2 border-amber-300 dark:border-amber-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-1">📋 About Sixth Pay Commission</h3>
            <p className="text-sm text-gray-700 dark:text-gray-300">
              The Sixth Pay Commission introduced the Running Pay Band + Grade Pay system for Rajasthan state government employees with effect from 01.09.2006. This replaced the traditional pay scale system.
            </p>
          </div>

          <div className="rounded-xl bg-gradient-to-br from-purple-50 to-pink-50 dark:from-purple-950 dark:to-pink-950 p-4 border-2 border-purple-300 dark:border-purple-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-1">💡 How to Use</h3>
            <p className="text-sm text-gray-700 dark:text-gray-300">
              Select the appropriate pay scale/table number from the Sixth Pay Commission pay rules and enter the basic pay as on 01.09.2006. The calculator will show your revised pay in the running pay band, grade pay, and total pay.
            </p>
          </div>
        </div>

        {/* Sixth Pay Fixation Tables */}
        {scalesLoaded && Object.keys(fixationTables).length > 0 && (
          <div className="not-prose mt-4" ref={tablesSectionRef}>
            <h2 className="text-xl font-bold mb-0 text-gray-900 dark:text-gray-50">Sixth Pay Commission Fixation Tables (Schedule III)</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mb-1">
              Amounts in ₹ (Indian Rupees)
            </p>
            {tablesSectionVisible ? (
              <div className="space-y-1">
                {Object.entries(fixationTables)
                  .sort(([a], [b]) => parseInt(a) - parseInt(b))
                  .map(([tableNo, tableData]) => {
                    const isExpanded = expandedTables.has(tableNo);
                    const totalEntries = tableData.entries.length;
                    const displayEntries = isExpanded ? tableData.entries : tableData.entries.slice(0, 5);

                    return (
                      <div key={tableNo} className="rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden">
                        <div className="bg-indigo-500 dark:bg-indigo-700 text-white px-3 py-1.5 text-center font-bold text-sm">
                          Table {tableNo}
                        </div>
                        <div className="bg-blue-600 dark:bg-blue-800 text-white px-2 py-2 grid grid-cols-2 items-center">
                          <div>
                            <p className="text-xs">Existing Scale: {tableData.existingScale ?? tableNo}</p>
                            <p className="text-xs">Original: {tableData.range}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs">Revised Scale: {tableData.revisedScale}</p>
                            <p className="text-xs">Revised: {tableData.revisedRange}</p>
                            <p className="text-xs">Grade Pay: ₹{tableData.gradePay}</p>
                          </div>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="border-collapse text-xs w-full">
                            <thead className="bg-gray-200 dark:bg-gray-700">
                              <tr>
                                <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Basic Pay</th>
                                <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Revised Pay</th>
                                <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Grade Pay</th>
                                <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Total Pay</th>
                              </tr>
                            </thead>
                            <tbody>
                              {displayEntries.map((entry, idx) => (
                                <tr
                                  key={idx}
                                  className={`${
                                    idx % 2 === 0
                                      ? 'bg-white dark:bg-gray-900'
                                      : 'bg-gray-50 dark:bg-gray-800'
                                  }`}
                                >
                                  <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">
                                    {entry.basicPay.toLocaleString('en-IN')}
                                  </td>
                                  <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">
                                    {entry.revisedPay.toLocaleString('en-IN')}
                                  </td>
                                  <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">
                                    {entry.gradePay.toLocaleString('en-IN')}
                                  </td>
                                  <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs font-bold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                                    {entry.totalPay.toLocaleString('en-IN')}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {totalEntries > 5 && (
                          <button
                            onClick={() => toggleTableExpanded(tableNo)}
                            className="w-full bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 px-4 py-2 text-sm font-semibold transition-colors"
                          >
                            {isExpanded ? '▼ Show Less' : `► Show All (${totalEntries} entries)`}
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            ) : (
              <p className="text-gray-600 dark:text-gray-400">Tables loading...</p>
            )}
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-2">
              * Shows pay fixation entries: Basic Pay | Revised Pay (Running Pay Band) | Grade Pay | Total Pay
            </p>
          </div>
        )}

        <div className="not-prose rounded-xl bg-gray-50 dark:bg-gray-900 p-6 border border-gray-200 dark:border-gray-700">
          <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-3">⚠️ Disclaimer</h3>
          <p className="text-sm text-gray-700 dark:text-gray-300">
            This calculator is provided for informational purposes only. The calculations are based on Schedule III of the Rajasthan Civil Services (Revised Pay Rules) 2008. For official verification, please refer to the actual government orders and consult your pay fixation authority.
          </p>
        </div>

      </div>
    </article>
  );
}
