from datetime import date
from decimal import Decimal

from database.connection import DatabaseConnection, get_connection


RECURRENCE_SELECT = """
    SELECT r.id, r.tipo, r.valor, r.categoria_id,
           COALESCE(c.nome, 'Sem categoria') AS categoria,
           r.conta_id, COALESCE(conta.nome, 'Sem conta') AS conta,
           r.descricao, r.dia_do_mes, r.data_inicio, r.data_fim, r.ativa,
           r.gerada_ate,
           (SELECT MIN(t.data) FROM transacoes t
             WHERE t.recorrencia_id = r.id AND t.usuario_id = r.usuario_id AND t.data > ?) AS proxima_data,
           (SELECT COUNT(*) FROM transacoes t
             WHERE t.recorrencia_id = r.id AND t.usuario_id = r.usuario_id AND t.data <= ?) AS ocorrencias_passadas
    FROM recorrencias r
    LEFT JOIN categorias c ON c.id = r.categoria_id
    LEFT JOIN contas conta ON conta.id = r.conta_id
"""


def contar_recorrencias_ativas(usuario_id: int) -> int:
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT COUNT(*) FROM recorrencias WHERE usuario_id = ? AND ativa = ?",
            (usuario_id, True),
        ).fetchone()
        return int(row[0])
    finally:
        conn.close()


def criar_recorrencia(
    usuario_id: int,
    tipo: str,
    valor: Decimal,
    categoria_id: int | None,
    conta_id: int,
    descricao: str,
    dia_do_mes: int,
    data_inicio: date,
    data_fim: date | None,
    gerada_ate: date,
) -> int:
    conn = get_connection()
    try:
        cursor = conn.execute(
            """
            INSERT INTO recorrencias (
                usuario_id, tipo, valor, categoria_id, conta_id, descricao,
                dia_do_mes, data_inicio, data_fim, gerada_ate
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
            """,
            (usuario_id, tipo, valor, categoria_id, conta_id, descricao, dia_do_mes, data_inicio, data_fim, gerada_ate),
        )
        recorrencia_id = int(cursor.fetchone()[0])
        conn.commit()
        return recorrencia_id
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def listar_recorrencias(usuario_id: int, hoje: date) -> list[tuple]:
    conn = get_connection()
    try:
        return conn.execute(
            f"""{RECURRENCE_SELECT}
            WHERE r.usuario_id = ?
            ORDER BY r.ativa DESC, r.dia_do_mes, r.id""",
            (hoje, hoje, usuario_id),
        ).fetchall()
    finally:
        conn.close()


def buscar_recorrencia(recorrencia_id: int, usuario_id: int, hoje: date) -> tuple | None:
    conn = get_connection()
    try:
        return conn.execute(
            f"""{RECURRENCE_SELECT}
            WHERE r.id = ? AND r.usuario_id = ?""",
            (hoje, hoje, recorrencia_id, usuario_id),
        ).fetchone()
    finally:
        conn.close()


def listar_ids_recorrencias_ativas(usuario_id: int) -> list[int]:
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT id FROM recorrencias WHERE usuario_id = ? AND ativa = ? ORDER BY id",
            (usuario_id, True),
        ).fetchall()
        return [int(row[0]) for row in rows]
    finally:
        conn.close()


def listar_usuarios_com_recorrencias_ativas(limite: int) -> list[int]:
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT DISTINCT usuario_id FROM recorrencias WHERE ativa = ? ORDER BY usuario_id LIMIT ?",
            (True, limite),
        ).fetchall()
        return [int(row[0]) for row in rows]
    finally:
        conn.close()


def bloquear_recorrencia(conn: DatabaseConnection, recorrencia_id: int, usuario_id: int) -> tuple | None:
    """Reads the recurrence for generation; FOR UPDATE on PostgreSQL serialises concurrent runs."""
    for_update = " FOR UPDATE" if conn.dialect_name == "postgresql" else ""
    return conn.execute(
        f"""SELECT id, tipo, valor, categoria_id, conta_id, descricao, dia_do_mes,
                  data_inicio, data_fim, ativa, gerada_ate
           FROM recorrencias WHERE id = ? AND usuario_id = ?{for_update}""",
        (recorrencia_id, usuario_id),
    ).fetchone()


def meses_com_ocorrencia(conn: DatabaseConnection, recorrencia_id: int, usuario_id: int) -> set[str]:
    rows = conn.execute(
        "SELECT data_ocorrencia FROM transacoes WHERE recorrencia_id = ? AND usuario_id = ?",
        (recorrencia_id, usuario_id),
    ).fetchall()
    return {str(row[0])[:7] for row in rows}


def inserir_ocorrencia(
    conn: DatabaseConnection,
    recorrencia_id: int,
    usuario_id: int,
    tipo: str,
    valor: Decimal,
    categoria_id: int | None,
    conta_id: int,
    descricao: str,
    data: date,
) -> bool:
    cursor = conn.execute(
        """
        INSERT INTO transacoes (
            valor, tipo, categoria_id, comentario, data, usuario_id, conta_id,
            recorrencia_id, data_ocorrencia
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (recorrencia_id, data_ocorrencia) DO NOTHING
        """,
        (valor, tipo, categoria_id, descricao, data, usuario_id, conta_id, recorrencia_id, data),
    )
    return cursor.rowcount == 1


def marcar_gerada_ate(conn: DatabaseConnection, recorrencia_id: int, usuario_id: int, gerada_ate: date) -> None:
    conn.execute(
        "UPDATE recorrencias SET gerada_ate = ? WHERE id = ? AND usuario_id = ?",
        (gerada_ate, recorrencia_id, usuario_id),
    )


def _excluir_futuras(conn: DatabaseConnection, recorrencia_id: int, usuario_id: int, hoje: date) -> int:
    """Future, untouched, unreconciled occurrences only; the past and hand-edited rows stay."""
    cursor = conn.execute(
        """
        DELETE FROM transacoes
        WHERE recorrencia_id = ? AND usuario_id = ? AND data > ?
          AND recorrencia_ajustada = ?
          AND NOT EXISTS (
              SELECT 1 FROM transacoes_bancarias tb
              WHERE tb.transacao_nivra_id = transacoes.id AND tb.removida_em IS NULL
          )
        """,
        (recorrencia_id, usuario_id, hoje, False),
    )
    return cursor.rowcount


def atualizar_recorrencia(
    recorrencia_id: int,
    usuario_id: int,
    hoje: date,
    *,
    tipo: str,
    valor: Decimal,
    categoria_id: int | None,
    conta_id: int,
    descricao: str,
    dia_do_mes: int,
    data_fim: date | None,
) -> bool:
    """Changes the rule and drops future occurrences so they are regenerated with it."""
    conn = get_connection()
    try:
        cursor = conn.execute(
            """
            UPDATE recorrencias
            SET tipo = ?, valor = ?, categoria_id = ?, conta_id = ?, descricao = ?,
                dia_do_mes = ?, data_fim = ?, gerada_ate = ?, atualizado_em = CURRENT_TIMESTAMP
            WHERE id = ? AND usuario_id = ?
            """,
            (tipo, valor, categoria_id, conta_id, descricao, dia_do_mes, data_fim, hoje, recorrencia_id, usuario_id),
        )
        if cursor.rowcount != 1:
            conn.rollback()
            return False
        _excluir_futuras(conn, recorrencia_id, usuario_id, hoje)
        conn.commit()
        return True
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def definir_ativa(recorrencia_id: int, usuario_id: int, ativa: bool, hoje: date) -> bool:
    conn = get_connection()
    try:
        cursor = conn.execute(
            """
            UPDATE recorrencias SET ativa = ?, gerada_ate = ?, atualizado_em = CURRENT_TIMESTAMP
            WHERE id = ? AND usuario_id = ?
            """,
            (ativa, hoje, recorrencia_id, usuario_id),
        )
        if cursor.rowcount != 1:
            conn.rollback()
            return False
        if not ativa:
            _excluir_futuras(conn, recorrencia_id, usuario_id, hoje)
        conn.commit()
        return True
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def excluir_recorrencia(recorrencia_id: int, usuario_id: int, hoje: date) -> bool:
    """Deletes the rule and its future occurrences; past ones become plain transactions."""
    conn = get_connection()
    try:
        exists = conn.execute(
            "SELECT 1 FROM recorrencias WHERE id = ? AND usuario_id = ?",
            (recorrencia_id, usuario_id),
        ).fetchone()
        if exists is None:
            return False
        _excluir_futuras(conn, recorrencia_id, usuario_id, hoje)
        conn.execute(
            """
            UPDATE transacoes SET recorrencia_id = NULL, data_ocorrencia = NULL
            WHERE recorrencia_id = ? AND usuario_id = ?
            """,
            (recorrencia_id, usuario_id),
        )
        conn.execute(
            "DELETE FROM recorrencias WHERE id = ? AND usuario_id = ?",
            (recorrencia_id, usuario_id),
        )
        conn.commit()
        return True
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
