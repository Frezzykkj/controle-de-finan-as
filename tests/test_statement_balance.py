"""Balance that follows imported statements, with a linked caixinha (fake data only)."""

import unittest

from fastapi.testclient import TestClient

from backend.main import app
from services.statement_import_service import importar_extrato_service
from tests.auth_support import csrf_headers, register_client
from tests.db_support import remove_test_database, reset_test_database


STATEMENT = """Data,Valor,Identificador,Descrição
01/07/2025,1000.00,dddd-1,Transferência recebida pelo Pix - FULANO FICTICIO
02/07/2025,-200.00,dddd-2,Aplicação RDB
03/07/2025,150.00,dddd-3,Resgate RDB
05/07/2025,-80.10,dddd-4,Compra no débito - PADARIA FICTICIA
05/07/2025,-50.00,dddd-5,Transferência enviada pelo Pix - CICLANO FICTICIO
05/07/2025,50.00,dddd-5,Estorno - Transferência enviada pelo Pix - CICLANO FICTICIO
10/07/2025,-19.90,dddd-6,Compra no débito - MERCADO FICTICIO
"""


class StatementBalanceTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)
        register_client(self.client, "Pessoa Saldo", "pessoa.saldo@example.com")
        self.user_id = int(self.client.get("/api/auth/me").json()["id"])
        headers = csrf_headers(self.client)
        self.bank = int(self.client.post("/api/accounts", headers=headers, json={"nome": "Banco Ficticio", "tipo": "digital", "saldo_inicial": 0}).json()["id"])
        self.box = int(self.client.post("/api/accounts", headers=headers, json={"nome": "Caixinha Ficticia", "tipo": "poupanca", "saldo_inicial": 100}).json()["id"])
        category = next(item["id"] for item in self.client.get("/api/categories").json() if item.get("system_key") == "food")
        # Typed by hand and also in the statement: must not count twice.
        self.client.post("/api/transactions", headers=headers, json={"valor": 80.10, "tipo": "saida", "categoria_id": category, "conta_id": self.bank, "data": "2025-07-05"})
        importar_extrato_service(self.user_id, self.bank, "extrato.csv", STATEMENT.encode("utf-8"), confirmar=True)
        # Newer than the statement: still counts.
        self.client.post("/api/transactions", headers=headers, json={"valor": 25, "tipo": "entrada", "categoria_id": category, "conta_id": self.bank, "data": "2025-07-20"})
        self.client.post("/api/transfers", headers=headers, json={"conta_origem_id": self.bank, "conta_destino_id": self.box, "valor": 10, "data": "2025-07-21"})

    def tearDown(self):
        self.client.close()
        remove_test_database()

    def _balances(self):
        return {item["id"]: item for item in self.client.get("/api/accounts").json()}

    def _configure(self, account, **payload):
        return self.client.put(f"/api/accounts/{account}/statement-balance", headers=csrf_headers(self.client), json=payload)

    def test_classic_balance_ignores_the_statement(self):
        balances = self._balances()
        self.assertEqual(balances[self.bank]["saldo_atual"], -65.1, "0 - 80,10 + 25 - 10")
        self.assertEqual(balances[self.box]["saldo_atual"], 110.0)
        self.assertIsNone(balances[self.bank]["saldo_extrato"])

    def test_balance_follows_statement_and_caixinha_follows_rdb(self):
        self.assertEqual(self._configure(self.box, ativo=True, saldo_referencia=100, data_referencia="2025-06-30").status_code, 200)
        response = self._configure(self.bank, ativo=True, saldo_referencia=500, data_referencia="2025-06-30", conta_reserva_id=self.box)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["saldo_extrato"], {"saldo_referencia": 500.0, "data_referencia": "2025-06-30", "conta_reserva_id": self.box})
        balances = self._balances()
        # 500 + statement 850,00 (the hand-typed 80,10 is in it) + 25 - 10 newer than it.
        self.assertEqual(balances[self.bank]["saldo_atual"], 1365.0)
        # 100 + 200 applied - 150 redeemed + 10 transferred after the statement.
        self.assertEqual(balances[self.box]["saldo_atual"], 160.0)

        self.assertEqual(self._configure(self.bank, ativo=False).status_code, 200)
        self.assertEqual(self._balances()[self.bank]["saldo_atual"], -65.1, "desligar volta ao saldo de antes")

    def test_linking_a_caixinha_without_reference_starts_from_its_balance(self):
        self._configure(self.bank, ativo=True, saldo_referencia=500, data_referencia="2025-06-30", conta_reserva_id=self.box)
        box = self._balances()[self.box]
        self.assertEqual(box["saldo_atual"], 110.0, "começa do saldo que já mostrava")
        self.assertIsNotNone(box["saldo_extrato"])

    def test_import_warns_about_lines_on_the_day_of_the_real_balance(self):
        self.assertEqual(self._configure(self.bank, ativo=True, saldo_referencia=10, data_referencia="2025-07-25").status_code, 200)
        later = (
            "Data,Valor,Identificador,Descrição\n"
            "24/07/2025,-5.00,eeee-1,Compra no débito - PADARIA FICTICIA\n"
            "25/07/2025,-7.00,eeee-2,Compra no débito - MERCADO FICTICIO\n"
            "25/07/2025,-3.00,eeee-3,Compra no débito - FARMACIA FICTICIA\n"
        )
        response = self.client.post(
            f"/api/open-finance/import?conta_id={self.bank}&nome_arquivo=extrato.csv&confirmar=false",
            headers=csrf_headers(self.client), content=later.encode("utf-8"),
        )
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["saldo_real_mesmo_dia"], {"data_referencia": "2025-07-25", "lancamentos": 2})
        self.assertEqual(body["por_tipo"]["normal"], 3, "o resumo por tipo chega à tela")
        self.assertIsNone(importar_extrato_service(self.user_id, self.box, "extrato.csv", later.encode("utf-8"), confirmar=False)["saldo_real_mesmo_dia"])

    def test_validation_and_privacy(self):
        self.assertEqual(self._configure(self.bank, ativo=True).status_code, 400)
        self.assertEqual(self._configure(self.bank, ativo=True, saldo_referencia=1, data_referencia="2999-01-01").status_code, 400)
        self.assertEqual(self._configure(self.bank, ativo=True, saldo_referencia=1, data_referencia="2025-06-30", conta_reserva_id=self.bank).status_code, 400)
        other = TestClient(app)
        try:
            register_client(other, "Outra Pessoa", "outra.saldo@example.com")
            denied = other.put(f"/api/accounts/{self.bank}/statement-balance", headers=csrf_headers(other), json={"ativo": True, "saldo_referencia": 1, "data_referencia": "2025-06-30"})
            self.assertEqual(denied.status_code, 404)
            mine = int(other.post("/api/accounts", headers=csrf_headers(other), json={"nome": "Minha", "tipo": "digital", "saldo_inicial": 0}).json()["id"])
            stolen_box = other.put(f"/api/accounts/{mine}/statement-balance", headers=csrf_headers(other), json={"ativo": True, "saldo_referencia": 1, "data_referencia": "2025-06-30", "conta_reserva_id": self.box})
            self.assertEqual(stolen_box.status_code, 400)
        finally:
            other.close()
        self.assertIsNone(self._balances()[self.bank]["saldo_extrato"])


if __name__ == "__main__":
    unittest.main()
