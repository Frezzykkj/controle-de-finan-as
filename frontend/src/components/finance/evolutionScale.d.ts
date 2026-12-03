export interface EvolutionPointInput {
  month: string;
  income: number;
  expenses: number;
  result: number;
}

export interface BarGeometry {
  x: number;
  y: number;
  height: number;
  width: number;
}

export interface EvolutionColumn {
  month: string;
  center: number;
  income: BarGeometry;
  expenses: BarGeometry;
  resultY: number;
}

export declare const CHART_HEIGHT: number;
export declare const COLUMN_WIDTH: number;
export declare function niceCeiling(value: number): number;
export declare function evolutionGeometry(points: EvolutionPointInput[]): {
  width: number;
  height: number;
  baseline: number;
  top: number;
  bottom: number;
  columns: EvolutionColumn[];
  resultPath: string;
};
export declare function isEmptyEvolution(points: EvolutionPointInput[]): boolean;
