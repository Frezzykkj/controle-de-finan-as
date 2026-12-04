"""Experience round after 1.0: bulk category change, category averages and budget
notices on the dashboard, and the in-app suggestion form. Fake data only."""

import os
import unittest
from datetime import date
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.main import app
from database.connection import get_connection
from services.email_service import MemoryEmailProvider, set_email_provider_for_tests
from services.insight_service import obter_insights_financeiros_service
from services.statement_import_service import importar_extrato_service
from tests.auth_support import csrf_headers, register_client
from tests.db_support import remove_test_database, reset_test_database

STATEMENT = """Data,Valor,Identificador,Descrição
01/07/2025,-20.00,ffff-1,Compra no débito - PADARIA FICTICIA
02/07/2025,-35.00,ffff-2,Compra no débito - FARMACIA FICTICIA
"""


def _category(client: TestClient, key: str) -> int:
    return next(item["id"] for item in client.get("/api/categories").json() if item.get("system_key") == key)


def _account(client: TestClient, name: str = "Conta Fictícia") -> int:
    response = client.post("/api/accounts", headers=csrf_headers(client), json={"nome": name, "tipo": "digital", "saldo_inicial": 0})
    return int(response.json()["id"])


def _spend(client: TestClient, account: int, category: int | None, value: float, day: str, text: str = "Gasto") -> int:
    response = client.post("/api/transactions", headers=csrf_headers(client), json={
        "valor": value, "tipo": "saida", "categoria_id": category, "conta_id": account, "data": day, "comentario": text,
    })
    assert response.status_code == 201, response.text
    return int(response.json()["id"])


def _value(sql: str, params: tuple) -> object:
    conn = get_connection()
    try:
        return conn.execute(sql, params).fetchone()[0]
    finally:
        conn.close()


class BulkCategoryTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)
        self.other = TestClient(app)
        register_client(self.client, "Pessoa Lote", "lote@example.com")
        register_client(self.other, "Outra Pessoa", "outra@example.com")
        self.user_id = int(self.client.get("/api/auth/me").json()["id"])
        self.account = _account(self.client)
        self.food = _category(self.client, "food")
        self.health = _category(self.client, "health")

    def tearDown(self):
        self.client.close()
        self.other.close()
        remove_test_database()

    def _bulk(self, client: TestClient, **payload):
        return client.post("/api/transactions/bulk-category", headers=csrf_headers(client), json=payload)

    def test_changes_manual_and_statement_rows_and_skips_installments(self):
        first = _spend(self.client, self.account, None, 10, "2025-07-01")
        second = _spend(self.client, self.account, self.food, 11, "2025-07-02")
        plan = self.client.post("/api/installment-plans", headers=csrf_headers(self.client), json={
            "descricao": "Parcelado fictício", "valor_total": 90, "quantidade_parcelas": 3,
            "data_inicial": "2025-07-03", "tipo": "saida", "categoria_id": self.food, "conta_id": self.account,
        })
        self.assertEqual(plan.status_code, 201, plan.text)
        parcel = int(_value("SELECT id FROM transacoes WHERE usuario_id = ? AND parcelamento_id IS NOT NULL ORDER BY id LIMIT 1", (self.user_id,)))
        importar_extrato_service(self.user_id, self.account, "extrato.csv", STATEMENT.encode("utf-8"), confirmar=True)
        bank_ids = [int(row[0]) for row in get_connection().execute(
            "SELECT tb.id FROM transacoes_bancarias tb JOIN contas_bancarias_externas ce ON ce.id = tb.conta_bancaria_externa_id "
            "JOIN conexoes_bancarias cb ON cb.id = ce.conexao_id WHERE cb.usuario_id = ?", (self.user_id,)).fetchall()]
        self.assertEqual(len(bank_ids), 2)

        response = self._bulk(self.client, transacoes=[first, second, parcel], transacoes_bancarias=bank_ids, categoria_id=self.health)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {"atualizadas": 4, "ignoradas": 1})
        for transaction_id in (first, second):
            self.assertEqual(_value("SELECT categoria_id FROM transacoes WHERE id = ?", (transaction_id,)), self.health)
        self.assertEqual(_value("SELECT categoria_id FROM transacoes WHERE id = ?", (parcel,)), self.food)
        for bank_id in bank_ids:
            self.assertEqual(_value("SELECT categoria_id_usuario FROM transacoes_bancarias WHERE id = ?", (bank_id,)), self.health)

    def test_never_touches_another_persons_rows_or_uses_their_category(self):
        mine = _spend(self.client, self.account, self.food, 10, "2025-07-01")
        response = self._bulk(self.other, transacoes=[mine], categoria_id=_category(self.other, "health"))
        self.assertEqual(response.json(), {"atualizadas": 0, "ignoradas": 1})
        self.assertEqual(_value("SELECT categoria_id FROM transacoes WHERE id = ?", (mine,)), self.food)

        foreign_category = _category(self.other, "health")
        refused = self._bulk(self.client, transacoes=[mine], categoria_id=foreign_category)
        self.assertEqual(refused.status_code, 400)
        self.assertEqual(_value("SELECT categoria_id FROM transacoes WHERE id = ?", (mine,)), self.food)

    def test_requires_csrf_a_selection_and_a_limit(self):
        mine = _spend(self.client, self.account, self.food, 10, "2025-07-01")
        no_csrf = self.client.post("/api/transactions/bulk-category", json={"transacoes": [mine], "categoria_id": self.health})
        self.assertEqual(no_csrf.status_code, 403)
        self.assertEqual(self._bulk(self.client, transacoes=[], categoria_id=self.health).status_code, 400)
        self.assertEqual(self._bulk(self.client, transacoes=[mine], categoria_id=None).status_code, 400)
        self.assertEqual(self._bulk(self.client, transacoes=list(range(1, 202)), categoria_id=self.health).status_code, 422)


class DashboardNoticeTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)
        register_client(self.client, "Pessoa Painel", "painel@example.com")
        self.user_id = int(self.client.get("/api/auth/me").json()["id"])
        self.account = _account(self.client)
        self.food = _category(self.client, "food")
        self.health = _category(self.client, "health")

    def tearDown(self):
        self.client.close()
        remove_test_database()

    def _insights(self, start="2025-07-01", end="2025-07-31", today=date(2025, 7, 20)):
        return obter_insights_financeiros_service(self.user_id, start, end, hoje=today)

    def test_category_average_and_notice_when_spending_passes_it(self):
        for month in ("04", "05", "06"):
            _spend(self.client, self.account, self.food, 100, f"2025-{month}-10", "Mercado")
        _spend(self.client, self.account, self.food, 190, "2025-07-05", "Mercado")
        _spend(self.client, self.account, self.health, 40, "2025-07-06", "Farmácia")

        result = self._insights()
        food = next(item for item in result["top_expense_categories"] if item["category_id"] == self.food)
        health = next(item for item in result["top_expense_categories"] if item["category_id"] == self.health)
        self.assertEqual(food["average_3m"], 100.0)
        self.assertIsNone(health["average_3m"])
        notice = next(item for item in result["attention"] if item["code"] == "category_above_average")
        self.assertIn("90%", notice["description"])
        self.assertIn(f"categoria={self.food}", notice["action_path"])

    def test_average_ignores_months_without_spending(self):
        _spend(self.client, self.account, self.food, 120, "2025-06-10")
        _spend(self.client, self.account, self.food, 130, "2025-07-05")
        food = next(item for item in self._insights()["top_expense_categories"] if item["category_id"] == self.food)
        self.assertEqual(food["average_3m"], 120.0)
        self.assertNotIn("category_above_average", [item["code"] for item in self._insights()["attention"]])

    def test_budget_near_limit_and_exceeded(self):
        headers = csrf_headers(self.client)
        self.assertEqual(self.client.post("/api/budgets", headers=headers, json={"category_id": self.food, "period": "2025-07", "limit": "100"}).status_code, 201)
        self.assertEqual(self.client.post("/api/budgets", headers=headers, json={"category_id": self.health, "period": "2025-07", "limit": "50"}).status_code, 201)
        _spend(self.client, self.account, self.food, 85, "2025-07-05")
        _spend(self.client, self.account, self.health, 70, "2025-07-06")

        codes = {item["code"]: item for item in self._insights()["attention"]}
        self.assertIn("budget_exceeded", codes)
        self.assertIn("budget_near_limit", codes)
        self.assertIn("R$", codes["budget_near_limit"]["description"])
        self.assertIn("15,00", codes["budget_near_limit"]["description"])

    def test_no_month_notices_for_a_past_or_custom_period(self):
        self.client.post("/api/budgets", headers=csrf_headers(self.client), json={"category_id": self.food, "period": "2025-07", "limit": "10"})
        _spend(self.client, self.account, self.food, 85, "2025-07-05")
        codes = [item["code"] for item in self._insights(start="2025-07-05", end="2025-07-15")["attention"]]
        self.assertNotIn("budget_exceeded", codes)


class FeedbackTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)
        register_client(self.client, "Pessoa Sugestão", "sugere@example.com")
        self.outbox = MemoryEmailProvider()
        set_email_provider_for_tests(self.outbox)

    def tearDown(self):
        set_email_provider_for_tests(None)
        self.client.close()
        remove_test_database()

    def _send(self, **payload):
        body = {"tipo": "sugestao", "mensagem": "Seria ótimo ter um gráfico por semana.", "pagina": "/dashboard", **payload}
        return self.client.post("/api/feedback", headers=csrf_headers(self.client), json=body)

    def test_without_support_email_it_is_unavailable(self):
        with patch.dict(os.environ, {"SUPPORT_EMAIL": ""}):
            self.assertEqual(self._send().status_code, 503)
        self.assertEqual(self.outbox.outbox, [])

    def test_sends_to_support_with_name_email_and_escaped_text(self):
        with patch.dict(os.environ, {"SUPPORT_EMAIL": "suporte@example.com"}):
            response = self._send(tipo="problema", mensagem="<b>Erro</b> ao importar o extrato ontem.")
        self.assertEqual(response.status_code, 204, response.text)
        message = self.outbox.outbox[-1]
        self.assertEqual(message.recipient, "suporte@example.com")
        self.assertIn("Problema", message.subject)
        self.assertIn("sugere@example.com", message.text)
        self.assertIn("/dashboard", message.text)
        self.assertIn("&lt;b&gt;Erro&lt;/b&gt;", message.html)
        self.assertNotIn("<b>Erro</b>", message.html)

    def test_requires_login_csrf_and_a_real_message_and_is_limited(self):
        with patch.dict(os.environ, {"SUPPORT_EMAIL": "suporte@example.com"}):
            self.assertEqual(self.client.post("/api/feedback", json={"tipo": "sugestao", "mensagem": "Mensagem sem token"}).status_code, 403)
            self.assertEqual(self._send(mensagem="curta").status_code, 422)
            self.assertEqual(self._send(mensagem="          espaços          ").status_code, 422)
            for attempt in range(5):
                self.assertEqual(self._send(mensagem=f"Sugestão número {attempt} para a Nivra").status_code, 204)
            limited = self._send(mensagem="Mais uma sugestão para a Nivra")
            self.assertEqual(limited.status_code, 429)
            self.assertIn("Retry-After", limited.headers)
            anonymous = TestClient(app)
            self.assertEqual(anonymous.post("/api/feedback", json={"tipo": "sugestao", "mensagem": "Sem login nenhum aqui"}).status_code, 401)
            anonymous.close()


if __name__ == "__main__":
    unittest.main()
