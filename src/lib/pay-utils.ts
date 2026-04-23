/**
 * Utility helpers for pay table operations.
 */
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

// `cloneDateToYear` is the canonical helper; no alias exported.
