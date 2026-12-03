export interface CategoryRow {
  key: string;
  categoryId: number | null;
  label: string;
  amount: number;
  share: number;
  isOther: boolean;
}

export function buildCategoryRows(
  top: Array<{ category_id: number | null; category: string; total: number }>,
  expenseTotal: number,
  otherTotal?: number,
  otherCount?: number,
): CategoryRow[];
export function barWidth(row: CategoryRow, rows: CategoryRow[]): number;
export function formatShare(share: number): string;
