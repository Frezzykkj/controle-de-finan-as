import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("editar conta: saldo pelo extrato com saldo real, data e caixinha", () => {
  const page = read("../src/pages/AccountsPage.tsx");
  assert.match(page, /Calcular o saldo pelos extratos importados/);
  assert.match(page, /max=\{today\}/, "data do saldo não pode ser futura");
  assert.match(page, /Caixinha \(aplicações e resgates RDB\)/);
  assert.match(page, /item\.ativo && item\.id !== editingAccount\.id/, "caixinha é outra conta ativa");
  assert.match(page, /api\.setStatementBalance\(editingAccount\.id/);
  assert.match(page, /editingAccount\.origem !== "open_finance" && statementChanged\(editingAccount\)/, "só salva quando mudou e nunca em banco conectado");
  assert.match(page, /Saldo pelo extrato desde/);
});

test("api e estilos do saldo pelo extrato", () => {
  const api = read("../src/services/api.ts");
  assert.match(api, /\/accounts\/\$\{accountId\}\/statement-balance`, \{ method: "PUT"/);
  const css = read("../src/styles.css");
  const block = css.split("\n").filter((line) => line.startsWith(".statement-balance")).join("\n");
  assert.ok(block.length > 0);
  assert.doesNotMatch(block, /#[0-9a-f]{3,6}\b/i, "sem cores fixas");
});
