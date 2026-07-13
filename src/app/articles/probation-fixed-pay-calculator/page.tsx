"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CalendarMonthRoundedIcon from "@mui/icons-material/CalendarMonthRounded";
import DeleteRoundedIcon from "@mui/icons-material/DeleteRounded";
import KeyboardArrowLeftRoundedIcon from "@mui/icons-material/KeyboardArrowLeftRounded";
import KeyboardArrowRightRoundedIcon from "@mui/icons-material/KeyboardArrowRightRounded";
import {
  Box,
  Button,
  Divider,
  IconButton,
  InputAdornment,
  MenuItem,
  Popover,
  Stack,
  TextField,
  Typography,
  ThemeProvider,
  createTheme,
} from "@mui/material";
import { dateToIso, formatDateInput, isoToDisplayDate, parseInputDate, parseLocalDate, validateDateInput } from "@/lib/date-utils";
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

const SOURCE_PDF = "/files/rules/pay-scale-rules/probation/probationpay.pdf";
const EOL_RULE_PDF = "/files/rules/pay-scale-rules/probation/20191025_F-RULES-8405-25102019.pdf";
const SIXTH_PAY_TABLE_END = new Date(2015, 11, 31);
const SEVENTH_PAY_TABLE_START = new Date(2016, 0, 1);
const DEFAULT_DATE_INPUT = "01/01/2020";
const DEFAULT_DATE_ISO = "2020-01-01";
const MIN_DATE = new Date(2006, 0, 1);

// Extraordinary Leave (EOL) probation-extension rule boundaries (FD Order dated 25.10.2019)
// Rule: The rule is determined by when the leave BEGINS, not when it ends.
// A single continuous leave spell is NOT split into different rule periods.
const EOL_BOUNDARY_2014 = new Date(2014, 5, 11); // 11.06.2014
const EOL_BOUNDARY_2019 = new Date(2019, 7, 8); // 08.08.2019
const EOL_THREE_MONTHS_DAYS = 90; // 3 months threshold (pre 11.06.2014)
const EOL_ONE_MONTH_DAYS = 30; // 1 month threshold (11.06.2014 to 07.08.2019)

type EolPeriod = { from: string; to: string };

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
const GRADE_PAY_MAP: Record<number, number> = {
  1300: 1700, 1400: 1700, 1650: 1750, 1800: 1900, 1850: 2000,
  1900: 2000, 2000: 2400, 2100: 2400, 2400: 2800, 2800: 3600,
  3200: 4200, 3600: 4200, 4200: 4800,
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

function countEolDays(from: Date, to: Date): number {
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.floor((to.getTime() - from.getTime()) / msPerDay) + 1;
}

type EolSegment = { start: Date; end: Date; rule: "pre2014" | "mid" | "post2019" };

/**
 * Determine the EOL rule based on when the leave BEGINS.
 * A single continuous leave spell follows ONE rule throughout,
 * even if it spans across rule change dates.
 */
function ruleForEolStartDate(startDate: Date): EolSegment["rule"] {
  if (startDate < EOL_BOUNDARY_2014) return "pre2014";
  if (startDate < EOL_BOUNDARY_2019) return "mid";
  return "post2019";
}

/**
 * Calculate probation extension for an EOL period.
 * 
 * RULE APPLICATION (per FD Order 25.10.2019 clarification):
 * - Leave begins before 11.06.2014 → Entire leave spell follows 3-month rule
 * - Leave begins between 11.06.2014 and 07.08.2019 → Entire leave spell follows 1-month rule
 * - Leave begins on or after 08.08.2019 → Entire leave spell follows full EOL counts rule
 * 
 * IMPORTANT: A single continuous leave spell is NOT split into different rule periods
 * just because the Government amended the rules while the employee was already on leave.
 */
function extensionForEolPeriod(from: Date, to: Date): { extension: number; segments: EolSegment[] } {
  // Determine the rule based on the START date of the EOL period
  const rule = ruleForEolStartDate(from);
  
  // Create a single segment for the entire period (not split at boundaries)
  const segments: EolSegment[] = [{ start: from, end: to, rule }];
  
  const days = countEolDays(from, to);
  let extension = 0;
  
  if (rule === "pre2014") {
    // Pre-11.06.2014: 3-month rule - only days beyond 90 count
    extension = Math.max(0, days - EOL_THREE_MONTHS_DAYS);
  } else if (rule === "mid") {
    // 11.06.2014 to 07.08.2019: 1-month rule - only days beyond 30 count
    extension = Math.max(0, days - EOL_ONE_MONTH_DAYS);
  } else {
    // Post-08.08.2019: Full EOL counts rule - all days count if > 30 days
    extension = days > EOL_ONE_MONTH_DAYS ? days : 0;
  }
  
  return { extension, segments };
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

function resolveRow(gradePay: number, startDate: Date): ProbationFixedPayRow | null {
  const isPost2013 = startDate >= new Date(2013, 6, 1);
  const matches = PROBATION_FIXED_PAY_ROWS.filter((row) =>
    isPost2013 ? row.post2013GradePay === gradePay : row.pre2013GradePay === gradePay
  );
  if (!matches.length) return null;
  return sortRowsForDate(matches, startDate)[0];
}

function getEffectivePost2013GradePay(row: ProbationFixedPayRow): number {
  const rawPost2013 = row.post2013GradePay;
  const inheritPre2013 = row.pre2013GradePay !== undefined && row.pre2013GradePay === rawPost2013;
  return inheritPre2013 ? (GRADE_PAY_MAP[rawPost2013] ?? rawPost2013) : rawPost2013;
}

function resolvePeriodRow(baseRow: ProbationFixedPayRow, periodStart: Date): { row: ProbationFixedPayRow; gradePayUsed: number } | null {
  if (periodStart < new Date(2013, 6, 1)) {
    const gradePayUsed = baseRow.pre2013GradePay;
    return gradePayUsed ? { row: baseRow, gradePayUsed } : null;
  }
  const mappedGradePay = getEffectivePost2013GradePay(baseRow);
  const gradePayUsed = mappedGradePay;
  const matches = PROBATION_FIXED_PAY_ROWS.filter((row) => row.post2013GradePay === mappedGradePay);
  const row = sortRowsForDate(matches, periodStart)[0];
  return row ? { row, gradePayUsed } : null;
}

function buildSixthPayTimeline(row: ProbationFixedPayRow, startDate: Date, levelRow?: LevelFixedPayRow, probationEndDate?: Date): FixedPayPeriod[] {
  const actualProbationEndDate = probationEndDate ?? addDays(addYears(startDate, 2), -1);
  const endDate = SIXTH_PAY_TABLE_END;
  const breakpoints = EFFECTIVE_DATES.filter((date) => date > startDate && date <= endDate);
  const periodStarts = [startDate, ...breakpoints];
  const periods: FixedPayPeriod[] = [];

  for (let index = 0; index < periodStarts.length; index++) {
    const periodStart = periodStarts[index];
    const nextStart = periodStarts[index + 1];
    const periodEnd = nextStart ? addDays(nextStart, -1) : endDate;
    if (periodStart > actualProbationEndDate) break;
    const actualEnd = periodEnd > actualProbationEndDate ? actualProbationEndDate : periodEnd;
    if (periodStart > actualEnd) continue;
    const periodRow = resolvePeriodRow(row, periodStart);
    if (!periodRow) continue;
    const fixedPay = getFixedPayForDate(periodRow.row, periodStart);
    if (!fixedPay) continue;
    periods.push({
      from: periodStart, to: actualEnd, fixedPay: fixedPay.fixedPay,
      effectiveLabel: fixedPay.effectiveLabel, gradePayUsed: periodRow.gradePayUsed, tableNo: periodRow.row.tableNo,
    });
  }

  if (actualProbationEndDate >= SEVENTH_PAY_TABLE_START && levelRow) {
    const seventhStart = startDate >= SEVENTH_PAY_TABLE_START ? startDate : SEVENTH_PAY_TABLE_START;
    const lastPeriodEnd = periods.length > 0 ? periods[periods.length - 1].to : addDays(startDate, -1);
    const actualSeventhStart = lastPeriodEnd >= seventhStart ? addDays(lastPeriodEnd, 1) : seventhStart;
    if (actualSeventhStart <= actualProbationEndDate) {
      periods.push({
        from: actualSeventhStart, to: actualProbationEndDate, fixedPay: levelRow.fixedPay,
        effectiveLabel: "w.e.f. 01.01.2016 (Seventh Pay)", level: levelRow.level, tableNo: levelRow.level,
      });
    }
  }
  return periods;
}

function buildLevelTimeline(levelRow: LevelFixedPayRow, startDate: Date, probationEndDate?: Date): FixedPayPeriod[] {
  const actualProbationEndDate = probationEndDate ?? addDays(addYears(startDate, 2), -1);
  return [{
    from: startDate, to: actualProbationEndDate, fixedPay: levelRow.fixedPay,
    effectiveLabel: "w.e.f. 01.01.2016 (Seventh Pay)", level: levelRow.level, tableNo: levelRow.level,
  }];
}

function getGradePayOptionsForDate(date: Date | null): number[] {
  if (!date) {
    return Array.from(new Set(PROBATION_FIXED_PAY_ROWS.map((row) => row.post2013GradePay).filter(Boolean))).sort((a, b) => a - b);
  }
  if (date < new Date(2013, 6, 1)) {
    return Array.from(new Set(PROBATION_FIXED_PAY_ROWS.map((row) => row.pre2013GradePay).filter((v): v is number => Boolean(v)))).sort((a, b) => a - b);
  }
  return Array.from(new Set(PROBATION_FIXED_PAY_ROWS.map((row) => row.post2013GradePay).filter(Boolean))).sort((a, b) => a - b);
}

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"] as const;
const DOW = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

function monthGrid(y: number, m: number) {
  const start = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const weeks: (number|null)[][] = [[]];
  for (let i = 0; i < start; i++) weeks[0].push(null);
  for (let d = 1; d <= days; d++) {
    if (weeks[weeks.length-1].length === 7) weeks.push([]);
    weeks[weeks.length-1].push(d);
  }
  while (weeks[weeks.length-1].length < 7) weeks[weeks.length-1].push(null);
  return weeks;
}

export default function ProbationFixedPayCalculatorPage() {
  const [isDark, setIsDark] = useState(false);
  
  useEffect(() => {
    // Check initial theme
    const checkTheme = () => {
      const isDarkMode = window.matchMedia("(prefers-color-scheme: dark)").matches;
      setIsDark(isDarkMode);
    };
    
    checkTheme();
    
    // Listen for theme changes
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = (e: MediaQueryListEvent) => setIsDark(e.matches);
    mediaQuery.addEventListener("change", handleChange);
    
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);
  
  const [joiningDateInput, setJoiningDateInput] = useState(DEFAULT_DATE_INPUT);
  const [joiningDate, setJoiningDate] = useState(DEFAULT_DATE_ISO);
  const [joiningDateError, setJoiningDateError] = useState("");
  const [gradePay, setGradePay] = useState("1700");
  const [level, setLevel] = useState("L-1");
  const dateInputRef = useRef<HTMLInputElement>(null);
  const [useLevelSelector, setUseLevelSelector] = useState(true);
  const [showEolSection, setShowEolSection] = useState(false);

  // MUI Popover calendar state for appointment date
  const [calAnchorEl, setCalAnchorEl] = useState<HTMLElement | null>(null);
  const [calYear, setCalYear] = useState(2020);
  const [calMonth, setCalMonth] = useState(0);
  const [calView, setCalView] = useState<"days" | "months" | "years">("days");
  const [calYearRangeStart, setCalYearRangeStart] = useState(2000);

  const openCal = Boolean(calAnchorEl);
  const handleCalClose = useCallback(() => {
    setCalAnchorEl(null);
    setCalView("days");
  }, []);

  // Extraordinary Leave (EOL) periods — multiple from/to ranges
  const [eolPeriods, setEolPeriods] = useState<EolPeriod[]>([{ from: "", to: "" }]);
  const eolInputRefs = useRef<Array<Array<HTMLInputElement | null>>>([]);

  // Calendar popover state for EOL fields (index, field)
  const [eolCalOpen, setEolCalOpen] = useState<{ index: number; field: "from" | "to" } | null>(null);
  const [eolCalYear, setEolCalYear] = useState(2020);
  const [eolCalMonth, setEolCalMonth] = useState(0);
  const [eolCalView, setEolCalView] = useState<"days" | "months" | "years">("days");
  const [eolCalYearRangeStart, setEolCalYearRangeStart] = useState(2000);
  const eolCalAnchorRef = useRef<HTMLButtonElement | null>(null);

  // When EOL section is enabled for the first time, auto-fill the first period's
  // From date with the appointment date and To date with the same date.
  // When EOL section is disabled, clear all periods.
  useEffect(() => {
    if (!showEolSection) {
      setEolPeriods([{ from: "", to: "" }]);
    } else if (eolPeriods.length === 1 && !eolPeriods[0].from && !eolPeriods[0].to && joiningDateInput.length === 10) {
      // First time enabling — auto-fill from=appointment date, to=from date
      setEolPeriods([{ from: joiningDateInput, to: joiningDateInput }]);
    }
  }, [showEolSection]);
  // Also auto-fill when joining date changes and EOL section is showing with only the first empty row
  useEffect(() => {
    if (showEolSection && eolPeriods.length === 1 && !eolPeriods[0].from && !eolPeriods[0].to && joiningDateInput.length === 10) {
      setEolPeriods([{ from: joiningDateInput, to: joiningDateInput }]);
    }
  }, [joiningDateInput, showEolSection]);

  const updateEolPeriod = (index: number, field: "from" | "to", value: string) => {
    const inputRef = eolInputRefs.current[index]?.[field === "from" ? 0 : 1];
    const cursorPos = inputRef?.selectionStart ?? 0;
    const formatted = formatDateInput(value, eolPeriods[index][field]);
    setEolPeriods((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: formatted };
      return next;
    });
    // Restore cursor position after formatting
    setTimeout(() => {
      if (inputRef) {
        const diff = formatted.length - value.length;
        const nextPos = Math.min(cursorPos + diff, formatted.length);
        inputRef.setSelectionRange(nextPos, nextPos);
      }
    }, 0);
  };

  const addEolPeriod = () => {
    // Don't add if the last period is empty or incomplete
    const lastPeriod = eolPeriods[eolPeriods.length - 1];
    if (lastPeriod && (!lastPeriod.from || !lastPeriod.to)) {
      return; // Don't add if last period is incomplete
    }
    // Prevent adding duplicate same-day periods
    if (lastPeriod && lastPeriod.from && lastPeriod.to && lastPeriod.from === lastPeriod.to) {
      return; // Don't add if last period is a same-day entry
    }
    // Auto-fill the new period's From date with the last period's To date
    const nextFrom = lastPeriod && lastPeriod.to ? lastPeriod.to : "";
    setEolPeriods((prev) => [...prev, { from: nextFrom, to: nextFrom }]);
  };

  const removeEolPeriod = (index: number) => {
    setEolPeriods((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : [{ from: "", to: "" }]));
  };

  // Store the pre-2013 GP when in pre-2013 regime.
  // When date changes to post-2013, schedule a grade pay mapping via setTimeout
  // to avoid React batching overriding our change.
  const pre2013GpTrackerRef = useRef<number | null>(null);
  const prevJoiningDateRef = useRef(joiningDate);
  // Auto-select matching level when grade pay changes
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
    const newJoiningDate = parsedDate ? dateToIso(parsedDate) : "";

    // Detect pre→post-2013 transition and schedule grade pay mapping
    const prevIso = prevJoiningDateRef.current;
    prevJoiningDateRef.current = newJoiningDate;
    if (prevIso && newJoiningDate) {
      const prevDate = parseLocalDate(prevIso);
      const newDate = parseLocalDate(newJoiningDate);
      if (prevDate && newDate && prevDate < new Date(2013, 6, 1) && newDate >= new Date(2013, 6, 1) && pre2013GpTrackerRef.current !== null) {
        const mappedGp = GRADE_PAY_MAP[pre2013GpTrackerRef.current];
        if (mappedGp) {
          // Use setTimeout to escape React's batching and ensure this setState
          // happens after the date-related setState calls
          setTimeout(() => setGradePay(String(mappedGp)), 0);
        }
        pre2013GpTrackerRef.current = null;
      }
    }

    setJoiningDateInput(formatted);
    setJoiningDate(newJoiningDate);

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

  const handleCalDateSelect = useCallback((day: number) => {
    const sel = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const parsed = parseInputDate(sel);
    if (parsed) {
      // Detect pre→post-2013 transition and schedule grade pay mapping
      const prevIso = prevJoiningDateRef.current;
      prevJoiningDateRef.current = sel;
      if (prevIso) {
        const prevDate = parseInputDate(prevIso);
        if (prevDate && parsed && prevDate < new Date(2013, 6, 1) && parsed >= new Date(2013, 6, 1) && pre2013GpTrackerRef.current !== null) {
          const mappedGp = GRADE_PAY_MAP[pre2013GpTrackerRef.current];
          if (mappedGp) {
          setTimeout(() => setGradePay(String(mappedGp)), 0);
          }
          pre2013GpTrackerRef.current = null;
        }
      }
      if (parsed) {
        setUseLevelSelector(parsed >= SEVENTH_PAY_TABLE_START);
      }
      setJoiningDate(sel);
      setJoiningDateInput(isoToDisplayDate(sel));
      setJoiningDateError("");
    }
    setCalAnchorEl(null);
  }, [calYear, calMonth]);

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
      const levelRow = LEVEL_FIXED_PAY_ROWS.find((r) => r.level === level);
      if (!levelRow) {
        return { error: `Level ${level} not found in fixed pay data.`, row: null, timeline: [], regime: "seventh" };
      }
      const timeline = buildLevelTimeline(levelRow, parsedDate);
      return { error: null, row: levelRow, timeline, regime: "seventh" };
    }

    if (!gradePayNumber) {
      return { error: "Please select a grade pay.", row: null, timeline: [], regime: "sixth" };
    }

    const row = resolveRow(gradePayNumber, parsedDate);
    if (!row) {
      return { error: `Grade pay ${formatCurrency(gradePayNumber)} is not available for this date in the probation fixed pay table.`, row: null, timeline: [], regime: "sixth" };
    }

    const probationEndDate = addDays(addYears(parsedDate, 2), -1);
    let levelRow: LevelFixedPayRow | undefined;
    if (probationEndDate >= SEVENTH_PAY_TABLE_START) {
      const gp = getEffectivePost2013GradePay(row);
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

    return { error: null, row, timeline, regime: "sixth" };
  }, [gradePay, level, joiningDateInput]);

  const selectedDate = parseLocalDate(joiningDateInput);
  const completionDate = selectedDate ? addDays(addYears(selectedDate, 2), -1) : null;
  const currentGradePayOptions = useMemo(() => getGradePayOptionsForDate(selectedDate ?? null), [selectedDate]);

  // Compute EOL-based probation extension per the 25.10.2019 FD order.
  // All EOL days are summed together first, then a single rule (based on the
  // earliest EOL start date) is applied to the total to determine the extension.
  // The extension is then applied at once to the original probation end date.
  // 
  // RULE APPLICATION (per FD Order 25.10.2019 clarification):
  // - Leave begins before 11.06.2014 → 3-month rule: total days beyond 90 count
  // - Leave begins between 11.06.2014 and 07.08.2019 → 1-month rule: total days beyond 30 count
  // - Leave begins on or after 08.08.2019 → Full EOL counts rule: all days count if total > 30
  // 
  // IMPORTANT: A single continuous leave spell is NOT split into different rule periods
  // just because the Government amended the rules while the employee was already on leave.
  const eolResult = useMemo(() => {
    let totalEolDays = 0;
    const periodDetails: { from: Date; to: Date; effFrom: Date; effTo: Date; days: number; segments: EolSegment[] }[] = [];
    const errors: string[] = [];
    const appointmentStart = selectedDate;
    let earliestEolStart: Date | null = null;

    eolPeriods.forEach((period, index) => {
      const from = period.from.length === 10 ? parseLocalDate(period.from) : null;
      const to = period.to.length === 10 ? parseLocalDate(period.to) : null;
      if (!period.from && !period.to) {
        errors[index] = "";
        return;
      }
      if (!from || !to) {
        errors[index] = "Enter both dates in DD/MM/YYYY format.";
        return;
      }
      if (appointmentStart && from < appointmentStart) {
        errors[index] = "EOL start date must be on or after the appointment date.";
        return;
      }
      if (to < from) {
        errors[index] = "To date must be on or after From date.";
        return;
      }
      errors[index] = "";

      // Check for duplicate dates or overlapping with previously validated periods
      for (let prevIndex = 0; prevIndex < index; prevIndex++) {
        const prevPeriod = eolPeriods[prevIndex];
        if (prevPeriod.from.length === 10 && prevPeriod.to.length === 10) {
          const prevFrom = parseLocalDate(prevPeriod.from);
          const prevTo = parseLocalDate(prevPeriod.to);
          if (prevFrom && prevTo) {
            // Exact duplicate check
            if (from.getTime() === prevFrom.getTime() && to.getTime() === prevTo.getTime()) {
              errors[index] = "Duplicate EOL period — same dates already entered.";
              return;
            }
            // Overlapping check: two periods overlap if one starts before the other ends
            if (from <= prevTo && to >= prevFrom) {
              errors[index] = "EOL period overlaps with another period.";
              return;
            }
          }
        }
      }

      // Only consider the portion of EOL that falls within the original probation period.
      const effFrom = appointmentStart && from < appointmentStart ? appointmentStart : from;
      const effTo = completionDate && to > completionDate ? completionDate : to;
      if (effTo < effFrom) {
        // EOL entirely outside the probation period — contributes nothing.
        periodDetails.push({ from, to, effFrom: from, effTo: to, days: 0, segments: [] });
        return;
      }

      const days = countEolDays(effFrom, effTo);
      totalEolDays += days;
      periodDetails.push({ from, to, effFrom, effTo, days, segments: [] });

      // Track the earliest EOL start date to determine which rule applies to the total
      if (earliestEolStart === null || effFrom < earliestEolStart) {
        earliestEolStart = effFrom;
      }
    });

    // Apply the rule ONCE based on the earliest EOL start date to the TOTAL EOL days
    let totalExtension = 0;
    if (earliestEolStart !== null && totalEolDays > 0) {
      const rule = ruleForEolStartDate(earliestEolStart);
      if (rule === "pre2014") {
        // Pre-11.06.2014: 3-month rule - only days beyond 90 count
        totalExtension = Math.max(0, totalEolDays - EOL_THREE_MONTHS_DAYS);
      } else if (rule === "mid") {
        // 11.06.2014 to 07.08.2019: 1-month rule - only days beyond 30 count
        totalExtension = Math.max(0, totalEolDays - EOL_ONE_MONTH_DAYS);
      } else {
        // Post-08.08.2019: Full EOL counts rule - all days count if total > 30 days
        totalExtension = totalEolDays > EOL_ONE_MONTH_DAYS ? totalEolDays : 0;
      }
    }

    return { totalEolDays, totalExtension, periodDetails, errors };
  }, [eolPeriods, selectedDate, completionDate]);

  const extendedCompletionDate = completionDate ? addDays(completionDate, eolResult.totalExtension) : null;

  // Build timeline based on extended probation period
  const extendedTimeline = useMemo(() => {
    if (!selectedDate || !extendedCompletionDate) return calculation.timeline;
    if (calculation.regime === "seventh") {
      const levelRow = LEVEL_FIXED_PAY_ROWS.find((r) => r.level === level);
      if (levelRow) {
        return buildLevelTimeline(levelRow, selectedDate, extendedCompletionDate);
      }
      return calculation.timeline;
    }
    if (calculation.regime === "sixth" && calculation.row && "payScale" in calculation.row) {
      const row = calculation.row as ProbationFixedPayRow;
      let levelRow: LevelFixedPayRow | undefined;
      if (extendedCompletionDate >= SEVENTH_PAY_TABLE_START) {
        const gp = getEffectivePost2013GradePay(row);
        const mappings = GRADE_PAY_LEVEL_MAPPINGS.filter((m) => m.gradePay === gp);
        if (mappings.length > 0) {
          const resolvedLevel = mappings.find((m) => m.level === level) ? level : mappings[0].level;
          levelRow = LEVEL_FIXED_PAY_ROWS.find((r) => r.level === resolvedLevel);
        }
      }
      return buildSixthPayTimeline(row, selectedDate, levelRow, extendedCompletionDate);
    }
    return calculation.timeline;
  }, [selectedDate, extendedCompletionDate, calculation.regime, calculation.row, calculation.timeline, level]);

  const currentFixedPay = extendedTimeline[0]?.fixedPay ?? null;
  // Keep pre2013GpTrackerRef in sync
  useEffect(() => {
    if (selectedDate && selectedDate < new Date(2013, 6, 1)) {
      pre2013GpTrackerRef.current = Number(gradePay);
    }
  }, [selectedDate, gradePay]);
  useEffect(() => {
    const gpNum = Number(gradePay);
    if (currentGradePayOptions.length > 0 && !currentGradePayOptions.includes(gpNum)) {
      setGradePay(String(currentGradePayOptions[0]));
    }
  }, [currentGradePayOptions, gradePay]);

  const appointmentGrid = useMemo(() => {
    if (!openCal || calView !== "days") return [];
    return monthGrid(calYear, calMonth);
  }, [openCal, calView, calYear, calMonth]);

  const monthGridData = useMemo(() => {
    if (!openCal || calView !== "months") return [];
    return Array.from({ length: 12 }, (_, i) => i);
  }, [openCal, calView]);

  const yearGridData = useMemo(() => {
    if (!openCal || calView !== "years") return [];
    return Array.from({ length: 12 }, (_, i) => calYearRangeStart + i);
  }, [openCal, calView, calYearRangeStart]);

  const eolYearGridData = useMemo(() => {
    if (!eolCalOpen || eolCalView !== "years") return [];
    return Array.from({ length: 12 }, (_, i) => eolCalYearRangeStart + i);
  }, [eolCalOpen, eolCalView, eolCalYearRangeStart]);

  // Minimum selectable date for the EOL "from" field = appointment date.
  const eolFromMinIso = useMemo(() => (selectedDate ? dateToIso(selectedDate) : null), [selectedDate]);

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
              <label htmlFor="probation-date" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block whitespace-nowrap">
                Appointment/Probation Start Date<span className="text-red-500">*</span>
              </label>
              <TextField
                inputRef={dateInputRef}
                id="probation-date"
                type="text"
                value={joiningDateInput}
                onChange={(event) => handleDateChange(event.target.value)}
                onBlur={() => setJoiningDateError(validateDateInput(joiningDateInput).replace("Joining date", "Appointment date"))}
                onFocus={() => setJoiningDateError("")}
                placeholder="DD/MM/YYYY"
                size="small"
                fullWidth
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end" sx={{ cursor: "pointer" }}>
                        <CalendarMonthRoundedIcon
                          fontSize="small"
                          className="text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400"
                          onClick={(event) => {
                            const parsed = parseLocalDate(joiningDateInput);
                            setCalYear(parsed ? parsed.getFullYear() : 2020);
                            setCalMonth(parsed ? parsed.getMonth() : 0);
                            setCalAnchorEl(event.currentTarget as unknown as HTMLElement);
                          }}
                        />
                      </InputAdornment>
                    ),
                  },
                }}
                sx={{
                  "& .MuiOutlinedInput-root": {
                    borderRadius: "14px",
                    backgroundColor: "transparent",
                    fontWeight: 500,
                    fontSize: "1rem",
                    color: "inherit",
                    "& fieldset": { borderColor: "rgba(148, 163, 184, 0.6)" },
                    "&:hover fieldset": { borderColor: "#3b82f6" },
                    "&.Mui-focused fieldset": { borderColor: "#2563eb", borderWidth: 2 },
                  },
                  "& .MuiOutlinedInput-input": {
                    color: "inherit",
                  },
                }}
              />
              <Popover
                open={openCal}
                anchorEl={calAnchorEl}
                onClose={handleCalClose}
                anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
                transformOrigin={{ vertical: "top", horizontal: "left" }}
                disableScrollLock
                slotProps={{
                  paper: {
                    sx: {
                      mt: 1.5,
                      borderRadius: 4,
                      border: `1px solid ${isDark ? "rgba(59, 130, 246, 0.4)" : "rgba(59, 130, 246, 0.18)"}`,
                      boxShadow: isDark ? "0 24px 80px rgba(0, 0, 0, 0.5)" : "0 24px 80px rgba(15, 23, 42, 0.22)",
                      overflow: "hidden",
                      width: 320,
                      maxWidth: "calc(100vw - 24px)",
                    },
                  },
                }}
              >
                <ThemeProvider theme={createTheme({ palette: { mode: isDark ? "dark" : "light" } })}>
                <Box sx={{ 
                  p: 2.25, 
                  background: isDark 
                    ? "linear-gradient(135deg, rgba(15, 23, 42, 0.95) 0%, rgba(30, 58, 138, 0.95) 100%)"
                    : "linear-gradient(135deg, rgba(239,246,255,1) 0%, rgba(219,234,254,1) 100%)" 
                }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
                    <IconButton
                      onClick={() => {
                        if (calView === "days") {
                          if (calMonth === 0) { setCalYear(y => y - 1); setCalMonth(11); }
                          else setCalMonth(m => m - 1);
                        } else if (calView === "months") {
                          setCalYear(y => y - 1);
                        } else {
                          setCalYearRangeStart(s => s - 12);
                        }
                      }}
                      size="small"
                      sx={{ 
                        border: `1px solid ${isDark ? "rgba(251, 191, 36, 0.6)" : "rgba(147, 197, 253, 0.7)"}`, 
                        bgcolor: isDark ? "#1e40af" : "white",
                        color: isDark ? "#fbbf24" : "#1d4ed8",
                        "&:hover": {
                          bgcolor: isDark ? "#1e3a8a" : "#f0f9ff",
                          borderColor: isDark ? "rgba(251, 191, 36, 0.8)" : "rgba(147, 197, 253, 0.9)"
                        }
                      }}
                    >
                      <KeyboardArrowLeftRoundedIcon fontSize="small" />
                    </IconButton>
                    <Button
                      onClick={() => {
                        if (calView === "days") setCalView("months");
                        else if (calView === "months") setCalView("years");
                      }}
                      sx={{ 
                        textTransform: "none", 
                        fontWeight: 800, 
                        color: isDark ? "#fbbf24" : "#1d4ed8", 
                        fontSize: "0.75rem", 
                        letterSpacing: "0.15em", 
                        minWidth: 0, 
                        p: 0 
                      }}
                    >
                      {calView === "days" && `${MONTHS[calMonth]} ${calYear}`}
                      {calView === "months" && calYear}
                      {calView === "years" && `${calYearRangeStart} - ${calYearRangeStart + 11}`}
                    </Button>
                    <IconButton
                      onClick={() => {
                        if (calView === "days") {
                          if (calMonth === 11) { setCalYear(y => y + 1); setCalMonth(0); }
                          else setCalMonth(m => m + 1);
                        } else if (calView === "months") {
                          setCalYear(y => y + 1);
                        } else {
                          setCalYearRangeStart(s => s + 12);
                        }
                      }}
                      size="small"
                      sx={{ 
                        border: `1px solid ${isDark ? "rgba(251, 191, 36, 0.6)" : "rgba(147, 197, 253, 0.7)"}`, 
                        bgcolor: isDark ? "#1e40af" : "white",
                        color: isDark ? "#fbbf24" : "#1d4ed8",
                        "&:hover": {
                          bgcolor: isDark ? "#1e3a8a" : "#f0f9ff",
                          borderColor: isDark ? "rgba(251, 191, 36, 0.8)" : "rgba(147, 197, 253, 0.9)"
                        }
                      }}
                    >
                      <KeyboardArrowRightRoundedIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                  <Divider sx={{ my: 1.5, borderColor: isDark ? "rgba(251, 191, 36, 0.3)" : "rgba(0,0,0,0.1)" }} />
                  {calView === "days" && (
                    <>
                      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)" }}>
                        {DOW.map(d => (
                          <Typography key={d} sx={{ 
                            textAlign: "center", 
                            fontWeight: 700, 
                            color: isDark ? "#fbbf24" : "#2563eb", 
                            fontSize: "0.6rem", 
                            lineHeight: 1.8 
                          }}>
                            {d}
                          </Typography>
                        ))}
                      </Box>
                      {appointmentGrid.map((week, wi) => (
                        <Box key={wi} sx={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)" }}>
                          {week.map((day, di) => {
                            if (!day) return <Box key={`e-${wi}-${di}`} />;
                            const y = calYear;
                            const m = String(calMonth + 1).padStart(2, "0");
                            const d = String(day).padStart(2, "0");
                            const k = `${y}-${m}-${d}`;
                            const sel_ = k === joiningDate;
                            return (
                              <Button key={k} onClick={() => handleCalDateSelect(day)} disableElevation
                                sx={{
                                  minWidth: 0, borderRadius: 1, lineHeight: 1.6, fontWeight: sel_ ? 800 : 500,
                                  fontSize: "0.85rem", p: 0.25,
                                  bgcolor: sel_ ? (isDark ? "#fbbf24" : "#2563eb") : "transparent",
                                  color: sel_ ? (isDark ? "#0f172a" : "#fff") : (isDark ? "#fef3c7" : "#0f172a"),
                                  "&:hover": { 
                                    bgcolor: sel_ ? (isDark ? "#f59e0b" : "#1d4ed8") : (isDark ? "rgba(251, 191, 36, 0.15)" : "rgba(59,130,246,0.1)") 
                                  },
                                }}
                              >
                                {day}
                              </Button>
                            );
                          })}
                        </Box>
                      ))}
                    </>
                  )}
                  {calView === "months" && (
                    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 0.5 }}>
                      {monthGridData.map((m) => (
                        <Button key={m} onClick={() => { setCalMonth(m); setCalView("days"); }} disableElevation
                          sx={{
                            borderRadius: 1, lineHeight: 1.6, fontWeight: 600,
                            fontSize: "0.85rem", p: 0.75,
                            bgcolor: m === calMonth ? (isDark ? "#fbbf24" : "#2563eb") : "transparent",
                            color: m === calMonth ? (isDark ? "#0f172a" : "#fff") : (isDark ? "#fef3c7" : "#0f172a"),
                            "&:hover": { 
                              bgcolor: m === calMonth ? (isDark ? "#f59e0b" : "#1d4ed8") : (isDark ? "rgba(251, 191, 36, 0.15)" : "rgba(59,130,246,0.1)") 
                            },
                          }}
                        >
                          {MONTHS[m]}
                        </Button>
                      ))}
                    </Box>
                  )}
                  {calView === "years" && (
                    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 0.5 }}>
                      {yearGridData.map((y) => (
                        <Button key={y} onClick={() => { setCalYear(y); setCalView("months"); setCalYearRangeStart(Math.floor(y / 12) * 12); }} disableElevation
                          sx={{
                            borderRadius: 1, lineHeight: 1.6, fontWeight: 600,
                            fontSize: "0.85rem", p: 0.75,
                            bgcolor: y === calYear ? (isDark ? "#fbbf24" : "#2563eb") : "transparent",
                            color: y === calYear ? (isDark ? "#0f172a" : "#fff") : (isDark ? "#fef3c7" : "#0f172a"),
                            "&:hover": { 
                              bgcolor: y === calYear ? (isDark ? "#f59e0b" : "#1d4ed8") : (isDark ? "rgba(251, 191, 36, 0.15)" : "rgba(59,130,246,0.1)") 
                            },
                          }}
                        >
                          {y}
                        </Button>
                      ))}
                    </Box>
                  )}
                </Box>
              </ThemeProvider>
              </Popover>
              {joiningDateError ? (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1 font-medium">⚠️ {joiningDateError}</p>
              ) : (
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Valid dates: 01.01.2006 to present.</p>
              )}
            </div>

            <div className="min-w-0">
              {useLevelSelector ? (
                <>
                  <label htmlFor="pay-level" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block whitespace-nowrap">
                    Pay Level<span className="text-red-500">*</span>
                  </label>
                  <TextField
                    id="pay-level"
                    value={level}
                    onChange={(event) => setLevel(event.target.value)}
                    size="small"
                    fullWidth
                    select
                    slotProps={{
                      select: {
                        MenuProps: {
                          disableScrollLock: true,
                          sx: {
                            "& .MuiPaper-root": {
                              bgcolor: isDark ? "#1f2937" : "#ffffff",
                              borderRadius: "12px",
                              border: "1px solid rgba(255,255,255,0.1)",
                              minWidth: "100%",
                              maxHeight: 300,
                              "& .MuiMenuItem-root": {
                                borderRadius: "8px",
                                mx: 0.5,
                                my: 0.5,
                                color: isDark ? "#ffffff" : "#1f2937",
                                fontSize: "0.875rem",
                                "&:hover": { bgcolor: isDark ? "#374151" : "#e5e7eb" },
                                "&.Mui-selected": {
                                  bgcolor: isDark ? "#2563eb" : "#dbeafe",
                                  color: isDark ? "#fff" : "#1e40af",
                                  "&:hover": {
                                    bgcolor: isDark ? "#1e3a8a" : "#bfdbfe",
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    }}
                    sx={{
                      "& .MuiOutlinedInput-root": {
                        borderRadius: "14px",
                        backgroundColor: "transparent",
                        fontWeight: 500,
                        fontSize: "1rem",
                        color: "inherit",
                        "& fieldset": { borderColor: "rgba(148, 163, 184, 0.6)" },
                        "&:hover fieldset": { borderColor: "#3b82f6" },
                        "&.Mui-focused fieldset": { borderColor: "#2563eb", borderWidth: 2 },
                      },
                      "& .MuiOutlinedInput-input": {
                        color: "inherit",
                      },
                    }}
                  >
                    {LEVEL_OPTIONS.map((option) => {
                      const gpMapping = GRADE_PAY_LEVEL_MAPPINGS.find((m) => m.level === option);
                      return (
                        <MenuItem key={option} value={option}>
                          {option} — {formatCurrency(LEVEL_FIXED_PAY_ROWS.find((r) => r.level === option)?.fixedPay ?? 0)}{gpMapping ? ` (GP: ${formatCurrency(gpMapping.gradePay)})` : ""}
                        </MenuItem>
                      );
                    })}
                  </TextField>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    Select the pay level as per Seventh Pay Commission applicable from 01.01.2016.
                  </p>
                </>
              ) : (
                <>
                  <label htmlFor="grade-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block whitespace-nowrap">
                    Grade Pay (Sixth Pay Commission) <span className="text-red-500">*</span>
                  </label>
                  <div className="space-y-2">
                    <TextField
                      id="grade-pay"
                      value={gradePay}
                      onChange={(event) => setGradePay(event.target.value)}
                      size="small"
                      fullWidth
                      select
                      slotProps={{
                        select: {
                          MenuProps: {
                            disableScrollLock: true,
                            sx: {
                              "& .MuiPaper-root": {
                                bgcolor: isDark ? "#1f2937" : "#ffffff",
                                borderRadius: "12px",
                                border: "1px solid rgba(255,255,255,0.1)",
                                minWidth: "100%",
                                maxHeight: 300,
                                "& .MuiMenuItem-root": {
                                  borderRadius: "8px",
                                  mx: 0.5,
                                  my: 0.5,
                                  color: isDark ? "#ffffff" : "#1f2937",
                                  fontSize: "0.875rem",
                                  "&:hover": { bgcolor: isDark ? "#374151" : "#e5e7eb" },
                                  "&.Mui-selected": {
                                  bgcolor: isDark ? "#2563eb" : "#dbeafe",
                                  color: isDark ? "#fff" : "#1e40af",
                                  "&:hover": {
                                    bgcolor: isDark ? "#1e3a8a" : "#bfdbfe",
                                  },
                                },
                                },
                              },
                            },
                          },
                        },
                      }}
                      sx={{
                        "& .MuiOutlinedInput-root": {
                          borderRadius: "14px",
                          backgroundColor: "transparent",
                          fontWeight: 500,
                          fontSize: "1rem",
                          color: "inherit",
                          "& fieldset": { borderColor: "rgba(148, 163, 184, 0.6)" },
                          "&:hover fieldset": { borderColor: "#3b82f6" },
                          "&.Mui-focused fieldset": { borderColor: "#2563eb", borderWidth: 2 },
                        },
                        "& .MuiOutlinedInput-input": {
                          color: "inherit",
                        },
                      }}
                    >
                      {currentGradePayOptions.map((option) => (
                        <MenuItem key={option} value={String(option)}>
                          {formatCurrency(option)}
                        </MenuItem>
                      ))}
                    </TextField>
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
                  <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 uppercase tracking-wide">📋 7th CPC Level for GP {formatCurrency(gpNum)}</span>
                </div>
                <div className="flex flex-wrap gap-2 p-3">
                  {mappings.map((m) => {
                    const levelRow = LEVEL_FIXED_PAY_ROWS.find((r) => r.level === m.level);
                    const isSelected = level === m.level;
                    return (
                      <label key={m.level} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg cursor-pointer transition-all duration-200 border-2 select-none ${isSelected ? "border-indigo-500 dark:border-indigo-400 bg-white dark:bg-indigo-900/60 shadow-md scale-[1.02]" : "border-gray-200 dark:border-gray-700 bg-white/80 dark:bg-gray-800/80 hover:border-indigo-300 dark:hover:border-indigo-600 hover:shadow-sm"}`}>
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors ${isSelected ? "border-indigo-500 dark:border-indigo-400" : "border-gray-400 dark:border-gray-500"}`}>
                          {isSelected && <div className="w-2 h-2 rounded-full bg-indigo-500 dark:bg-indigo-400" />}
                        </div>
                        <input type="radio" name="seventh-level-gp" value={m.level} checked={isSelected} onChange={() => setLevel(m.level)} className="sr-only" />
                        <span className="text-sm font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap">{m.level}</span>
                        <span className="text-sm font-bold text-green-700 dark:text-green-300 whitespace-nowrap">{formatCurrency(levelRow?.fixedPay ?? 0)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>

        <div className="not-prose rounded-xl bg-gradient-to-br from-violet-50 to-purple-50 dark:from-violet-950 dark:to-purple-950 border-l-4 border-violet-500 p-2.5 shadow-md">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="show-eol"
                checked={showEolSection}
                onChange={(e) => setShowEolSection(e.target.checked)}
                className="w-3.5 h-3.5 text-violet-600 bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 rounded focus:ring-violet-500 focus:ring-1"
              />
              <label htmlFor="show-eol" className="text-base font-semibold text-gray-800 dark:text-gray-200 cursor-pointer select-none">
                Add Extra Ordinary Leaves
              </label>
            </div>
            <a href={EOL_RULE_PDF} className="text-xs font-semibold text-blue-600 dark:text-blue-400 underline whitespace-nowrap">FD Order 25.10.2019 ↗</a>
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-300 mb-2">
            Add one or more EOL periods (From–To). Only leave falling within the original 2-year probation period is counted. All EOL periods are evaluated together — the total extension is applied at once to the probation end date.
          </p>
          <div className={`overflow-hidden transition-all duration-300 ease-in-out ${showEolSection ? 'max-h-[1000px] opacity-100' : 'max-h-0 opacity-0'}`}>
            <div className="overflow-x-auto">
              <div className="space-y-1.5">
                <div className="grid grid-cols-12 gap-1 px-1 text-xs font-semibold text-gray-600 dark:text-gray-400">
                  <span className="col-span-4">From</span>
                  <span className="col-span-4">To</span>
                  <span className="col-span-1 text-center">Days</span>
                  <span className="col-span-2 text-center">Status</span>
                  <span className="col-span-1 text-center">Del</span>
                </div>
                {eolPeriods.map((period, index) => {
                  const detail = eolResult.periodDetails[index];
                  return (
                    <div key={index} className="grid grid-cols-12 gap-1 items-start rounded-lg border border-violet-200 dark:border-violet-800 bg-white/80 dark:bg-gray-900/80 p-1.5 whitespace-nowrap">
                      <div className="col-span-4">
                        <TextField
                          inputRef={(el) => {
                            if (!eolInputRefs.current[index]) eolInputRefs.current[index] = [];
                            eolInputRefs.current[index][0] = el;
                          }}
                          type="text"
                          value={period.from}
                          onChange={(event) => updateEolPeriod(index, "from", event.target.value)}
                          placeholder="DD/MM/YYYY"
                          size="small"
                          slotProps={{
                            input: {
                              endAdornment: (
                                <InputAdornment position="end" sx={{ cursor: "pointer", padding: 0, marginRight: "-4px" }}>
                                  <CalendarMonthRoundedIcon
                                    fontSize="small"
                                    className="text-gray-500 dark:text-gray-400 hover:text-violet-600 dark:hover:text-violet-400"
                                    onClick={(event) => {
                                      const parsed = parseLocalDate(period.from);
                                      setEolCalYear(parsed ? parsed.getFullYear() : 2020);
                                      setEolCalMonth(parsed ? parsed.getMonth() : 0);
                                      setEolCalOpen({ index, field: "from" });
                                      eolCalAnchorRef.current = event.currentTarget as unknown as HTMLButtonElement;
                                    }}
                                  />
                                </InputAdornment>
                              ),
                            },
                          }}
                          sx={{
                            width: "100%",
                            "& .MuiOutlinedInput-root": {
                              fontSize: "0.7rem",
                              height: "28px",
                              backgroundColor: "rgba(139, 92, 246, 0.06)",
                              color: "inherit",
                              borderRadius: "6px",
                              "& fieldset": { borderColor: "rgba(139, 92, 246, 0.3)", borderWidth: "1.5px" },
                              "&:hover fieldset": { borderColor: "#8b5cf6" },
                              "&.Mui-focused fieldset": { borderColor: "#7c3aed", borderWidth: 2 },
                            },
                            "& .MuiOutlinedInput-input": {
                              color: "inherit",
                              padding: "0 6px",
                            },
                          }}
                        />
                        {eolResult.errors[index] ? (
                          <p className="text-[10px] text-red-600 dark:text-red-400 mt-0.5 font-medium leading-tight">⚠️ {eolResult.errors[index]}</p>
                        ) : null}
                      </div>
                      <div className="col-span-4">
                        <TextField
                          inputRef={(el) => {
                            if (!eolInputRefs.current[index]) eolInputRefs.current[index] = [];
                            eolInputRefs.current[index][1] = el;
                          }}
                          type="text"
                          value={period.to}
                          onChange={(event) => updateEolPeriod(index, "to", event.target.value)}
                          placeholder="DD/MM/YYYY"
                          size="small"
                          slotProps={{
                            input: {
                              endAdornment: (
                                <InputAdornment position="end" sx={{ cursor: "pointer", padding: 0, marginRight: "-4px" }}>
                                  <CalendarMonthRoundedIcon
                                    fontSize="small"
                                    className="text-gray-500 dark:text-gray-400 hover:text-violet-600 dark:hover:text-violet-400"
                                    onClick={(event) => {
                                      const parsed = parseLocalDate(period.to);
                                      setEolCalYear(parsed ? parsed.getFullYear() : 2020);
                                      setEolCalMonth(parsed ? parsed.getMonth() : 0);
                                      setEolCalOpen({ index, field: "to" });
                                      eolCalAnchorRef.current = event.currentTarget as unknown as HTMLButtonElement;
                                    }}
                                  />
                                </InputAdornment>
                              ),
                            },
                          }}
                          sx={{
                            width: "100%",
                            "& .MuiOutlinedInput-root": {
                              fontSize: "0.7rem",
                              height: "28px",
                              backgroundColor: "rgba(139, 92, 246, 0.06)",
                              color: "inherit",
                              borderRadius: "6px",
                              "& fieldset": { borderColor: "rgba(139, 92, 246, 0.3)", borderWidth: "1.5px" },
                              "&:hover fieldset": { borderColor: "#8b5cf6" },
                              "&.Mui-focused fieldset": { borderColor: "#7c3aed", borderWidth: 2 },
                            },
                            "& .MuiOutlinedInput-input": {
                              color: "inherit",
                              padding: "0 6px",
                            },
                          }}
                        />
                      </div>
                      <div className="col-span-1 text-center">
                        <span className="font-mono font-bold text-violet-700 dark:text-violet-300 text-xs">
                          {detail ? detail.days : "—"}
                        </span>
                      </div>
                      <div className="col-span-2 text-center">
                        <span className={`text-[10px] font-semibold px-1 py-0.5 rounded-full ${detail && detail.days > 0 ? (detail.effTo >= detail.effFrom ? "bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300" : "bg-yellow-100 dark:bg-yellow-900/50 text-yellow-700 dark:text-yellow-300") : "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400"}`}>
                          {detail && detail.days > 0 ? "✓" : detail && detail.days === 0 && detail.from <= detail.to ? "✗" : "—"}
                        </span>
                      </div>
                      <div className="col-span-1 flex justify-center">
                        <button
                          type="button"
                          onClick={() => removeEolPeriod(index)}
                          className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 rounded p-0.5 transition-colors cursor-pointer"
                          title="Remove period"
                        >
                          <DeleteRoundedIcon fontSize="small" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full mt-1">
                  <button
                    type="button"
                    onClick={addEolPeriod}
                    className="flex-1 px-2.5 py-1 rounded-lg border-2 border-dashed border-violet-400 dark:border-violet-600 text-violet-600 dark:text-violet-300 font-semibold text-xs hover:bg-violet-50 dark:hover:bg-violet-950/50 transition-colors cursor-pointer"
                  >
                    + Add another EOL period
                  </button>
                  {showEolSection && eolPeriods.some(p => p.from.length === 10 && p.to.length === 10) && (
                    <div className="flex-none bg-white/80 dark:bg-gray-900/80 border border-violet-200 dark:border-violet-800 rounded-lg px-3 py-1.5 text-xs flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-gray-600 dark:text-gray-400">Total EOL:</span>
                        <span className="font-mono font-bold text-violet-700 dark:text-violet-300">{eolResult.totalEolDays} days</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-gray-600 dark:text-gray-400">Extension:</span>
                        <span className="font-mono font-bold text-orange-600 dark:text-orange-300">+{eolResult.totalExtension} days</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* EOL Calendar Popover */}
        <Popover

          open={eolCalOpen !== null}
          anchorEl={eolCalAnchorRef.current}
          onClose={() => { setEolCalOpen(null); setEolCalView("days"); }}
          anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
          transformOrigin={{ vertical: "top", horizontal: "left" }}
          disableScrollLock
          slotProps={{
            paper: {
              sx: {
                mt: 1.5,
                borderRadius: 4,
                border: `1px solid ${isDark ? "rgba(139, 92, 246, 0.4)" : "rgba(139, 92, 246, 0.18)"}`,
                boxShadow: isDark ? "0 24px 80px rgba(0, 0, 0, 0.5)" : "0 24px 80px rgba(15, 23, 42, 0.22)",
                overflow: "hidden",
                width: 320,
                maxWidth: "calc(100vw - 24px)",
              },
            },
          }}
        >
          <ThemeProvider theme={createTheme({ palette: { mode: isDark ? "dark" : "light" } })}>
          <Box sx={{ 
            p: 2.25, 
            background: isDark 
              ? "linear-gradient(135deg, rgba(15, 23, 42, 0.95) 0%, rgba(49, 27, 87, 0.95) 100%)"
              : "linear-gradient(135deg, rgba(245,243,255,1) 0%, rgba(237,233,254,1) 100%)" 
          }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
              <IconButton
                onClick={() => {
                  if (eolCalView === "days") {
                    if (eolCalMonth === 0) { setEolCalYear(y => y - 1); setEolCalMonth(11); }
                    else setEolCalMonth(m => m - 1);
                  } else if (eolCalView === "months") {
                    setEolCalYear(y => y - 1);
                  } else {
                    setEolCalYearRangeStart(s => s - 12);
                  }
                }}
                size="small"
                sx={{ 
                  border: `1px solid ${isDark ? "rgba(251, 191, 36, 0.6)" : "rgba(196, 181, 253, 0.7)"}`, 
                  bgcolor: isDark ? "#6b21a8" : "white",
                  color: isDark ? "#fbbf24" : "#6d28d9",
                  "&:hover": {
                    bgcolor: isDark ? "#581c87" : "#f5f3ff",
                    borderColor: isDark ? "rgba(251, 191, 36, 0.8)" : "rgba(196, 181, 253, 0.9)"
                  }
                }}
              >
                <KeyboardArrowLeftRoundedIcon fontSize="small" />
              </IconButton>
              <Button
                onClick={() => {
                  if (eolCalView === "days") setEolCalView("months");
                  else if (eolCalView === "months") setEolCalView("years");
                }}
                sx={{ 
                  textTransform: "none", 
                  fontWeight: 800, 
                  color: isDark ? "#fbbf24" : "#6d28d9", 
                  fontSize: "0.75rem", 
                  letterSpacing: "0.15em", 
                  minWidth: 0, 
                  p: 0 
                }}
              >
                {eolCalView === "days" && `${MONTHS[eolCalMonth]} ${eolCalYear}`}
                {eolCalView === "months" && eolCalYear}
                {eolCalView === "years" && `${eolCalYearRangeStart} - ${eolCalYearRangeStart + 11}`}
              </Button>
              <IconButton
                onClick={() => {
                  if (eolCalView === "days") {
                    if (eolCalMonth === 11) { setEolCalYear(y => y + 1); setEolCalMonth(0); }
                    else setEolCalMonth(m => m + 1);
                  } else if (eolCalView === "months") {
                    setEolCalYear(y => y + 1);
                  } else {
                    setEolCalYearRangeStart(s => s + 12);
                  }
                }}
                size="small"
                sx={{ 
                  border: `1px solid ${isDark ? "rgba(251, 191, 36, 0.6)" : "rgba(196, 181, 253, 0.7)"}`, 
                  bgcolor: isDark ? "#6b21a8" : "white",
                  color: isDark ? "#fbbf24" : "#6d28d9",
                  "&:hover": {
                    bgcolor: isDark ? "#581c87" : "#f5f3ff",
                    borderColor: isDark ? "rgba(251, 191, 36, 0.8)" : "rgba(196, 181, 253, 0.9)"
                  }
                }}
              >
                <KeyboardArrowRightRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
            <Divider sx={{ my: 1.5, borderColor: isDark ? "rgba(251, 191, 36, 0.3)" : "rgba(0,0,0,0.1)" }} />
                    {eolCalView === "days" && (
                      <>
                        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)" }}>
                          {DOW.map(d => (
                            <Typography key={d} sx={{ 
                              textAlign: "center", 
                              fontWeight: 700, 
                              color: isDark ? "#fbbf24" : "#7c3aed", 
                              fontSize: "0.6rem", 
                              lineHeight: 1.8 
                            }}>
                              {d}
                            </Typography>
                          ))}
                        </Box>
                        {monthGrid(eolCalYear, eolCalMonth).map((week, wi) => (
                          <Box key={wi} sx={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)" }}>
                            {week.map((day, di) => {
                              if (!day) return <Box key={`e-${wi}-${di}`} />;
                              const y = eolCalYear;
                              const m = String(eolCalMonth + 1).padStart(2, "0");
                              const d = String(day).padStart(2, "0");
                              const k = `${y}-${m}-${d}`;
                              const eolField = eolCalOpen ? eolPeriods[eolCalOpen.index]?.[eolCalOpen.field] : "";
                              const eolParsed = eolField.length === 10 ? parseLocalDate(eolField) : null;
                              const isoK = dateToIso(new Date(y, eolCalMonth, day));
                              const sel_ = eolParsed && dateToIso(eolParsed) === isoK;
                              // For the EOL "from" field, disable/gray out dates before the appointment date.
                              const isFromField = eolCalOpen?.field === "from";
                              const beforeAppointment = isFromField && eolFromMinIso !== null && isoK < eolFromMinIso;
                              return (
                                <Button key={k} onClick={() => {
                                  if (beforeAppointment) return;
                                  if (eolCalOpen) {
                                    updateEolPeriod(eolCalOpen.index, eolCalOpen.field, isoToDisplayDate(k));
                                  }
                                  setEolCalOpen(null);
                                }} disableElevation
                                  disabled={beforeAppointment}
                                  sx={{
                                    minWidth: 0, borderRadius: 1, lineHeight: 1.6, fontWeight: sel_ ? 800 : 500,
                                    fontSize: "0.85rem", p: 0.25,
                                    bgcolor: sel_ ? (isDark ? "#fbbf24" : "#7c3aed") : "transparent",
                                    color: beforeAppointment
                                      ? (isDark ? "rgba(254, 243, 199, 0.25)" : "rgba(15, 23, 42, 0.25)")
                                      : sel_ ? (isDark ? "#0f172a" : "#fff") : (isDark ? "#fef3c7" : "#0f172a"),
                                    cursor: beforeAppointment ? "not-allowed" : "pointer",
                                    "&:hover": { 
                                      bgcolor: sel_ ? (isDark ? "#f59e0b" : "#6d28d9") : (beforeAppointment ? "transparent" : (isDark ? "rgba(251, 191, 36, 0.15)" : "rgba(139,92,246,0.1)")) 
                                    },
                                  }}
                                >
                                  {day}
                                </Button>
                              );
                            })}
                          </Box>
                        ))}
                      </>
                    )}
                    {eolCalView === "months" && (
                      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 0.5 }}>
                        {Array.from({ length: 12 }, (_, i) => i).map((m) => (
                          <Button key={m} onClick={() => { setEolCalMonth(m); setEolCalView("days"); }} disableElevation
                            sx={{
                              borderRadius: 1, lineHeight: 1.6, fontWeight: 600,
                              fontSize: "0.85rem", p: 0.75,
                              bgcolor: m === eolCalMonth ? (isDark ? "#fbbf24" : "#7c3aed") : "transparent",
                              color: m === eolCalMonth ? (isDark ? "#0f172a" : "#fff") : (isDark ? "#fef3c7" : "#0f172a"),
                              "&:hover": { 
                                bgcolor: m === eolCalMonth ? (isDark ? "#f59e0b" : "#6d28d9") : (isDark ? "rgba(251, 191, 36, 0.15)" : "rgba(139,92,246,0.1)") 
                              },
                            }}
                          >
                            {MONTHS[m]}
                          </Button>
                        ))}
                      </Box>
                    )}
                    {eolCalView === "years" && (
                      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 0.5 }}>
                        {eolYearGridData.map((y) => (
                          <Button key={y} onClick={() => { setEolCalYear(y); setEolCalView("months"); setEolCalYearRangeStart(Math.floor(y / 12) * 12); }} disableElevation
                            sx={{
                              borderRadius: 1, lineHeight: 1.6, fontWeight: 600,
                              fontSize: "0.85rem", p: 0.75,
                              bgcolor: y === eolCalYear ? (isDark ? "#fbbf24" : "#7c3aed") : "transparent",
                              color: y === eolCalYear ? (isDark ? "#0f172a" : "#fff") : (isDark ? "#fef3c7" : "#0f172a"),
                              "&:hover": { 
                                bgcolor: y === eolCalYear ? (isDark ? "#f59e0b" : "#6d28d9") : (isDark ? "rgba(251, 191, 36, 0.15)" : "rgba(139,92,246,0.1)") 
                              },
                            }}
                          >
                            {y}
                          </Button>
                        ))}
                      </Box>
                    )}
          </Box>
        </ThemeProvider>
        </Popover>

        {(() => {
          if (calculation.error) {
            return (
              <div className="not-prose rounded-xl bg-red-50 dark:bg-red-950 border-l-4 border-red-500 p-3 shadow-md">
                <p className="text-red-900 dark:text-red-100 font-medium text-base flex items-center gap-3"><span className="text-xl">⚠️</span>{calculation.error}</p>
              </div>
            );
          }
          if (!calculation.timeline.length || !currentFixedPay || calculation.regime === null) return null;
          const { regime, row } = calculation;

          return (
            <section className="not-prose space-y-3">
              <div className="rounded-xl bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950 border-2 border-green-500 p-3 sm:p-4 shadow-lg">
                <p className="text-gray-600 dark:text-gray-300 font-medium mb-0">FIXED PAY FROM APPOINTMENT DATE</p>
                <h2 className="text-4xl sm:text-5xl font-bold text-green-700 dark:text-green-300 leading-tight">{formatCurrency(currentFixedPay)}</h2>
                <p className="text-gray-600 dark:text-gray-300 mt-1">
                  {regime === "seventh" ? (
                    <>Level {extendedTimeline[0]?.level ?? (row as LevelFixedPayRow).level} | {extendedCompletionDate ? <> | Probation Completion Date: <span className="font-bold text-gray-900 dark:text-gray-50">{formatDate(extendedCompletionDate)}</span></> : null}</>
                  ) : (
                    <>Grade Pay: <span className="font-bold text-gray-900 dark:text-gray-50">{formatCurrency(extendedTimeline[0]?.gradePayUsed ?? 0)}</span>{extendedCompletionDate ? <> | Probation Completion Date: <span className="font-bold text-gray-900 dark:text-gray-50">{formatDate(extendedCompletionDate)}</span></> : null}</>
                  )}
                </p>
                {eolResult.totalExtension > 0 && extendedCompletionDate ? (
                  <p className="text-orange-700 dark:text-orange-300 mt-2 text-sm">
                    ⏱️ Probation extended by <span className="font-bold">{eolResult.totalExtension} days</span> due to EOL — revised completion: <span className="font-bold">{formatDate(extendedCompletionDate)}</span>
                  </p>
                ) : null}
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
                      {extendedTimeline.map((period, index) => (
                        <tr key={`${period.from.toISOString()}-${period.fixedPay}`} className={index % 2 === 0 ? "bg-white dark:bg-gray-900" : "bg-gray-50 dark:bg-gray-800"}>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-2 font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap">{formatDate(period.from)}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-2 text-gray-800 dark:text-gray-200 whitespace-nowrap">{formatDate(period.to)}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-2 font-mono text-gray-800 dark:text-gray-200 whitespace-nowrap">{period.level ? period.level : period.gradePayUsed ? `GP: ${formatCurrency(period.gradePayUsed)}` : "-"}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-2 text-right font-mono font-bold text-green-700 dark:text-green-300 whitespace-nowrap">{formatCurrency(period.fixedPay)}</td>
                          <td className="border border-gray-200 dark:border-gray-700 px-3 py-2 text-gray-800 dark:text-gray-200 whitespace-nowrap">Table {period.tableNo} | {period.effectiveLabel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {row && "pre2013GradePay" in row && (row as ProbationFixedPayRow).pre2013GradePay && (
                <details className="not-prose rounded-lg bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 overflow-hidden">
                  <summary className="px-4 py-3 text-sm font-semibold text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors select-none">ℹ️ Grade Pay Details (6th CPC — for reference)</summary>
                  <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-700">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-lg bg-white dark:bg-gray-800 p-3 border border-gray-200 dark:border-gray-700">
                        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mb-0.5">Old Grade Pay (before 01.07.2013)</p>
                        <p className="text-lg font-bold text-gray-900 dark:text-gray-50">{formatCurrency((row as ProbationFixedPayRow).pre2013GradePay!)}</p>
                      </div>
                      <div className="rounded-lg bg-white dark:bg-gray-800 p-3 border border-gray-200 dark:border-gray-700">
                        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mb-0.5">Revised Grade Pay (w.e.f. 01.07.2013)</p>
                        <p className="text-lg font-bold text-blue-700 dark:text-blue-300">{formatCurrency(getEffectivePost2013GradePay(row as ProbationFixedPayRow))}</p>
                      </div>
                    </div>
                  </div>
                </details>
              )}

              <div className="not-prose rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-950 dark:to-indigo-950 border border-blue-200 dark:border-blue-800 p-4">
                <h4 className="text-sm font-bold text-gray-900 dark:text-gray-50 mb-2">📘 How Probation Fixed Pay Works</h4>
                <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
                  During the 2-year probation period, a government employee receives a <strong>fixed monthly remuneration</strong> instead of a regular pay scale. 
                  This fixed pay changes over time based on the applicable pay commission revisions:
                </p>
                <ul className="text-xs text-gray-700 dark:text-gray-300 space-y-1.5 mt-2 list-disc pl-4">
                  <li><strong>Before 01.01.2016 (6th CPC):</strong> Fixed pay is determined by the <strong>grade pay</strong> and the appointment date, with revisions effective from 01.09.2008, 01.07.2013, 01.09.2014, and 01.07.2015.</li>
                  <li><strong>From 01.01.2016 onwards (7th CPC):</strong> The concept of grade pay was replaced by the <strong>Pay Matrix Level</strong> system. Fixed pay is determined by the Level (L-1 to L-24) corresponding to the pre-revised grade pay.</li>
                  <li><strong>Appointments spanning the cutover:</strong> If your probation period started before 01.01.2016 but continues past it, the table above shows both regimes — 6th CPC fixed pay up to 31.12.2015, followed by 7th CPC level-based fixed pay from 01.01.2016 onwards.</li>
                </ul>
              </div>
            </section>
          );
        })()}
      </div>
    </article>
  );
}
