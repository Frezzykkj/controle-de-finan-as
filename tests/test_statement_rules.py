"""Bank statement import rules (fake data only: no real names or ids)."""

import contextlib
import io
import os
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

from fastapi.testclient import TestClient

from backend.main import app
from database.connection import get_connection
from scripts.import_statement import main as import_cli
from services.statement_import_service import classificar_linha, parse_csv
from tests.auth_support import csrf_headers, register_client
from tests.db_support import remove_test_database, reset_test_database


FAKE_NUBANK = """Data,Valor,Identificador,Descrição
01/07/2026,1000.00,aaaa-0001,Transferência recebida pelo Pix - FULANO FICTICIO
02/07/2026,-200.00,aaaa-0002,Aplicação RDB
03/07/2026,150.00,aaaa-0003,Resgate RDB
05/07/2026,-80.10,aaaa-0004,Compra no débito - PADARIA FICTICIA
05/07/2026,-50.00,aaaa-0005,Transferência enviada pelo Pix - CICLANO FICTICIO
05/07/2026,50.00,aaaa-0005,Estorno - Transferência enviada pelo Pix
06/07/2026,30.00,aaaa-0006,Reembolso recebido pelo Pix - BELTRANO FICTICIO
10/07/2026,-400.00,aaaa-0007,Pagamento de fatura
02/08/2026,-19.90,aaaa-0008,Compra no débito - MERCADO FICTICIO
"""


class StatementRuleUnitTests(unittest.TestCase):
    def test_key_is_identifier_plus_amount_and_lines_are_classified(self):
        rows = parse_csv(FAKE_NUBANK)
        self.assertEqual(len(rows), 9)
        keys = [row.external_id for row in rows]
        self.assertEqual(len(set(keys)), 9, "estorno repete o id mas a chave id+valor é única")
        self.assertIn("id-aaaa-0005--50.00", keys)
        self.assertIn("id-aaaa-0005-50.00", keys)
        self.assertTrue(all(isinstance(row.amount, Decimal) for row in rows))
        self.assertEqual(sum((row.amount for row in rows), Decimal("0")), Decimal("480.00"))
        kinds = [classificar_linha(row.description, row.amount) for row in rows]
        self.assertEqual(kinds, ["normal", "interna", "interna", "normal", "normal", "estorno", "estorno", "pagamento_fatura", "normal"])
        self.assertEqual(classificar_linha("Estorno de algo", Decimal("-5")), "normal", "estorno só se for dinheiro voltando")


class StatementRuleApiTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)
        register_client(self.client, "Pessoa Teste", "pessoa.teste@example.com")
        response = self.client.post("/api/accounts", headers=csrf_headers(self.client), json={"nome": "Banco Ficticio", "tipo": "digital", "saldo_inicial": 0})
        self.account = int(response.json()["id"])
        self.tmp = tempfile.TemporaryDirectory()
        self.file = Path(self.tmp.name) / "extrato.csv"
        self.file.write_text(FAKE_NUBANK, encoding="utf-8")

    def tearDown(self):
        self.client.close()
        self.tmp.cleanup()
        remove_test_database()

    def _cli(self, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = import_cli(["--email", "pessoa.teste@example.com", "--conta", "banco ficticio", *args])
        return code, out.getvalue()

    def _count(self):
        conn = get_connection()
        try:
            return int(conn.execute("SELECT COUNT(*) FROM transacoes_bancarias").fetchone()[0])
        finally:
            conn.close()

    def test_cli_dry_run_writes_nothing_and_apply_needs_backup(self):
        code, output = self._cli("--arquivo", str(self.file))
        self.assertEqual(code, 0)
        self.assertIn("SIMULAÇÃO: seriam inseridos 9", output)
        self.assertNotIn("FICTICIO", output, "descrições não aparecem")
        self.assertEqual(self._count(), 0)
        with self.assertRaises(SystemExit) as stopped:
            self._cli("--arquivo", str(self.file), "--apply")
        self.assertIn("--backup-feito", str(stopped.exception))
        with self.assertRaises(SystemExit) as unknown:
            import_cli(["--email", "ninguem@example.com", "--conta", "x", "--arquivo", str(self.file)])
        self.assertIn("0 usuários", str(unknown.exception))
        self.assertEqual(self._count(), 0)

    def test_rules_in_reports_reimport_and_undo(self):
        code, output = self._cli("--arquivo", str(self.file), "--apply", "--backup-feito")
        self.assertIn("IMPORTADO: 9 lançamentos, soma líquida 480.00", output)
        july = self.client.get("/api/transactions/page", params={"start_date": "2026-07-01", "end_date": "2026-07-31", "limit": 100}).json()
        # Income: only the 1000 Pix. Expenses: 80.10 + 50 + 400 (no card purchases -> bill counts) - 50 - 30 refunds.
        self.assertEqual(july["summary"], {"entradas": 1000.0, "saidas": 450.1, "saldo": 549.9})
        refund = next(item["transaction"] for item in july["items"] if item["transaction"]["comentario"].startswith("Reembolso"))
        self.assertEqual((refund["tipo"], refund["valor"], refund["estorno"]), ("saida", -30.0, True))
        rdb = [item["transaction"] for item in july["items"] if "RDB" in item["transaction"]["comentario"]]
        self.assertEqual(len(rdb), 2)
        self.assertTrue(all(item["neutra"] for item in rdb))

        balance = next(item for item in self.client.get("/api/accounts").json() if item["id"] == self.account)["saldo_atual"]
        self.assertEqual(balance, 0.0, "extrato não muda o saldo")

        _, again = self._cli("--arquivo", str(self.file), "--apply", "--backup-feito")
        self.assertIn('"novos": 0', again)
        self.assertEqual(self._count(), 9)

        _, undone = self._cli("--desfazer")
        self.assertIn("9 lançamentos importados foram removidos", undone)
        self.assertEqual(self._count(), 0)

    def test_card_bill_is_neutral_when_card_purchases_exist(self):
        from services.cartao_service import criar_cartao_service, criar_compra_service

        user_id = int(self.client.get("/api/auth/me").json()["id"])
        card = criar_cartao_service(user_id, "Cartao Ficticio", 1000, 5, 12)
        category = next(item["id"] for item in self.client.get("/api/categories").json() if item.get("system_key") == "food")
        criar_compra_service(card["id"], user_id, 400, "Compra ficticia", category, "2026-06-20")
        _, output = self._cli("--arquivo", str(self.file))
        self.assertIn('"fatura_neutra": true', output)
        self._cli("--arquivo", str(self.file), "--apply", "--backup-feito")
        july = self.client.get("/api/transactions/page", params={"start_date": "2026-07-01", "end_date": "2026-07-31", "limit": 100}).json()
        self.assertEqual(july["summary"]["saidas"], 50.1, "fatura não conta em dobro com as compras do cartão")


if __name__ == "__main__":
    unittest.main()
