"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { dateToIso, formatDateInput, isoToDisplayDate, parseLocalDate, validateDateInput } from "@/lib/date-utils";
import { formatCurrency } from "@/lib/format";

type ProbationFixedPayRow = {
  tableNo: string;
  payScale: string;
  oldFixedPay?: number;
  pre2013GradePay?: number;
  post2013GradePay: number;
  fixed2006?: number;
  fixed2008?: number;
  fixed2013: number;
  fixed2014: number;
  fixed2015: number;
};

type LevelFixedPayRow = {
  level: string;
  fixedPay: number;
};

type FixedPayPeriod = {
  from: Date;
  to: Date;
  fixedPay: number;
  effectiveLabel: string;
  gradePayUsed?: number;
  level?: string;
  tableNo: string;
};

type Regime = "sixth" | "seventh";

type CalculationResult =
  | { error: string; row: null; timeline: []; regime: null }
  | { error: string; row: ProbationFixedPayRow | LevelFixedPayRow | null; timeline: FixedPayPeriod[]; regime: Regime }
  | { error: null; row: ProbationFixedPayRow | LevelFixedPayRow; timeline: FixedPayPeriod[]; regime: Regime };

const SOURCE_PDF = "/files/rules/pay-scale-rules/probationpay.pdf";
const SIXTH_PAY_TABLE_END = new Date(2015, 11, 31);
const SEVENTH_PAY_TABLE_START = new Date(2016, 0, 1);
const DEFAULT_DATE_INPUT = "01/01/2020";
const DEFAULT_DATE_ISO = "2020-01-01";
const MIN_DATE = new Date(2006, 0, 1);

const EFFECTIVE_DATES = [
  new Date(2008, 8, 1),
  new Date(2013, 6, 1),
  new Date(2014, 8, 1),
  new Date(2015, 6, 1),
];

const PROBATION_FIXED_PAY_ROWS: ProbationFixedPayRow[] = [
{ tableNo: "1", payScale: "2550-55-2660-60-3200", oldFixedPay: 2500, pre2013GradePay: 1300, post2013GradePay: 1700, fixed2006: 3500, fixed2008: 4850, fixed2013: 5400, fixed2014: 6060, fixed2015: 6670 },
{ tableNo: "2", payScale: "2610-60-3150-65-3540", oldFixedPay: 2550, pre2013GradePay: 1400, post2013GradePay: 1700, fixed2006: 3600, fixed2008: 5050, fixed2013: 5400, fixed2014: 6060, fixed2015: 6670 },
{ tableNo: "3", payScale: "2650-65-3300-70-4000", oldFixedPay: 2600, pre2013GradePay: 1650, post2013GradePay: 1750, fixed2006: 3650, fixed2008: 5300, fixed2013: 5500, fixed2014: 6360, fixed2015: 7000 },
{ tableNo: "4", payScale: "2750-70-3800-75-4400", oldFixedPay: 2700, pre2013GradePay: 1800, post2013GradePay: 1900, fixed2006: 3800, fixed2008: 5600, fixed2013: 6100, fixed2014: 6720, fixed2015: 7400 },
{ tableNo: "5", payScale: "2950-75-4075-80-4475", oldFixedPay: 2900, pre2013GradePay: 1850, post2013GradePay: 2000, fixed2006: 4100, fixed2008: 5900, fixed2013: 6400, fixed2014: 7080, fixed2015: 7790 },
{ tableNo: "6", payScale: "3050-75-3950-80-4590", oldFixedPay: 3000, pre2013GradePay: 1900, post2013GradePay: 2400, fixed2006: 4200, fixed2008: 6100, fixed2013: 7900, fixed2014: 8100, fixed2015: 8910 },
{ tableNo: "7", payScale: "3200-85-4900", oldFixedPay: 3150, pre2013GradePay: 2000, post2013GradePay: 2400, fixed2006: 4450, fixed2008: 6400, fixed2013: 7900, fixed2014: 8100, fixed2015: 8910 },
{ tableNo: "8", payScale: "3400-90-5200", oldFixedPay: 3350, pre2013GradePay: 2100, post2013GradePay: 2400, fixed2006: 4700, fixed2008: 6750, fixed2013: 7900, fixed2014: 8100, fixed2015: 8910 },
{ tableNo: "9", payScale: "4000-100-6000", oldFixedPay: 3950, pre2013GradePay: 2400, post2013GradePay: 2800, fixed2006: 5550, fixed2008: 7900, fixed2013: 8950, fixed2014: 10740, fixed2015: 11820 },
{ tableNo: "9A", payScale: "4500-125-7000", oldFixedPay: 4450, pre2013GradePay: 2800, post2013GradePay: 2800, fixed2006: 6250, fixed2008: 8950, fixed2013: 8950, fixed2014: 10740, fixed2015: 11820 },
{ tableNo: "10", payScale: "5000-150-8000", oldFixedPay: 4950, pre2013GradePay: 3200, post2013GradePay: 3600, fixed2006: 6950, fixed2008: 10000, fixed2013: 11100, fixed2014: 12000, fixed2015: 13200 },
{ tableNo: "11", payScale: "5500-175-9000", oldFixedPay: 5450, pre2013GradePay: 3600, post2013GradePay: 4200, fixed2006: 7650, fixed2008: 11100, fixed2013: 13050, fixed2014: 13320, fixed2015: 14660 },
{ tableNo: "12", payScale: "6500-200-10500", oldFixedPay: 6450, pre2013GradePay: 4200, post2013GradePay: 4800, fixed2006: 9050, fixed2008: 13050, fixed2013: 15000, fixed2014: 15660, fixed2015: 17230 },
{ tableNo: "12A", payScale: "7500-250-12000", oldFixedPay: 7450, pre2013GradePay: 4800, post2013GradePay: 5400, fixed2006: 10450, fixed2008: 15000, fixed2013: 16800, fixed2014: 20160, fixed2015: 22180 },
{ tableNo: "13", payScale: "8000-275-13500", oldFixedPay: 7950, pre2013GradePay: 5400, post2013GradePay: 5400, fixed2006: 11150, fixed2008: 16800, fixed2013: 16800, fixed2014: 20160, fixed2015: 22180 },
{ tableNo: "14", payScale: "9000-300-14400", oldFixedPay: 8950, pre2013GradePay: 6000, post2013GradePay: 6000, fixed2006: 12550, fixed2008: 18200, fixed2013: 18200, fixed2014: 21840, fixed2015: 24030 },
{ tableNo: "15", payScale: "10000-325-15200", oldFixedPay: 9950, pre2013GradePay: 6600, post2013GradePay: 6600, fixed2006: 13950, fixed2008: 20200, fixed2013: 20200, fixed2014: 24240, fixed2015: 26670 },
{ tableNo: "16", payScale: "10650-325-15850", oldFixedPay: 10600, pre2013GradePay: 6800, post2013GradePay: 6800, fixed2006: 14850, fixed2008: 21300, fixed2013: 21300, fixed2014: 25560, fixed2015: 28120 },
{ tableNo: "17", payScale: "11300-350-16200", oldFixedPay: 11250, pre2013GradePay: 7200, post2013GradePay: 7200, fixed2006: 15750, fixed2008: 22600, fixed2013: 22600, fixed2014: 27120, fixed2015: 29840 },
{ tableNo: "18", payScale: "12000-375-16500", oldFixedPay: 11950, pre2013GradePay: 7600, post2013GradePay: 7600, fixed2006: 16750, fixed2008: 23950, fixed2013: 23950, fixed2014: 28740, fixed2015: 31620 },
{ tableNo: "19", payScale: "13500-400-17500", oldFixedPay: 13450, pre2013GradePay: 8200, post2013GradePay: 8200, fixed2006: 18850, fixed2008: 26650, fixed2013: 26650, fixed2014: 31980, fixed2015: 35180 },
{ tableNo: "20", payScale: "14300-400-18300", oldFixedPay: 14250, pre2013GradePay: 8700, post2013GradePay: 8700, fixed2006: 19950, fixed2008: 36900, fixed2013: 36900, fixed2014: 44280, fixed2015: 48710 },
{ tableNo: "21", payScale: "16400-450-20000", oldFixedPay: 16350, pre2013GradePay: 8900, post2013GradePay: 8900, fixed2006: 22900, fixed2008: 38900, fixed2013: 38900, fixed2014: 46680, fixed2015: 51350 },
{ tableNo: "23A", payScale: "---", pre2013GradePay: 9500, post2013GradePay: 9500, fixed2013: 41000, fixed2014: 49200, fixed2015: 54120 },
{ tableNo: "22", payScale: "18400-500-22400", oldFixedPay: 18350, pre2013GradePay: 10000, post2013GradePay: 10000, fixed2006: 25700, fixed2008: 43800, fixed2013: 43800, fixed2014: 52560, fixed2015: 57820 }
];

// Level-based fixed pay values w.e.f. 01.01.2016 (Seventh Pay Commission)
const LEVEL_FIXED_PAY_ROWS: LevelFixedPayRow[] = [
  { level: "L-1", fixedPay: 12400 },
  { level: "L-2", fixedPay: 12600 },
  { level: "L-3", fixedPay: 12800 },
  { level: "L-4", fixedPay: 13500 },
  { level: "L-5", fixedPay: 14600 },
  { level: "L-6", fixedPay: 15100 },
  { level: "L-7", fixedPay: 15700 },
  { level: "L-8", fixedPay: 18500 },
  { level: "L-9", fixedPay: 20100 },
  { level: "L-10", fixedPay: 23700 },
  { level: "L-11", fixedPay: 26500 },
  { level: "L-12", fixedPay: 31100 },
  { level: "L-13", fixedPay: 37200 },
  { level: "L-14", fixedPay: 39300 },
  { level: "L-15", fixedPay: 42500 },
  { level: "L-16", fixedPay: 47200 },
  { level: "L-17", fixedPay: 49700 },
  { level: "L-18", fixedPay: 52800 },
  { level: "L-19", fixedPay: 56000 },
  { level: "L-20", fixedPay: 62300 },
  { level: "L-21", fixedPay: 86200 },
  { level: "L-22", fixedPay: 90800 },
  { level: "L-23", fixedPay: 102100 },
  { level: "L-24", fixedPay: 104200 },
];

// Grade Pay to Level mapping as on 01.01.2016 (Seventh Pay Commission fixation tables)
const GRADE_PAY_LEVEL_MAPPINGS: { gradePay: number; level: string; scale: string }[] = [
  { gradePay: 1700, level: "L-1", scale: "5200-20200" },
  { gradePay: 1750, level: "L-2", scale: "5200-20200" },
  { gradePay: 1900, level: "L-3", scale: "5200-20200" },
  { gradePay: 2000, level: "L-4", scale: "5200-20200" },
  { gradePay: 2400, level: "L-5", scale: "5200-20200" },
  { gradePay: 2400, level: "L-6", scale: "5200-20200" },
  { gradePay: 2400, level: "L-7", scale: "5200-20200" },
  { gradePay: 2800, level: "L-8", scale: "5200-20200" },
  { gradePay: 2800, level: "L-9", scale: "5200-20200" },
  { gradePay: 3600, level: "L-10", scale: "9300-34800" },
  { gradePay: 4200, level: "L-11", scale: "9300-34800" },
  { gradePay: 4800, level: "L-12", scale: "9300-34800" },
  { gradePay: 5400, level: "L-13", scale: "9300-34800" },
  { gradePay: 5400, level: "L-14", scale: "9300-34800" },
  { gradePay: 6000, level: "L-15", scale: "9300-34800" },
  { gradePay: 6600, level: "L-16", scale: "15600-39100" },
  { gradePay: 6800, level: "L-17", scale: "15600-39100" },
  { gradePay: 7200, level: "L-18", scale: "15600-39100" },
  { gradePay: 7600, level: "L-19", scale: "15600-39100" },
  { gradePay: 8200, level: "L-20", scale: "15600-39100" },
  { gradePay: 8700, level: "L-21", scale: "37400-67000" },
  { gradePay: 8900, level: "L-22", scale: "37400-67000" },
  { gradePay: 9500, level: "L-23", scale: "37400-67000" },
  { gradePay: 10000, level: "L-24", scale: "37400-67000" },
];

const LEVEL_OPTIONS = LEVEL_FIXED_PAY_ROWS.map((row) => row.level);

// Grade pay mapping effective from 01.07.2013 (pre-2013 -> post-01.07.2013)
// Source: Sixth Pay Commission revised pay structure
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
  3600: 4200, // pre-2013 GP 3600 (table 11) maps to post-2013 GP 4200 (table 11)
  4200: 4800,
};

function addYears(date: Date, years: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setFullYear(next.getFullYear() + years);
  return next;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function getFixedPayForDate(row: ProbationFixedPayRow, date: Date): { fixedPay: number; effectiveLabel: string } | null {
  if (date >= new Date(2015, 6, 1)) return { fixedPay: row.fixed2015, effectiveLabel: "w.e.f. 01.07.2015" };
  if (date >= new Date(2014, 8, 1)) return { fixedPay: row.fixed2014, effectiveLabel: "w.e.f. 01.09.2014" };
  if (date >= new Date(2013, 6, 1)) return { fixedPay: row.fixed2013, effectiveLabel: "w.e.f. 01.07.2013" };
  if (date >= new Date(2008, 8, 1)) return row.fixed2008 ? { fixedPay: row.fixed2008, effectiveLabel: "01.09.2008 to 30.06.2013" } : null;
  return row.fixed2006 ? { fixedPay: row.fixed2006, effectiveLabel: "01.01.2006 to 31.08.2008" } : null;
}

function sortRowsForDate(rows: ProbationFixedPayRow[], date: Date): ProbationFixedPayRow[] {
  return [...rows].sort((left, right) => {
    const leftPay = getFixedPayForDate(left, date)?.fixedPay ?? Number.MAX_SAFE_INTEGER;
    const rightPay = getFixedPayForDate(right, date)?.fixedPay ?? Number.MAX_SAFE_INTEGER;
    if (leftPay !== rightPay) return leftPay - rightPay;
    return Number.parseFloat(left.tableNo) - Number.parseFloat(right.tableNo);
  });
}

// When multiple levels share the same post-2013 grade pay, each has a different pre-2013 grade pay
// e.g. GP 2400 → L-5 (pre-2013 GP 1850), L-6 (pre-2013 GP 1900), L-7 (pre-2013 GP 2000)
const LEVEL_PRE2013_GP: Record<string, number> = {
  "L-5": 1900, "L-6": 2000, "L-7": 2100,
  "L-8": 2400, "L-9": 2800,
  "L-13": 5400, "L-14": 5400, // same pre-2013 GP, different table
};

function resolveRow(gradePay: number, startDate: Date, selectedLevel?: string): ProbationFixedPayRow | null {
  let matches: ProbationFixedPayRow[];
  
  const isPost2013 = startDate >= new Date(2013, 6, 1);
  
  // Level-based pre-2013 GP mapping is only used when we're in post-2013 regime
  // (multiple levels can share the same post-2013 GP, e.g. GP 2400 → L-5/L-6/L-7).
  // For dates before 01.07.2013, match directly by pre-2013 grade pay (the selected gp IS the pre-2013 gp).
  if (isPost2013 && selectedLevel && LEVEL_PRE2013_GP[selectedLevel]) {
    const preGp = LEVEL_PRE2013_GP[selectedLevel];
    matches = PROBATION_FIXED_PAY_ROWS.filter((row) => row.pre2013GradePay === preGp);
  } else {
    matches = PROBATION_FIXED_PAY_ROWS.filter((row) =>
      isPost2013 ? row.post2013GradePay === gradePay : row.pre2013GradePay === gradePay
    );
  }
  
  if (!matches.length) return null;
  return sortRowsForDate(matches, startDate)[0];
}

function resolvePeriodRow(baseRow: ProbationFixedPayRow, periodStart: Date): { row: ProbationFixedPayRow; gradePayUsed: number } | null {
  if (periodStart < new Date(2013, 6, 1)) {
    const gradePayUsed = baseRow.pre2013GradePay;
    return gradePayUsed ? { row: baseRow, gradePayUsed } : null;
  }
  // For post-2013 periods, map the pre-2013 GP to its revised post-2013 GP
  // (e.g. pre-2013 GP 2800 → post-2013 GP 3600) to find the correct post-2013 table
  const preGp = baseRow.pre2013GradePay;
  const revisedGp = (preGp && GRADE_PAY_MAP[preGp]) ? GRADE_PAY_MAP[preGp] : baseRow.post2013GradePay;
  const matches = PROBATION_FIXED_PAY_ROWS.filter((row) => row.post2013GradePay === revisedGp);
  const row = sortRowsForDate(matches, periodStart)[0];
  return row ? { row, gradePayUsed: revisedGp } : null;
}

function buildSixthPayTimeline(row: ProbationFixedPayRow, startDate: Date, levelRow?: LevelFixedPayRow): FixedPayPeriod[] {
  const probationEndDate = addDays(addYears(startDate, 2), -1);

  // If probation extends past 01.01.2016, build sixth pay periods only up to 31.12.2015
  const endDate = SIXTH_PAY_TABLE_END;
  const breakpoints = EFFECTIVE_DATES.filter((date) => date > startDate && date <= endDate);
  const periodStarts = [startDate, ...breakpoints];

  const periods: FixedPayPeriod[] = [];

  for (let index = 0; index < periodStarts.length; index++) {
    const periodStart = periodStarts[index];
    const nextStart = periodStarts[index + 1];
    const periodEnd = nextStart ? addDays(nextStart, -1) : endDate;

    // Skip if period starts after probation ends
    if (periodStart > probationEndDate) break;

    const actualEnd = periodEnd > probationEndDate ? probationEndDate : periodEnd;
    if (periodStart > actualEnd) continue;

    const periodRow = resolvePeriodRow(row, periodStart);
    if (!periodRow) continue;

    const fixedPay = getFixedPayForDate(periodRow.row, periodStart);
    if (!fixedPay) continue;

    periods.push({
      from: periodStart,
      to: actualEnd,
      fixedPay: fixedPay.fixedPay,
      effectiveLabel: fixedPay.effectiveLabel,
      gradePayUsed: periodRow.gradePayUsed,
      tableNo: periodRow.row.tableNo,
    });
  }

  // If probation extends past 01.01.2016, add level-based period(s)
  if (probationEndDate >= SEVENTH_PAY_TABLE_START && levelRow) {
    const seventhStart = startDate >= SEVENTH_PAY_TABLE_START ? startDate : SEVENTH_PAY_TABLE_START;
    
    // Find the last period's end to know where to start
    const lastPeriodEnd = periods.length > 0 ? periods[periods.length - 1].to : addDays(startDate, -1);
    const actualSeventhStart = lastPeriodEnd >= seventhStart ? addDays(lastPeriodEnd, 1) : seventhStart;

    if (actualSeventhStart <= probationEndDate) {
      periods.push({
        from: actualSeventhStart,
        to: probationEndDate,
        fixedPay: levelRow.fixedPay,
        effectiveLabel: "w.e.f. 01.01.2016 (Seventh Pay)",
        level: levelRow.level,
        tableNo: levelRow.level,
      });
    }
  }

  return periods;
}

function buildLevelTimeline(levelRow: LevelFixedPayRow, startDate: Date): FixedPayPeriod[] {
  const probationEndDate = addDays(addYears(startDate, 2), -1);
  return [{
    from: startDate,
    to: probationEndDate,
    fixedPay: levelRow.fixedPay,
    effectiveLabel: "w.e.f. 01.01.2016 (Seventh Pay)",
    level: levelRow.level,
    tableNo: levelRow.level,
  }];
}

function getGradePayOptionsForDate(date: Date | null): number[] {
  if (!date) {
    // Default: show post-2013 values (default date is 01.01.2020)
    return Array.from(new Set(PROBATION_FIXED_PAY_ROWS.map((row) => row.post2013GradePay).filter(Boolean))).sort((a, b) => a - b);
  }
  if (date < new Date(2013, 6, 1)) {
    // Before 01.07.2013: show only pre-2013 (old) grade pays
    return Array.from(new Set(PROBATION_FIXED_PAY_ROWS.map((row) => row.pre2013GradePay).filter((v): v is number => Boolean(v)))).sort((a, b) => a - b);
  }
  // From 01.07.2013 to 31.12.2015: show only post-2013 (revised) grade pays
  return Array.from(new Set(PROBATION_FIXED_PAY_ROWS.map((row) => row.post2013GradePay).filter(Boolean))).sort((a, b) => a - b);
}

export default function ProbationFixedPayCalculatorPage() {
  const [joiningDateInput, setJoiningDateInput] = useState(DEFAULT_DATE_INPUT);
  const [joiningDate, setJoiningDate] = useState(DEFAULT_DATE_ISO);
  const [joiningDateError, setJoiningDateError] = useState("");
  const [gradePay, setGradePay] = useState("1700");
  const [level, setLevel] = useState("L-1");
  const [clientMaxDate, setClientMaxDate] = useState("");
  const datePickerRef = useRef<HTMLInputElement>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const [useLevelSelector, setUseLevelSelector] = useState(true);

  // Set max date on client to avoid hydration mismatch
  useEffect(() => {
    setClientMaxDate(dateToIso(new Date()));
  }, []);

  // Auto-select matching level when grade pay changes (but not when only level changes)
  const prevGradePayRef = useRef(gradePay);
  useEffect(() => {
    if (prevGradePayRef.current === gradePay) return;
    prevGradePayRef.current = gradePay;
    const gpNum = Number(gradePay);
    if (!gpNum) return;
    const mappings = GRADE_PAY_LEVEL_MAPPINGS.filter((m) => m.gradePay === gpNum);
    if (mappings.length > 0) {
      const validLevels = mappings.map((m) => m.level);
      if (!validLevels.includes(level)) {
        setLevel(validLevels[0]);
      }
    }
  }, [gradePay, level]);

  const handleDateChange = (value: string) => {
    const cursorPosition = dateInputRef.current?.selectionStart || 0;
    const formatted = formatDateInput(value, joiningDateInput);
    const parsedDate = formatted.length === 10 ? parseLocalDate(formatted) : null;

    setJoiningDateInput(formatted);
    setJoiningDate(parsedDate ? dateToIso(parsedDate) : "");

    if (parsedDate) {
      setUseLevelSelector(parsedDate >= SEVENTH_PAY_TABLE_START);
    }

    setTimeout(() => {
      if (!dateInputRef.current) return;
      const diff = formatted.length - value.length;
      const nextPosition = Math.min(cursorPosition + diff, formatted.length);
      dateInputRef.current.setSelectionRange(nextPosition, nextPosition);
    }, 0);
  };

  const calculation = useMemo((): CalculationResult => {
    const parsedDate = parseLocalDate(joiningDateInput);
    const gradePayNumber = Number(gradePay);

    if (!parsedDate) {
      return { error: "Please enter appointment date in DD/MM/YYYY format.", row: null, timeline: [], regime: null };
    }

    if (parsedDate < MIN_DATE) {
      return { error: "This calculator applies from 01.01.2006 onwards only.", row: null, timeline: [], regime: null };
    }

    if (parsedDate >= SEVENTH_PAY_TABLE_START) {
      // Seventh Pay regime: level-based
      const levelRow = LEVEL_FIXED_PAY_ROWS.find((r) => r.level === level);
      if (!levelRow) {
        return { error: `Level ${level} not found in fixed pay data.`, row: null, timeline: [], regime: "seventh" };
      }
      const timeline = buildLevelTimeline(levelRow, parsedDate);
      return { error: null, row: levelRow, timeline, regime: "seventh" };
    }

    // Sixth Pay regime: grade pay based with possible extension into 7th CPC
    if (!gradePayNumber) {
      return { error: "Please select a grade pay.", row: null, timeline: [], regime: "sixth" };
    }

    const row = resolveRow(gradePayNumber, parsedDate, level);
    if (!row) {
      return { error: `Grade pay ${formatCurrency(gradePayNumber)} is not available for this date in the probation fixed pay table.`, row: null, timeline: [], regime: "sixth" };
    }

    // Determine the level for 7th CPC period (if probation extends past 01.01.2016)
    const probationEndDate = addDays(addYears(parsedDate, 2), -1);
    let levelRow: LevelFixedPayRow | undefined;
    if (probationEndDate >= SEVENTH_PAY_TABLE_START) {
      // Find level from post-2013 grade pay
      const gp = row.post2013GradePay;
      const mappings = GRADE_PAY_LEVEL_MAPPINGS.filter((m) => m.gradePay === gp);
      if (mappings.length > 0) {
        const resolvedLevel = mappings.find((m) => m.level === level) ? level : mappings[0].level;
        levelRow = LEVEL_FIXED_PAY_ROWS.find((r) => r.level === resolvedLevel);
      }
    }

    const timeline = buildSixthPayTimeline(row, parsedDate, levelRow);
    if (!timeline.length) {
      return { error: "Fixed pay is not available for this date/grade pay combination.", row, timeline: [], regime: "sixth" };
    }

    // Regime reflects the appointment date, not whether probation extends into 7th CPC
    return { error: null, row, timeline, regime: "sixth" };
  }, [gradePay, level, joiningDateInput]);

  const currentFixedPay = calculation.timeline[0]?.fixedPay ?? null;
  const selectedDate = parseLocalDate(joiningDateInput);
  const completionDate = selectedDate ? addDays(addYears(selectedDate, 2), -1) : null;
  const currentGradePayOptions = useMemo(() => getGradePayOptionsForDate(selectedDate ?? null), [selectedDate]);
  // Track regime transitions (pre-2013 ↔ post-2013) to apply grade pay mapping
  const prevRegimeRef = useRef<"pre" | "post" | null>(null);
  useEffect(() => {
    if (!selectedDate) return;
    const newRegime = selectedDate >= new Date(2013, 6, 1) ? "post" : "pre";
    const oldRegime = prevRegimeRef.current;
    prevRegimeRef.current = newRegime;
    const gpNum = Number(gradePay);

    // Moving from pre-2013 to post-2013: apply GRADE_PAY_MAP
    if (oldRegime === "pre" && newRegime === "post" && GRADE_PAY_MAP[gpNum]) {
      const mapped = GRADE_PAY_MAP[gpNum];
      if (currentGradePayOptions.includes(mapped)) {
        setGradePay(String(mapped));
        return;
      }
    }
    // Current GP not valid in new options: reset to first available
    if (currentGradePayOptions.length > 0 && !currentGradePayOptions.includes(gpNum)) {
      setGradePay(String(currentGradePayOptions[0]));
    }
  }, [currentGradePayOptions, gradePay, selectedDate]);

  const maxDate = clientMaxDate;

  return (
    <article className="prose prose-sm sm:prose-base prose-slate dark:prose-invert max-w-4xl mx-auto">
      <div className="space-y-2">
        <div>
          <h1>Probation Fixed Pay Calculator</h1>
          <p className="text-gray-600 dark:text-gray-400">
            Calculate probation fixed remuneration for appointments from 01.01.2006 onwards.
          </p>
        </div>

        <div className="not-prose rounded-xl bg-blue-50 dark:bg-blue-950 border-l-4 border-blue-500 p-3 shadow-md">
          <p className="text-blue-900 dark:text-blue-100 font-medium text-base">
            Uses the{" "}
            <a href={SOURCE_PDF} className="font-bold underline">
              Sixth Pay Commission Probation Fixed Pay table
            </a>
            {" "}for 01.01.2006 to 31.12.2015 (grade pay based), and level-based fixed pay values for 01.01.2016 onwards.
          </p>
        </div>

        <div className="not-prose space-y-3">
          <h3 className="text-xl font-bold mb-2 text-gray-900 dark:text-gray-50">Probation Details</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="probation-date" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                Appointment / Probation Start Date <span className="text-red-500">*</span>
              </label>
              <div className="relative group">
                <input
                  ref={dateInputRef}
                  id="probation-date"
                  type="text"
                  value={joiningDateInput}
                  onChange={(event) => handleDateChange(event.target.value)}
                  onBlur={() => setJoiningDateError(validateDateInput(joiningDateInput).replace("Joining date", "Appointment date"))}
                  onFocus={() => setJoiningDateError("")}
                  placeholder="DD/MM/YYYY"
                  maxLength={10}
                  className="w-full px-0 py-2 pr-10 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none transition-[border-color,border-width] duration-300 focus:border-blue-600 dark:focus:border-blue-400 focus:border-b-4 appearance-none"
                />
                <input
                  ref={datePickerRef}
                  type="date"
                  value={joiningDate}
                  min={dateToIso(MIN_DATE)}
                  max={maxDate}
                  className="absolute opacity-0 w-0 h-0 pointer-events-none"
                  onChange={(event) => {
                    if (!event.target.value) return;
                    const parsed = parseLocalDate(event.target.value);
                    if (parsed) {
                      setUseLevelSelector(parsed >= SEVENTH_PAY_TABLE_START);
                    }
                    setJoiningDate(event.target.value);
                    setJoiningDateInput(isoToDisplayDate(event.target.value));
                    setJoiningDateError("");
                  }}
                  style={{ colorScheme: "light dark" }}
                />
                <button
                  type="button"
                  onClick={() => datePickerRef.current?.showPicker?.()}
                  className="absolute right-0 bottom-2 text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                  aria-label="Open calendar"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </button>
                <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-blue-600 to-blue-400 dark:from-blue-400 dark:to-blue-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
              </div>
              {joiningDateError ? (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1 font-medium">⚠️ {joiningDateError}</p>
              ) : (
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Valid dates: 01.01.2006 to present.</p>
              )}
            </div>

            <div className="min-w-0">
              {useLevelSelector ? (
                <>
                  <label htmlFor="pay-level" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                    Pay Level <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="pay-level"
                    value={level}
                    onChange={(event) => setLevel(event.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
                    style={{ colorScheme: "light dark" }}
                  >
                    {LEVEL_OPTIONS.map((option) => {
                      const gpMapping = GRADE_PAY_LEVEL_MAPPINGS.find((m) => m.level === option);
                      return (
                        <option key={option} value={option}>
                          {option} — {formatCurrency(LEVEL_FIXED_PAY_ROWS.find((r) => r.level === option)?.fixedPay ?? 0)}{gpMapping ? ` (GP: ${formatCurrency(gpMapping.gradePay)})` : ""}
                        </option>
                      );
                    })}
                  </select>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    Select the pay level as per Seventh Pay Commission applicable from 01.01.2016.
                  </p>
                </>
              ) : (
                <>
                  <label htmlFor="grade-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                    Grade Pay (Sixth Pay Commission) <span className="text-red-500">*</span>
                  </label>
                  <div className="space-y-2">
                    <select
                      id="grade-pay"
                      value={gradePay}
                      onChange={(event) => setGradePay(event.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
                      style={{ colorScheme: "light dark" }}
                    >
                      {currentGradePayOptions.map((option) => (
                        <option key={option} value={option}>
                          {formatCurrency(option)}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      {selectedDate && selectedDate < new Date(2013, 6, 1)
                        ? "Before 01.07.2013: based on pre-revised (old) grade pay."
                        : "From 01.07.2013 onwards: based on revised grade pay (post 6th CPC)."}
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>
          {/* Level radio buttons - full width below both columns */}
          {(() => {
            const gpNum = Number(gradePay);
            if (!gpNum || useLevelSelector) return null;
            const mappings = GRADE_PAY_LEVEL_MAPPINGS.filter((m) => m.gradePay === gpNum);
            if (mappings.length <= 1) return null;
            const theDate = parseLocalDate(joiningDateInput);
            if (!theDate) return null;
            const probationEnd = addDays(addYears(theDate, 2), -1);
            if (probationEnd < SEVENTH_PAY_TABLE_START) return null;
            return (
              <div className="bg-gradient-to-r from-indigo-50 to-blue-50 dark:from-indigo-950 dark:to-blue-950 rounded-xl border border-indigo-200 dark:border-indigo-800 shadow-sm overflow-hidden">
                <div className="px-4 py-2 bg-indigo-100 dark:bg-indigo-900/60 border-b border-indigo-200 dark:border-indigo-800">
                  <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 uppercase tracking-wide">
                    📋 7th CPC Level for GP {formatCurrency(gpNum)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 p-3">
                  {mappings.map((m) => {
                    const levelRow = LEVEL_FIXED_PAY_ROWS.find((r) => r.level === m.level);
                    const isSelected = level === m.level;
                    return (
                      <label
                        key={m.level}
                        className={`flex items-center gap-2 px-4 py-2.5 rounded-lg cursor-pointer transition-all duration-200 border-2 select-none ${
                          isSelected
                            ? 'border-indigo-500 dark:border-indigo-400 bg-white dark:bg-indigo-900/60 shadow-md scale-[1.02]'
                            : 'border-gray-200 dark:border-gray-700 bg-white/80 dark:bg-gray-800/80 hover:border-indigo-300 dark:hover:border-indigo-600 hover:shadow-sm'
                        }`}
                      >
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors ${
                          isSelected
                            ? 'border-indigo-500 dark:border-indigo-400'
                            : 'border-gray-400 dark:border-gray-500'
                        }`}>
                          {isSelected && <div className="w-2 h-2 rounded-full bg-indigo-500 dark:bg-indigo-400" />}
                        </div>
                        <input
                          type="radio"
                          name="seventh-level-gp"
                          value={m.level}
                          checked={isSelected}
                          onChange={() => setLevel(m.level)}
                          className="sr-only"
                        />
                        <span className="text-sm font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap">
                          {m.level}
                        </span>
                        <span className="text-sm font-bold text-green-700 dark:text-green-300 whitespace-nowrap">
                          {formatCurrency(levelRow?.fixedPay ?? 0)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>

        {(() => {
          if (calculation.error) {
            return (
              <div className="not-prose rounded-xl bg-red-50 dark:bg-red-950 border-l-4 border-red-500 p-3 shadow-md">
                <p className="text-red-900 dark:text-red-100 font-medium text-base flex items-center gap-3">
                  <span className="text-xl">⚠️</span>
                  {calculation.error}
                </p>
              </div>
            );
          }

          if (!calculation.timeline.length || !currentFixedPay || calculation.regime === null) {
            return null;
          }

          const { regime, row, timeline } = calculation;

          return (
            <section className="not-prose space-y-3">
              <div className="rounded-xl bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950 border-2 border-green-500 p-3 sm:p-4 shadow-lg">
                <p className="text-gray-600 dark:text-gray-300 font-medium mb-0">FIXED PAY FROM APPOINTMENT DATE</p>
                <h2 className="text-4xl sm:text-5xl font-bold text-green-700 dark:text-green-300 leading-tight">
                  {formatCurrency(currentFixedPay)}
                </h2>
                <p className="text-gray-600 dark:text-gray-300 mt-1">
                  {regime === "seventh" ? (
                    <>
                      Level {timeline[0]?.level ?? (row as LevelFixedPayRow).level} | Fixed Pay: <span className="font-bold text-gray-900 dark:text-gray-50">{formatCurrency(currentFixedPay)}</span>
                      {completionDate ? <> | Up to: <span className="font-bold text-gray-900 dark:text-gray-50">{formatDate(completionDate)}</span></> : null}
                    </>
                  ) : (
                    <>
                      Table {(row as ProbationFixedPayRow).tableNo} | Pay Scale: <span className="font-bold text-gray-900 dark:text-gray-50">{(row as ProbationFixedPayRow).payScale}</span>
                      {completionDate ? <> | Up to: <span className="font-bold text-gray-900 dark:text-gray-50">{formatDate(completionDate)}</span></> : null}
                    </>
                  )}
                </p>
              </div>

              <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-3 shadow-md">
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-2">Fixed Pay During Probation</h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                        <th className="border border-gray-200 dark:border-gray-700 px-3 py-2 text-left font-semibold">From</th>
                        <th className="border border-gray-200 dark:border-gray-700 px-3 py-2 text-left font-semibold">To</th>
                        <th className="border border-gray-200 dark:border-gray-700 px-3 py-2 text-left font-semibold">Level / GP</th>
                        <th className="border border-gray-200 dark:border-gray-700 px-3 py-2 text-right font-semibold">Fixed Pay</th>
                        <th className="border border-gray-200 dark:border-gray-700 px-3 py-2 text-left font-semibold">Reference</th>
                      </tr>
                    </thead>
                    <tbody>
                      {timeline.map((period, index) => (
                        <tr key={`${period.from.toISOString()}-${period.fixedPay}`} className={index % 2 === 0 ? "bg-white dark:bg-gray-900" : "bg-gray-50 dark:bg-gray-800"}>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-2 font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap">{formatDate(period.from)}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-2 text-gray-800 dark:text-gray-200 whitespace-nowrap">{formatDate(period.to)}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-2 font-mono text-gray-800 dark:text-gray-200 whitespace-nowrap">
                            {period.level ? period.level : period.gradePayUsed ? `GP: ${formatCurrency(period.gradePayUsed)}` : "-"}
                          </td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-2 text-right font-mono font-bold text-green-700 dark:text-green-300 whitespace-nowrap">{formatCurrency(period.fixedPay)}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-2 text-gray-800 dark:text-gray-200 whitespace-nowrap">Table {period.tableNo} | {period.effectiveLabel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Show grade pay details expandable section when the row is a ProbationFixedPayRow */}
              {row && "pre2013GradePay" in row && (row as ProbationFixedPayRow).pre2013GradePay && (
                <details className="not-prose rounded-lg bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 overflow-hidden">
                  <summary className="px-4 py-3 text-sm font-semibold text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors select-none">
                    ℹ️ Grade Pay Details (6th CPC — for reference)
                  </summary>
                  <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-700">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-lg bg-white dark:bg-gray-800 p-3 border border-gray-200 dark:border-gray-700">
                        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mb-0.5">Old Grade Pay (before 01.07.2013)</p>
                        <p className="text-lg font-bold text-gray-900 dark:text-gray-50">{formatCurrency((row as ProbationFixedPayRow).pre2013GradePay!)}</p>
                      </div>
                      <div className="rounded-lg bg-white dark:bg-gray-800 p-3 border border-gray-200 dark:border-gray-700">
                        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mb-0.5">Revised Grade Pay (w.e.f. 01.07.2013)</p>
                        <p className="text-lg font-bold text-blue-700 dark:text-blue-300">
                          {formatCurrency(GRADE_PAY_MAP[(row as ProbationFixedPayRow).pre2013GradePay!] ?? (row as ProbationFixedPayRow).post2013GradePay)}
                        </p>
                      </div>
                    </div>
                  </div>
                </details>
              )}

              {/* Explanation */}
              <div className="not-prose rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-950 dark:to-indigo-950 border border-blue-200 dark:border-blue-800 p-4">
                <h4 className="text-sm font-bold text-gray-900 dark:text-gray-50 mb-2">📘 How Probation Fixed Pay Works</h4>
                <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
                  During the 2-year probation period, a government employee receives a <strong>fixed monthly remuneration</strong> instead of a regular pay scale. 
                  This fixed pay changes over time based on the applicable pay commission revisions:
                </p>
                <ul className="text-xs text-gray-700 dark:text-gray-300 space-y-1.5 mt-2 list-disc pl-4">
                  <li>
                    <strong>Before 01.01.2016 (6th CPC):</strong> Fixed pay is determined by the <strong>grade pay</strong> and the appointment date, 
                    with revisions effective from 01.09.2008, 01.07.2013, 01.09.2014, and 01.07.2015.
                  </li>
                  <li>
                    <strong>From 01.01.2016 onwards (7th CPC):</strong> The concept of grade pay was replaced by the <strong>Pay Matrix Level</strong> system. 
                    Fixed pay is determined by the Level (L-1 to L-24) corresponding to the pre-revised grade pay.
                  </li>
                  <li>
                    <strong>Appointments spanning the cutover:</strong> If your probation period started before 01.01.2016 but continues past it, 
                    the table above shows both regimes — 6th CPC fixed pay up to 31.12.2015, followed by 7th CPC level-based fixed pay from 01.01.2016 onwards.
                  </li>
                </ul>
              </div>

            </section>
          );
        })()}
      </div>
    </article>
  );
}
