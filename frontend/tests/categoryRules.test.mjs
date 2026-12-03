import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("mudar categoria oferece aplicar aos semelhantes, marcado por padrão, só quando há outros", () => {
  const page = read("../src/pages/TransactionsPage.tsx");
  assert.match(page, /api\.getSimilarBankTransactions\(recategorizingId\)/);
  assert.match(page, /useState\(true\)/, "aplicar a todos começa marcado");
  assert.match(page, /\(similar\?\.quantidade \?\? 0\) > 1/, "só aparece quando há outros lançamentos");
  assert.match(page, /api\.setBankTransactionCategory\(recategorizing\.movement\.id, recategorizing\.categoryId, applyAll\)/);
  assert.match(page, /e aos próximos extratos/);
  assert.match(page, /type="checkbox"/);
});

test("regras ficam em Categorias: lista, erro com nova tentativa e apagar com confirmação", () => {
  const page = read("../src/pages/settings/CategoriesPage.tsx");
  assert.match(page, /api\.getCategoryRules\(\)/);
  assert.match(page, /onRetry=\{\(\) => void loadRules\(\)\}/);
  assert.match(page, /title: "Apagar regra"/);
  assert.match(page, /api\.deleteCategoryRule\(rule\.id\)/);
  assert.doesNotMatch(page, /window\.confirm/);
  const api = read("../src/services/api.ts");
  assert.match(api, /aplicar_semelhantes: applyToSimilar/);
  assert.match(api, /"\/categorization-rules"/);
});

test("estilos novos usam tokens do tema", () => {
  const css = read("../src/styles.css");
  const block = css.split("\n").filter((line) => line.startsWith(".checkbox-field") || line.startsWith(".category-rule-row")).join("\n");
  assert.ok(block.length > 0);
  assert.doesNotMatch(block, /#[0-9a-f]{3,6}\b/i, "sem cores fixas");
  assert.match(block, /accent-color: var\(--primary\)/);
});
