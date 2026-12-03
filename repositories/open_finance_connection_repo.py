from database.connection import get_connection


CONNECTION_SELECT = """
    SELECT id, usuario_id, provider, external_item_id, client_user_ref,
           external_connector_id, instituicao_nome, status, ambiente,
           criada_em, atualizada_em, ultima_sincronizacao_em, desconectada_em,
           (
               SELECT es.status FROM eventos_sincronizacao es
               WHERE es.conexao_id = conexoes_bancarias.id
               ORDER BY es.iniciada_em DESC, es.id DESC LIMIT 1
           ) AS ultimo_evento_status,
           (
               SELECT es.mensagem_erro FROM eventos_sincronizacao es
               WHERE es.conexao_id = conexoes_bancarias.id
               ORDER BY es.iniciada_em DESC, es.id DESC LIMIT 1
           ) AS ultimo_erro,
           status_detalhe, external_item_id
    FROM conexoes_bancarias
"""


def criar_ou_obter_conexao_bancaria(
    usuario_id: int,
    provider: str,
    external_item_id: str,
    client_user_ref: str,
    external_connector_id: int | None,
    instituicao_nome: str,
    status: str,
    ambiente: str,
) -> tuple:
    conn = get_connection()
    try:
        inserida = conn.execute(
            """
            INSERT INTO conexoes_bancarias (
                usuario_id, provider, external_item_id, client_user_ref,
                external_connector_id, instituicao_nome, status, ambiente
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (provider, external_item_id) DO NOTHING
            RETURNING id
            """,
            (
                usuario_id,
                provider,
                external_item_id,
                client_user_ref,
                external_connector_id,
                instituicao_nome,
                status,
                ambiente,
            ),
        ).fetchone()
        if inserida is not None:
            conexao = conn.execute(
                f"{CONNECTION_SELECT} WHERE id = ?",
                (int(inserida[0]),),
            ).fetchone()
        else:
            conexao = conn.execute(
                f"{CONNECTION_SELECT} WHERE provider = ? AND external_item_id = ?",
                (provider, external_item_id),
            ).fetchone()
        conn.commit()
        if conexao is None:
            raise RuntimeError("Nao foi possivel persistir a conexao bancaria.")
        return conexao
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def listar_conexoes_bancarias(usuario_id: int) -> list[tuple]:
    conn = get_connection()
    try:
        return conn.execute(
            f"""{CONNECTION_SELECT}
            WHERE usuario_id = ?
            ORDER BY desconectada_em IS NOT NULL, criada_em DESC, id DESC
            """,
            (usuario_id,),
        ).fetchall()
    finally:
        conn.close()


def atualizar_estado_conexao(conexao_id: int, usuario_id: int, status: str, detalhe: str | None) -> None:
    conn = get_connection()
    try:
        conn.execute(
            """
            UPDATE conexoes_bancarias
            SET status = ?, status_detalhe = ?, atualizada_em = CURRENT_TIMESTAMP
            WHERE id = ? AND usuario_id = ? AND desconectada_em IS NULL
            """,
            (status, detalhe, conexao_id, usuario_id),
        )
        conn.commit()
    finally:
        conn.close()


def buscar_conexao_do_usuario(conexao_id: int, usuario_id: int) -> tuple | None:
    conn = get_connection()
    try:
        return conn.execute(f"{CONNECTION_SELECT} WHERE id = ? AND usuario_id = ?", (conexao_id, usuario_id)).fetchone()
    finally:
        conn.close()


def desconectar_conexao(conexao_id: int, usuario_id: int, *, apagar_dados: bool) -> bool:
    """Ends a connection. With apagar_dados, every imported account, transaction
    and match goes too (foreign keys cascade); Nivra accounts and manual
    transactions are never touched."""
    conn = get_connection()
    try:
        owned = conn.execute(
            "SELECT id FROM conexoes_bancarias WHERE id = ? AND usuario_id = ?",
            (conexao_id, usuario_id),
        ).fetchone()
        if owned is None:
            conn.rollback()
            return False
        if apagar_dados:
            conn.execute(
                """
                DELETE FROM correspondencias_conciliacao
                WHERE usuario_id = ? AND transacao_bancaria_id IN (
                    SELECT tb.id FROM transacoes_bancarias tb
                    JOIN contas_bancarias_externas ce ON ce.id = tb.conta_bancaria_externa_id
                    WHERE ce.conexao_id = ?
                )
                """,
                (usuario_id, conexao_id),
            )
            conn.execute(
                """
                DELETE FROM transacoes_bancarias WHERE conta_bancaria_externa_id IN (
                    SELECT id FROM contas_bancarias_externas WHERE conexao_id = ?
                )
                """,
                (conexao_id,),
            )
            conn.execute("DELETE FROM contas_bancarias_externas WHERE conexao_id = ?", (conexao_id,))
            conn.execute("DELETE FROM conexoes_bancarias WHERE id = ? AND usuario_id = ?", (conexao_id, usuario_id))
        else:
            conn.execute(
                """
                UPDATE conexoes_bancarias
                SET status = 'disconnected', status_detalhe = NULL,
                    desconectada_em = CURRENT_TIMESTAMP, atualizada_em = CURRENT_TIMESTAMP
                WHERE id = ? AND usuario_id = ?
                """,
                (conexao_id, usuario_id),
            )
            # Keep the history, but stop treating the bank as the account's source.
            conn.execute("UPDATE contas_bancarias_externas SET conta_nivra_id = NULL WHERE conexao_id = ?", (conexao_id,))
        conn.commit()
        return True
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def definir_categoria_transacao_bancaria(bank_id: int, usuario_id: int, categoria_id: int | None) -> bool:
    conn = get_connection()
    try:
        if categoria_id is not None:
            category = conn.execute(
                "SELECT id FROM categorias WHERE id = ? AND usuario_id = ?",
                (categoria_id, usuario_id),
            ).fetchone()
            if category is None:
                conn.rollback()
                return False
        updated = conn.execute(
            """
            UPDATE transacoes_bancarias SET categoria_id_usuario = ?, atualizada_em = CURRENT_TIMESTAMP
            WHERE id = ? AND EXISTS (
                SELECT 1 FROM contas_bancarias_externas ce
                JOIN conexoes_bancarias cb ON cb.id = ce.conexao_id
                WHERE ce.id = transacoes_bancarias.conta_bancaria_externa_id AND cb.usuario_id = ?
            )
            """,
            (categoria_id, bank_id, usuario_id),
        )
        conn.commit()
        return updated.rowcount == 1
    finally:
        conn.close()
