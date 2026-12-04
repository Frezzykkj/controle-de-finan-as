import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { api } from "../../services/api";
import type { Account, Category } from "../../types";
import { parseAmount } from "../../utils/amount.js";
import { MOVEMENTS_CHANGED_EVENT } from "../../utils/events";
import { formatCurrency, todayISO } from "../../utils/formatters";
import { Button } from "../ui/Button";
import { Feedback } from "../ui/Feedback";
import { Modal } from "../ui/Modal";


interface QuickAddModalProps {
  onClose: () => void;
}

/** "+" on the phone: the few fields needed to log a purchase or an income in seconds. */
export function QuickAddModal({ onClose }: QuickAddModalProps) {
  const amountRef = useRef<HTMLInputElement>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [tipo, setTipo] = useState<"saida" | "entrada">("saida");
  const [amountText, setAmountText] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [accountId, setAccountId] = useState(0);
  const [date, setDate] = useState(todayISO());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function loadReferences() {
    try {
      setLoading(true);
      setLoadError("");
      const [accountData, categoryData] = await Promise.all([api.getAccounts(), api.getCategories()]);
      const active = accountData.filter((account) => account.ativo);
      setAccounts(active);
      setCategories(categoryData);
      setAccountId((active.find((account) => account.principal) ?? active[0])?.id ?? 0);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Não foi possível carregar suas contas.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadReferences(); }, []);

  const amount = parseAmount(amountText);
  const canSave = amount > 0 && accountId > 0 && !saving;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) {
      setError(amount <= 0 ? "Informe um valor maior que zero, como 25,90." : "Escolha a conta.");
      return;
    }
    try {
      setSaving(true);
      setError("");
      await api.createTransaction({
        valor: amount,
        tipo,
        categoria_id: categoryId ? Number(categoryId) : null,
        comentario: description.trim(),
        data: date,
        conta_id: accountId,
      });
      setSaved(`${tipo === "saida" ? "Gasto" : "Entrada"} de ${formatCurrency(amount)} salvo.`);
      setAmountText("");
      setDescription("");
      setCategoryId("");
      window.dispatchEvent(new Event(MOVEMENTS_CHANGED_EVENT));
      amountRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal error={error} onClose={onClose} size="sm" title="Lançamento rápido">
      {loading ? (
        <div aria-label="Carregando contas" className="insight-overview-loading">
          {[1, 2, 3].map((item) => <span className="skeleton skeleton-row" key={item} />)}
        </div>
      ) : loadError ? (
        <Feedback onRetry={() => void loadReferences()}>{loadError}</Feedback>
      ) : accounts.length === 0 ? (
        <div className="form-grid">
          <p className="field-hint">Crie uma conta antes de registrar o primeiro lançamento.</p>
          <Link className="button button-primary" onClick={onClose} to="/accounts">Criar conta</Link>
        </div>
      ) : (
        <form className="form-grid quick-add-form" onSubmit={(event) => void submit(event)}>
          {saved ? <Feedback onDismiss={() => setSaved("")} tone="success">{saved} Pode lançar outro.</Feedback> : null}
          <div aria-label="Tipo de lançamento" className="segmented-control quick-add-type" role="group">
            <button aria-pressed={tipo === "saida"} className={tipo === "saida" ? "is-active" : ""} onClick={() => setTipo("saida")} type="button"><ArrowUpRight aria-hidden="true" size={17} />Gasto</button>
            <button aria-pressed={tipo === "entrada"} className={tipo === "entrada" ? "is-active" : ""} onClick={() => setTipo("entrada")} type="button"><ArrowDownLeft aria-hidden="true" size={17} />Entrada</button>
          </div>
          <label className="amount-field">
            <span>Valor</span>
            <div><span>R$</span><input autoComplete="off" autoFocus inputMode="decimal" onChange={(event) => setAmountText(event.target.value.replace(/[^\d.,]/g, ""))} placeholder="0,00" ref={amountRef} value={amountText} /></div>
          </label>
          <label>Categoria
            <select onChange={(event) => setCategoryId(event.target.value)} value={categoryId}>
              <option value="">Sem categoria</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.nome}</option>)}
            </select>
          </label>
          <label>Descrição (opcional)
            <input maxLength={255} onChange={(event) => setDescription(event.target.value)} placeholder={tipo === "saida" ? "Ex.: Mercado" : "Ex.: Salário"} value={description} />
          </label>
          <div className="quick-add-row">
            <label>Conta
              <select onChange={(event) => setAccountId(Number(event.target.value))} value={accountId}>
                {accounts.map((account) => <option key={account.id} value={account.id}>{account.nome}</option>)}
              </select>
            </label>
            <label>Data
              <input max="2100-12-31" onChange={(event) => setDate(event.target.value)} required type="date" value={date} />
            </label>
          </div>
          <Button disabled={saving} type="submit">{saving ? "Salvando…" : `Salvar ${tipo === "saida" ? "gasto" : "entrada"}`}</Button>
          <Link className="text-link quick-add-more" onClick={onClose} to="/transactions?new=1#new-transaction">Parcelado, recorrente ou transferência</Link>
        </form>
      )}
    </Modal>
  );
}
