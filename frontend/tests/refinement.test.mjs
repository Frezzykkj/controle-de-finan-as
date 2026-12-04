import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { barWidth, buildCategoryRows, formatShare } from "../src/components/finance/categoryRows.js";
import { formatDate, formatMonth, formatSignedCurrency, setUserTimeZone } from "../src/utils/formatters.ts";
import { monthResult } from "../src/utils/monthResult.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const pagesDir = new URL("../src/pages/", import.meta.url);
const allPages = [
  ...readdirSync(pagesDir).filter((name) => name.endsWith(".tsx")).map((name) => read(`../src/pages/${name}`)),
  ...readdirSync(new URL("settings/", pagesDir)).map((name) => read(`../src/pages/settings/${name}`)),
].join("\n");

test("Resultado do mês vira Déficit quando o mês fecha negativo", () => {
  // Intl uses a non-breaking space after "R$"; compare with plain spaces.
  const plain = (value) => value.replace(/\s/g, " ");
  const deficit = monthResult(-230);
  assert.deepEqual({ ...deficit, value: plain(deficit.value) }, { label: "Déficit do mês", tone: "amount-expense", value: "−R$ 230,00" });
  assert.equal(monthResult(1039.6).label, "Resultado do mês");
  assert.equal(plain(monthResult(1039.6).value), "+R$ 1.039,60");
  assert.equal(plain(monthResult(0).value), "R$ 0,00");
  assert.equal(plain(formatSignedCurrency(-0.01)), "−R$ 0,01");
  const dashboard = read("../src/pages/DashboardPage.tsx");
  assert.doesNotMatch(dashboard, /Math\.max\(profit\.lucro, 0\)/, "não esconde o déficit");
  assert.match(dashboard, /monthResult\(profit\.lucro\)/);
});

test("datas mostram o ano quando não é o ano corrente ou quando pedido", () => {
  setUserTimeZone("America/Sao_Paulo");
  const thisYear = new Date().getFullYear();
  assert.doesNotMatch(formatDate(`${thisYear}-03-05`), /\d{4}/);
  assert.match(formatDate(`${thisYear - 1}-03-05`), new RegExp(String(thisYear - 1)));
  assert.match(formatDate(`${thisYear}-03-05`, { year: "always" }), new RegExp(String(thisYear)));
  assert.equal(formatMonth("2026-12"), "dez");
  assert.match(formatMonth("2026-12", "long"), /dezembro de 2026/);
});

test("gastos por categoria somam 100% com a linha Outras e ignoram categorias zeradas", () => {
  const top = [
    { category_id: 2, category: "Mercado", total: 300 },
    { category_id: 1, category: "Moradia", total: 500 },
    { category_id: 3, category: "Lazer", total: 0 },
  ];
  const rows = buildCategoryRows(top, 1000, 200, 3);
  assert.deepEqual(rows.map((row) => row.label), ["Moradia", "Mercado", "Outras 3 categorias"]);
  assert.equal(rows.reduce((sum, row) => sum + row.share, 0), 1);
  assert.equal(rows.at(-1).isOther, true);
  assert.equal(barWidth(rows[0], rows), 100);
  assert.equal(formatShare(0.5), "50%");
  assert.equal(formatShare(0.054), "5,4%");
  assert.deepEqual(buildCategoryRows([], 0, 0, 0), []);
});

test("nenhuma página usa window.confirm; exclusões usam o diálogo da Nivra", () => {
  assert.doesNotMatch(allPages, /window\.confirm/);
  const dialog = read("../src/components/ui/ConfirmDialog.tsx");
  assert.match(dialog, /export function useConfirm/);
  assert.match(dialog, /new Promise<boolean>/);
  assert.match(dialog, /onClose=\{onCancel\}/, "fechar o diálogo equivale a cancelar");
});

test("modal prende o foco, fecha só o topo e mostra o erro dentro dele", () => {
  const modal = read("../src/components/ui/Modal.tsx");
  assert.match(modal, /aria-labelledby=\{titleId\}/);
  assert.match(modal, /event\.key !== "Tab"/);
  assert.match(modal, /open\[open\.length - 1\] !== backdropRef\.current/);
  assert.match(modal, /useState\(\(\) => document\.activeElement/, "captura o gatilho antes do autoFocus");
  assert.match(modal, /!panel\?\.isConnected && previouslyFocused\?\.isConnected\) previouslyFocused\.focus\(\)/);
  assert.match(modal, /\{error \? <div className="modal-error"><Feedback>\{error\}<\/Feedback><\/div> : null\}/);
  for (const page of ["AccountsPage", "CardsPage", "TransactionsPage", "BudgetsPage"]) {
    assert.match(read(`../src/pages/${page}.tsx`), /<Modal error=\{modalError\}/, page);
  }
});

test("botões só com ícone sempre têm nome acessível", () => {
  const iconButton = read("../src/components/ui/IconButton.tsx");
  assert.match(iconButton, /label: string;/);
  assert.match(iconButton, /aria-label=\{label\}/);
  assert.doesNotMatch(allPages, /className="icon-button[^"]*"[^>]*>\s*<[A-Z]\w* (?!aria-hidden)/);
});

test("transações aceitam filtros vindos de outras telas e a badge abre o parcelamento", () => {
  const transactions = read("../src/pages/TransactionsPage.tsx");
  const urlFilters = read("../src/utils/movementFilters.js");
  assert.match(urlFilters, /params\.get\("categoria"\)/);
  assert.match(urlFilters, /params\.get\("periodo"\) === "mes"/);
  assert.match(transactions, /searchParams\.get\("forma"\) === "parcelado"/);
  assert.doesNotMatch(transactions, /<InstallmentPlans/, "sem lista de parcelamentos duplicada");
  assert.match(read("../src/components/finance/MovementRow.tsx"), /to=\{`\/installments\?plano=\$\{installment\.parcelamentoId\}`\}/);
  assert.match(read("../src/pages/InstallmentsPage.tsx"), /searchParams\.get\("plano"\)/);
  assert.match(read("../src/components/finance/CategoryBreakdown.tsx"), /\/transactions\?tipo=saida&categoria=\$\{row\.categoryId\}&periodo=mes/);
});

test("Lumi indisponível por erro de rede não é tratada como desativada", () => {
  const hook = read("../src/components/assistant/useLumiAvailability.ts");
  assert.match(hook, /if \(mounted\) setStatus\("error"\)/);
  const gate = read("../src/pages/LumiGatePage.tsx");
  assert.match(gate, /status === "error"/);
  assert.match(gate, /onRetry=\{retry\}/);
  // Without access, Lumi is simply not offered: no "coming soon" copy anywhere.
  assert.doesNotMatch(read("../src/pages/DashboardPage.tsx"), /Lumi ainda está em preparação/);
  assert.match(gate, /status === "disabled"\) return <Navigate replace to="\/dashboard" \/>/);
});

test("navegação usa o mesmo termo e os mesmos atalhos no desktop e no celular", () => {
  const navigation = read("../src/components/layout/navigation.ts");
  assert.doesNotMatch(navigation, /"Histórico"/);
  assert.match(navigation, /mobileMoreSettingsNavigation: NavigationItem\[\] = \[\.\.\.secondaryNavigation\]/);
  assert.match(read("../src/components/layout/MobileNavigation.tsx"), /to="\/privacy"/);
});

test("primeiros passos mostram o progresso real, nunca concluído por padrão", () => {
  const checklist = read("../src/components/onboarding/OnboardingChecklist.tsx");
  assert.match(checklist, /useState<Progress \| null>\(null\)/);
  assert.match(checklist, /const Icon = done \? CheckCircle2 : Circle/);
  assert.match(checklist, /accounts\.value\.length > 0/);
  assert.match(checklist, /movements\.value\.total > 0/);
  assert.match(checklist, /budgets\.value\.length > 0/);
});

test("falha de rede ao restaurar a sessão não desloga o usuário", () => {
  const providers = read("../src/app/providers.tsx");
  assert.match(providers, /error instanceof ApiError && \(error\.status === 401 \|\| error\.status === 403\)/);
  assert.match(providers, /setSessionUnavailable\(!loggedOut\)/);
  assert.match(read("../src/app/router.tsx"), /if \(sessionUnavailable\) return <SessionUnavailable onRetry=\{retrySession\} \/>/);
});
