"""Account-level actions the person takes on their own account: profile, deletion."""
import logging

from database.connection import get_connection
from repositories.usuario_repo import buscar_usuario_por_id
from utils.security import verificar_senha

logger = logging.getLogger("nivra.account")

DELETE_CONFIRMATION = "EXCLUIR"

_CONNECTIONS = "SELECT id FROM conexoes_bancarias WHERE usuario_id = ?"
_EXTERNAL_ACCOUNTS = f"SELECT id FROM contas_bancarias_externas WHERE conexao_id IN ({_CONNECTIONS})"

# Children before parents, so no foreign key ever blocks the next statement,
# with or without ON DELETE CASCADE (SQLite in tests does not enforce it the same way).
# Each statement takes the user id once.
_DELETE_STATEMENTS: tuple[str, ...] = (
    "DELETE FROM correspondencias_conciliacao WHERE usuario_id = ?",
    f"DELETE FROM transacoes_bancarias WHERE conta_bancaria_externa_id IN ({_EXTERNAL_ACCOUNTS})",
    f"DELETE FROM contas_bancarias_externas WHERE conexao_id IN ({_CONNECTIONS})",
    f"DELETE FROM eventos_sincronizacao WHERE conexao_id IN ({_CONNECTIONS})",
    f"UPDATE eventos_webhook_open_finance SET conexao_id = NULL WHERE conexao_id IN ({_CONNECTIONS})",
    "DELETE FROM conexoes_bancarias WHERE usuario_id = ?",
    "DELETE FROM lumi_messages WHERE conversation_id IN (SELECT id FROM lumi_conversations WHERE usuario_id = ?)",
    "DELETE FROM lumi_action_confirmations WHERE usuario_id = ?",
    "DELETE FROM lumi_conversations WHERE usuario_id = ?",
    "DELETE FROM lumi_memories WHERE usuario_id = ?",
    "DELETE FROM lumi_uso_diario WHERE usuario_id = ?",
    "DELETE FROM transacoes WHERE usuario_id = ?",
    "DELETE FROM pagamentos_fatura WHERE usuario_id = ?",
    "DELETE FROM compras_cartao WHERE usuario_id = ?",
    "DELETE FROM faturas WHERE usuario_id = ?",
    "DELETE FROM cartoes WHERE usuario_id = ?",
    "DELETE FROM parcelas WHERE usuario_id = ?",
    "DELETE FROM vendas WHERE usuario_id = ?",
    "DELETE FROM transferencias WHERE usuario_id = ?",
    "DELETE FROM budgets WHERE usuario_id = ?",
    "DELETE FROM goal_movements WHERE usuario_id = ?",
    "DELETE FROM goals WHERE usuario_id = ?",
    "DELETE FROM recorrencias WHERE usuario_id = ?",
    "DELETE FROM regras_categoria WHERE usuario_id = ?",
    "DELETE FROM saldo_extrato_contas WHERE usuario_id = ?",
    "DELETE FROM parcelamentos WHERE usuario_id = ?",
    "DELETE FROM contas WHERE usuario_id = ?",
    "DELETE FROM categorias WHERE usuario_id = ?",
    "DELETE FROM financial_alert_states WHERE usuario_id = ?",
    "DELETE FROM notification_dedupe_ledger WHERE usuario_id = ?",
    "DELETE FROM notification_preference_suppressions WHERE usuario_id = ?",
    "DELETE FROM notification_preferences WHERE usuario_id = ?",
    "DELETE FROM notifications WHERE usuario_id = ?",
    "DELETE FROM auth_tokens WHERE usuario_id = ?",
    "DELETE FROM sessoes WHERE usuario_id = ?",
    "DELETE FROM usuarios WHERE id = ?",
)


class AccountDeletionError(ValueError):
    """The request to delete the account was refused (wrong password or confirmation)."""


def _apagar_conexoes_no_provedor(usuario_id: int) -> None:
    """Best effort: remove live bank connections at the provider before the local rows go."""
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT external_item_id FROM conexoes_bancarias WHERE usuario_id = ? AND provider = 'pluggy' AND desconectada_em IS NULL",
            (usuario_id,),
        ).fetchall()
    finally:
        conn.close()
    if not rows:
        return
    from services.open_finance_provider import get_open_finance_provider

    for (item_id,) in rows:
        try:
            get_open_finance_provider().delete_item(str(item_id))
        except Exception:  # noqa: BLE001 - the account is deleted anyway; the item expires at the provider
            logger.warning("account_deletion_provider_item_not_removed")


def excluir_conta_service(usuario_id: int, senha: str, confirmacao: str) -> str:
    """Delete the account and everything in it. Returns the e-mail, for the receipt."""
    if confirmacao.strip().upper() != DELETE_CONFIRMATION:
        raise AccountDeletionError(f'Digite {DELETE_CONFIRMATION} para confirmar a exclusão.')
    usuario = buscar_usuario_por_id(usuario_id)
    if usuario is None or not verificar_senha(senha, usuario[3]):
        raise AccountDeletionError("A senha está incorreta.")
    email = str(usuario[2])
    _apagar_conexoes_no_provedor(usuario_id)
    conn = get_connection()
    try:
        for statement in _DELETE_STATEMENTS:
            conn.execute(statement, (usuario_id,) * statement.count("?"))
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    logger.info("account_deleted")
    return email


def atualizar_nome_service(usuario_id: int, nome: str) -> str:
    nome = " ".join(nome.split())
    if not 2 <= len(nome) <= 50:
        raise ValueError("O nome precisa ter entre 2 e 50 caracteres.")
    conn = get_connection()
    try:
        conn.execute("UPDATE usuarios SET usuario = ? WHERE id = ?", (nome, usuario_id))
        conn.commit()
    finally:
        conn.close()
    return nome
