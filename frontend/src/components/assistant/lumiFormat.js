// Markdown-lite for Lumi replies: paragraphs, bullet and numbered lists, small
// tables and **bold**, plus highlighted R$ amounts. It returns plain data (no
// HTML strings), so the React side never needs dangerouslySetInnerHTML.

const BULLET = /^\s*[-•*]\s+/;
const NUMBERED = /^\s*\d{1,2}[.)]\s+/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const MONEY = /((?:[−-]\s?)?R\$\s?[−-]?\d{1,3}(?:\.\d{3})*(?:,\d{2})?)/g;

/** Splits text into {text, bold, money} runs. */
export function inlineRuns(text) {
  const runs = [];
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (!part) continue;
    const bold = part.startsWith("**") && part.endsWith("**") && part.length > 4;
    const content = bold ? part.slice(2, -2) : part;
    for (const piece of content.split(MONEY)) {
      if (!piece) continue;
      MONEY.lastIndex = 0;
      const money = /^(?:[−-]\s?)?R\$/.test(piece) && /\d/.test(piece);
      runs.push({ text: piece, bold, money });
    }
  }
  return runs;
}

function cells(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

/** Groups lines into blocks: {type: "p"|"ul"|"ol"|"table", ...}. */
export function parseLumiText(content) {
  const lines = String(content ?? "").replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }
    if (TABLE_ROW.test(line) && index + 1 < lines.length && TABLE_SEPARATOR.test(lines[index + 1])) {
      const header = cells(line);
      const rows = [];
      index += 2;
      while (index < lines.length && TABLE_ROW.test(lines[index])) {
        rows.push(cells(lines[index]).slice(0, header.length));
        index += 1;
      }
      blocks.push({ type: "table", header, rows: rows.slice(0, 20) });
      continue;
    }
    if (BULLET.test(line) || NUMBERED.test(line)) {
      const ordered = NUMBERED.test(line);
      const pattern = ordered ? NUMBERED : BULLET;
      const items = [];
      while (index < lines.length && pattern.test(lines[index])) {
        items.push(lines[index].replace(pattern, "").trim());
        index += 1;
      }
      blocks.push({ type: ordered ? "ol" : "ul", items });
      continue;
    }
    const paragraph = [];
    while (index < lines.length && lines[index].trim() && !BULLET.test(lines[index]) && !NUMBERED.test(lines[index]) && !TABLE_ROW.test(lines[index])) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push({ type: "p", text: paragraph.join(" ").replace(/^#{1,4}\s+/, "") });
  }
  return blocks;
}
