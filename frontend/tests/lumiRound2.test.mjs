import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { inlineRuns, parseLumiText } from "../src/components/assistant/lumiFormat.js";
import { DEFAULT_SUGGESTIONS, buildLumiSuggestions } from "../src/components/assistant/lumiSuggestions.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("respostas da Lumi viram listas, tabelas, negrito e valores destacados — sem HTML cru", () => {
  const blocks = parseLumiText("Resumo do mês\n\n- **Mercado**: R$ 610,00\n- Lazer: R$ 1.240,00\n\n1. Primeiro\n2. Segundo\n\n| Categoria | Valor |\n|---|---|\n| Mercado | R$ 610,00 |");
  assert.deepEqual(blocks.map((block) => block.type), ["p", "ul", "ol", "table"]);
  assert.deepEqual(blocks[3].header, ["Categoria", "Valor"]);
  assert.deepEqual(blocks[3].rows, [["Mercado", "R$ 610,00"]]);
  const runs = inlineRuns("**Mercado**: R$ 610,00");
  assert.deepEqual(runs.map((run) => [run.text, run.bold, run.money]), [["Mercado", true, false], [": ", false, false], ["R$ 610,00", false, true]]);
  assert.equal(parseLumiText("<script>alert(1)</script>")[0].text, "<script>alert(1)</script>", "texto continua texto");
  const component = read("../src/components/assistant/LumiMessage.tsx");
  assert.doesNotMatch(component, /dangerouslySetInnerHTML/);
});

test("sugestões partem dos dados do mês e completam com as padrão", () => {
  assert.deepEqual(buildLumiSuggestions(null), DEFAULT_SUGGESTIONS);
  const suggestions = buildLumiSuggestions({
    attention: [{ title: "Seus gastos passaram das entradas." }],
    unusual_expenses: [{ description: "Notebook" }],
    top_expense_categories: [{ category: "Moradia" }],
    recurring_expenses: [],
  });
  assert.equal(suggestions.length, 6);
  assert.equal(suggestions[0], "Me explique: seus gastos passaram das entradas");
  assert.ok(suggestions.includes('Por que "Notebook" saiu do padrão?'));
  assert.ok(suggestions.includes("Como reduzir meus gastos com Moradia?"));
});

test("Lumi reabre cartões só para leitura, marca falhas e oferece memórias e 'apagar tudo' com confirmação", () => {
  const page = read("../src/pages/LumiPage.tsx");
  assert.match(page, /restored\.storedStatus = status/);
  assert.match(page, /confirmation: null/, "cartão reaberto nunca recebe token");
  assert.match(page, /message\.status === "failed"/);
  assert.match(page, /api\.createLumiMemory\(/);
  assert.match(page, /title: "Apagar todas as conversas"/);
  assert.match(page, /title: "Apagar todas as memórias"/);
  assert.match(page, /searchParams\.get\("pergunta"\)/);
  assert.doesNotMatch(page, /sendMessage\(question/, "pergunta vinda de link não é enviada sozinha");
  const card = read("../src/components/assistant/LumiActionProposalCard.tsx");
  assert.match(card, /STORED_STATUS_TEXT/);
  assert.doesNotMatch(card, /nesta versão/);
  assert.match(read("../src/pages/DashboardPage.tsx"), /\/lumi\?pergunta=/);
});
