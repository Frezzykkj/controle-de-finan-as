import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { averageComparison, buildCategoryRows } from "../src/components/finance/categoryRows.js";
import { parseAmount } from "../src/utils/amount.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf-8");

test("valor digitado no lançamento rápido aceita o jeito brasileiro", () => {
  assert.equal(parseAmount("12,50"), 12.5);
  assert.equal(parseAmount("1.234,56"), 1234.56);
  assert.equal(parseAmount("R$ 25,9"), 25.9);
  assert.equal(parseAmount("12.5"), 12.5);
  assert.equal(parseAmount(""), 0);
  assert.equal(parseAmount("1,234"), 0);
  assert.equal(parseAmount("abc"), 0);
});

test("média de 3 meses por categoria: só destaca o que passou da média", () => {
  const rows = buildCategoryRows([
    { category_id: 1, category: "Mercado", total: 190, average_3m: 100 },
    { category_id: 2, category: "Farmácia", total: 40, average_3m: 80 },
    { category_id: 3, category: "Lazer", total: 30, average_3m: null },
  ], 260);
  const byLabel = Object.fromEntries(rows.map((row) => [row.label, averageComparison(row)]));
  assert.deepEqual(byLabel.Mercado, { above: true, percent: 90, average: 100 });
  assert.equal(byLabel["Farmácia"].above, false);
  assert.equal(byLabel.Lazer, null);
});

test("o + do celular abre o lançamento rápido e as páginas se atualizam", () => {
  const nav = read("../src/components/layout/MobileNavigation.tsx");
  assert.match(nav, /lazy\(\(\) => import\("\.\.\/finance\/QuickAddModal"\)/);
  assert.match(nav, /aria-label="Lançamento rápido"/);
  for (const page of ["../src/pages/DashboardPage.tsx", "../src/pages/TransactionsPage.tsx"]) {
    assert.match(read(page), /MOVEMENTS_CHANGED_EVENT/);
    assert.doesNotMatch(read(page), /from "\.\.\/components\/finance\/QuickAddModal"/, "a página não deve carregar o formulário rápido junto");
  }
});

test("importação: arrastar, lembrar a conta e guia dos bancos", () => {
  const card = read("../src/components/finance/StatementImportCard.tsx");
  assert.match(card, /onDrop=\{dropFile\}/);
  assert.match(card, /nivra:import-account:/);
  assert.match(card, /Como baixar o extrato do seu banco/);
  assert.match(card, /aria-label="Arquivo do extrato"/);
});

test("edição em lote só para transações que podem mudar de categoria", () => {
  const row = read("../src/components/finance/MovementRow.tsx");
  assert.match(row, /export function canBulkRecategorize/);
  assert.match(row, /movement\.kind !== "transaction" \|\| movement\.parcelamentoId/);
  assert.match(read("../src/pages/TransactionsPage.tsx"), /api\.bulkChangeCategory/);
});

test("service worker nunca guarda a API e as páginas buscam a rede primeiro", () => {
  const sw = read("../public/sw.js");
  assert.match(sw, /url\.pathname\.startsWith\("\/api\/"\)\) return;/);
  assert.match(sw, /request\.mode === "navigate"/);
  assert.match(sw, /fromNetworkThenShell/);
  const pwa = read("../src/utils/pwa.ts");
  assert.match(pwa, /import\.meta\.env\.PROD/);
  assert.match(read("../src/main.tsx"), /registerServiceWorker\(\)/);
});

test("sugestão vai pelo app só para quem está logado", () => {
  const contact = read("../src/pages/ContactPage.tsx");
  assert.match(contact, /user && email \? \(/);
  assert.match(contact, /id="sugestao"/);
  assert.match(read("../src/components/feedback/FeedbackForm.tsx"), /api\.sendFeedback/);
});

test("cabeçalho do histórico quebra a linha no celular em vez de alargar a página", () => {
  const css = read("../src/styles.css");
  assert.match(css, /\.history-heading-actions \{[^}]*flex-wrap: wrap/);
  assert.match(css, /\.transactions-history \.card-heading-row \{[^}]*flex-wrap: wrap/);
});
