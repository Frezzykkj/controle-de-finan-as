import { CalendarDays, CreditCard as CreditCardIcon, Eye, Pencil, Power, ReceiptText, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { useAuth } from "../app/providers";
import { CardForm } from "../components/finance/CardForm";
import { CardPurchaseForm } from "../components/finance/CardPurchaseForm";
import { Button } from "../components/ui/Button";
import { Card as SurfaceCard } from "../components/ui/Card";
import { useConfirm } from "../components/ui/ConfirmDialog";
import { EmptyState } from "../components/ui/EmptyState";
import { Feedback } from "../components/ui/Feedback";
import { IconButton } from "../components/ui/IconButton";
import { Modal } from "../components/ui/Modal";
import { PageHeader } from "../components/ui/PageHeader";
import { useFlash } from "../components/ui/useFlash";
import { api } from "../services/api";
import type { Account, Card, CardFormValues, CardPurchase, CardPurchaseFormValues, Category, Invoice, InvoiceDetail, InvoiceStatus } from "../types";
import { formatCurrency, formatDate, formatMonth, todayISO } from "../utils/formatters";
import { usePageTitle } from "../hooks/usePageTitle";

const statusLabels: Record<InvoiceStatus, string> = {
  aberta: "Aberta",
  fechada: "Fechada",
  paga: "Paga",
  vencida: "Vencida",
};

function invoiceLabel(invoice: Invoice) {
  const label = formatMonth(`${invoice.ano_referencia}-${String(invoice.mes_referencia).padStart(2, "0")}`, "long");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function purchaseDefaults(cards: Card[], preferredCardId?: number): CardPurchaseFormValues {
  const activeCards = cards.filter((card) => card.ativo);
  const selected = activeCards.find((card) => card.id === preferredCardId) ?? activeCards[0];
  return { cartaoId: selected?.id ?? 0, valor: 0, descricao: "", categoriaId: null, data: todayISO() };
}

function errorMessage(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

export function CardsPage() {
  usePageTitle("Cartões");
  const { user } = useAuth();
  const { confirm, confirmDialog } = useConfirm();
  const success = useFlash();
  const [cards, setCards] = useState<Card[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState(0);
  const [invoiceDetail, setInvoiceDetail] = useState<InvoiceDetail | null>(null);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  // Remembers the invoice a purchase was opened from, so "Voltar" returns to it.
  const [editingPurchase, setEditingPurchase] = useState<{ purchase: CardPurchase; fromInvoiceId: number | null } | null>(null);
  const [paymentAccountId, setPaymentAccountId] = useState(0);
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [cardFormVersion, setCardFormVersion] = useState(0);
  const [purchaseFormVersion, setPurchaseFormVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [modalError, setModalError] = useState("");

  const activeCards = useMemo(() => cards.filter((card) => card.ativo), [cards]);
  const activeAccounts = useMemo(() => accounts.filter((account) => account.ativo), [accounts]);
  const selectedCard = cards.find((card) => card.id === selectedCardId) ?? cards[0];
  const paymentAccount = activeAccounts.find((account) => account.id === paymentAccountId);

  async function load(preferredCardId?: number, detailId?: number) {
    if (!user) return;
    try {
      setLoading(true);
      const [cardData, categoryData, accountData] = await Promise.all([
        api.getCards(true),
        api.getCategories(),
        api.getAccounts(true),
      ]);
      const cardId = cardData.some((card) => card.id === preferredCardId)
        ? preferredCardId as number
        : cardData.some((card) => card.id === selectedCardId)
          ? selectedCardId
          : cardData[0]?.id ?? 0;
      const invoiceData = cardId ? await api.getCardInvoices(cardId) : [];
      const detail = detailId ? await api.getInvoice(detailId) : null;
      setCards(cardData);
      setCategories(categoryData);
      setAccounts(accountData);
      setSelectedCardId(cardId);
      setInvoices(invoiceData);
      setInvoiceDetail(detail);
      const paymentAccounts = accountData.filter((account) => account.ativo);
      const primary = paymentAccounts.find((account) => account.principal) ?? paymentAccounts[0];
      setPaymentAccountId((current) => paymentAccounts.some((account) => account.id === current) ? current : primary?.id ?? 0);
      setError("");
      setLoadFailed(false);
    } catch (err) {
      setError(errorMessage(err, "Não foi possível carregar seus cartões."));
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [user?.id]);

  function showPageError(err: unknown, fallback: string) {
    success.clear();
    setLoadFailed(false);
    setError(errorMessage(err, fallback));
  }

  async function selectCard(cardId: number) {
    if (!user) return;
    setSelectedCardId(cardId);
    try {
      setInvoicesLoading(true);
      setInvoices(await api.getCardInvoices(cardId));
    } catch (err) {
      showPageError(err, "Não foi possível carregar as faturas.");
    } finally {
      setInvoicesLoading(false);
    }
  }

  async function createCard(values: CardFormValues) {
    if (!user) return;
    try {
      setSaving(true);
      const created = await api.createCard({ nome: values.nome, limite_total: values.limiteTotal, dia_fechamento: values.diaFechamento, dia_vencimento: values.diaVencimento });
      setCardFormVersion((current) => current + 1);
      success.flash("Cartão adicionado com sucesso.");
      await load(created.id);
    } catch (err) {
      showPageError(err, "Não foi possível adicionar o cartão.");
    } finally {
      setSaving(false);
    }
  }

  function openCardEditor(card: Card) {
    success.clear();
    setModalError("");
    setEditingCard(card);
  }

  async function updateCard(values: CardFormValues) {
    if (!user || !editingCard) return;
    try {
      setSaving(true);
      await api.updateCard(editingCard.id, { nome: values.nome, limite_total: values.limiteTotal, dia_fechamento: values.diaFechamento, dia_vencimento: values.diaVencimento });
      setEditingCard(null);
      success.flash("Cartão atualizado. Os ciclos já criados foram preservados.");
      await load(editingCard.id, invoiceDetail?.id);
    } catch (err) {
      setModalError(errorMessage(err, "Não foi possível atualizar o cartão."));
    } finally {
      setSaving(false);
    }
  }

  async function toggleCard(card: Card) {
    if (!user) return;
    const ok = await confirm({
      title: card.ativo ? "Desativar cartão" : "Reativar cartão",
      message: card.ativo
        ? <>Desativar <strong>{card.nome}</strong>? O histórico de faturas fica preservado.</>
        : <>Reativar <strong>{card.nome}</strong>?</>,
      confirmLabel: card.ativo ? "Desativar" : "Reativar",
      tone: card.ativo ? "danger" : "primary",
    });
    if (!ok) return;
    try {
      await api.updateCardStatus(card.id, !card.ativo);
      success.flash(card.ativo ? "Cartão desativado. O histórico foi mantido." : "Cartão reativado.");
      await load(card.id, invoiceDetail?.id);
    } catch (err) {
      showPageError(err, "Não foi possível alterar o cartão.");
    }
  }

  async function createPurchase(values: CardPurchaseFormValues) {
    if (!user) return;
    try {
      setSaving(true);
      const purchase = await api.createCardPurchase({ cartao_id: values.cartaoId, valor: values.valor, descricao: values.descricao, categoria_id: values.categoriaId, data: values.data });
      setPurchaseFormVersion((current) => current + 1);
      success.flash("Compra adicionada à fatura correta.");
      await load(values.cartaoId, purchase.fatura_id);
    } catch (err) {
      showPageError(err, "Não foi possível adicionar a compra.");
    } finally {
      setSaving(false);
    }
  }

  function openPurchaseEditor(purchase: CardPurchase) {
    setModalError("");
    setEditingPurchase({ purchase, fromInvoiceId: invoiceDetail?.id ?? null });
    setInvoiceDetail(null);
  }

  async function closePurchaseEditor() {
    const returnTo = editingPurchase?.fromInvoiceId;
    setEditingPurchase(null);
    setModalError("");
    if (returnTo) await openInvoice(returnTo);
  }

  async function updatePurchase(values: CardPurchaseFormValues) {
    if (!user || !editingPurchase) return;
    try {
      setSaving(true);
      const updated = await api.updateCardPurchase(editingPurchase.purchase.id, { cartao_id: values.cartaoId, valor: values.valor, descricao: values.descricao, categoria_id: values.categoriaId, data: values.data });
      setEditingPurchase(null);
      success.flash("Compra atualizada e ciclo recalculado.");
      await load(updated.cartao_id, updated.fatura_id);
    } catch (err) {
      setModalError(errorMessage(err, "Não foi possível atualizar a compra."));
    } finally {
      setSaving(false);
    }
  }

  async function deletePurchase(purchase: CardPurchase) {
    if (!user) return;
    const ok = await confirm({
      title: "Excluir compra",
      message: <>Excluir a compra <strong>{purchase.descricao}</strong> de {formatCurrency(purchase.valor)}? O limite do cartão será recalculado.</>,
      confirmLabel: "Excluir",
    });
    if (!ok) return;
    try {
      setModalError("");
      await api.deleteCardPurchase(purchase.id);
      success.flash("Compra excluída e limite recalculado.");
      await load(purchase.cartao_id, purchase.fatura_id);
    } catch (err) {
      setModalError(errorMessage(err, "Não foi possível excluir a compra."));
    }
  }

  async function openInvoice(invoiceId: number) {
    if (!user) return;
    try {
      setModalError("");
      setInvoiceDetail(await api.getInvoice(invoiceId));
    } catch (err) {
      showPageError(err, "Não foi possível abrir a fatura.");
    }
  }

  async function payInvoice() {
    if (!user || !invoiceDetail || !paymentAccountId) return;
    const ok = await confirm({
      title: "Pagar fatura",
      message: (
        <>
          Pagar <strong>{formatCurrency(invoiceDetail.valor_total)}</strong> com a conta <strong>{paymentAccount?.nome ?? "selecionada"}</strong>
          {paymentAccount ? <> (saldo atual {formatCurrency(paymentAccount.saldo_atual)})</> : null} em {formatDate(paymentDate, { year: "always" })}?
          {" "}O valor sai da conta e o limite do cartão é liberado.
        </>
      ),
      confirmLabel: "Pagar fatura",
      tone: "primary",
    });
    if (!ok) return;
    try {
      setSaving(true);
      setModalError("");
      await api.payInvoice(invoiceDetail.id, paymentAccountId, paymentDate);
      success.flash("Fatura paga. O saldo da conta e o limite foram atualizados.");
      await load(invoiceDetail.cartao_id, invoiceDetail.id);
    } catch (err) {
      setModalError(errorMessage(err, "Não foi possível pagar a fatura."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-stack">
      <PageHeader description="Acompanhe limite, compras e vencimentos sem calcular faturas manualmente." eyebrow="Planejamento financeiro" title="Cartões" />
      {error ? <Feedback onDismiss={loadFailed ? undefined : () => setError("")} onRetry={loadFailed ? () => void load() : undefined}>{error}</Feedback> : null}
      {success.message ? <Feedback onDismiss={success.clear} tone="success">{success.message}</Feedback> : null}

      <section aria-busy={loading} className="credit-card-grid" aria-label="Seus cartões">
        {loading ? [1, 2].map((item) => <span className="surface-card skeleton credit-card-skeleton" key={item} />) : null}
        {!loading && !loadFailed && cards.length === 0 ? <SurfaceCard className="cards-empty"><EmptyState description="Cadastre um cartão no formulário abaixo para acompanhar faturas e limite disponível." icon={CreditCardIcon} title="Nenhum cartão cadastrado" /></SurfaceCard> : null}
        {!loading && cards.map((card) => {
          const used = Math.round(card.percentual_utilizado);
          return (
            <SurfaceCard className={`credit-card-panel ${card.ativo ? "" : "credit-card-inactive"}`.trim()} key={card.id}>
              <div className="credit-card-heading">
                <span className="credit-card-icon"><CreditCardIcon aria-hidden="true" size={20} /></span>
                <div><small>{card.ativo ? "Cartão de crédito" : "Cartão inativo"}</small><h2>{card.nome}</h2></div>
                <span className="card-inline-actions">
                  <IconButton icon={Pencil} label={`Editar ${card.nome}`} onClick={() => openCardEditor(card)} size={15} />
                  <IconButton icon={Power} label={`${card.ativo ? "Desativar" : "Reativar"} ${card.nome}`} onClick={() => void toggleCard(card)} size={15} tone={card.ativo ? "danger" : "neutral"} />
                </span>
              </div>
              <div className="credit-card-main"><span>Fatura atual</span><strong>{formatCurrency(card.fatura_atual?.valor_total ?? 0)}</strong></div>
              <div className="limit-row"><span>Disponível <strong>{formatCurrency(card.limite_disponivel)}</strong></span><span>Utilizado {used.toLocaleString("pt-BR")}%</span></div>
              <div aria-label={`${used}% do limite utilizado`} aria-valuemax={100} aria-valuemin={0} aria-valuenow={Math.min(used, 100)} className="limit-track" role="progressbar">
                <span style={{ width: `${Math.min(card.percentual_utilizado, 100)}%` }} />
              </div>
              <div className="credit-card-footer">
                <small>Fecha dia {card.dia_fechamento} · Vence dia {card.dia_vencimento}</small>
                {card.fatura_atual ? <Button onClick={() => void openInvoice(card.fatura_atual!.id)} size="sm" variant="secondary"><Eye aria-hidden="true" size={15} />Ver fatura</Button> : null}
              </div>
            </SurfaceCard>
          );
        })}
      </section>

      <div className="cards-forms-layout">
        <SurfaceCard as="section" className="card-form-panel"><div className="card-heading"><span className="section-kicker">Novo cartão</span><h2>Adicionar limite</h2></div><CardForm key={cardFormVersion} onSubmit={createCard} saving={saving} /></SurfaceCard>
        <SurfaceCard as="section" className="card-form-panel">
          <div className="card-heading"><span className="section-kicker">Registro rápido</span><h2>Nova compra</h2></div>
          {loading ? (
            <div aria-label="Carregando cartões" className="insight-overview-loading">{[1, 2, 3].map((item) => <span className="skeleton skeleton-row" key={item} />)}</div>
          ) : activeCards.length === 0 ? (
            <div className="inline-empty"><ReceiptText aria-hidden="true" size={20} /><p>Adicione ou reative um cartão antes de registrar compras.</p></div>
          ) : (
            <CardPurchaseForm autoFocus={purchaseFormVersion > 0} cards={activeCards} categories={categories} initialValues={purchaseDefaults(cards, selectedCardId)} key={`${purchaseFormVersion}-${selectedCardId}`} onSubmit={createPurchase} saving={saving} />
          )}
        </SurfaceCard>
      </div>

      <SurfaceCard as="section" className="invoice-history-panel">
        <div className="card-heading card-heading-row">
          <div><span className="section-kicker">Ciclos</span><h2>Histórico de faturas</h2></div>
          {cards.length > 1 ? <select aria-label="Selecionar cartão do histórico" onChange={(event) => void selectCard(Number(event.target.value))} value={selectedCard?.id ?? 0}>{cards.map((card) => <option key={card.id} value={card.id}>{card.nome}</option>)}</select> : null}
        </div>
        {loading || invoicesLoading ? (
          <div aria-label="Carregando faturas" className="insight-overview-loading">{[1, 2, 3].map((item) => <span className="skeleton skeleton-row" key={item} />)}</div>
        ) : loadFailed ? null : !selectedCard ? (
          <EmptyState description="As faturas aparecerão depois que você adicionar um cartão." icon={CalendarDays} title="Sem histórico" />
        ) : invoices.length === 0 ? (
          <EmptyState description="O primeiro ciclo será criado automaticamente." icon={CalendarDays} title="Nenhuma fatura" />
        ) : (
          <div className="invoice-list">
            {invoices.map((invoice) => (
              <button className="invoice-row" key={invoice.id} onClick={() => void openInvoice(invoice.id)} type="button">
                <span><strong>{invoiceLabel(invoice)}</strong><small>{invoice.quantidade_compras} {invoice.quantidade_compras === 1 ? "compra" : "compras"} · vence {formatDate(invoice.data_vencimento)}</small></span>
                <strong>{formatCurrency(invoice.valor_total)}</strong>
                <span className={`invoice-status ${invoice.status}`}>{statusLabels[invoice.status]}</span>
                <Eye aria-hidden="true" size={16} />
              </button>
            ))}
          </div>
        )}
      </SurfaceCard>

      {editingCard ? (
        <Modal error={modalError} onClose={() => setEditingCard(null)} title="Editar cartão">
          <CardForm initialValues={{ nome: editingCard.nome, limiteTotal: editingCard.limite_total, diaFechamento: editingCard.dia_fechamento, diaVencimento: editingCard.dia_vencimento }} mode="edit" onSubmit={updateCard} saving={saving} />
        </Modal>
      ) : null}
      {editingPurchase ? (
        <Modal error={modalError} onClose={() => void closePurchaseEditor()} title="Editar compra">
          <CardPurchaseForm cards={activeCards} categories={categories} initialValues={{ cartaoId: editingPurchase.purchase.cartao_id, valor: editingPurchase.purchase.valor, descricao: editingPurchase.purchase.descricao, categoriaId: editingPurchase.purchase.categoria_id, data: editingPurchase.purchase.data }} mode="edit" onSubmit={updatePurchase} saving={saving} />
        </Modal>
      ) : null}
      {invoiceDetail ? (
        <Modal error={modalError} onClose={() => { setInvoiceDetail(null); setModalError(""); }} title={`Fatura ${invoiceLabel(invoiceDetail)}`}>
          <div className="invoice-detail-summary">
            <span className={`invoice-status ${invoiceDetail.status}`}>{statusLabels[invoiceDetail.status]}</span>
            <strong>{formatCurrency(invoiceDetail.valor_total)}</strong>
            <small>{formatDate(invoiceDetail.data_inicio)} até {formatDate(invoiceDetail.data_fechamento)} · vence {formatDate(invoiceDetail.data_vencimento, { year: "always" })}</small>
          </div>
          {invoiceDetail.compras.length === 0 ? <EmptyState description="Compras adicionadas a este ciclo aparecerão aqui." icon={ReceiptText} title="Fatura sem compras" /> : (
            <div className="invoice-purchases">
              {invoiceDetail.compras.map((purchase) => (
                <div className="invoice-purchase-row" key={purchase.id}>
                  <span><strong>{purchase.descricao}</strong><small>{purchase.categoria} · {formatDate(purchase.data)}</small></span>
                  <strong>{formatCurrency(purchase.valor)}</strong>
                  {invoiceDetail.status !== "paga" ? (
                    <span className="row-actions">
                      <IconButton icon={Pencil} label={`Editar ${purchase.descricao}`} onClick={() => openPurchaseEditor(purchase)} size={14} />
                      <IconButton icon={Trash2} label={`Excluir ${purchase.descricao}`} onClick={() => void deletePurchase(purchase)} size={14} tone="danger" />
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          )}
          {invoiceDetail.status === "paga" ? (
            <Feedback tone="success">Paga em {invoiceDetail.data_pagamento ? formatDate(invoiceDetail.data_pagamento, { year: "always" }) : "data registrada"} pela conta {invoiceDetail.conta_pagamento}.</Feedback>
          ) : invoiceDetail.valor_total > 0 ? (
            <div className="invoice-payment">
              <div className="card-heading"><span className="section-kicker">Pagamento integral</span><h2>Pagar fatura</h2></div>
              {activeAccounts.length === 0 ? <Feedback>Adicione uma conta ativa para pagar esta fatura.</Feedback> : (
                <>
                  <label>Conta para pagamento<select onChange={(event) => setPaymentAccountId(Number(event.target.value))} value={paymentAccountId}>{activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.nome}{account.principal ? " — Principal" : ""} · {formatCurrency(account.saldo_atual)}</option>)}</select></label>
                  <label>Data do pagamento<input max={todayISO()} onChange={(event) => setPaymentDate(event.target.value)} type="date" value={paymentDate} /></label>
                  <Button disabled={saving || !paymentAccountId} onClick={() => void payInvoice()}>{saving ? "Pagando..." : `Pagar ${formatCurrency(invoiceDetail.valor_total)}`}</Button>
                </>
              )}
            </div>
          ) : null}
        </Modal>
      ) : null}
      {confirmDialog}
    </div>
  );
}
