"""Automatic categorization of statement lines (fake data only)."""

import unittest

from fastapi.testclient import TestClient

from backend.main import app
from services.statement_import_service import importar_extrato_service
from tests.auth_support import csrf_headers, register_client
from tests.db_support import remove_test_database, reset_test_database
from utils.categorizacao_extrato import categoria_sugerida, chave_estabelecimento


FIRST = """Data,Valor,Identificador,Descrição
01/07/2026,-20.00,bbbb-0001,Compra no débito - LOJINHA FICTICIA LTDA
02/07/2026,-35.50,bbbb-0002,Compra no débito - LOJINHA FICTICIA LTDA
03/07/2026,-12.00,bbbb-0003,Compra no débito - SUPERMERCADO FICTICIO
04/07/2026,-40.90,bbbb-0004,Compra no débito via NuPay - EBW*Spotify
05/07/2026,100.00,bbbb-0005,Transferência recebida pelo Pix - FULANA FICTICIA - •••.000.000-•• - BANCO X
06/07/2026,-30.00,bbbb-0006,Transferência enviada pelo Pix - FULANA FICTICIA - •••.000.000-•• - BANCO X
07/07/2026,5.50,bbbb-0002,Estorno - Compra no débito - LOJINHA FICTICIA LTDA
08/07/2026,-200.00,bbbb-0007,Aplicação RDB
"""

NEXT_MONTH = """Data,Valor,Identificador,Descrição
01/08/2026,-18.00,cccc-0001,Compra no débito - LOJINHA FICTICIA LTDA
"""


class MerchantKeyTests(unittest.TestCase):
    def test_key_drops_kind_documents_and_digits(self):
        self.assertEqual(chave_estabelecimento("Compra no débito - KEETABR*59.279.842 ROS"), "KEETABR ROS")
        self.assertEqual(
            chave_estabelecimento("Transferência enviada pelo Pix - 12.345.678 FULANA FICTICIA - 12.345.678/0001-00 - BANCO X"),
            "FULANA FICTICIA",
        )
        self.assertEqual(chave_estabelecimento("Estorno - Compra no débito - Loja Ficticia"), "LOJA FICTICIA")
        self.assertEqual(chave_estabelecimento("Aplicação RDB"), "APLICACAO RDB")
        self.assertIsNone(chave_estabelecimento("  1234 "))

    def test_guess_only_for_clear_spending_words(self):
        self.assertEqual(categoria_sugerida("SUPERMECADO SERBOM", "saida"), "groceries")
        self.assertEqual(categoria_sugerida("SEVERINO BAR", "saida"), "food")
        self.assertEqual(categoria_sugerida("EBW SPOTIFY", "saida"), "subscriptions")
        self.assertEqual(categoria_sugerida("AMAZON PRIME", "saida"), "subscriptions")
        self.assertEqual(categoria_sugerida("AMAZON MARKETPLACE", "saida"), "shopping")
        self.assertIsNone(categoria_sugerida("BARBEARIA FICTICIA", "saida"), "BAR é palavra inteira")
        self.assertIsNone(categoria_sugerida("SUPERMERCADO FICTICIO", "entrada"), "renda não é adivinhada")
        self.assertIsNone(categoria_sugerida("FULANA FICTICIA", "saida"))


class CategoryRuleApiTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)
        register_client(self.client, "Pessoa Regra", "pessoa.regra@example.com")
        self.user_id = int(self.client.get("/api/auth/me").json()["id"])
        account = self.client.post("/api/accounts", headers=csrf_headers(self.client), json={"nome": "Banco Ficticio", "tipo": "digital", "saldo_inicial": 0})
        self.account = int(account.json()["id"])
        importar_extrato_service(self.user_id, self.account, "extrato.csv", FIRST.encode("utf-8"), confirmar=True)
        self.categories = {item.get("system_key"): item["id"] for item in self.client.get("/api/categories").json()}

    def tearDown(self):
        self.client.close()
        remove_test_database()

    def _items(self, start="2026-07-01", end="2026-08-31"):
        page = self.client.get("/api/transactions/page", params={"start_date": start, "end_date": end, "limit": 100}).json()
        return [item["transaction"] for item in page["items"] if item["kind"] == "transaction"]

    def _by_text(self, text):
        return [item for item in self._items() if text in item["comentario"]]

    def test_guesses_show_without_any_rule(self):
        self.assertEqual(self._by_text("SUPERMERCADO")[0]["categoria"], "Mercado")
        self.assertEqual(self._by_text("Spotify")[0]["categoria"], "Serviços e Assinaturas")
        self.assertEqual(self._by_text("Aplicação RDB")[0]["categoria"], "Transferências", "RDB continua transferência")
        self.assertEqual(self._by_text("LOJINHA")[0]["categoria"], "Outros")
        self.assertEqual(self._by_text("recebida pelo Pix - FULANA")[0]["categoria"], "Renda", "entrada já conta como renda")

    def test_rule_covers_past_lines_refunds_and_next_import_then_can_be_removed(self):
        target = self._by_text("LOJINHA")[0]
        similar = self.client.get(f"/api/open-finance/bank-transactions/{target['id']}/similar").json()
        self.assertEqual((similar["chave"], similar["tipo"], similar["quantidade"]), ("LOJINHA FICTICIA LTDA", "saida", 3))

        response = self.client.patch(
            f"/api/open-finance/bank-transactions/{target['id']}/category",
            headers=csrf_headers(self.client),
            json={"categoria_id": self.categories["shopping"], "aplicar_semelhantes": True},
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["semelhantes_atualizados"], 3)

        lojinha = self._by_text("LOJINHA")
        self.assertEqual(len(lojinha), 3)
        self.assertTrue(all(item["categoria"] == "Compras" and item["categoria_regra"] for item in lojinha))
        refund = next(item for item in lojinha if item["estorno"])
        self.assertEqual(refund["valor"], -5.5, "estorno abate o gasto da mesma categoria")

        importar_extrato_service(self.user_id, self.account, "agosto.csv", NEXT_MONTH.encode("utf-8"), confirmar=True)
        august = [item for item in self._items("2026-08-01", "2026-08-31") if "LOJINHA" in item["comentario"]]
        self.assertEqual(august[0]["categoria"], "Compras", "próximos extratos seguem a regra")

        rules = self.client.get("/api/categorization-rules").json()
        self.assertEqual([(rule["chave"], rule["tipo"], rule["categoria"]) for rule in rules], [("LOJINHA FICTICIA LTDA", "saida", "Compras")])
        deleted = self.client.delete(f"/api/categorization-rules/{rules[0]['id']}", headers=csrf_headers(self.client))
        self.assertEqual(deleted.status_code, 204)
        self.assertTrue(all(item["categoria"] == "Outros" for item in self._by_text("LOJINHA")))

    def test_rule_keeps_income_and_spending_apart_and_transfers_leave_totals(self):
        sent = self._by_text("enviada pelo Pix - FULANA")[0]
        self.client.patch(
            f"/api/open-finance/bank-transactions/{sent['id']}/category",
            headers=csrf_headers(self.client),
            json={"categoria_id": self.categories["transfers"], "aplicar_semelhantes": True},
        )
        received = self._by_text("recebida pelo Pix - FULANA")[0]
        self.assertNotEqual(received["categoria"], "Transferências", "regra de saída não muda a entrada")
        self.assertFalse(received["neutra"])
        self.assertTrue(self._by_text("enviada pelo Pix - FULANA")[0]["neutra"], "transferência sai dos totais")

    def test_one_off_choice_still_works_and_rules_are_private(self):
        target = self._by_text("LOJINHA")[0]
        self.client.patch(
            f"/api/open-finance/bank-transactions/{target['id']}/category",
            headers=csrf_headers(self.client),
            json={"categoria_id": self.categories["food"]},
        )
        lojinha = self._by_text("LOJINHA")
        self.assertEqual(sum(item["categoria"] == "Alimentação" for item in lojinha), 1, "só este lançamento")
        self.assertEqual(self.client.get("/api/categorization-rules").json(), [])

        self.client.patch(
            f"/api/open-finance/bank-transactions/{target['id']}/category",
            headers=csrf_headers(self.client),
            json={"categoria_id": self.categories["shopping"], "aplicar_semelhantes": True},
        )
        rule_id = self.client.get("/api/categorization-rules").json()[0]["id"]

        other = TestClient(app)
        try:
            register_client(other, "Outra Pessoa", "outra.regra@example.com")
            self.assertEqual(other.get("/api/categorization-rules").json(), [])
            self.assertEqual(other.delete(f"/api/categorization-rules/{rule_id}", headers=csrf_headers(other)).status_code, 404)
            self.assertEqual(other.get(f"/api/open-finance/bank-transactions/{target['id']}/similar").json()["quantidade"], 0)
            stolen = other.patch(
                f"/api/open-finance/bank-transactions/{target['id']}/category",
                headers=csrf_headers(other),
                json={"categoria_id": None, "aplicar_semelhantes": True},
            )
            self.assertEqual(stolen.status_code, 404)
        finally:
            other.close()
        self.assertEqual(len(self.client.get("/api/categorization-rules").json()), 1)


if __name__ == "__main__":
    unittest.main()
