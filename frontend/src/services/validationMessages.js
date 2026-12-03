// Turns FastAPI/Pydantic 422 items into short pt-BR messages.
// Custom validators in the backend already raise Portuguese text; Pydantic
// only prefixes it with "Value error, ". Built-in validators (e-mail, types,
// lengths) speak English, so they are mapped by `type` and field name.

const FIELD_LABELS = {
  email: "E-mail",
  senha: "Senha",
  nova_senha: "Nova senha",
  senha_atual: "Senha atual",
  usuario: "Nome",
  nome: "Nome",
  valor: "Valor",
  amount: "Valor",
  limite: "Limite",
  saldo_inicial: "Saldo inicial",
  data: "Data",
  descricao: "Descrição",
  comentario: "Descrição",
  categoria_id: "Categoria",
  conta_id: "Conta",
};

function fieldLabel(loc) {
  if (!Array.isArray(loc)) return null;
  const name = [...loc].reverse().find((part) => typeof part === "string" && part !== "body");
  if (!name) return null;
  return FIELD_LABELS[name] ?? null;
}

function withLabel(label, message) {
  return label ? `${label}: ${message}` : message;
}

export function describeValidationIssue(item) {
  if (typeof item === "string") return item;
  if (!item || typeof item !== "object") return null;
  const type = typeof item.type === "string" ? item.type : "";
  const msg = typeof item.msg === "string" ? item.msg : "";
  const label = fieldLabel(item.loc);
  const ctx = item.ctx && typeof item.ctx === "object" ? item.ctx : {};

  if (type === "value_error" && msg.startsWith("Value error, ")) {
    return msg.slice("Value error, ".length);
  }
  if (type === "value_error" && /email/i.test(msg)) {
    return "Informe um e-mail válido.";
  }
  if (type === "missing") return withLabel(label, "campo obrigatório.");
  if (type === "string_too_short") {
    return withLabel(label, `use pelo menos ${ctx.min_length ?? "o mínimo de"} caracteres.`);
  }
  if (type === "string_too_long") {
    return withLabel(label, `use no máximo ${ctx.max_length ?? "o limite de"} caracteres.`);
  }
  if (type.startsWith("decimal_") || type.startsWith("float_") || type.startsWith("int_")) {
    if (type === "decimal_max_places") {
      return withLabel(label, "use no máximo duas casas decimais.");
    }
    if (type === "decimal_max_digits" || type === "decimal_whole_digits") {
      return withLabel(label, "valor acima do permitido.");
    }
    return withLabel(label, "informe um número válido.");
  }
  if (type === "greater_than" || type === "greater_than_equal") {
    return withLabel(label, "informe um valor maior que zero.");
  }
  if (type === "less_than" || type === "less_than_equal") {
    return withLabel(label, "valor acima do permitido.");
  }
  if (type.startsWith("date_")) return withLabel(label, "informe uma data válida.");
  if (type === "enum" || type === "literal_error") return withLabel(label, "opção inválida.");
  if (msg) return withLabel(label, "valor inválido.");
  return null;
}

export function describeValidationDetail(detail) {
  if (!Array.isArray(detail)) return null;
  const messages = [...new Set(detail.map(describeValidationIssue).filter(Boolean))];
  return messages.length > 0 ? messages.join(" ") : null;
}
