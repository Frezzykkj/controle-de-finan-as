"""Category rules (regras_categoria), always scoped to one user."""

from __future__ import annotations

from database.connection import get_connection


def listar_regras(usuario_id: int) -> list[tuple]:
    """(id, chave, tipo, categoria_id, categoria_nome, chave_sistema, criada_em)."""
    conn = get_connection()
    try:
        return conn.execute(
            """
            SELECT r.id, r.chave, r.tipo, c.id, c.nome, c.chave_sistema, r.criada_em
            FROM regras_categoria r
            JOIN categorias c ON c.id = r.categoria_id AND c.usuario_id = r.usuario_id
            WHERE r.usuario_id = ?
            ORDER BY r.chave, r.tipo
            """,
            (usuario_id,),
        ).fetchall()
    finally:
        conn.close()


def salvar_regra(usuario_id: int, chave: str, tipo: str, categoria_id: int) -> bool:
    """Creates or replaces the rule for (chave, tipo). False if the category is not the user's."""
    conn = get_connection()
    try:
        if conn.execute(
            "SELECT id FROM categorias WHERE id = ? AND usuario_id = ?", (categoria_id, usuario_id)
        ).fetchone() is None:
            conn.rollback()
            return False
        conn.execute(
            """
            INSERT INTO regras_categoria (usuario_id, chave, tipo, categoria_id)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (usuario_id, chave, tipo) DO UPDATE SET categoria_id = excluded.categoria_id
            """,
            (usuario_id, chave, tipo, categoria_id),
        )
        conn.commit()
        return True
    finally:
        conn.close()


def remover_regra_por_chave(usuario_id: int, chave: str, tipo: str) -> int:
    conn = get_connection()
    try:
        removed = conn.execute(
            "DELETE FROM regras_categoria WHERE usuario_id = ? AND chave = ? AND tipo = ?",
            (usuario_id, chave, tipo),
        ).rowcount
        conn.commit()
        return int(removed)
    finally:
        conn.close()


def remover_regra(regra_id: int, usuario_id: int) -> bool:
    conn = get_connection()
    try:
        removed = conn.execute(
            "DELETE FROM regras_categoria WHERE id = ? AND usuario_id = ?", (regra_id, usuario_id)
        ).rowcount
        conn.commit()
        return removed == 1
    finally:
        conn.close()


def listar_linhas_bancarias(usuario_id: int) -> list[tuple]:
    """(id, descricao, direcao, metadata_provider) of every live bank line of the user."""
    conn = get_connection()
    try:
        return conn.execute(
            """
            SELECT tb.id, tb.descricao, tb.direcao, tb.metadata_provider
            FROM transacoes_bancarias tb
            JOIN contas_bancarias_externas ce ON ce.id = tb.conta_bancaria_externa_id
            JOIN conexoes_bancarias cb ON cb.id = ce.conexao_id
            WHERE cb.usuario_id = ? AND tb.removida_em IS NULL
            """,
            (usuario_id,),
        ).fetchall()
    finally:
        conn.close()


def limpar_categorias_manuais(usuario_id: int, ids: list[int]) -> None:
    """Drops per-line overrides so the rule decides for these lines."""
    if not ids:
        return
    conn = get_connection()
    try:
        for start in range(0, len(ids), 500):
            chunk = ids[start:start + 500]
            marks = ", ".join("?" for _ in chunk)
            conn.execute(
                f"""
                UPDATE transacoes_bancarias SET categoria_id_usuario = NULL, atualizada_em = CURRENT_TIMESTAMP
                WHERE id IN ({marks}) AND EXISTS (
                    SELECT 1 FROM contas_bancarias_externas ce
                    JOIN conexoes_bancarias cb ON cb.id = ce.conexao_id
                    WHERE ce.id = transacoes_bancarias.conta_bancaria_externa_id AND cb.usuario_id = ?
                )
                """,
                (*chunk, usuario_id),
            )
        conn.commit()
    finally:
        conn.close()
