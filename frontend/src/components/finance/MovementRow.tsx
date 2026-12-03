import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, Check, Landmark, Pencil, Trash2 } from "lucide-react";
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

export function MovementRow({ movement, onDelete, onEdit }: MovementRowProps) {
  const isIncome = movement.tipo === "entrada";
  const isTransfer = movement.kind === "transfer";
  const title = movementTitle(movement);
  const Icon = isTransfer ? ArrowRightLeft : isIncome ? ArrowDownLeft : ArrowUpRight;
  const canChange = Boolean(onEdit && onDelete) && (movement.kind === "transfer" || movement.editavel);
  const installment = movement.kind === "transaction" && movement.parcelamentoId && movement.numeroParcela && movement.quantidadeParcelas
    ? movement
    : null;

  return (
    <div className={`transaction-row${canChange ? " transaction-row-actions" : ""}`}>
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
        </span>
        <small>
          {movement.kind === "transfer" ? `${movement.contaOrigem} → ${movement.contaDestino}` : `${movement.categoria || "Sem categoria"} · ${movement.conta}`}
          {" · "}{formatDate(movement.data)}
        </small>
        {movement.kind === "transaction" ? <OriginBadges movement={movement} /> : null}
      </span>
      <strong className={isIncome ? "amount-income" : isTransfer ? "" : "amount-expense"}>
        {isIncome ? "+" : isTransfer ? "" : "−"} {formatCurrency(movement.valor)}
      </strong>
      {canChange ? (
        <span className="movement-actions">
          <IconButton icon={Pencil} label={`Editar ${title}`} onClick={() => onEdit?.(movement)} size={15} />
          <IconButton icon={Trash2} label={`Excluir ${title}`} onClick={() => onDelete?.(movement)} size={15} tone="danger" />
        </span>
      ) : null}
    </div>
  );
}
