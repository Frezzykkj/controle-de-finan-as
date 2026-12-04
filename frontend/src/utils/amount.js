/**
 * Reads an amount typed by a person: "12,50", "1.234,56", "R$ 12,5" or "12.5".
 * Returns 0 for anything that is not a valid positive amount with up to 2 decimals.
 * @param {string} text
 * @returns {number}
 */
export function parseAmount(text) {
  const clean = String(text ?? "").trim().replace(/\s|R\$/g, "");
  if (!clean) return 0;
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return 0;
  return Math.round(Number(normalized) * 100) / 100;
}
