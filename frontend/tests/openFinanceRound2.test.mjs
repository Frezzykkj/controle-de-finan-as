import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("nenhum componente usa window.confirm (inclui a revisão de correspondências)", () => {
  for (const name of readdirSync(new URL("../src/components/finance/", import.meta.url))) {
    if (name.endsWith(".tsx")) assert.doesNotMatch(read(`../src/components/finance/${name}`), /window\.confirm/, name);
  }
});

test("conexões: uma chamada traz as contas, mostram o motivo, reconectam e desconectam com escolha", () => {
  const card = read("../src/components/finance/OpenFinanceConnectCard.tsx");
  assert.match(card, /api\.getOpenFinanceConnections\(true\)/);
  assert.doesNotMatch(card, /getOpenFinanceExternalAccounts\(/, "sem N+1");
  assert.match(card, /aguardando_login/);
  assert.match(card, /updateItem=\{updateItemId \?\? undefined\}/);
  assert.match(card, /api\.disconnectOpenFinance\(disconnecting\.connection\.id, disconnecting\.deleteData\)/);
  assert.match(card, /Apagar os dados importados/);
});

test("extrato OFX/CSV: prévia antes de importar, limite de 2 MB e arquivo vai cru, com CSRF", () => {
  const card = read("../src/components/finance/StatementImportCard.tsx");
  assert.match(card, /accept="\.ofx,\.qfx,\.csv,text\/csv"/);
  assert.match(card, /MAX_BYTES = 2 \* 1024 \* 1024/);
  assert.match(card, /run\(false\)/);
  assert.match(card, /title: "Apagar extrato importado"/);
  const api = read("../src/services/api.ts");
  assert.match(api, /"X-CSRF-Token": await getCsrfToken\(\)/);
  assert.match(api, /body: file,/);
  assert.match(read("../src/pages/AccountsPage.tsx"), /<StatementImportCard/);
});

test("histórico: lançamento do banco muda só a categoria; conciliação pode ser desfeita", () => {
  const row = read("../src/components/finance/MovementRow.tsx");
  assert.match(row, /Mudar categoria de \$\{title\}/);
  assert.match(row, /Desfazer conciliação de \$\{title\}/);
  const page = read("../src/pages/TransactionsPage.tsx");
  assert.match(page, /api\.setBankTransactionCategory\(/);
  assert.match(page, /title: "Desfazer conciliação"/);
});
