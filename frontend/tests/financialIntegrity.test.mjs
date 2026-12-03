import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const api = readFileSync(new URL("../src/services/api.ts", import.meta.url), "utf8");
const accounts = readFileSync(new URL("../src/pages/AccountsPage.tsx", import.meta.url), "utf8");
const transactions = readFileSync(new URL("../src/pages/TransactionsPage.tsx", import.meta.url), "utf8");
const formatters = readFileSync(new URL("../src/utils/formatters.ts", import.meta.url), "utf8");

test("contrato de criação de transferência exige chave de idempotência", () => {
  assert.match(api, /createTransfer:[\s\S]*idempotency_key: string/);
});

test("tentativas repetidas reutilizam a chave enquanto o payload não muda", () => {
  for (const page of [accounts, transactions]) {
    assert.match(page, /transferAttemptRef/);
    // Reuse-per-attempt logic lives in utils/idempotency.js (behaviour tested below).
    assert.match(page, /idempotency_key: keyForAttempt\(transferAttemptRef, payload\)/);
    assert.match(page, /transferAttemptRef\.current = null/);
  }
});

test("formatação financeira usa BRL e localidade brasileira", () => {
  assert.match(formatters, /Intl\.NumberFormat\("pt-BR"/);
  assert.match(formatters, /currency: "BRL"/);
  assert.equal(
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(-1000.1),
    "-R$ 1.000,10",
  );
});

test("chave idempotente funciona fora de contexto seguro e é reutilizada na mesma tentativa", async () => {
  const { keyForAttempt, newIdempotencyKey } = await import("../src/utils/idempotency.js");
  const insecure = { getRandomValues: (bytes) => { bytes.fill(171); return bytes; } };
  assert.equal(newIdempotencyKey(insecure), "ab".repeat(16));

  const holder = { current: null };
  const first = keyForAttempt(holder, { valor: "10.00" });
  assert.equal(keyForAttempt(holder, { valor: "10.00" }), first);
  assert.notEqual(keyForAttempt(holder, { valor: "11.00" }), first);
  assert.ok(first.length >= 8 && first.length <= 64);
});

test("páginas de dinheiro não chamam randomUUID diretamente e metas reaproveitam a chave", () => {
  for (const page of ["AccountsPage", "TransactionsPage", "GoalsPage"]) {
    const source = readFileSync(new URL(`../src/pages/${page}.tsx`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /crypto\.randomUUID/, page);
    assert.match(source, /keyForAttempt\(/, page);
  }
});
