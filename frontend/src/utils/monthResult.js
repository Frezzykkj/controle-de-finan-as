import { formatSignedCurrency } from "./formatters.ts";

/** "Resultado do mês" turns into "Déficit do mês" when expenses beat income. */
export function monthResult(lucro) {
  if (lucro < 0) return { label: "Déficit do mês", tone: "amount-expense", value: formatSignedCurrency(lucro) };
  return { label: "Resultado do mês", tone: lucro > 0 ? "amount-income" : "", value: formatSignedCurrency(lucro) };
}
