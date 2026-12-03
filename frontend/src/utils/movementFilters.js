// Transactions filters <-> URL query, so links, the back button and saved
// filters all describe the same view. Pure for tests.

import { quickRange } from "./dateRanges.js";

export const TYPE_FILTERS = ["todos", "entrada", "saida", "transferencia"];
export const ORIGIN_FILTERS = ["todas", "manual", "open_finance", "conciliada"];

export const EMPTY_FILTERS = {
  search: "",
  typeFilter: "todos",
  accountFilter: 0,
  categoryFilter: 0,
  originFilter: "todas",
  startDate: "",
  endDate: "",
  minAmount: "",
  maxAmount: "",
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT = /^\d+(?:[.,]\d{1,2})?$/;

/** Reads ?q, ?tipo, ?conta, ?categoria, ?origem, ?de, ?ate, ?min, ?max and ?periodo=mes. */
export function filtersFromParams(params, today) {
  const tipo = params.get("tipo");
  const origem = params.get("origem");
  const month = params.get("periodo") === "mes" ? quickRange("este-mes", today) : null;
  const de = params.get("de");
  const ate = params.get("ate");
  const min = params.get("min");
  const max = params.get("max");
  return {
    search: (params.get("q") ?? "").slice(0, 120),
    typeFilter: tipo && TYPE_FILTERS.includes(tipo) ? tipo : "todos",
    accountFilter: Number(params.get("conta")) || 0,
    categoryFilter: Number(params.get("categoria")) || 0,
    originFilter: origem && ORIGIN_FILTERS.includes(origem) ? origem : "todas",
    startDate: de && DATE.test(de) ? de : month?.start ?? "",
    endDate: ate && DATE.test(ate) ? ate : month?.end ?? "",
    minAmount: min && AMOUNT.test(min) ? min : "",
    maxAmount: max && AMOUNT.test(max) ? max : "",
  };
}

/** Only non-default filters, in a stable order. */
export function filtersToParams(filters) {
  const params = new URLSearchParams();
  if (filters.search.trim()) params.set("q", filters.search.trim());
  if (filters.typeFilter !== "todos") params.set("tipo", filters.typeFilter);
  if (filters.accountFilter) params.set("conta", String(filters.accountFilter));
  if (filters.categoryFilter) params.set("categoria", String(filters.categoryFilter));
  if (filters.originFilter !== "todas") params.set("origem", filters.originFilter);
  if (filters.startDate) params.set("de", filters.startDate);
  if (filters.endDate) params.set("ate", filters.endDate);
  if (filters.minAmount) params.set("min", filters.minAmount);
  if (filters.maxAmount) params.set("max", filters.maxAmount);
  return params;
}

export function hasActiveFilters(filters) {
  return filtersToParams(filters).toString() !== "";
}

/** "1.234,5" / "1234.5" -> "1234.50"; "" for empty or invalid input. */
export function normalizeAmount(text) {
  const cleaned = String(text ?? "").trim().replace(/\s|R\$/gi, "");
  if (!cleaned) return "";
  const decimal = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
  const value = Number(decimal);
  return Number.isFinite(value) && value >= 0 ? value.toFixed(2) : "";
}

const SAVED_LIMIT = 8;

function storageKey(userId) {
  return `nivra:transaction-filters:v1:${userId}`;
}

/** Saved filters live in this browser only (a convenience, not account data). */
export function readSavedFilters(storage, userId) {
  try {
    const parsed = JSON.parse(storage.getItem(storageKey(userId)) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter((item) => item && typeof item.name === "string" && typeof item.query === "string").slice(0, SAVED_LIMIT)
      : [];
  } catch {
    return [];
  }
}

export function saveFilter(storage, userId, name, query) {
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed || !query) return readSavedFilters(storage, userId);
  const next = [{ name: trimmed, query }, ...readSavedFilters(storage, userId).filter((item) => item.name !== trimmed)].slice(0, SAVED_LIMIT);
  try {
    storage.setItem(storageKey(userId), JSON.stringify(next));
  } catch {
    // Storage blocked (private mode): the filter just isn't remembered.
  }
  return next;
}

export function removeSavedFilter(storage, userId, name) {
  const next = readSavedFilters(storage, userId).filter((item) => item.name !== name);
  try {
    storage.setItem(storageKey(userId), JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
