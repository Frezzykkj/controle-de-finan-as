export interface CategoryRow {
  key: string;
  categoryId: number | null;
  label: string;
  amount: number;
  share: number;
  isOther: boolean;
  /** Monthly average of the previous months, when there is history. */
  average: number | null;
}

export function buildCategoryRows(
  top: Array<{ category_id: number | null; category: string; total: number; average_3m?: number | null }>,
  expenseTotal: number,
  otherTotal?: number,
  otherCount?: number,
): CategoryRow[];
export function barWidth(row: CategoryRow, rows: CategoryRow[]): number;
export function formatShare(share: number): string;
export function averageComparison(row: Pick<CategoryRow, "amount" | "average">): { above: boolean; percent: number; average: number } | null;
