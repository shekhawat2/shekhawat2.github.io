// Sitewide date/time formatting helpers — format times in IST (Asia/Kolkata)
export function toDate(value?: string | number | Date): Date | null {
  if (value === undefined || value === null) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

export function formatDateTime(
  value?: string | number | Date,
  options?: Intl.DateTimeFormatOptions,
  locale = "en-IN"
): string {
  const d = toDate(value);
  if (!d) return "";
  const defaultOpts: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  };
  const opts = { timeZone: "Asia/Kolkata", ...defaultOpts, ...options } as Intl.DateTimeFormatOptions;
  try {
    return new Intl.DateTimeFormat(locale, opts).format(d);
  } catch {
    return d.toString();
  }
}

export function formatTime(
  value?: string | number | Date,
  options?: Intl.DateTimeFormatOptions,
  locale = "en-IN"
): string {
  const d = toDate(value);
  if (!d) return "";
  const defaultOpts: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  const opts = { timeZone: "Asia/Kolkata", ...defaultOpts, ...options } as Intl.DateTimeFormatOptions;
  try {
    return new Intl.DateTimeFormat(locale, opts).format(d);
  } catch {
    return d.toString();
  }
}

export function formatDate(value?: string | number | Date, options?: Intl.DateTimeFormatOptions, locale = "en-IN") {
  const d = toDate(value);
  if (!d) return "";
  const defaultOpts: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric" };
  const opts = { timeZone: "Asia/Kolkata", ...defaultOpts, ...options } as Intl.DateTimeFormatOptions;
  try {
    return new Intl.DateTimeFormat(locale, opts).format(d);
  } catch {
    return d.toString();
  }
}

export function formatMonthName(value?: string | number | Date, locale = "en-IN") {
  return formatDate(value, { month: "long" }, locale);
}

// Use named exports only to satisfy lint rules.
