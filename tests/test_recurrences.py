import os
import unittest
from datetime import date, timedelta
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.main import app
from database.connection import get_connection
from services.civil_date import user_today
from services.recorrencia_service import (
    horizonte_geracao,
    materializar_recorrencias_usuario,
    ocorrencias_entre,
)
from tests.auth_support import csrf_headers, register_client
from tests.db_support import remove_test_database, reset_test_database


class RecurrenceScheduleTests(unittest.TestCase):
    def test_day_31_is_clamped_to_the_end_of_short_months(self):
        self.assertEqual(
            ocorrencias_entre(31, date(2024, 1, 15), date(2024, 4, 30)),
            [date(2024, 1, 31), date(2024, 2, 29), date(2024, 3, 31), date(2024, 4, 30)],
        )
        self.assertEqual(ocorrencias_entre(10, date(2024, 1, 11), date(2024, 1, 31)), [])
        self.assertEqual(horizonte_geracao(date(2024, 12, 5)), date(2025, 1, 31))
        self.assertEqual(horizonte_geracao(date(2024, 1, 31)), date(2024, 2, 29))


class RecurrenceApiTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.a = TestClient(app)
        self.b = TestClient(app)
        self.user_a = register_client(self.a, "Rec A", "rec-a@example.com")
        register_client(self.b, "Rec B", "rec-b@example.com")
        self.account = self._account(self.a, "Conta A")
        self.account_b = self._account(self.b, "Conta B")
        self.today = user_today(self._user_id(self.a))

    def tearDown(self):
        self.a.close()
        self.b.close()
        remove_test_database()

    @staticmethod
    def _account(client, name):
        response = client.post("/api/accounts", headers=csrf_headers(client), json={"nome": name, "tipo": "digital", "saldo_inicial": 1000})
        assert response.status_code == 201, response.text
        return int(response.json()["id"])

    @staticmethod
    def _user_id(client):
        return int(client.get("/api/auth/me").json()["id"])

    def _create(self, client=None, **overrides):
        client = client or self.a
        payload = {
            "tipo": "saida", "valor": "1500.00", "categoria_id": None, "conta_id": self.account,
            "descricao": "Aluguel", "dia_do_mes": 5,
            "data_inicio": (self.today - timedelta(days=70)).isoformat(),
        }
        payload.update(overrides)
        return client.post("/api/recurrences", headers=csrf_headers(client), json=payload)

    def _occurrences(self, recurrence_id):
        conn = get_connection()
        try:
            rows = conn.execute(
                "SELECT id, data, valor, recorrencia_ajustada FROM transacoes WHERE recorrencia_id = ? ORDER BY data",
                (recurrence_id,),
            ).fetchall()
            return [(int(r[0]), str(r[1]), float(r[2]), bool(r[3])) for r in rows]
        finally:
            conn.close()

    def _balance(self):
        accounts = self.a.get("/api/accounts").json()
        return next(item["saldo_atual"] for item in accounts if item["id"] == self.account)

    def test_creation_generates_up_to_next_month_and_only_past_rows_hit_the_balance(self):
        response = self._create()
        self.assertEqual(response.status_code, 201, response.text)
        body = response.json()
        rows = self._occurrences(body["id"])
        expected = ocorrencias_entre(5, self.today - timedelta(days=70), horizonte_geracao(self.today))
        self.assertEqual([row[1] for row in rows], [d.isoformat() for d in expected])
        past = [d for d in expected if d <= self.today]
        self.assertEqual(self._balance(), 1000 - 1500 * len(past))
        self.assertEqual(body["ocorrencias_registradas"], len(past))
        self.assertTrue(body["ativa"])

        history = self.a.get("/api/transactions/page", params={"limit": 100}).json()
        self.assertTrue(all(item["transaction"]["recorrencia_id"] == body["id"] for item in history["items"]))

        again = self.a.post("/api/recurrences/materialize", headers=csrf_headers(self.a))
        self.assertEqual(again.json(), {"criadas": 0})
        self.assertEqual(len(self._occurrences(body["id"])), len(expected))

    def test_deleted_occurrence_is_not_recreated_and_hand_edits_survive_rule_changes(self):
        recurrence = self._create().json()
        rows = self._occurrences(recurrence["id"])
        future = [row for row in rows if row[1] > self.today.isoformat()]
        self.assertTrue(future, "há ao menos uma ocorrência futura")
        removed = self.a.delete(f"/api/transactions/{rows[0][0]}", headers=csrf_headers(self.a))
        self.assertEqual(removed.status_code, 204, removed.text)
        edited = self.a.put(
            f"/api/transactions/{future[-1][0]}",
            headers=csrf_headers(self.a),
            json={"valor": 1490, "tipo": "saida", "categoria_id": None, "comentario": "Aluguel com desconto", "data": future[-1][1], "conta_id": self.account},
        )
        self.assertEqual(edited.status_code, 200, edited.text)

        self.a.post("/api/recurrences/materialize", headers=csrf_headers(self.a))
        self.assertNotIn(rows[0][1], [row[1] for row in self._occurrences(recurrence["id"])])

        update = self.a.put(
            f"/api/recurrences/{recurrence['id']}",
            headers=csrf_headers(self.a),
            json={"tipo": "saida", "valor": "1600.00", "categoria_id": None, "conta_id": self.account, "descricao": "Aluguel novo", "dia_do_mes": 5},
        )
        self.assertEqual(update.status_code, 200, update.text)
        after = {row[1]: row for row in self._occurrences(recurrence["id"])}
        self.assertEqual(after[future[-1][1]][2], 1490.0, "ocorrência ajustada à mão é mantida")
        self.assertTrue(after[future[-1][1]][3])
        for day, row in after.items():
            if day <= self.today.isoformat():
                self.assertEqual(row[2], 1500.0, "passado não muda")
            elif day != future[-1][1]:
                self.assertEqual(row[2], 1600.0, "futuro segue a regra nova")

    def test_pause_removes_future_and_delete_keeps_the_past_as_plain_transactions(self):
        recurrence = self._create().json()
        paused = self.a.patch(f"/api/recurrences/{recurrence['id']}/status", headers=csrf_headers(self.a), json={"ativa": False})
        self.assertEqual(paused.status_code, 200, paused.text)
        self.assertFalse(paused.json()["ativa"])
        self.assertIsNone(paused.json()["proxima_data"])
        self.assertTrue(all(row[1] <= self.today.isoformat() for row in self._occurrences(recurrence["id"])))

        resumed = self.a.patch(f"/api/recurrences/{recurrence['id']}/status", headers=csrf_headers(self.a), json={"ativa": True})
        self.assertTrue(resumed.json()["ativa"])
        self.assertIsNotNone(resumed.json()["proxima_data"])

        past_count = len([row for row in self._occurrences(recurrence["id"]) if row[1] <= self.today.isoformat()])
        deleted = self.a.delete(f"/api/recurrences/{recurrence['id']}", headers=csrf_headers(self.a))
        self.assertEqual(deleted.status_code, 204, deleted.text)
        self.assertEqual(self.a.get(f"/api/recurrences/{recurrence['id']}").status_code, 404)
        history = self.a.get("/api/transactions/page", params={"limit": 100}).json()
        self.assertEqual(history["total"], past_count)
        self.assertTrue(all(item["transaction"]["recorrencia_id"] is None for item in history["items"]))

    def test_validation_and_tenant_isolation(self):
        self.assertEqual(self._create(valor="0").status_code, 422)
        self.assertEqual(self._create(dia_do_mes=32).status_code, 422)
        self.assertEqual(self._create(data_fim=(self.today - timedelta(days=200)).isoformat()).status_code, 400)
        foreign_account = self._create(conta_id=self.account_b)
        self.assertEqual(foreign_account.status_code, 400, foreign_account.text)

        recurrence = self._create().json()
        self.assertEqual(self.b.get(f"/api/recurrences/{recurrence['id']}").status_code, 404)
        self.assertEqual(self.b.delete(f"/api/recurrences/{recurrence['id']}", headers=csrf_headers(self.b)).status_code, 404)
        self.assertEqual(
            self.b.patch(f"/api/recurrences/{recurrence['id']}/status", headers=csrf_headers(self.b), json={"ativa": False}).status_code,
            404,
        )
        self.assertEqual(self.b.get("/api/recurrences").json(), [])
        self.assertEqual(materializar_recorrencias_usuario(self._user_id(self.b)), 0)
        self.assertEqual(self.a.post("/api/recurrences", json={}).status_code, 403, "CSRF obrigatório")

    def test_scheduler_job_is_authenticated_and_gated(self):
        self._create()
        with TestClient(app) as client:
            with patch.dict(os.environ, {"CRON_SECRET": "x" * 40, "RECURRENCE_JOBS_ENABLED": "false"}):
                self.assertEqual(client.get("/api/internal/jobs/recurrences").status_code, 401)
                self.assertEqual(client.get("/api/internal/jobs/recurrences", headers={"Authorization": "Bearer " + "x" * 40}).status_code, 503)
            with patch.dict(os.environ, {"CRON_SECRET": "x" * 40, "RECURRENCE_JOBS_ENABLED": "true"}):
                response = client.get("/api/internal/jobs/recurrences", headers={"Authorization": "Bearer " + "x" * 40})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["status"], "success")
        self.assertEqual(response.json()["generated"], 0, "já estava materializado")


if __name__ == "__main__":
    unittest.main()
