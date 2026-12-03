"""Import a bank statement (CSV/OFX) for ONE existing user, identified by email.

Safe by default:
  * dry run unless --apply is given (nothing is written);
  * --apply also requires --backup-feito (confirm a database backup exists);
  * stops if the email matches zero or more than one user; never creates users
    or accounts;
  * prints only counts, dates and amounts, never descriptions (a statement
    names third parties).

Usage (database from the usual env vars: DATABASE_URL, or APP_ENV=test +
TEST_DATABASE_URL for a local copy):

  python -m scripts.import_statement --email pessoa@exemplo.com --conta "Nubank" --arquivo extrato.csv
  python -m scripts.import_statement ... --apply --backup-feito
  python -m scripts.import_statement --email pessoa@exemplo.com --conta "Nubank" --desfazer
"""

from __future__ import annotations

import argparse
import json
import sys
from decimal import Decimal
from pathlib import Path

from database.connection import get_connection
from repositories.open_finance_connection_repo import desconectar_conexao
from services.statement_import_service import FILE_PROVIDER, StatementImportError, importar_extrato_service


def _one(rows: list[tuple], what: str) -> tuple:
    if len(rows) != 1:
        raise SystemExit(f"PARADO: {len(rows)} {what} encontrados (esperado exatamente 1). Nada foi alterado.")
    return rows[0]


def _resolve(email: str, conta: str) -> tuple[int, int]:
    conn = get_connection()
    try:
        user = _one(conn.execute("SELECT id FROM usuarios WHERE lower(email) = lower(?)", (email.strip(),)).fetchall(), "usuários com esse e-mail")
        accounts = conn.execute(
            "SELECT id, nome FROM contas WHERE usuario_id = ? AND ativo = ? AND lower(nome) = lower(?)",
            (int(user[0]), True, conta.strip()),
        ).fetchall()
        if len(accounts) != 1:
            names = [str(row[0]) for row in conn.execute("SELECT nome FROM contas WHERE usuario_id = ? AND ativo = ? ORDER BY nome", (int(user[0]), True)).fetchall()]
            raise SystemExit(f"PARADO: conta '{conta}' não encontrada de forma única. Contas ativas: {names}. Nada foi alterado.")
        return int(user[0]), int(accounts[0][0])
    finally:
        conn.close()


def _undo(usuario_id: int, conta_id: int) -> None:
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT id FROM conexoes_bancarias WHERE usuario_id = ? AND provider = ? AND external_item_id = ?",
            (usuario_id, FILE_PROVIDER, f"arquivo-{usuario_id}-{conta_id}"),
        ).fetchone()
        count = conn.execute(
            """
            SELECT COUNT(*) FROM transacoes_bancarias tb
            JOIN contas_bancarias_externas ce ON ce.id = tb.conta_bancaria_externa_id
            WHERE ce.conexao_id = ?
            """,
            (int(row[0]),),
        ).fetchone()[0] if row else 0
    finally:
        conn.close()
    if row is None:
        print("Nada a desfazer: não há extrato importado nessa conta.")
        return
    desconectar_conexao(int(row[0]), usuario_id, apagar_dados=True)
    print(f"Desfeito: {count} lançamentos importados foram removidos. Contas e transações manuais não mudaram.")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--email", required=True)
    parser.add_argument("--conta", required=True, help="Nome da conta Nivra (ex.: Nubank)")
    parser.add_argument("--arquivo", type=Path)
    parser.add_argument("--apply", action="store_true", help="Grava (sem isto é só simulação)")
    parser.add_argument("--backup-feito", action="store_true", help="Confirma que existe backup do banco")
    parser.add_argument("--desfazer", action="store_true", help="Remove o extrato importado dessa conta")
    args = parser.parse_args(argv)

    usuario_id, conta_id = _resolve(args.email, args.conta)
    if args.desfazer:
        _undo(usuario_id, conta_id)
        return 0
    if args.arquivo is None:
        parser.error("--arquivo é obrigatório para simular ou importar")
    if args.apply and not args.backup_feito:
        raise SystemExit("PARADO: --apply exige --backup-feito (faça o backup antes). Nada foi alterado.")
    try:
        result = importar_extrato_service(usuario_id, conta_id, args.arquivo.name, args.arquivo.read_bytes(), confirmar=args.apply)
    except StatementImportError as exc:
        raise SystemExit(f"PARADO: {exc} Nada foi alterado.") from exc
    result.pop("conta_id", None)
    print(json.dumps(result, ensure_ascii=False, indent=2, default=str))
    net = Decimal(str(result["entradas"])) - Decimal(str(result["saidas"]))
    if result["importado"]:
        print(f"\nIMPORTADO: {result['novos']} lançamentos, soma líquida {net:.2f}.")
        print("Para desfazer: o mesmo comando com --desfazer (ou Contas > Importar extrato > Apagar).")
    else:
        print(f"\nSIMULAÇÃO: seriam inseridos {result['novos']} lançamentos (soma líquida {net:.2f}); nada foi gravado.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
