import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const dashboard = readFileSync(new URL("../src/pages/DashboardPage.tsx", import.meta.url), "utf8");
const goals = readFileSync(new URL("../src/components/goals/GoalCard.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

test("saldo não mostra mensagem de erro enquanto ainda carrega", () => {
  assert.match(dashboard, /<small>\{loading \? <span className="skeleton skeleton-line" \/> : accounts === null \? "Não foi possível carregar este valor\."/);
});

test("período do orçamento capitaliza só a primeira letra (\"Novembro de 2026\")", () => {
  assert.doesNotMatch(styles, /\.budget-period > div \{[^}]*text-transform: capitalize/);
  assert.match(styles, /\.budget-period > div strong::first-letter \{ text-transform: uppercase; \}/);
});

test("ações de ícone das metas quebram linha juntas", () => {
  assert.match(goals, /<span className="goal-actions-icons">\s*<IconButton icon=\{Pencil\} label=\{`Editar/);
  assert.match(styles, /\.goal-actions-icons \{ display: flex; gap: (8px|var\(--space-2\)); margin-left: auto; \}/);
});

test("design system: tipografia, raios e espaçamentos usam a escala de tokens", () => {
  const sizes = [...styles.matchAll(/font-size:\s*([^;}\n]+)/g)].map((match) => match[1].trim());
  const offScale = sizes.filter((value) => !/^(var\(--text-[a-z0-9]+\)( !important)?|clamp\(.+\)|0|inherit)$/.test(value));
  assert.deepEqual(offScale, [], "font-size fora da escala");
  // Single values only: two-axis gaps and chat-bubble corners are deliberate shapes.
  assert.doesNotMatch(styles, /border-radius:\s*(?:[1-9]|1\d)px\s*[;}]/, "raio fora da escala");
  assert.doesNotMatch(styles, /(?<![-\w])gap:\s*\d+px\s*[;}]/, "gap fora da escala");
});

test("tema escuro define as cores de alerta e não repete cores fixas", () => {
  const dark = styles.slice(styles.indexOf(':root[data-theme="dark"]'), styles.indexOf("}", styles.indexOf(':root[data-theme="dark"]')));
  for (const token of ["color-scheme: dark", "--warning:", "--warning-strong:", "--attention:", "--danger:", "--backdrop:"]) {
    assert.ok(dark.includes(token), `tema escuro sem ${token}`);
  }
  assert.doesNotMatch(styles, /var\(--warning-strong, #/);
  assert.doesNotMatch(styles, /color: #(a16207|b45309|fbbf24)/);
});
