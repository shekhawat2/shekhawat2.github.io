/**
 * Utility helpers for pay table operations.
 */
import { parseInputDate } from "./date-utils";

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
export function advanceToNext<T>(sorted: T[], value: T): T {
  const idx = sorted.findIndex((v) => v === value);
  if (idx === -1) {
    return sorted[0];
  }
  if (idx >= sorted.length - 1) {
    return sorted[idx];
  }
  return sorted[idx + 1];
}

export function getNextBasic(sortedBasics: number[], currentBasic: number): number {
  return advanceToNext<number>(sortedBasics, currentBasic);
}

export function extractBasics<T>(entries: T[] | undefined, accessor?: (row: T) => number): number[] {
  const set = new Set<number>();
  if (!entries || entries.length === 0) return [];
  for (const row of entries) {
    let val: any;
    if (accessor) val = accessor(row);
    else {
      // Try common property names
      const r: any = row as any;
      val = r.revisedPay ?? r.basicPay ?? r.basic ?? undefined;
    }
    if (val === undefined || val === null) continue;
    const n = Number(val);
    if (Number.isFinite(n)) set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b);
}

// Anniversary helpers
export function nextAnniversaryDate(joiningDate: Date, currentDate: Date): Date {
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
    const inc = nextAnniversaryDate(joiningDate, cursor);
    if (inc >= endExclusive) break;
    dates.push(inc);
    cursor = inc;
  }
  return dates;
}

// Generic shallow clone helper that replaces the `date` property.
export function cloneWithDate<T extends { date?: string }>(row: T, dateStr: string): T {
  return { ...(row as any), date: dateStr } as T;
}

export function isLeapYear(year: number): boolean {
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
    return "[Legacy ACP regime 9/18/27]";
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
export function getBasicsFromTables(
  tables: Record<string, any> | undefined,
  matchFn: (table: any, key: string) => boolean,
  accessor: (row: any) => number = (r: any) => r.revisedPay
): number[] {
  const rows: any[] = [];
  if (!tables) return [];
  for (const [key, table] of Object.entries(tables)) {
    try {
      if (!matchFn(table, key)) continue;
    } catch (_) {
      continue;
    }
    if (table && Array.isArray((table as any).entries)) rows.push(...((table as any).entries as any[]));
  }
  return extractBasics(rows, accessor as (r: any) => number);
}

// Thin wrappers removed: use `getBasicsFromTables` directly from callers.

export function applySixthIncrement(basic: number, gradePay: number): number {
  return rule26AIncrement(basic, gradePay);
}

export function rule26AIncrement(basic: number, addon: number, percent = 0.03, roundTo = 10): number {
  const incrementRaw = (basic + addon) * percent;
  const rounded = Math.ceil(incrementRaw / roundTo) * roundTo;
  return basic + rounded;
}

export function applySixthAcpTransition(
  state: any,
  eventDate: Date,
  currentGradePay: number,
  sixthGradePaySteps: number[],
  forceLegacyMapping = false
): any {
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
  state: any,
  currentFifthScaleNo: string,
  fifthTables: Record<string, any>,
  fifthScaleNos: string[]
): { state: any; currentFifthScaleNo: string } {
  const revisedBasics = getBasicsFromTables(fifthTables, (_table, key) => key === currentFifthScaleNo, (row: any) => row.revisedPay);
  const rule26AIncremented = getNextBasic(revisedBasics, state.basic);

  const nextScaleNo = getNextScaleNo(currentFifthScaleNo, fifthScaleNos);
  const nextScaleBasics = getBasicsFromTables(fifthTables, (_table, key) => key === nextScaleNo, (row: any) => row.revisedPay);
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
  state: any,
  eventDate: Date,
  params: {
    currentGradePay?: number;
    sixthGradePaySteps?: number[];
    forceLegacyMapping?: boolean;
    acpSpecialRule?: any | null;
    currentFifthScaleNo?: string;
    fifthTables?: Record<string, any>;
    fifthScaleNos?: string[];
  }
): { state: any; currentFifthScaleNo?: string } {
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
    const res = applyFifthAcpPromotion(state, params.currentFifthScaleNo, params.fifthTables, params.fifthScaleNos);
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
  seventhData: any
): number {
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

export function applySeventhAcpTransition(state: any, level: string, seventhData: any): any {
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
  acpSpecialRule?: any | null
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
