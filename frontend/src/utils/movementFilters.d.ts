export type TypeFilter = "todos" | "entrada" | "saida" | "transferencia";
export type OriginFilter = "todas" | "manual" | "open_finance" | "conciliada";

export interface MovementFilters {
  search: string;
  typeFilter: TypeFilter;
  accountFilter: number;
  categoryFilter: number;
  originFilter: OriginFilter;
  startDate: string;
  endDate: string;
  minAmount: string;
  maxAmount: string;
}

export interface SavedFilter {
  name: string;
  query: string;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export declare const TYPE_FILTERS: TypeFilter[];
export declare const ORIGIN_FILTERS: OriginFilter[];
export declare const EMPTY_FILTERS: MovementFilters;
export declare function filtersFromParams(params: URLSearchParams, today: string): MovementFilters;
export declare function filtersToParams(filters: MovementFilters): URLSearchParams;
export declare function hasActiveFilters(filters: MovementFilters): boolean;
export declare function normalizeAmount(text: string): string;
export declare function readSavedFilters(storage: StorageLike, userId: number): SavedFilter[];
export declare function saveFilter(storage: StorageLike, userId: number, name: string, query: string): SavedFilter[];
export declare function removeSavedFilter(storage: StorageLike, userId: number, name: string): SavedFilter[];
