"""Balance-from-statement settings and the raw rows it needs, scoped to one user."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from database.connection import get_connection


def listar_configuracoes(usuario_id: int) -> list[tuple]:
    """(conta_id, saldo_referencia, data_referencia, conta_reserva_id)."""
    conn = get_connection()
    try:
        return conn.execute(
            """
            SELECT s.conta_id, s.saldo_referencia, s.data_referencia, s.conta_reserva_id
            FROM saldo_extrato_contas s
            JOIN contas c ON c.id = s.conta_id AND c.usuario_id = s.usuario_id
            WHERE s.usuario_id = ?
            """,
            (usuario_id,),
        ).fetchall()
    finally:
        conn.close()


def salvar_configuracao(usuario_id: int, conta_id: int, saldo: Decimal, data_ref: date, conta_reserva_id: int | None) -> None:
    conn = get_connection()
    try:
        conn.execute("DELETE FROM saldo_extrato_contas WHERE conta_id = ? AND usuario_id = ?", (conta_id, usuario_id))
        conn.execute(
            """
            INSERT INTO saldo_extrato_contas (conta_id, usuario_id, saldo_referencia, data_referencia, conta_reserva_id)
            VALUES (?, ?, ?, ?, ?)
            """,
            (conta_id, usuario_id, saldo, data_ref, conta_reserva_id),
        )
        conn.commit()
    finally:
        conn.close()


def remover_configuracao(usuario_id: int, conta_id: int) -> None:
    conn = get_connection()
    try:
        conn.execute("DELETE FROM saldo_extrato_contas WHERE conta_id = ? AND usuario_id = ?", (conta_id, usuario_id))
        conn.commit()
    finally:
        conn.close()


def listar_linhas_extrato(usuario_id: int, hoje: date) -> list[tuple]:
    """(conta_nivra_id, data, valor, direcao, metadata) of live statement/bank lines up to today."""
    conn = get_connection()
    try:
        return conn.execute(
            """
            SELECT ce.conta_nivra_id, tb.data, tb.valor, tb.direcao, tb.metadata_provider
            FROM transacoes_bancarias tb
            JOIN contas_bancarias_externas ce ON ce.id = tb.conta_bancaria_externa_id
            JOIN conexoes_bancarias cb ON cb.id = ce.conexao_id
            WHERE cb.usuario_id = ? AND cb.desconectada_em IS NULL AND tb.removida_em IS NULL
              AND ce.conta_nivra_id IS NOT NULL AND tb.data <= ?
            """,
            (usuario_id, hoje),
        ).fetchall()
    finally:
        conn.close()


def ultima_data_extrato(usuario_id: int) -> dict[int, date]:
    """Last line date per Nivra account (future-dated lines included)."""
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT ce.conta_nivra_id, MAX(tb.data)
            FROM transacoes_bancarias tb
            JOIN contas_bancarias_externas ce ON ce.id = tb.conta_bancaria_externa_id
            JOIN conexoes_bancarias cb ON cb.id = ce.conexao_id
            WHERE cb.usuario_id = ? AND cb.desconectada_em IS NULL AND tb.removida_em IS NULL
              AND ce.conta_nivra_id IS NOT NULL
            GROUP BY ce.conta_nivra_id
            """,
            (usuario_id,),
        ).fetchall()
        return {int(conta): date.fromisoformat(str(dia)[:10]) for conta, dia in rows if dia is not None}
    finally:
        conn.close()


def movimentos_manuais(usuario_id: int, conta_id: int, depois_de: date, hoje: date) -> Decimal:
    """Net effect of manual entries, transfers and card bills on one account in (depois_de, hoje]."""
    conn = get_connection()
    try:
        params = (conta_id, usuario_id, depois_de, hoje)
        entradas_saidas = conn.execute(
            """
            SELECT COALESCE(SUM(CASE WHEN tipo = 'entrada' THEN valor ELSE -valor END), 0)
            FROM transacoes WHERE conta_id = ? AND usuario_id = ? AND data > ? AND data <= ?
            """,
            params,
        ).fetchone()[0]
        recebidas = conn.execute(
            "SELECT COALESCE(SUM(valor), 0) FROM transferencias WHERE conta_destino_id = ? AND usuario_id = ? AND data > ? AND data <= ?",
            params,
        ).fetchone()[0]
        enviadas = conn.execute(
            "SELECT COALESCE(SUM(valor), 0) FROM transferencias WHERE conta_origem_id = ? AND usuario_id = ? AND data > ? AND data <= ?",
            params,
        ).fetchone()[0]
        faturas = conn.execute(
            "SELECT COALESCE(SUM(valor), 0) FROM pagamentos_fatura WHERE conta_id = ? AND usuario_id = ? AND data > ? AND data <= ?",
            params,
        ).fetchone()[0]
        return (
            Decimal(str(entradas_saidas)) + Decimal(str(recebidas))
            - Decimal(str(enviadas)) - Decimal(str(faturas))
        )
    finally:
        conn.close()
