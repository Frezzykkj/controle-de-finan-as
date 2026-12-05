"""Version 1.0: account deletion, full data export, profile name, public info,
bank-connection flag, security headers and browser error reports. Fake data only."""

import io
import os
import unittest
import zipfile
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.main import app
from database.connection import get_connection
from database.models import metadata
from services.conta_usuario_service import _DELETE_STATEMENTS
from services.exportacao_dados_service import EXPORT_QUERIES
from services.statement_import_service import importar_extrato_service
from tests.auth_support import csrf_headers, register_client
from tests.db_support import remove_test_database, reset_test_database

PASSWORD = "senha-ficticia-123"
STATEMENT = """Data,Valor,Identificador,Descrição
01/07/2025,1000.00,eeee-1,Transferência recebida pelo Pix - PESSOA FICTICIA
05/07/2025,-80.10,eeee-2,Compra no débito - SUPERMERCADO FICTICIO
"""
# Tables that keep no personal row or are keyed by a hash, not by the person.
NOT_PERSONAL = {"auth_rate_events", "periodic_summary_job_runs", "eventos_webhook_open_finance"}


def _populate(client: TestClient, label: str) -> int:
    """Gives an account one of almost everything the app stores."""
    headers = csrf_headers(client)
    user_id = int(client.get("/api/auth/me").json()["id"])
    account = int(client.post("/api/accounts", headers=headers, json={"nome": f"Banco {label}", "tipo": "digital", "saldo_inicial": 50}).json()["id"])
    second = int(client.post("/api/accounts", headers=headers, json={"nome": f"Caixinha {label}", "tipo": "poupanca", "saldo_inicial": 0}).json()["id"])
    category = next(item["id"] for item in client.get("/api/categories").json() if item.get("system_key") == "food")
    assert client.post("/api/transactions", headers=headers, json={"valor": 12.5, "tipo": "saida", "categoria_id": category, "conta_id": account, "data": "2025-07-02", "comentario": f"Lanche {label}"}).status_code == 201
    assert client.post("/api/transfers", headers=headers, json={"conta_origem_id": account, "conta_destino_id": second, "valor": 5, "data": "2025-07-03"}).status_code == 201
    card = client.post("/api/cards", headers=headers, json={"nome": f"Cartão {label}", "limite_total": 1000, "dia_fechamento": 10, "dia_vencimento": 17}).json()
    assert client.post("/api/card-purchases", headers=headers, json={"cartao_id": card["id"], "valor": 30, "descricao": "Compra", "categoria_id": category, "data": "2025-07-04"}).status_code == 201
    assert client.post("/api/budgets", headers=headers, json={"category_id": category, "period": "2025-07", "limit": "300"}).status_code == 201
    assert client.post("/api/goals", headers=headers, json={"name": "Viagem", "description": None, "target_amount": "1000", "deadline": None}).status_code == 201
    assert client.post("/api/recurrences", headers=headers, json={"tipo": "saida", "valor": "40.90", "categoria_id": None, "conta_id": account, "descricao": "Streaming", "dia_do_mes": 11, "data_inicio": "2025-07-01"}).status_code == 201
    importar_extrato_service(user_id, account, f"extrato-{label}.csv", STATEMENT.encode("utf-8"), confirmar=True)
    return user_id


def _rows(table: str, column: str, value: int) -> int:
    conn = get_connection()
    try:
        return int(conn.execute(f"SELECT COUNT(*) FROM {table} WHERE {column} = ?", (value,)).fetchone()[0])
    finally:
        conn.close()


class AccountDeletionTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)
        self.other = TestClient(app)
        register_client(self.client, "Pessoa Que Sai", "sai@example.com", PASSWORD)
        register_client(self.other, "Pessoa Que Fica", "fica@example.com", PASSWORD)
        self.user_id = _populate(self.client, "A")
        self.other_id = _populate(self.other, "B")

    def tearDown(self):
        self.client.close()
        self.other.close()
        remove_test_database()

    def _delete(self, client, **payload):
        return client.request("DELETE", "/api/auth/account", headers=csrf_headers(client), json=payload)

    def test_every_personal_table_is_covered_by_the_deletion(self):
        covered = {statement.split()[2] for statement in _DELETE_STATEMENTS}
        personal = {
            table.name for table in metadata.sorted_tables
            if table.name not in NOT_PERSONAL
        }
        self.assertEqual(personal - covered, set(), "tabela pessoal sem exclusão")

    def test_wrong_password_or_confirmation_keeps_everything(self):
        self.assertEqual(self._delete(self.client, senha="senha-errada-000", confirmacao="EXCLUIR").status_code, 400)
        self.assertEqual(self._delete(self.client, senha=PASSWORD, confirmacao="apagar").status_code, 400)
        no_csrf = self.client.request("DELETE", "/api/auth/account", json={"senha": PASSWORD, "confirmacao": "EXCLUIR"})
        self.assertEqual(no_csrf.status_code, 403)
        self.assertEqual(_rows("usuarios", "id", self.user_id), 1)
        self.assertGreater(_rows("transacoes", "usuario_id", self.user_id), 0)

    def test_deletes_all_of_the_person_and_nothing_of_anyone_else(self):
        before_other = {
            table.name: _rows(table.name, "usuario_id", self.other_id)
            for table in metadata.sorted_tables if "usuario_id" in table.columns
        }
        response = self._delete(self.client, senha=PASSWORD, confirmacao="excluir")
        self.assertEqual(response.status_code, 204, response.text)
        for table in metadata.sorted_tables:
            if "usuario_id" in table.columns:
                self.assertEqual(_rows(table.name, "usuario_id", self.user_id), 0, table.name)
                self.assertEqual(_rows(table.name, "usuario_id", self.other_id), before_other[table.name], table.name)
        self.assertEqual(_rows("usuarios", "id", self.user_id), 0)
        # The session is gone, and the e-mail can sign up again.
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.assertEqual(self.other.get("/api/auth/me").status_code, 200)
        fresh = TestClient(app)
        register_client(fresh, "De Volta", "sai@example.com", PASSWORD)
        fresh.close()


class DataExportTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)
        self.other = TestClient(app)
        register_client(self.client, "Pessoa Export", "export@example.com", PASSWORD)
        register_client(self.other, "Outra Pessoa", "outra@example.com", PASSWORD)
        _populate(self.client, "Minha")
        _populate(self.other, "Alheia")

    def tearDown(self):
        self.client.close()
        self.other.close()
        remove_test_database()

    def test_zip_has_every_file_only_my_data_and_no_secrets(self):
        response = self.client.get("/api/auth/export")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers["content-type"], "application/zip")
        self.assertIn("attachment;", response.headers["content-disposition"])
        archive = zipfile.ZipFile(io.BytesIO(response.content))
        names = set(archive.namelist())
        self.assertTrue({"perfil.json", "LEIA-ME.txt", *(name for name, _ in EXPORT_QUERIES)} <= names)
        everything = "\n".join(archive.read(name).decode("utf-8") for name in names)
        self.assertIn("Lanche Minha", everything)
        self.assertIn("SUPERMERCADO FICTICIO", everything)
        self.assertNotIn("Alheia", everything)
        self.assertNotIn("outra@example.com", everything)
        self.assertNotIn("$2", everything)  # no password hash
        self.assertNotIn(PASSWORD, everything)
        self.assertNotIn("senha", archive.read("perfil.json").decode("utf-8"))
        accounts = archive.read("contas.csv").decode("utf-8-sig").splitlines()
        self.assertTrue(accounts[0].startswith("id;"))
        self.assertEqual(len(accounts), 3)

    def test_requires_login(self):
        self.assertEqual(TestClient(app).get("/api/auth/export").status_code, 401)


class ProfileAndPublicTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)
        register_client(self.client, "Nome Antigo", "perfil@example.com", PASSWORD)

    def tearDown(self):
        self.client.close()
        remove_test_database()

    def test_profile_name(self):
        self.assertEqual(self.client.patch("/api/auth/profile", json={"usuario": "Nome Novo"}).status_code, 403)
        response = self.client.patch("/api/auth/profile", headers=csrf_headers(self.client), json={"usuario": "  Nome   Novo "})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["usuario"], "Nome Novo")
        self.assertEqual(self.client.get("/api/auth/me").json()["usuario"], "Nome Novo")
        self.assertEqual(self.client.patch("/api/auth/profile", headers=csrf_headers(self.client), json={"usuario": "x"}).status_code, 422)

    def test_public_info(self):
        with patch.dict(os.environ, {"SUPPORT_EMAIL": "ajuda@example.com", "LEGAL_CONTROLLER_NAME": "Pessoa Responsável"}):
            info = TestClient(app).get("/api/public/info").json()
        self.assertEqual(info["versao"], "1.0.0")
        self.assertEqual(info["contato_email"], "ajuda@example.com")
        self.assertEqual(info["responsavel"], "Pessoa Responsável")
        with patch.dict(os.environ, {"SUPPORT_EMAIL": "não é e-mail"}):
            self.assertIsNone(TestClient(app).get("/api/public/info").json()["contato_email"])

    def test_bank_connection_flag(self):
        headers = csrf_headers(self.client)
        with patch.dict(os.environ, {"OPEN_FINANCE_CONNECT_ENABLED": "false"}):
            self.assertEqual(self.client.post("/api/open-finance/connect-token", headers=headers).status_code, 404)
            self.assertEqual(self.client.post("/api/open-finance/connections/complete", headers=headers, json={"item_id": "00000000-0000-0000-0000-000000000000"}).status_code, 404)
            self.assertFalse(TestClient(app).get("/api/public/info").json()["conexao_bancaria"])
            # Statement import keeps working.
            account = int(self.client.post("/api/accounts", headers=headers, json={"nome": "Banco", "tipo": "digital", "saldo_inicial": 0}).json()["id"])
            imported = self.client.post(f"/api/open-finance/import?conta_id={account}&nome_arquivo=extrato.csv&confirmar=true", headers={**headers, "Content-Type": "application/octet-stream"}, content=STATEMENT.encode("utf-8"))
            self.assertEqual(imported.status_code, 200, imported.text)
        with patch.dict(os.environ, {"VERCEL_ENV": "production"}, clear=False):
            os.environ.pop("OPEN_FINANCE_CONNECT_ENABLED", None)
            self.assertFalse(TestClient(app).get("/api/public/info").json()["conexao_bancaria"])

    def test_security_headers(self):
        page = TestClient(app).get("/api/health")
        self.assertEqual(page.headers["x-frame-options"], "DENY")
        html = TestClient(app).get("/login")
        self.assertIn("frame-ancestors 'none'", html.headers["content-security-policy"])
        self.assertIn("default-src 'self'", html.headers["content-security-policy"])
        self.assertEqual(html.headers["cache-control"], "no-cache")
        self.assertEqual(page.headers["cache-control"], "no-store")

    def test_vercel_static_pages_get_the_same_policy(self):
        """On Vercel the CDN serves the pages, so vercel.json must carry the same CSP."""
        import json
        from pathlib import Path

        from backend.middleware.operations import content_security_policy

        config = json.loads((Path(__file__).resolve().parents[1] / "vercel.json").read_text(encoding="utf-8"))
        static = next(rule for rule in config["headers"] if rule["source"] == "/((?!api/).*)")
        values = {header["key"]: header["value"] for header in static["headers"]}
        with patch.dict(os.environ, {"OPEN_FINANCE_CONNECT_ENABLED": "false"}):
            self.assertEqual(values["Content-Security-Policy"], content_security_policy())
        self.assertEqual(values["X-Frame-Options"], "DENY")
        # The old address sends both the home page and every other path to the new one.
        redirects = {rule["source"]: rule for rule in config["redirects"]}
        self.assertEqual(redirects["/"]["destination"], "https://nivrafinancas.vercel.app/")
        self.assertEqual(redirects["/:path*"]["destination"], "https://nivrafinancas.vercel.app/:path*")
        for rule in redirects.values():
            self.assertTrue(rule["permanent"])
            self.assertEqual(rule["has"], [{"type": "host", "value": "nivra-finance.vercel.app"}])

    def test_client_error_reports_are_masked_and_limited(self):
        client = TestClient(app)
        with self.assertLogs("nivra.client", level="WARNING") as logs:
            response = client.post("/api/public/client-errors", json={"mensagem": "TypeError: falhou para alguem@example.com 12345678", "rota": "/transactions?q=segredo", "origem": "boundary"})
        self.assertEqual(response.status_code, 204)
        line = "\n".join(logs.output)
        self.assertNotIn("alguem@example.com", line)
        self.assertNotIn("12345678", line)
        self.assertNotIn("segredo", line)
        for _ in range(25):
            self.assertEqual(client.post("/api/public/client-errors", json={"mensagem": "x", "rota": "/", "origem": "window"}).status_code, 204)


if __name__ == "__main__":
    unittest.main()
