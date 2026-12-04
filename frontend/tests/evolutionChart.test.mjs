import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { CHART_HEIGHT, evolutionGeometry, isEmptyEvolution, niceCeiling } from "../src/components/finance/evolutionScale.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("escala arredonda para valores redondos", () => {
  assert.equal(niceCeiling(0), 0);
  assert.equal(niceCeiling(830), 1000);
  assert.equal(niceCeiling(1900), 2000);
  assert.equal(niceCeiling(2300), 2500);
  assert.equal(niceCeiling(4100), 5000);
});

test("mês com déficit fica abaixo da linha zero; barras nunca saem do gráfico", () => {
  const points = [
    { month: "2026-10", income: 3000, expenses: 1000, result: 2000 },
    { month: "2026-11", income: 1000, expenses: 2500, result: -1500 },
    { month: "2026-12", income: 0, expenses: 0, result: 0 },
  ];
  const geometry = evolutionGeometry(points);
  assert.equal(geometry.columns.length, 3);
  assert.ok(geometry.bottom < 0, "domínio inclui o déficit");
  const [first, deficit, empty] = geometry.columns;
  assert.ok(deficit.resultY > geometry.baseline, "resultado negativo abaixo da base");
  assert.ok(first.resultY < geometry.baseline);
  assert.equal(empty.income.height, 0);
  for (const column of geometry.columns) {
    for (const bar of [column.income, column.expenses]) {
      assert.ok(bar.y >= 0 && bar.y + bar.height <= CHART_HEIGHT + 0.001);
    }
  }
  assert.equal(geometry.resultPath.split(" ").length, 3);
  assert.equal(isEmptyEvolution([{ month: "2026-12", income: 0, expenses: 0, result: 0 }]), true);
});

test("gráfico é acessível e cada mês abre as transações do mês", () => {
  const chart = read("../src/components/finance/EvolutionChart.tsx");
  assert.match(chart, /<div className="sr-only"><table>/);
  assert.match(chart, /aria-hidden="true" className="evolution-svg"/);
  assert.match(chart, /to=\{`\/transactions\?de=\$\{range\.start\}&ate=\$\{range\.end\}`\}/);
  assert.match(chart, /onRetry=/);
  assert.match(chart, /aria-pressed=\{months === option\}/);
  assert.match(read("../src/pages/DashboardPage.tsx"), /<EvolutionChart \/>/);
});
