/**
 * Utility helpers for pay table operations.
 */
import { parseInputDate } from "./date-utils";

export type TableEntry = {
  revisedPay?: number | string;
  basicPay?: number | string;
  basic?: number | string;
  gradePay?: number | string;
  totalPay?: number | string;
  [k: string]: unknown;
};

export type PayState = {
  commission: "pay1989" | "fifth" | "sixth" | "seventh";
  basic: number;
  gradePay?: number;
  total?: number;
  level?: string;
};

export type SeventhTableData = {
  payMatrix: Record<string, { steps?: number[] }>;
  fitmentFactor?: number;
};

export const ACP_102030_WINDOW_START = new Date(1998, 6, 1);
export const ACP_102030_ORDER_DATE_2001 = new Date(2001, 6, 6);
export const ACP_102030_WINDOW_END = new Date(2006, 0, 1);
export const MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE = new Date(2013, 6, 1);
export const ACP_AMENDMENT_ORDER_DATE = new Date(2013, 3, 6);

export const ACP_AMENDMENT_2013_TRANSITION_MAP: Record<number, number> = {
  3600: 4200,
  4200: 4800,
  4800: 5400,
};

export const ACP_AMENDMENT_2013_CURRENT_GP_MAP: Record<number, number> = {
  3200: 3600,
  3600: 4200,
  4200: 4800,
};
export function getNextBasic(sortedBasics: number[], currentBasic: number): number {
  const idx = sortedBasics.findIndex((v) => v === currentBasic);
  if (idx === -1) {
    return sortedBasics[0];
  }
  if (idx >= sortedBasics.length - 1) {
    return sortedBasics[idx];
  }
  return sortedBasics[idx + 1];
}

// Individual fixation pages and the combined calculator use the same table
// rule: prefer an exact basic-pay row, otherwise use the closest lower row.
export function findClosestLowerEntry<T extends { basicPay: number }>(entries: T[], inputBasic: number): T | null {
  const exact = entries.find((entry) => entry.basicPay === inputBasic);
  if (exact) return exact;

  return entries
    .filter((entry) => entry.basicPay <= inputBasic)
    .sort((left, right) => right.basicPay - left.basicPay)[0] ?? null;
}

// `extractBasics` removed; logic inlined into `getBasicsFromTables` to reduce API surface.

// Anniversary helpers
export function nextIncrementDate(joiningDate: Date, currentDate: Date): Date {
  const anniversary = new Date(currentDate.getFullYear(), joiningDate.getMonth(), joiningDate.getDate());

  if (anniversary <= currentDate) {
    anniversary.setFullYear(anniversary.getFullYear() + 1);
  }

  return anniversary;
}

export function iterateAnniversaryDates(joiningDate: Date, startDate: Date, endExclusive: Date): Date[] {
  const dates: Date[] = [];
  let cursor = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  while (true) {
    const inc = nextIncrementDate(joiningDate, cursor);
    if (inc >= endExclusive) break;
    dates.push(inc);
    cursor = inc;
  }
  return dates;
}

// Generic shallow clone helper that replaces the `date` property.
export function cloneWithDate<T extends { date?: string }>(row: T, dateStr: string): T {
  return { ...row, date: dateStr } as T;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
}

/**
 * Return a Date cloned from `date` but with the given `year`.
 * - Handles Feb 29 -> Feb 28 for non-leap target years.
 * - If the original day overflows the target month (e.g., 31 -> month with 30 days),
 *   it returns the last day of the target month.
 */
export function cloneDateToYear(date: Date, year: number): Date {
  const month = date.getMonth();
  const day = date.getDate();

  // Handle Feb 29 on non-leap years.
  if (month === 1 && day === 29 && !isLeapYear(year)) {
    return new Date(year, 1, 28);
  }

  const candidate = new Date(year, month, day);
  // If month overflow occurred (e.g., 31 -> month with 30 days), adjust to last day of month.
  if (candidate.getMonth() !== month) {
    return new Date(year, month + 1, 0);
  }
  return candidate;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function getAcpOrdinal(years: number): string {
  if (years === 9 || years === 10) return "First";
  if (years === 18 || years === 20) return "Second";
  if (years === 27 || years === 30) return "Third";
  return `${years}th`;
}

export function getAcpPolicyNote(years: number): string {
  if (years === 9 || years === 18 || years === 27) {
    return "[Legacy Selection Grade regime 9/18/27]";
  }
  if (years === 10 || years === 20 || years === 30) {
    return "[ACP regime 10/20/30 counted from joining date]";
  }
  return "[ACP regime counted from joining date]";
}

export function computeAcpMilestones(
  joiningDate: Date,
  windowStart: Date = new Date(1998, 6, 1),
  windowEnd: Date = new Date(2006, 0, 1)
): Array<{ years: number; date: Date }> {
  const stageRules = [
    { oldYears: 10, newYears: 9 },
    { oldYears: 20, newYears: 18 },
    { oldYears: 30, newYears: 27 },
  ];

  return stageRules.map(({ oldYears, newYears }) => {
    const oldRuleDate = new Date(
      joiningDate.getFullYear() + oldYears,
      joiningDate.getMonth(),
      joiningDate.getDate()
    );

    const years = oldRuleDate >= windowStart && oldRuleDate < windowEnd ? oldYears : newYears;

    return {
      years,
      date: new Date(joiningDate.getFullYear() + years, joiningDate.getMonth(), joiningDate.getDate()),
    };
  });
}

export function findAcpMilestone(
  date: Date,
  milestones: Array<{ years: number; date: Date }>,
  usedYears: Set<number>
): number | null {
  const hit = milestones.find((m) => !usedYears.has(m.years) && isSameDay(m.date, date));
  return hit ? hit.years : null;
}

export function getNextScaleNo(currentScaleNo: string, availableScales: string[]): string {
  const sorted = [...availableScales].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const idx = sorted.indexOf(currentScaleNo);
  if (idx === -1 || idx >= sorted.length - 1) return currentScaleNo;
  return sorted[idx + 1];
}

/**
 * Generic helper to extract numeric basics from table-like objects.
 * - `tables` is a record whose values may contain an `entries` array.
 * - `matchFn` decides which table entries to include (receives table, key).
 * - `accessor` extracts the numeric value from each entry (defaults to `revisedPay`).
 */
export function getBasicsFromTables<T extends { entries?: TableEntry[] }>(
  tables: Record<string, T> | undefined,
  matchFn: (table: T, key: string) => boolean,
  accessor: (row: TableEntry) => number = (r) => Number(r.revisedPay ?? r.basicPay ?? r.basic)
): number[] {
  const rows: TableEntry[] = [];
  if (!tables) return [];
  for (const key in tables) {
    if (!Object.prototype.hasOwnProperty.call(tables, key)) continue;
    const table = tables[key];
    try {
      if (!matchFn(table, key)) continue;
    } catch {
      continue;
    }
    if (table && Array.isArray(table.entries)) rows.push(...(table.entries as TableEntry[]));
  }
  const set = new Set<number>();
  if (!rows.length) return [];
  for (const row of rows) {
    const n = accessor(row);
    if (Number.isFinite(n)) set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b);
}

// Thin wrappers removed: use `getBasicsFromTables` directly from callers.

export function applySixthIncrement(basic: number, gradePay: number): number {
  return basic + calculateSixthIncrementAmount(basic + gradePay);
}

// Sixth CPC annual increment: calculate 3% of total pay, split it into 10-point
// blocks, then add one block when the remainder is at least 0.5.
export function calculateSixthIncrementAmount(totalPay: number, percent = 0.03, roundTo = 10): number {
  const value = totalPay * percent;
  return Math.floor(value / roundTo) * roundTo + (value % roundTo >= 0.5 ? roundTo : 0);
}

// Sixth CPC initial fixation in the running pay band (Rule 12(1)(A)(i) of the
// Rajasthan Civil Services (Revised Pay) Rules, 2008): multiply the existing
// basic pay by 1.86, round the paise off to the nearest rupee (0.5 paise rounds
// up) and then take the rupee figure to the next multiple of 10. A product that
// lands just above a ten therefore fixes at the lower ten, e.g.
// 3140 * 1.86 = 5840.40 -> 5840 and 3425 * 1.86 = 6370.50 -> 6380.
export function calculateSixthFitmentPay(existingBasic: number, fitmentFactor = 1.86, roundTo = 10): number {
  if (!Number.isFinite(existingBasic)) return 0;
  const multiplied = existingBasic * fitmentFactor;
  return Math.ceil(Math.round(multiplied) / roundTo) * roundTo;
}

export function applySixthAcpTransition(
  state: PayState,
  eventDate: Date,
  currentGradePay: number,
  sixthGradePaySteps: number[],
  forceLegacyMapping = false
): PayState {
  const rule26AIncrementedBasic = applySixthIncrement(state.basic, currentGradePay);

  const mappedByAmendment =
    !forceLegacyMapping &&
    eventDate >= MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE &&
    ACP_AMENDMENT_2013_TRANSITION_MAP[currentGradePay] !== undefined
      ? ACP_AMENDMENT_2013_TRANSITION_MAP[currentGradePay]
      : undefined;

  const nextGp = mappedByAmendment ?? (sixthGradePaySteps.find((step) => step > currentGradePay) ?? currentGradePay);

  return {
    ...state,
    basic: rule26AIncrementedBasic,
    gradePay: nextGp,
    total: rule26AIncrementedBasic + nextGp,
  };
}

export function applyFifthAcpPromotion(
  state: PayState,
  currentFifthScaleNo: string,
  fifthTables: Record<string, { entries?: TableEntry[] }>,
  fifthScaleNos: string[],
  targetScaleNo?: string
): { state: PayState; currentFifthScaleNo: string } {
  const revisedBasics = getBasicsFromTables(fifthTables, (_table, key) => key === currentFifthScaleNo);
  const rule26AIncremented = getNextBasic(revisedBasics, state.basic);

  const nextScaleNo = targetScaleNo && fifthTables[targetScaleNo]
    ? targetScaleNo
    : getNextScaleNo(currentFifthScaleNo, fifthScaleNos);
  const nextScaleBasics = getBasicsFromTables(fifthTables, (_table, key) => key === nextScaleNo);
  const movedBasic = nextScaleBasics.find((v) => v >= rule26AIncremented) ?? nextScaleBasics[nextScaleBasics.length - 1] ?? rule26AIncremented;

  return {
    state: {
      commission: "fifth",
      basic: movedBasic,
    },
    currentFifthScaleNo: nextScaleNo,
  };
}

export function applyAcpTransition(
  state: PayState,
  eventDate: Date,
  params: {
    currentGradePay?: number;
    sixthGradePaySteps?: number[];
    forceLegacyMapping?: boolean;
    acpSpecialRule?: Record<string, unknown> | null;
    currentFifthScaleNo?: string;
    fifthTables?: Record<string, { entries?: TableEntry[] }>;
    fifthScaleNos?: string[];
  }
): { state: PayState; currentFifthScaleNo?: string } {
  if (state.commission === "sixth") {
    const gp = params.currentGradePay ?? state.gradePay ?? 0;
    const newState = applySixthAcpTransition(
      state,
      eventDate,
      gp,
      params.sixthGradePaySteps ?? [],
      params.forceLegacyMapping ?? false
    );
    return { state: newState };
  }

  if (state.commission === "fifth") {
    if (!params.currentFifthScaleNo || !params.fifthTables || !params.fifthScaleNos) {
      return { state };
    }
    const selectionGrade = params.acpSpecialRule?.selectionGrade as
      | { fifthScaleNo?: string; fifthRevisedScaleNo?: string }
      | undefined;
    const selectionGradeScaleNo =
      eventDate < new Date(2006, 0, 1)
        ? (eventDate >= new Date(1998, 6, 1)
            ? selectionGrade?.fifthRevisedScaleNo
            : selectionGrade?.fifthScaleNo)
        : undefined;
    const res = applyFifthAcpPromotion(
      state,
      params.currentFifthScaleNo,
      params.fifthTables,
      params.fifthScaleNos,
      selectionGradeScaleNo
    );
    return { state: res.state, currentFifthScaleNo: res.currentFifthScaleNo };
  }

  // Fallback: apply a Rule 26A-like increment (commission-agnostic)
  const gp = state.gradePay ?? 0;
  const first = applySixthIncrement(state.basic, gp);
  return { state: { ...state, basic: first, total: first + (state.gradePay ?? 0) } };
}

export function applySeventhIncrement(
  basic: number,
  level: string,
  seventhData: SeventhTableData
): number {
  // Seventh CPC increment moves to the next cell in the same level; a value
  // between cells moves past the first cell at or above the current basic.
  const steps: number[] = seventhData.payMatrix[level]?.steps ?? [];
  if (!steps.length) return basic;

  const exactIdx = steps.findIndex((step) => step === basic);
  if (exactIdx >= 0) {
    return steps[Math.min(exactIdx + 1, steps.length - 1)] ?? basic;
  }

  const atOrAboveIdx = steps.findIndex((step) => step >= basic);
  if (atOrAboveIdx >= 0) {
    return steps[Math.min(atOrAboveIdx + 1, steps.length - 1)] ?? basic;
  }

  return steps[steps.length - 1] ?? basic;
}

export function applySeventhAcpTransition(state: PayState, level: string, seventhData: SeventhTableData): PayState {
  const rule26AIncremented = applySeventhIncrement(state.basic, level, seventhData);
  const nextLevelPay = (function findNextLevelPay() {
    const getLevelNumber = (lv: string) => Number(lv.replace("L-", ""));
    const nextLevel = `L-${getLevelNumber(level) + 1}`;
    const levelCells: number[] = seventhData.payMatrix[nextLevel]?.steps ?? [];
    const higher = levelCells.find((cell: number) => cell >= rule26AIncremented);
    if (higher) return { level: nextLevel, basic: higher };
    if (levelCells.length) return { level: nextLevel, basic: levelCells[levelCells.length - 1] };
    return null;
  })();

  if (nextLevelPay) {
    return {
      commission: "seventh",
      basic: nextLevelPay.basic,
      level: nextLevelPay.level,
      total: nextLevelPay.basic,
    };
  }

  return {
    commission: "seventh",
    basic: rule26AIncremented,
    level,
    total: rule26AIncremented,
  };
}

export function getMainTableRevisedCurrentGp(
  eventDate: Date,
  currentGradePay: number,
  acpSpecialRule?: { effectiveDate?: string; fromGradePay?: number; toGradePays?: number[] } | null
): number {
  if (eventDate < MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE) {
    return currentGradePay;
  }

  const specialEff = acpSpecialRule?.effectiveDate ? parseInputDate(String(acpSpecialRule.effectiveDate)) : null;
  if (acpSpecialRule && specialEff && eventDate >= specialEff) {
    const from = Number(acpSpecialRule.fromGradePay ?? 0);
    const toGrades = acpSpecialRule.toGradePays ?? [];
    if (from && from === currentGradePay && Array.isArray(toGrades) && toGrades.length >= 1) {
      return Number(toGrades[0]);
    }
  }

  return ACP_AMENDMENT_2013_CURRENT_GP_MAP[currentGradePay] ?? currentGradePay;
}

// `cloneDateToYear` is the canonical helper; no alias exported.
