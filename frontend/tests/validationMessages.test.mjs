import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  describeValidationDetail,
  describeValidationIssue,
} from "../src/services/validationMessages.js";

const api = readFileSync(new URL("../src/services/api.ts", import.meta.url), "utf8");

test("e-mail inválido do validador vira mensagem em português", () => {
  const message = describeValidationIssue({
    type: "value_error",
    loc: ["body", "email"],
    msg: "value is not a valid email address: The part after the @-sign is a special-use or reserved name.",
  });
  assert.equal(message, "Informe um e-mail válido.");
});

test("mensagens próprias do backend perdem apenas o prefixo do Pydantic", () => {
  const message = describeValidationIssue({
    type: "value_error",
    loc: ["body", "valor"],
    msg: "Value error, O valor deve ter no máximo duas casas decimais.",
  });
  assert.equal(message, "O valor deve ter no máximo duas casas decimais.");
});

test("tipos nativos recebem rótulo do campo em português", () => {
  assert.equal(
    describeValidationIssue({ type: "string_too_short", loc: ["body", "senha"], msg: "x", ctx: { min_length: 12 } }),
    "Senha: use pelo menos 12 caracteres.",
  );
  assert.equal(
    describeValidationIssue({ type: "decimal_max_places", loc: ["body", "valor"], msg: "x" }),
    "Valor: use no máximo duas casas decimais.",
  );
  assert.equal(describeValidationIssue({ type: "missing", loc: ["body", "data"], msg: "Field required" }), "Data: campo obrigatório.");
});

test("detalhes repetidos não duplicam texto e lista vazia não gera mensagem", () => {
  const item = { type: "missing", loc: ["body", "valor"], msg: "Field required" };
  assert.equal(describeValidationDetail([item, item]), "Valor: campo obrigatório.");
  assert.equal(describeValidationDetail([]), null);
  assert.equal(describeValidationDetail("texto"), null);
});

test("nenhuma mensagem em inglês do Pydantic chega à interface", () => {
  assert.doesNotMatch(api, /item\.msg/);
  assert.match(api, /describeValidationDetail\(body\.detail\)/);
});
