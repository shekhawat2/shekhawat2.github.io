// Shared date and input helpers used across calculators
export function parseInputDate(value: string): Date | null {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;

  const dt = new Date(year, month - 1, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }

  return dt;
}

export function parseDisplayDate(value: string): Date | null {
  if (!value) return null;

  // Supports both input format (DD/MM/YYYY) and timeline format (DD Mon YYYY).
  if (value.includes("/")) {
    const [day, month, year] = value.split("/").map(Number);
    if (!year || !month || !day) return null;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;

    const parsedDate = new Date(year, month - 1, day);
    if (
      parsedDate.getFullYear() !== year ||
      parsedDate.getMonth() !== month - 1 ||
      parsedDate.getDate() !== day
    ) {
      return null;
    }

    return parsedDate;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

export function isoToDisplayDate(value: string): string {
  const date = parseInputDate(value);
  if (!date) return "";

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export function dateToIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatDateInput(value: string, previousValue?: string): string {
  const numbers = value.replace(/\D/g, "").slice(0, 8);
  const isDeleting = value.length < (previousValue?.length || 0);

  if (numbers.length > 4) {
    return `${numbers.slice(0, 2)}/${numbers.slice(2, 4)}/${numbers.slice(4)}`;
  }

  if (numbers.length === 4) {
    return isDeleting
      ? `${numbers.slice(0, 2)}/${numbers.slice(2)}`
      : `${numbers.slice(0, 2)}/${numbers.slice(2)}/`;
  }

  if (numbers.length > 2) {
    return `${numbers.slice(0, 2)}/${numbers.slice(2)}`;
  }

  if (numbers.length === 2) {
    return isDeleting ? numbers : `${numbers}/`;
  }

  return numbers;
}

export function validateDisplayDate(value: string): string {
  if (!value) return "Joining date is required.";

  const parts = value.split("/");
  if (parts.length !== 3) return "Use format DD/MM/YYYY";

  const [dayStr, monthStr, yearStr] = parts;
  if (dayStr.length !== 2) return "Day (DD) must be 2 characters";
  if (monthStr.length !== 2) return "Month (MM) must be 2 characters";
  if (yearStr.length !== 4) return "Year (YYYY) must be 4 characters";

  const day = Number(dayStr);
  const month = Number(monthStr);
  const year = Number(yearStr);

  if (day < 1) return "Day must be at least 01";
  if (month < 1 || month > 12) return "Month must be between 01 and 12";

  const daysInMonth = new Date(year, month, 0).getDate();
  if (day > daysInMonth) {
    return `Day must be between 01 and ${daysInMonth}`;
  }

  if (!parseDisplayDate(value)) return "Invalid date";
  return "";
}

// Backwards-compatible alias used by other pages
export const validateDateInput = validateDisplayDate;

export function parseLocalDate(value: string): Date | null {
  if (!value) return null;
  const [day, month, year] = value.split("/").map(Number);
  if (!year || !month || !day) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const parsedDate = new Date(year, month - 1, day);
  if (
    parsedDate.getFullYear() !== year ||
    parsedDate.getMonth() !== month - 1 ||
    parsedDate.getDate() !== day
  ) {
    return null;
  }

  return parsedDate;
}

export function getTodayInInputFormat(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${day}/${month}/${year}`;
}

export function getServiceLength(startDate: Date, endDate: Date) {
  const start = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const end = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());

  const millisecondsInDay = 1000 * 60 * 60 * 24;
  const totalDays = Math.floor((end.getTime() - start.getTime()) / millisecondsInDay) + 1;

  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    return { years: 0, months: 0, days: totalDays, totalDays };
  }

  const daysInStartMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const daysInEndMonth = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();

  let days = daysInStartMonth - start.getDate() + 1;
  let totalMonths = 0;

  const monthCursor = new Date(start.getFullYear(), start.getMonth() + 1, 1);
  const endMonthStart = new Date(end.getFullYear(), end.getMonth(), 1);

  while (monthCursor < endMonthStart) {
    totalMonths += 1;
    monthCursor.setMonth(monthCursor.getMonth() + 1);
  }

  if (end.getDate() === daysInEndMonth) {
    totalMonths += 1;
  } else {
    days += end.getDate();
  }

  if (start.getDate() === 1 && days >= daysInStartMonth) {
    days -= daysInStartMonth;
    totalMonths += 1;
  }

  if (days >= 30) {
    const extraMonthsFromDays = Math.floor(days / 30);
    totalMonths += extraMonthsFromDays;
    days = days % 30;
  }

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  return { years, months, days, totalDays };
}
