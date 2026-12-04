// Rows for the "Gastos por categoria" chart: top categories plus "Outras".
// Shares are computed from the full expense total, so bars add up to 100%.

const CENTS = 100;

function toCents(value) {
  return Math.round(Number(value || 0) * CENTS);
}

/**
 * @param {Array<{category_id: number|null, category: string, total: number}>} top
 * @param {number} expenseTotal  sum of every expense category
 * @param {number} otherTotal    remainder beyond `top`
 * @param {number} otherCount    how many categories are in the remainder
 */
export function buildCategoryRows(top, expenseTotal, otherTotal = 0, otherCount = 0) {
  const totalCents = toCents(expenseTotal) || top.reduce((sum, item) => sum + toCents(item.total), 0) + toCents(otherTotal);
  if (totalCents <= 0) return [];
  const rows = [...top]
    .filter((item) => toCents(item.total) > 0)
    .sort((a, b) => toCents(b.total) - toCents(a.total) || a.category.localeCompare(b.category, "pt-BR"))
    .map((item) => ({
      key: `category-${item.category_id ?? "none"}`,
      categoryId: item.category_id,
      label: item.category || "Sem categoria",
      amount: toCents(item.total) / CENTS,
      share: toCents(item.total) / totalCents,
      isOther: false,
      average: item.average_3m === null || item.average_3m === undefined ? null : toCents(item.average_3m) / CENTS,
    }));
  if (toCents(otherTotal) > 0) {
    rows.push({
      key: "category-other",
      categoryId: null,
      label: otherCount > 1 ? `Outras ${otherCount} categorias` : "Outra categoria",
      amount: toCents(otherTotal) / CENTS,
      share: toCents(otherTotal) / totalCents,
      isOther: true,
      average: null,
    });
  }
  return rows;
}

/** Bar width relative to the largest row, so the top category fills the track. */
export function barWidth(row, rows) {
  const largest = Math.max(...rows.map((item) => item.amount), 0);
  if (largest <= 0) return 0;
  return Math.max(2, Math.round((row.amount / largest) * 1000) / 10);
}

export function formatShare(share) {
  return `${(share * 100).toLocaleString("pt-BR", { maximumFractionDigits: share < 0.1 ? 1 : 0 })}%`;
}

/**
 * How this month compares with the category's recent monthly average.
 * The month is still running, so only spending already above the average is
 * flagged; otherwise the average is shown as a reference.
 * @param {{amount: number, average: number|null}} row
 * @returns {{above: boolean, percent: number, average: number} | null}
 */
export function averageComparison(row) {
  if (row.average === null || row.average === undefined || row.average <= 0) return null;
  const difference = row.amount - row.average;
  const percent = Math.round((difference / row.average) * 100);
  return { above: percent >= 10 && difference >= 10, percent, average: row.average };
}
