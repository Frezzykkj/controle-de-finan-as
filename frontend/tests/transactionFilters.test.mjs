import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { addDays, matchQuickRange, monthRange, quickRange } from "../src/utils/dateRanges.js";
import { EMPTY_FILTERS, filtersFromParams, filtersToParams, hasActiveFilters, normalizeAmount, readSavedFilters, removeSavedFilter, saveFilter } from "../src/utils/movementFilters.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

function memoryStorage() {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) };
}

test("períodos rápidos usam o 'hoje' do usuário e viram de ano", () => {
  assert.deepEqual(quickRange("este-mes", "2026-02-14"), { start: "2026-02-01", end: "2026-02-28" });
  assert.deepEqual(quickRange("mes-passado", "2026-01-10"), { start: "2025-12-01", end: "2025-12-31" });
  assert.deepEqual(quickRange("ultimos-30", "2026-03-01"), { start: "2026-01-31", end: "2026-03-01" });
  assert.deepEqual(quickRange("este-ano", "2026-07-04"), { start: "2026-01-01", end: "2026-12-31" });
  assert.equal(quickRange("desconhecido", "2026-07-04"), null);
  assert.equal(addDays("2024-02-28", 1), "2024-02-29");
  assert.deepEqual(monthRange("2024-02"), { start: "2024-02-01", end: "2024-02-29" });
  assert.equal(matchQuickRange("2026-02-01", "2026-02-28", "2026-02-14"), "este-mes");
  assert.equal(matchQuickRange("2026-02-03", "2026-02-10", "2026-02-14"), "personalizado");
  assert.equal(matchQuickRange("", "", "2026-02-14"), "");
});

test("filtros vão e voltam da URL sem perder nada e ignoram valores inválidos", () => {
  const filters = { ...EMPTY_FILTERS, search: "mercado", typeFilter: "saida", categoryFilter: 7, startDate: "2026-02-01", endDate: "2026-02-28", minAmount: "10", maxAmount: "99,90" };
  const params = filtersToParams(filters);
  assert.equal(params.toString(), "q=mercado&tipo=saida&categoria=7&de=2026-02-01&ate=2026-02-28&min=10&max=99%2C90");
  assert.deepEqual(filtersFromParams(params, "2026-02-14"), filters);
  const hostile = filtersFromParams(new URLSearchParams("tipo=hack&origem=x&de=ontem&min=abc&conta=-1"), "2026-02-14");
  assert.equal(hostile.typeFilter, "todos");
  assert.equal(hostile.originFilter, "todas");
  assert.equal(hostile.startDate, "");
  assert.equal(hostile.minAmount, "");
  assert.equal(filtersFromParams(new URLSearchParams("periodo=mes"), "2026-02-14").endDate, "2026-02-28");
  assert.equal(hasActiveFilters(EMPTY_FILTERS), false);
  assert.equal(normalizeAmount("1.234,5"), "1234.50");
  assert.equal(normalizeAmount("R$ 50"), "50.00");
  assert.equal(normalizeAmount("abc"), "");
});

test("filtros salvos ficam por usuário, sem duplicar nome e com limite", () => {
  const storage = memoryStorage();
  saveFilter(storage, 1, "Mercado", "q=mercado");
  saveFilter(storage, 1, "Mercado", "q=mercado&tipo=saida");
  assert.deepEqual(readSavedFilters(storage, 1), [{ name: "Mercado", query: "q=mercado&tipo=saida" }]);
  assert.deepEqual(readSavedFilters(storage, 2), []);
  for (let index = 0; index < 12; index += 1) saveFilter(storage, 1, `F${index}`, `q=${index}`);
  assert.equal(readSavedFilters(storage, 1).length, 8);
  assert.equal(removeSavedFilter(storage, 1, "F11").some((item) => item.name === "F11"), false);
  storage.setItem("nivra:transaction-filters:v1:3", "{quebrado");
  assert.deepEqual(readSavedFilters(storage, 3), []);
});

test("transações exportam CSV com os filtros atuais e mantêm os filtros na URL", () => {
  const page = read("../src/pages/TransactionsPage.tsx");
  assert.match(page, /api\.exportMovements\(movementQuery\(\)\)/);
  assert.match(page, /setSearchParams\(next, \{ replace: true \}\)/);
  assert.match(page, /QUICK_RANGES\.map/);
  assert.match(page, /aria-label="Valor mínimo"/);
  const api = read("../src/services/api.ts");
  assert.match(api, /\/api\/transactions\/export\?/);
  assert.match(api, /response\.blob\(\)/);
});

test("recorrências: formulário com 'Todo mês', seção própria e confirmação ao pausar/excluir", () => {
  const form = read("../src/components/finance/MovementForm.tsx");
  assert.match(form, /aria-label="Repetir todo mês"/);
  const section = read("../src/components/finance/RecurrenceSection.tsx");
  assert.match(section, /id="recurrences"/);
  assert.match(section, /title: "Pausar recorrência"/);
  assert.match(section, /title: "Excluir recorrência"/);
  assert.match(section, /<Modal error=\{modalError\}/);
  assert.doesNotMatch(section, /window\.confirm/);
  assert.match(read("../src/components/finance/MovementRow.tsx"), /Transação recorrente: ver recorrências/);
  assert.match(read("../src/components/layout/AppLayout.tsx"), /api\.materializeRecurrences\(\)/);
  const page = read("../src/pages/TransactionsPage.tsx");
  assert.match(page, /values\.forma === "recorrente"/);
  assert.match(page, /params\.get\("recorrencia_categoria"\)/, "não colide com o filtro ?categoria=");
});
