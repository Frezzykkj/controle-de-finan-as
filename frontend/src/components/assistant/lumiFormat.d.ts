export interface InlineRun {
  text: string;
  bold: boolean;
  money: boolean;
}

export type LumiBlock =
  | { type: "p"; text: string }
  | { type: "ul" | "ol"; items: string[] }
  | { type: "table"; header: string[]; rows: string[][] };

export declare function inlineRuns(text: string): InlineRun[];
export declare function parseLumiText(content: string): LumiBlock[];
