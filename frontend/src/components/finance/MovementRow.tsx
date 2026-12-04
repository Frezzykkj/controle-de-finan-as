import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, Check, Landmark, Pencil, Repeat2, Tag, Trash2, Unlink } from "lucide-react";
import { Link } from "react-router-dom";

import { IconButton } from "../ui/IconButton";
import type { MovementPage, Transaction, Transfer } from "../../types";
import { formatCurrency, formatDate, todayISO } from "../../utils/formatters";

export type Movement =
  | {
      kind: "transaction";
      id: number;
      tipo: "entrada" | "saida";
      valor: number;
      descricao: string;
      data: string;
      categoriaId: number | null;
      categoria: string;
      contaId: number | null;
      conta: string;
      origem: "manual" | "open_finance";
      editavel: boolean;
      statusConciliacao: Transaction["status_conciliacao"];
      conciliadaComBanco: boolean;
      neutra: boolean;
      instituicaoNome: string | null;
      parcelamentoId: number | null;
      numeroParcela: number | null;
      quantidadeParcelas: number | null;
      recorrenciaId: number | null;
      transacaoBancariaId: number | null;
      categoriaAjustada: boolean;
    }
  | {
      kind: "transfer";
      id: number;
      tipo: "transferencia";
      valor: number;
      descricao: string;
      data: string;
      contaOrigemId: number;
      contaOrigem: string;
      contaDestinoId: number;
      contaDestino: string;
    };

export function movementFromTransaction(transaction: Transaction): Movement {
  return {
    kind: "transaction",
    id: transaction.id,
    tipo: transaction.tipo,
    valor: transaction.valor,
    descricao: transaction.comentario ?? "",
    data: transaction.data,
    categoriaId: transaction.categoria_id,
    categoria: transaction.categoria,
    contaId: transaction.conta_id,
    conta: transaction.conta,
    origem: transaction.origem,
    editavel: transaction.editavel,
    statusConciliacao: transaction.status_conciliacao,
    conciliadaComBanco: transaction.conciliada_com_banco,
    neutra: transaction.neutra,
    instituicaoNome: transaction.instituicao_nome,
    parcelamentoId: transaction.parcelamento_id,
    numeroParcela: transaction.numero_parcela,
    quantidadeParcelas: transaction.quantidade_parcelas,
    recorrenciaId: transaction.recorrencia_id ?? null,
    transacaoBancariaId: transaction.transacao_bancaria_id ?? null,
    categoriaAjustada: Boolean(transaction.categoria_ajustada),
  };
}

export function movementFromTransfer(transfer: Transfer): Movement {
  return {
    kind: "transfer",
    id: transfer.id,
    tipo: "transferencia",
    valor: transfer.valor,
    descricao: transfer.descricao ?? "",
    data: transfer.data,
    contaOrigemId: transfer.conta_origem_id,
    contaOrigem: transfer.conta_origem,
    contaDestinoId: transfer.conta_destino_id,
    contaDestino: transfer.conta_destino,
  };
}

/** Rows of a movement page, newest first (same order as the server). */
export function movementsFromPage(items: MovementPage["items"]): Movement[] {
  return items
    .map((item) => (item.kind === "transaction" ? movementFromTransaction(item.transaction) : movementFromTransfer(item.transfer)))
    .sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);
}

export function movementKey(movement: Movement) {
  return `${movement.kind}-${movement.kind === "transaction" ? movement.origem : "manual"}-${movement.id}`;
}

export function movementTitle(movement: Movement) {
  if (movement.descricao) return movement.descricao;
  if (movement.kind === "transfer") return "Transferência";
  return movement.tipo === "entrada" ? "Receita" : "Despesa";
}

interface MovementRowProps {
  movement: Movement;
  /** Omit both to render a read-only row (e.g. on the Dashboard). */
  onEdit?: (movement: Movement) => void;
  onDelete?: (movement: Movement) => void;
  /** Bank rows are read-only except for their category. */
  onChangeCategory?: (movement: Movement) => void;
  /** Manual rows merged with a bank row can be split again. */
  onUndoReconciliation?: (movement: Movement) => void;
  /** Selection mode (bulk category change): set to show the checkbox. */
  selected?: boolean;
  onToggleSelect?: (movement: Movement) => void;
}

/** Rows whose category can change in bulk: manual (not installment parcels) and statement lines. */
export function canBulkRecategorize(movement: Movement) {
  if (movement.kind !== "transaction" || movement.parcelamentoId) return false;
  return movement.origem === "open_finance" || movement.editavel;
}

function OriginBadges({ movement }: { movement: Extract<Movement, { kind: "transaction" }> }) {
  const origin = movement.conciliadaComBanco ? "reconciled" : movement.origem === "open_finance" ? "bank" : "manual";
  return (
    <span className="transaction-origin-line">
      <span className={`transaction-origin ${origin}`}>
        {movement.conciliadaComBanco ? <><Check aria-hidden="true" size={12} />Manual + Banco</>
          : movement.origem === "open_finance" ? <><Landmark aria-hidden="true" size={12} />Banco</>
            : "Manual"}
      </span>
      {movement.data > todayISO() ? <span className="transaction-origin future">Futura</span> : null}
      {movement.statusConciliacao === "possivel_correspondencia" || movement.statusConciliacao === "ambigua" ? (
        <span className="transaction-origin possible">{movement.statusConciliacao === "ambigua" ? "Mais de uma correspondência" : "Possível correspondência"}</span>
      ) : null}
      {movement.neutra ? <span className="transaction-origin neutral">Transferência interna</span> : null}
      {movement.instituicaoNome ? <small>{movement.instituicaoNome}</small> : null}
    </span>
  );
}

export function MovementRow({ movement, onChangeCategory, onDelete, onEdit, onToggleSelect, onUndoReconciliation, selected = false }: MovementRowProps) {
  const isIncome = movement.tipo === "entrada";
  // Imported refunds are negative expenses: shown as money back, not as income.
  const isRefund = movement.kind === "transaction" && movement.valor < 0;
  const isTransfer = movement.kind === "transfer";
  const title = movementTitle(movement);
  const Icon = isTransfer ? ArrowRightLeft : isIncome ? ArrowDownLeft : ArrowUpRight;
  const canChange = Boolean(onEdit && onDelete) && (movement.kind === "transfer" || movement.editavel);
  const installment = movement.kind === "transaction" && movement.parcelamentoId && movement.numeroParcela && movement.quantidadeParcelas
    ? movement
    : null;
  const canRecategorize = Boolean(onChangeCategory) && movement.kind === "transaction" && movement.origem === "open_finance";
  const canUndo = Boolean(onUndoReconciliation) && movement.kind === "transaction" && movement.conciliadaComBanco && movement.transacaoBancariaId !== null;
  const selecting = Boolean(onToggleSelect);
  const hasActions = !selecting && (canChange || canRecategorize || canUndo);
  const selectable = selecting && canBulkRecategorize(movement);

  return (
    <div className={`transaction-row${hasActions ? " transaction-row-actions" : ""}${selected ? " is-selected" : ""}`}>
      {selecting ? (
        <input
          aria-label={selectable ? `Selecionar ${title}` : `${title} não pode mudar de categoria em lote`}
          checked={selected}
          className="movement-select"
          disabled={!selectable}
          onChange={() => onToggleSelect?.(movement)}
          title={selectable ? undefined : movement.kind === "transfer" ? "Transferências não têm categoria" : "Parcelas mudam pelo parcelamento"}
          type="checkbox"
        />
      ) : null}
      <span className={`transaction-icon ${isTransfer ? "transfer" : isIncome ? "income" : "expense"}`}><Icon aria-hidden="true" size={18} /></span>
      <span className="transaction-info">
        <span className="transaction-title-line">
          <strong>{title}</strong>
          {installment ? (
            <Link
              aria-label={`Parcela ${installment.numeroParcela} de ${installment.quantidadeParcelas}: ver parcelamento`}
              className="installment-badge"
              to={`/installments?plano=${installment.parcelamentoId}`}
            >
              {installment.numeroParcela}/{installment.quantidadeParcelas}
            </Link>
          ) : null}
          {isRefund ? <span className="installment-badge static">Estorno</span> : null}
          {movement.kind === "transaction" && movement.recorrenciaId ? (
            <Link aria-label="Transação recorrente: ver recorrências" className="installment-badge recurring-badge" to="/transactions#recurrences">
              <Repeat2 aria-hidden="true" size={12} />Recorrente
            </Link>
          ) : null}
        </span>
        <small>
          {movement.kind === "transfer" ? `${movement.contaOrigem} → ${movement.contaDestino}` : `${movement.categoria || "Sem categoria"} · ${movement.conta}`}
          {" · "}{formatDate(movement.data)}
        </small>
        {movement.kind === "transaction" ? <OriginBadges movement={movement} /> : null}
      </span>
      <strong className={isIncome || isRefund ? "amount-income" : isTransfer ? "" : "amount-expense"}>
        {isIncome || isRefund ? "+" : isTransfer ? "" : "−"} {formatCurrency(Math.abs(movement.valor))}
      </strong>
      {hasActions ? (
        <span className="movement-actions">
          {canUndo ? <IconButton icon={Unlink} label={`Desfazer conciliação de ${title}`} onClick={() => onUndoReconciliation?.(movement)} size={15} /> : null}
          {canRecategorize ? <IconButton icon={Tag} label={`Mudar categoria de ${title}`} onClick={() => onChangeCategory?.(movement)} size={15} /> : null}
          {canChange ? <IconButton icon={Pencil} label={`Editar ${title}`} onClick={() => onEdit?.(movement)} size={15} /> : null}
          {canChange ? <IconButton icon={Trash2} label={`Excluir ${title}`} onClick={() => onDelete?.(movement)} size={15} tone="danger" /> : null}
        </span>
      ) : null}
    </div>
  );
}
