// Quick date ranges for filters, computed from the user's "today" (YYYY-MM-DD).
// Pure so they can be tested without a browser.

function parts(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month, day };
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function iso(year, month, day) {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function lastDayOfMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Adds days to a calendar date without timezone drift. */
export function addDays(isoDate, days) {
  const { year, month, day } = parts(isoDate);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return iso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export const QUICK_RANGES = [
  { key: "este-mes", label: "Este mês" },
  { key: "mes-passado", label: "Mês passado" },
  { key: "ultimos-30", label: "Últimos 30 dias" },
  { key: "este-ano", label: "Este ano" },
];

/** {start, end} for a quick range key, or null for an unknown key. */
export function quickRange(key, today) {
  const { year, month } = parts(today);
  switch (key) {
    case "este-mes":
      return { start: iso(year, month, 1), end: iso(year, month, lastDayOfMonth(year, month)) };
    case "mes-passado": {
      const previousYear = month === 1 ? year - 1 : year;
      const previousMonth = month === 1 ? 12 : month - 1;
      return { start: iso(previousYear, previousMonth, 1), end: iso(previousYear, previousMonth, lastDayOfMonth(previousYear, previousMonth)) };
    }
    case "ultimos-30":
      return { start: addDays(today, -29), end: today };
    case "este-ano":
      return { start: iso(year, 1, 1), end: iso(year, 12, 31) };
    default:
      return null;
  }
}

/** Which quick range (if any) a start/end pair corresponds to; "" means custom or none. */
export function matchQuickRange(start, end, today) {
  if (!start && !end) return "";
  for (const range of QUICK_RANGES) {
    const value = quickRange(range.key, today);
    if (value && value.start === start && value.end === end) return range.key;
  }
  return "personalizado";
}

/** {start, end} for a "YYYY-MM" month, used by chart links. */
export function monthRange(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  return { start: iso(year, monthNumber, 1), end: iso(year, monthNumber, lastDayOfMonth(year, monthNumber)) };
}
