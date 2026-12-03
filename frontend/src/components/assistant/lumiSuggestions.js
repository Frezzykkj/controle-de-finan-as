// Starting questions for Lumi built from what the user's data shows right now.
// Falls back to the fixed list when there is nothing specific to ask about.

export const DEFAULT_SUGGESTIONS = [
  "Quanto eu gastei este mês?",
  "Como estou em relação ao mês passado?",
  "Quais foram meus maiores gastos?",
  "Tenho alguma cobrança recorrente próxima?",
  "Como estão meus orçamentos e metas?",
  "Qual é minha projeção para este mês?",
];

function trimQuestion(text) {
  const clean = String(text).replace(/\s+/g, " ").trim();
  return clean.length > 90 ? `${clean.slice(0, 87).trimEnd()}…` : clean;
}

/** Up to `limit` questions: data-specific first, then the defaults, without repeats. */
export function buildLumiSuggestions(insights, limit = 6) {
  const specific = [];
  if (insights) {
    for (const item of insights.attention ?? []) {
      if (item?.title) specific.push(`Me explique: ${item.title.replace(/[.!]$/, "").toLocaleLowerCase("pt-BR")}`);
    }
    const unusual = (insights.unusual_expenses ?? [])[0];
    if (unusual?.description) specific.push(`Por que "${unusual.description}" saiu do padrão?`);
    const category = (insights.top_expense_categories ?? [])[0];
    if (category?.category) specific.push(`Como reduzir meus gastos com ${category.category}?`);
    const recurring = (insights.recurring_expenses ?? []).find((item) => item?.amount_change);
    if (recurring?.description) specific.push(`O valor de ${recurring.description} mudou?`);
  }
  const seen = new Set();
  const result = [];
  for (const question of [...specific, ...DEFAULT_SUGGESTIONS]) {
    const trimmed = trimQuestion(question);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= limit) break;
  }
  return result;
}
