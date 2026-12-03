import { FilterX, Plus, ReceiptText, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { useAuth } from "../app/providers";
import { MovementForm } from "../components/finance/MovementForm";
import { MovementRow, movementFromTransaction, movementFromTransfer, movementKey, movementTitle } from "../components/finance/MovementRow";
import type { Movement } from "../components/finance/MovementRow";
import { ReconciliationReview } from "../components/finance/ReconciliationReview";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { useConfirm } from "../components/ui/ConfirmDialog";
import { EmptyState } from "../components/ui/EmptyState";
import { Feedback } from "../components/ui/Feedback";
import { Modal } from "../components/ui/Modal";
import { PageHeader } from "../components/ui/PageHeader";
import { useFlash } from "../components/ui/useFlash";
import { api } from "../services/api";
import type { Account, Category, MovementFormValues, MovementType, Transaction, TransactionSummary, Transfer } from "../types";
import { formatCurrency, getCurrentMonthRange, todayISO } from "../utils/formatters";
import { keyForAttempt } from "../utils/idempotency.js";

type TypeFilter = "todos" | MovementType;
type OriginFilter = "todas" | "manual" | "open_finance" | "conciliada";
const PAGE_SIZE = 25;
const TYPE_FILTERS: TypeFilter[] = ["todos", "entrada", "saida", "transferencia"];

function initialForm(accounts: Account[], forma: MovementFormValues["forma"] = "avista"): MovementFormValues {
  const defaultAccount = accounts.find((account) => account.principal) ?? accounts[0];
  const secondAccount = accounts.find((account) => account.id !== defaultAccount?.id);
  return {
    tipo: "saida",
    valor: 0,
    descricao: "",
    data: todayISO(),
    categoriaId: null,
    contaId: defaultAccount?.id ?? null,
    contaOrigemId: defaultAccount?.id ?? 0,
    contaDestinoId: secondAccount?.id ?? 0,
    forma,
    quantidadeParcelas: 2,
  };
}

function movementFormValues(movement: Movement): MovementFormValues {
  if (movement.kind === "transfer") {
    return {
      tipo: "transferencia",
      valor: movement.valor,
      descricao: movement.descricao,
      data: movement.data,
      categoriaId: null,
      contaId: null,
      contaOrigemId: movement.contaOrigemId,
      contaDestinoId: movement.contaDestinoId,
      forma: "avista",
      quantidadeParcelas: 2,
    };
  }
  return {
    tipo: movement.tipo,
    valor: movement.valor,
    descricao: movement.descricao,
    data: movement.data,
    categoriaId: movement.categoriaId,
    contaId: movement.contaId,
    contaOrigemId: 0,
    contaDestinoId: 0,
    forma: "avista",
    quantidadeParcelas: 2,
  };
}

function toMovements(transactions: Transaction[], transfers: Transfer[]): Movement[] {
  return [...transactions.map(movementFromTransaction), ...transfers.map(movementFromTransfer)]
    .sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);
}

/** Filters that other pages can link to: ?tipo=, ?categoria=, ?conta=, ?periodo=mes, ?de=, ?ate=. */
function filtersFromUrl(params: URLSearchParams) {
  const tipo = params.get("tipo") as TypeFilter | null;
  const month = params.get("periodo") === "mes" ? getCurrentMonthRange() : null;
  return {
    typeFilter: tipo && TYPE_FILTERS.includes(tipo) ? tipo : "todos",
    categoryFilter: Number(params.get("categoria")) || 0,
    accountFilter: Number(params.get("conta")) || 0,
    startDate: params.get("de") ?? month?.start ?? "",
    endDate: params.get("ate") ?? month?.monthEnd ?? "",
  };
}

export function TransactionsPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const initialFilters = useMemo(() => filtersFromUrl(searchParams), []); // read once on arrival
  const { confirm, confirmDialog } = useConfirm();
  const success = useFlash();
  const formRef = useRef<HTMLElement>(null);
  const transferAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formVersion, setFormVersion] = useState(0);
  const [editing, setEditing] = useState<Movement | null>(null);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [modalError, setModalError] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>(initialFilters.typeFilter);
  const [accountFilter, setAccountFilter] = useState(initialFilters.accountFilter);
  const [categoryFilter, setCategoryFilter] = useState(initialFilters.categoryFilter);
  const [originFilter, setOriginFilter] = useState<OriginFilter>("todas");
  const [startDate, setStartDate] = useState(initialFilters.startDate);
  const [endDate, setEndDate] = useState(initialFilters.endDate);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [summary, setSummary] = useState<TransactionSummary>({ entradas: 0, saidas: 0, saldo: 0 });
  const createAsInstallment = searchParams.get("forma") === "parcelado";

  const movements = useMemo(() => toMovements(transactions, transfers), [transactions, transfers]);
  const hasFilters = Boolean(search || typeFilter !== "todos" || accountFilter || categoryFilter || originFilter !== "todas" || startDate || endDate);

  /** Reference data (accounts, categories) is loaded once, not on every keystroke. */
  async function loadReferences() {
    const [categoryData, accountData] = await Promise.all([api.getCategories(), api.getAccounts()]);
    setCategories(categoryData);
    setAccounts(accountData);
  }

  async function load(targetPage = page) {
    if (!user) return;
    try {
      setLoading(true);
      const movementPage = await api.getMovementPage({
        search,
        movementType: typeFilter === "todos" ? undefined : typeFilter,
        accountId: accountFilter || undefined,
        categoryId: categoryFilter || undefined,
        origin: originFilter === "todas" ? undefined : originFilter,
        startDate,
        endDate,
        limit: PAGE_SIZE,
        offset: targetPage * PAGE_SIZE,
      });
      // Deleting the last row of the last page: step back instead of showing an empty page.
      if (movementPage.items.length === 0 && targetPage > 0 && movementPage.total > 0) {
        setPage(targetPage - 1);
        return;
      }
      setTransactions(movementPage.items.filter((item) => item.kind === "transaction").map((item) => item.transaction));
      setTransfers(movementPage.items.filter((item) => item.kind === "transfer").map((item) => item.transfer));
      setTotal(movementPage.total);
      setHasMore(movementPage.has_more);
      setSummary(movementPage.summary);
      setLoaded(true);
      setError("");
      setLoadFailed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar suas transações.");
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  async function reloadAll() {
    try {
      await loadReferences();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar contas e categorias.");
      setLoadFailed(true);
    }
    await load();
  }

  useEffect(() => {
    if (!user) return;
    void loadReferences().catch((err) => {
      setError(err instanceof Error ? err.message : "Não foi possível carregar contas e categorias.");
      setLoadFailed(true);
    });
  }, [user?.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(page); }, search ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [user?.id, page, search, typeFilter, accountFilter, categoryFilter, originFilter, startDate, endDate]);

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      window.requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }, [searchParams]);

  function scrollToForm() {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => formRef.current?.querySelector<HTMLElement>("input, select, button")?.focus(), 350);
  }

  async function createCategory(name: string) {
    if (!user) throw new Error("Sessão inválida.");
    const category = await api.createCategory(name);
    setCategories((current) => [...current, category].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
    return category;
  }

  async function createMovement(values: MovementFormValues) {
    if (!user) return;
    try {
      setSaving(true);
      success.clear();
      if (values.tipo === "transferencia") {
        const payload = { conta_origem_id: values.contaOrigemId, conta_destino_id: values.contaDestinoId, valor: values.valor, descricao: values.descricao, data: values.data };
        await api.createTransfer({ ...payload, idempotency_key: keyForAttempt(transferAttemptRef, payload) });
        transferAttemptRef.current = null;
      } else if (values.forma === "parcelado") {
        await api.createInstallmentPlan({
          descricao: values.descricao,
          valor_total: values.valor,
          quantidade_parcelas: values.quantidadeParcelas,
          data_inicial: values.data,
          tipo: values.tipo,
          categoria_id: values.categoriaId,
          conta_id: values.contaId,
        });
      } else {
        await api.createTransaction({ valor: values.valor, tipo: values.tipo, categoria_id: values.categoriaId, comentario: values.descricao, data: values.data, conta_id: values.contaId });
      }
      setFormVersion((current) => current + 1);
      setError("");
      success.flash(values.tipo === "transferencia" ? "Transferência registrada sem alterar receitas e despesas." : values.forma === "parcelado" ? "Parcelamento criado com todas as parcelas." : "Transação adicionada com sucesso.");
      await load();
    } catch (err) {
      setLoadFailed(false);
      setError(err instanceof Error ? err.message : "Não foi possível salvar a transação.");
    } finally {
      setSaving(false);
    }
  }

  function openEditor(movement: Movement) {
    success.clear();
    setModalError("");
    setEditing(movement);
  }

  async function updateMovement(values: MovementFormValues) {
    if (!user || !editing) return;
    try {
      setSaving(true);
      if (editing.kind === "transfer") {
        await api.updateTransfer(editing.id, { conta_origem_id: values.contaOrigemId, conta_destino_id: values.contaDestinoId, valor: values.valor, descricao: values.descricao, data: values.data });
      } else if (values.tipo !== "transferencia") {
        await api.updateTransaction(editing.id, { valor: values.valor, tipo: values.tipo, categoria_id: values.categoriaId, comentario: values.descricao, data: values.data, conta_id: values.contaId });
      }
      setEditing(null);
      success.flash("Transação atualizada com sucesso.");
      await load();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Não foi possível atualizar a transação.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteMovement(movement: Movement) {
    if (!user) return;
    const ok = await confirm({
      title: movement.kind === "transfer" ? "Excluir transferência" : "Excluir transação",
      message: <>Excluir <strong>{movementTitle(movement)}</strong> de {formatCurrency(movement.valor)}? Os saldos serão recalculados.</>,
      confirmLabel: "Excluir",
    });
    if (!ok) return;
    try {
      if (movement.kind === "transfer") await api.deleteTransfer(movement.id);
      else await api.deleteTransaction(movement.id);
      setError("");
      success.flash("Transação excluída e saldos recalculados.");
      await load();
    } catch (err) {
      setLoadFailed(false);
      setError(err instanceof Error ? err.message : "Não foi possível excluir a transação.");
    }
  }

  function clearFilters() {
    setSearch("");
    setTypeFilter("todos");
    setAccountFilter(0);
    setCategoryFilter(0);
    setOriginFilter("todas");
    setStartDate("");
    setEndDate("");
    setPage(0);
  }

  const firstLoad = loading && !loaded;

  return (
    <div className="page-stack">
      <PageHeader
        action={<Button onClick={scrollToForm}><Plus aria-hidden="true" size={18} />Nova transação</Button>}
        description="Registre, encontre e corrija todas as suas transações."
        eyebrow="Organização financeira"
        title="Transações"
      />
      {error ? <Feedback onDismiss={loadFailed ? undefined : () => setError("")} onRetry={loadFailed ? () => void reloadAll() : undefined}>{error}</Feedback> : null}
      {success.message ? <Feedback onDismiss={success.clear} tone="success">{success.message}</Feedback> : null}

      <section aria-busy={firstLoad} className="summary-grid compact-summary" aria-label="Resumo dos resultados exibidos">
        <Card className="summary-card"><span>Resultado exibido</span>{firstLoad ? <span className="skeleton skeleton-line" /> : <strong className={summary.saldo < 0 ? "amount-expense" : ""}>{formatCurrency(summary.saldo)}</strong>}</Card>
        <Card className="summary-card"><span>Entradas</span>{firstLoad ? <span className="skeleton skeleton-line" /> : <strong className="amount-income">{formatCurrency(summary.entradas)}</strong>}</Card>
        <Card className="summary-card"><span>Gastos</span>{firstLoad ? <span className="skeleton skeleton-line" /> : <strong className="amount-expense">{formatCurrency(summary.saidas)}</strong>}</Card>
      </section>

      <ReconciliationReview onChanged={load} />

      <div className="transactions-layout">
        <section id="new-transaction" ref={formRef}>
          <Card className="transaction-form-card">
            <div className="card-heading"><span className="section-kicker">Registro rápido</span><h2>{createAsInstallment ? "Nova transação parcelada" : "Nova transação"}</h2></div>
            <MovementForm
              accounts={accounts}
              autoFocus={searchParams.get("new") === "1"}
              categories={categories}
              initialValues={initialForm(accounts, createAsInstallment ? "parcelado" : "avista")}
              key={`create-${formVersion}-${createAsInstallment}-${accounts.map((account) => account.id).join("-")}`}
              mode="create"
              onCreateCategory={createCategory}
              onSubmit={createMovement}
              saving={saving}
            />
          </Card>
        </section>

        <Card as="section" className="transactions-history">
          <div className="card-heading card-heading-row"><div><span className="section-kicker">Histórico unificado</span><h2>Suas transações</h2></div><span className="count-badge">{firstLoad ? "…" : total}</span></div>
          <div className="transaction-filters transaction-filters-full">
            <label className="search-field"><Search aria-hidden="true" size={17} /><input aria-label="Buscar transações" onChange={(event) => { setSearch(event.target.value); setPage(0); }} placeholder="Buscar descrição, categoria ou conta" value={search} /></label>
            <select aria-label="Filtrar por tipo" onChange={(event) => { setTypeFilter(event.target.value as TypeFilter); setPage(0); }} value={typeFilter}><option value="todos">Todos os tipos</option><option value="saida">Despesas</option><option value="entrada">Receitas</option><option value="transferencia">Transferências</option></select>
            <select aria-label="Filtrar por conta" onChange={(event) => { setAccountFilter(Number(event.target.value)); setPage(0); }} value={accountFilter}><option value={0}>Todas as contas</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.nome}</option>)}</select>
            <select aria-label="Filtrar por categoria" onChange={(event) => { setCategoryFilter(Number(event.target.value)); setPage(0); }} value={categoryFilter}><option value={0}>Todas as categorias</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.nome}</option>)}</select>
            <select aria-label="Filtrar por origem" onChange={(event) => { setOriginFilter(event.target.value as OriginFilter); setPage(0); }} value={originFilter}><option value="todas">Todas as origens</option><option value="manual">Manual</option><option value="open_finance">Banco</option><option value="conciliada">Manual + Banco</option></select>
            <label className="filter-date"><span>De</span><input aria-label="Data inicial" onChange={(event) => { setStartDate(event.target.value); setPage(0); }} type="date" value={startDate} /></label>
            <label className="filter-date"><span>Até</span><input aria-label="Data final" min={startDate || undefined} onChange={(event) => { setEndDate(event.target.value); setPage(0); }} type="date" value={endDate} /></label>
          </div>
          {hasFilters ? <button className="text-button clear-filters" onClick={clearFilters} type="button"><FilterX aria-hidden="true" size={15} />Limpar filtros</button> : null}

          {firstLoad ? (
            <div className="transaction-list">{[1, 2, 3, 4].map((item) => <span className="skeleton skeleton-row" key={item} />)}</div>
          ) : loadFailed && !loaded ? null : movements.length === 0 ? (
            <EmptyState
              action={!hasFilters ? <Button onClick={scrollToForm} size="sm"><Plus aria-hidden="true" size={16} />Adicionar transação</Button> : <Button onClick={clearFilters} size="sm" variant="secondary"><FilterX aria-hidden="true" size={16} />Limpar filtros</Button>}
              description={!hasFilters ? "Suas transações aparecerão aqui. Você pode registrar uma agora ou conectar um banco de demonstração em Contas." : "Ajuste ou limpe os filtros para ver outros resultados."}
              icon={ReceiptText}
              title={!hasFilters ? "Nenhuma transação registrada" : "Nenhum resultado encontrado"}
            />
          ) : (
            // Old rows stay visible (dimmed) while a new filter loads.
            <div aria-busy={loading} className={`transaction-list${loading ? " is-refreshing" : ""}`}>
              {movements.map((movement) => (
                <MovementRow
                  key={movementKey(movement)}
                  movement={movement}
                  onDelete={(item) => void deleteMovement(item)}
                  onEdit={openEditor}
                />
              ))}
            </div>
          )}
          {loaded && total > 0 ? (
            <nav aria-label="Paginação das movimentações" className="pagination-controls">
              <span>Página {page + 1} de {Math.max(1, Math.ceil(total / PAGE_SIZE))} · {total} {total === 1 ? "resultado" : "resultados"}</span>
              <div>
                <Button disabled={page === 0 || loading} onClick={() => setPage((current) => Math.max(0, current - 1))} size="sm" variant="secondary">Anterior</Button>
                <Button disabled={!hasMore || loading} onClick={() => setPage((current) => current + 1)} size="sm" variant="secondary">Próxima</Button>
              </div>
            </nav>
          ) : null}
        </Card>
      </div>

      {editing ? (
        <Modal error={modalError} onClose={() => setEditing(null)} title={editing.kind === "transfer" ? "Editar transferência" : "Editar transação"}>
          <MovementForm accounts={accounts} categories={categories} initialValues={movementFormValues(editing)} key={`${editing.kind}-${editing.id}`} mode="edit" onCreateCategory={createCategory} onSubmit={updateMovement} saving={saving} />
        </Modal>
      ) : null}
      {confirmDialog}
    </div>
  );
}
