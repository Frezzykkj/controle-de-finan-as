export interface DateRange {
  start: string;
  end: string;
}

export type QuickRangeKey = "este-mes" | "mes-passado" | "ultimos-30" | "este-ano";

export declare function addDays(isoDate: string, days: number): string;
export declare const QUICK_RANGES: { key: QuickRangeKey; label: string }[];
export declare function quickRange(key: string, today: string): DateRange | null;
export declare function matchQuickRange(start: string, end: string, today: string): QuickRangeKey | "personalizado" | "";
export declare function monthRange(month: string): DateRange;
