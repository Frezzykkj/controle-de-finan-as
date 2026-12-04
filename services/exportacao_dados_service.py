"""Full copy of a person's data (LGPD portability): a ZIP with one CSV per kind of record."""
import csv
import io
import json
import zipfile
from datetime import date, datetime, timezone
from decimal import Decimal

from database.connection import get_connection
from services.civil_date import user_timezone

_CONNECTIONS = "SELECT id FROM conexoes_bancarias WHERE usuario_id = ?"

# file name → query. Every query is scoped to the person (one "?" per user id).
# Left out on purpose: password hash, sessions, sign-in and e-mail tokens,
# Lumi confirmation tokens, rate-limit and de-duplication bookkeeping.
EXPORT_QUERIES: tuple[tuple[str, str], ...] = (
    ("contas.csv", "SELECT * FROM contas WHERE usuario_id = ? ORDER BY id"),
    ("categorias.csv", "SELECT * FROM categorias WHERE usuario_id = ? ORDER BY id"),
    ("regras_de_categoria.csv", "SELECT * FROM regras_categoria WHERE usuario_id = ? ORDER BY id"),
    ("transacoes.csv", "SELECT * FROM transacoes WHERE usuario_id = ? ORDER BY data, id"),
    ("transferencias.csv", "SELECT * FROM transferencias WHERE usuario_id = ? ORDER BY id"),
    ("recorrencias.csv", "SELECT * FROM recorrencias WHERE usuario_id = ? ORDER BY id"),
    ("parcelamentos.csv", "SELECT * FROM parcelamentos WHERE usuario_id = ? ORDER BY id"),
    ("cartoes.csv", "SELECT * FROM cartoes WHERE usuario_id = ? ORDER BY id"),
    ("faturas.csv", "SELECT * FROM faturas WHERE usuario_id = ? ORDER BY id"),
    ("compras_cartao.csv", "SELECT * FROM compras_cartao WHERE usuario_id = ? ORDER BY id"),
    ("pagamentos_fatura.csv", "SELECT * FROM pagamentos_fatura WHERE usuario_id = ? ORDER BY id"),
    ("vendas.csv", "SELECT * FROM vendas WHERE usuario_id = ? ORDER BY id"),
    ("parcelas.csv", "SELECT * FROM parcelas WHERE usuario_id = ? ORDER BY id"),
    ("orcamentos.csv", "SELECT * FROM budgets WHERE usuario_id = ? ORDER BY id"),
    ("metas.csv", "SELECT * FROM goals WHERE usuario_id = ? ORDER BY id"),
    ("movimentos_de_metas.csv", "SELECT * FROM goal_movements WHERE usuario_id = ? ORDER BY id"),
    ("saldo_pelo_extrato.csv", "SELECT * FROM saldo_extrato_contas WHERE usuario_id = ? ORDER BY conta_id"),
    ("extratos_importados.csv",
     "SELECT id, provider, instituicao_nome, status, criada_em, atualizada_em, ultima_sincronizacao_em, desconectada_em "
     "FROM conexoes_bancarias WHERE usuario_id = ? ORDER BY id"),
    ("contas_dos_extratos.csv", f"SELECT * FROM contas_bancarias_externas WHERE conexao_id IN ({_CONNECTIONS}) ORDER BY id"),
    ("linhas_dos_extratos.csv",
     "SELECT * FROM transacoes_bancarias WHERE conta_bancaria_externa_id IN "
     f"(SELECT id FROM contas_bancarias_externas WHERE conexao_id IN ({_CONNECTIONS})) ORDER BY data, id"),
    ("conciliacoes.csv", "SELECT * FROM correspondencias_conciliacao WHERE usuario_id = ? ORDER BY id"),
    ("notificacoes.csv", "SELECT * FROM notifications WHERE usuario_id = ? ORDER BY id"),
    ("preferencias_de_notificacao.csv", "SELECT * FROM notification_preferences WHERE usuario_id = ?"),
    ("lumi_conversas.csv", "SELECT id, public_id, titulo, criada_em, atualizada_em FROM lumi_conversations WHERE usuario_id = ? ORDER BY id"),
    ("lumi_mensagens.csv",
     "SELECT m.id, c.public_id AS conversa, m.role, m.content, m.status, m.criada_em FROM lumi_messages m "
     "JOIN lumi_conversations c ON c.id = m.conversation_id WHERE c.usuario_id = ? ORDER BY m.id"),
    ("lumi_memorias.csv", "SELECT * FROM lumi_memories WHERE usuario_id = ? ORDER BY id"),
)

_README = """Cópia dos seus dados na Nivra

Cada arquivo .csv é uma tabela, separada por ponto e vírgula e em UTF-8.
Abra no Excel, Google Planilhas ou LibreOffice. Valores usam ponto como separador decimal.
perfil.json tem os dados do seu cadastro (a senha nunca é exportada).
"""


def _cell(value: object) -> object:
    if value is None:
        return ""
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, bytes):
        return value.hex()
    return value


def _csv(columns: list[str], rows: list[tuple]) -> bytes:
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";", lineterminator="\r\n")
    writer.writerow(columns)
    writer.writerows([[_cell(value) for value in row] for row in rows])
    return ("﻿" + buffer.getvalue()).encode("utf-8")


def exportar_dados_service(usuario_id: int) -> bytes:
    conn = get_connection()
    output = io.BytesIO()
    try:
        with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            profile = conn.execute(
                "SELECT usuario, email, email_verificado, email_verificado_em FROM usuarios WHERE id = ?",
                (usuario_id,),
            ).fetchone()
            archive.writestr("perfil.json", json.dumps({
                "nome": profile[0] if profile else None,
                "email": profile[1] if profile else None,
                "email_verificado": bool(profile[2]) if profile else None,
                "email_verificado_em": _cell(profile[3]) if profile else None,
                "fuso_horario": user_timezone(usuario_id),
                "exportado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }, ensure_ascii=False, indent=2))
            archive.writestr("LEIA-ME.txt", _README)
            for filename, query in EXPORT_QUERIES:
                result = conn.execute(query, (usuario_id,) * query.count("?"))
                columns = result.keys()
                archive.writestr(filename, _csv(columns, [tuple(row) for row in result.fetchall()]))
    finally:
        conn.close()
    return output.getvalue()
