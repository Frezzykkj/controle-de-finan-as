import csv
import io
import unittest
from decimal import Decimal

from fastapi.testclient import TestClient

from backend.main import app
from services.movement_history_service import parse_amount_query
from tests.auth_support import csrf_headers, register_client
from tests.db_support import remove_test_database, reset_test_database


class AmountQueryParsingTests(unittest.TestCase):
    def test_reads_brazilian_and_plain_amounts(self):
        self.assertEqual(parse_amount_query("50"), Decimal("50.00"))
        self.assertEqual(parse_amount_query("50,9"), Decimal("50.90"))
        self.assertEqual(parse_amount_query("R$ 1.234,56"), Decimal("1234.56"))
        self.assertEqual(parse_amount_query("1234.56"), Decimal("1234.56"))
        self.assertIsNone(parse_amount_query("mercado"))
        self.assertIsNone(parse_amount_query("12/03"))
        self.assertIsNone(parse_amount_query(""))


class MovementSearchAndExportTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.a = TestClient(app)
        self.b = TestClient(app)
        register_client(self.a, "Export A", "export-a@example.com")
        register_client(self.b, "Export B", "export-b@example.com")
        self.account = self._create_account(self.a, "Conta Principal")
        self.savings = self._create_account(self.a, "Reserva")
        self.category = self._category(self.a)
        self._transaction(self.a, self.account, self.category, "Mercado do bairro", "54.90", "saida", "2026-10-03")
        self._transaction(self.a, self.account, self.category, "=HYPERLINK(\"x\")", "12.00", "saida", "2026-10-04")
        self._transaction(self.a, self.account, self.category, "Salário", "3200.00", "entrada", "2026-10-05")
        response = self.a.post(
            "/api/transfers",
            headers=csrf_headers(self.a),
            json={"conta_origem_id": self.account, "conta_destino_id": self.savings, "valor": 300, "descricao": "Guardar", "data": "2026-10-06"},
        )
        self.assertEqual(response.status_code, 201, response.text)
        other_account = self._create_account(self.b, "Conta B")
        self._transaction(self.b, other_account, self._category(self.b), "Segredo B", "54.90", "saida", "2026-10-03")

    def tearDown(self):
        self.a.close()
        self.b.close()
        remove_test_database()

    @staticmethod
    def _create_account(client: TestClient, name: str) -> int:
        response = client.post("/api/accounts", headers=csrf_headers(client), json={"nome": name, "tipo": "digital", "saldo_inicial": 1000})
        if response.status_code != 201:
            raise AssertionError(response.text)
        return int(response.json()["id"])

    def _category(self, client: TestClient) -> int:
        response = client.get("/api/categories")
        self.assertEqual(response.status_code, 200, response.text)
        return int(next(item["id"] for item in response.json() if item.get("system_key") == "food"))

    def _transaction(self, client, account_id, category_id, description, value, kind, day):
        response = client.post(
            "/api/transactions",
            headers=csrf_headers(client),
            json={"valor": value, "tipo": kind, "categoria_id": category_id, "comentario": description, "data": day, "conta_id": account_id},
        )
        self.assertEqual(response.status_code, 201, response.text)

    def test_search_matches_amounts_and_value_range(self):
        by_amount = self.a.get("/api/transactions/page", params={"q": "54,90"})
        self.assertEqual(by_amount.status_code, 200, by_amount.text)
        self.assertEqual([item["transaction"]["comentario"] for item in by_amount.json()["items"]], ["Mercado do bairro"])

        by_text = self.a.get("/api/transactions/page", params={"q": "mercado"})
        self.assertEqual(by_text.json()["total"], 1)

        ranged = self.a.get("/api/transactions/page", params={"min_amount": "50", "max_amount": "400"})
        self.assertEqual(ranged.status_code, 200, ranged.text)
        self.assertEqual(ranged.json()["total"], 2)  # 54,90 and the 300 transfer

        inverted = self.a.get("/api/transactions/page", params={"min_amount": "100", "max_amount": "10"})
        self.assertEqual(inverted.status_code, 400, inverted.text)

    def test_export_matches_filters_and_is_spreadsheet_friendly(self):
        response = self.a.get("/api/transactions/export", params={"start_date": "2026-10-01", "end_date": "2026-10-31"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.headers["content-type"].startswith("text/csv"))
        self.assertIn("attachment", response.headers["content-disposition"])
        text = response.content.decode("utf-8")
        self.assertTrue(text.startswith("﻿"), "BOM para o Excel reconhecer UTF-8")
        rows = list(csv.reader(io.StringIO(text.lstrip("﻿")), delimiter=";"))
        self.assertEqual(rows[0], ["Data", "Tipo", "Descrição", "Categoria", "Conta", "Conta destino", "Valor", "Origem"])
        body = rows[1:]
        self.assertEqual(len(body), 4)
        self.assertEqual(body[0][:2], ["2026-10-06", "Transferência"])
        self.assertEqual(body[0][5], "Reserva")
        self.assertIn(["2026-10-03", "Despesa", "Mercado do bairro"], [row[:3] for row in body])
        mercado = next(row for row in body if row[2] == "Mercado do bairro")
        self.assertEqual(mercado[6], "-54,90")
        salario = next(row for row in body if row[2] == "Salário")
        self.assertEqual(salario[6], "3200,00")
        injected = next(row for row in body if "HYPERLINK" in row[2])
        self.assertTrue(injected[2].startswith("'="), "fórmulas são neutralizadas")
        self.assertNotIn("Segredo B", text)

        page = self.a.get("/api/transactions/page", params={"start_date": "2026-10-01", "end_date": "2026-10-31", "limit": 100})
        self.assertEqual(page.json()["total"], len(body), "exportação e página usam os mesmos filtros")

        filtered = self.a.get("/api/transactions/export", params={"movement_type": "entrada"})
        filtered_rows = list(csv.reader(io.StringIO(filtered.content.decode("utf-8").lstrip("﻿")), delimiter=";"))
        self.assertEqual([row[2] for row in filtered_rows[1:]], ["Salário"])

    def test_export_requires_authentication(self):
        with TestClient(app) as anonymous:
            response = anonymous.get("/api/transactions/export")
        self.assertEqual(response.status_code, 401, response.text)


if __name__ == "__main__":
    unittest.main()
