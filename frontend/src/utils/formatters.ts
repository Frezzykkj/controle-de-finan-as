export function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

/** Signed money: "+R$ 10,00" / "−R$ 10,00" (true minus sign). */
export function formatSignedCurrency(value: number) {
  const formatted = formatCurrency(Math.abs(value));
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `−${formatted}`;
  return formatted;
}

function parseDateParts(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return year && month && day ? { year, month, day } : null;
}

/**
 * "02 de dez." for dates in the current year; "02 de dez. de 2025" otherwise.
 * `year: "always"` forces the year (deadlines, invoices).
 */
export function formatDate(value: string, options: { year?: "auto" | "always" | "never" } = {}) {
  const parts = parseDateParts(value);
  if (!parts) return value;
  const mode = options.year ?? "auto";
  const currentYear = Number(todayISO().slice(0, 4));
  const showYear = mode === "always" || (mode === "auto" && parts.year !== currentYear);

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    ...(showYear ? { year: "numeric" as const } : {}),
  }).format(new Date(parts.year, parts.month - 1, parts.day));
}

/** "02/12/2026 14:30" in the profile timezone. */
export function formatDateTime(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    ...(userTimeZone ? { timeZone: userTimeZone } : {}),
  }).format(date);
}

/** "dez." (short) or "dezembro de 2026" (long) for a "YYYY-MM" or date string. */
export function formatMonth(value: string, style: "short" | "long" = "short") {
  const [year, month] = value.slice(0, 7).split("-").map(Number);
  if (!year || !month) return value;
  const date = new Date(year, month - 1, 2);
  if (style === "long") {
    return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(date);
  }
  return new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(date).replace(".", "");
}

// The profile's IANA timezone (same one the backend uses for balances).
let userTimeZone: string | undefined;

export function setUserTimeZone(timeZone: string | null | undefined) {
  userTimeZone = timeZone || undefined;
}

export function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

// Calendar date (YYYY-MM-DD) in the profile's timezone, falling back to the
// browser's local date. Never use toISOString() for this: it returns the UTC
// date, which in Brazil is already "tomorrow" from 21:00 onwards.
export function todayISO(reference: Date = new Date(), timeZone: string | undefined = userTimeZone) {
  if (timeZone) {
    try {
      // en-CA formats as YYYY-MM-DD.
      return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(reference);
    } catch {
      // Unknown zone in this browser: use the local calendar below.
    }
  }
  const year = reference.getFullYear();
  const month = String(reference.getMonth() + 1).padStart(2, "0");
  const day = String(reference.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthRange() {
  const [year, month, day] = todayISO().split("-");
  const lastDay = String(new Date(Number(year), Number(month), 0).getDate()).padStart(2, "0");

  return {
    start: `${year}-${month}-01`,
    end: `${year}-${month}-${day}`,
    monthEnd: `${year}-${month}-${lastDay}`,
    label: new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(Number(year), Number(month) - 1, 1)),
  };
}
