"""The user's civil date decides balances, futures and due dates.

Frozen at 2026-11-21 01:00 UTC, which is 2026-11-20 22:00 in Brasília: the
exact evening window where UTC is already "tomorrow" for Brazilian users.
"""

import unittest
from datetime import date, datetime, timezone
from decimal import Decimal
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.main import app
from database.connection import get_connection
from repositories.usuario_repo import atualizar_fuso_horario
from services.civil_date import today_in, user_today, valid_timezone
from services.conta_service import criar_conta_service, listar_contas_formatadas
from services.transacao_service import criar_transacao_service
from services.transferencia_service import criar_transferencia_service
from tests.auth_support import issue_csrf
from tests.db_support import remove_test_database, reset_test_database

EVENING_BRT = datetime(2026, 11, 21, 1, 0, tzinfo=timezone.utc)
LOCAL_TODAY = "2026-11-20"
UTC_TOMORROW = "2026-11-21"


class CivilDateRulesTests(unittest.TestCase):
    def test_brazilian_zones_keep_the_local_day_in_the_evening(self):
        for zone in ("America/Noronha", "America/Sao_Paulo", "America/Manaus", "America/Rio_Branco"):
            with self.subTest(zone=zone):
                self.assertEqual(today_in(zone, now=EVENING_BRT), date(2026, 11, 20))
        self.assertEqual(today_in("Asia/Tokyo", now=EVENING_BRT), date(2026, 11, 21))

    def test_invalid_zone_falls_back_to_default_never_utc(self):
        self.assertIsNone(valid_timezone("Mars/Base"))
        self.assertIsNone(valid_timezone("../../etc/passwd"))
        self.assertIsNone(valid_timezone(""))
        self.assertEqual(valid_timezone("America/Manaus"), "America/Manaus")
        self.assertEqual(today_in("Mars/Base", now=EVENING_BRT), date(2026, 11, 20))

    def test_unreadable_profile_falls_back_to_default_zone_not_utc(self):
        from sqlalchemy.exc import OperationalError

        with patch(
            "repositories.usuario_repo.buscar_fuso_horario",
            side_effect=OperationalError("SELECT", {}, Exception("no such table")),
        ), self.assertLogs("nivra.civil_date", level="WARNING"):
            self.assertEqual(user_today(1, now=EVENING_BRT), date(2026, 11, 20))

    def test_naive_now_is_rejected(self):
        with self.assertRaises(ValueError):
            today_in("America/Sao_Paulo", now=datetime(2026, 11, 21, 1, 0))


class UserCivilDateBalanceTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        conn = get_connection()
        conn.execute(
            "INSERT INTO usuarios (id, usuario, email, senha) VALUES (1, 'Fuso', 'fuso@example.com', 'x')"
        )
        conn.commit()
        conn.close()
        self.clock = patch("services.civil_date.utc_now", return_value=EVENING_BRT)
        self.clock.start()

    def tearDown(self):
        self.clock.stop()
        remove_test_database()

    def _balances(self) -> dict[str, float]:
        return {item["nome"]: item["saldo_atual"] for item in listar_contas_formatadas(1)}

    def test_item_dated_utc_tomorrow_is_still_future_for_a_brazilian_user(self):
        self.assertEqual(user_today(1), date(2026, 11, 20))
        conta = criar_conta_service("Principal", "digital", Decimal("1000.00"), 1)
        reserva = criar_conta_service("Reserva", "digital", Decimal("0.00"), 1)
        criar_transacao_service(Decimal("100.00"), "saida", None, "Hoje", LOCAL_TODAY, 1, conta["id"])
        criar_transacao_service(Decimal("900.00"), "saida", None, "Amanhã", UTC_TOMORROW, 1, conta["id"])
        criar_transferencia_service(conta["id"], reserva["id"], Decimal("50.00"), "Amanhã", UTC_TOMORROW, 1)

        self.assertEqual(self._balances(), {"Principal": 900.0, "Reserva": 0.0})

    def test_user_timezone_moves_the_boundary(self):
        conta = criar_conta_service("Principal", "digital", Decimal("1000.00"), 1)
        criar_transacao_service(Decimal("900.00"), "saida", None, "Amanhã", UTC_TOMORROW, 1, conta["id"])
        self.assertEqual(self._balances()["Principal"], 1000.0)

        atualizar_fuso_horario(1, "Asia/Tokyo")

        self.assertEqual(user_today(1), date(2026, 11, 21))
        self.assertEqual(self._balances()["Principal"], 100.0)

    def test_installment_status_matches_the_balance_rule(self):
        from services.parcelamento_service import criar_parcelamento_service

        conta = criar_conta_service("Principal", "digital", Decimal("1000.00"), 1)
        plano = criar_parcelamento_service(
            1, "Notebook", Decimal("300.00"), 3, date(2026, 10, 21), "saida", None, conta["id"]
        )
        status = [parcela["status_temporal"] for parcela in plano["parcelas"]]
        # Oct 21 reached; Nov 21 is UTC-today but still the future in Brasília.
        self.assertEqual(status, ["data_atingida", "futura", "futura"])
        self.assertEqual(plano["parcelas_com_data_atingida"], 1)
        self.assertEqual(self._balances()["Principal"], 900.0)

    def test_invoice_payment_dated_utc_tomorrow_is_rejected_as_future(self):
        from services.cartao_service import criar_cartao_service, pagar_fatura_service

        conta = criar_conta_service("Principal", "digital", Decimal("1000.00"), 1)
        cartao = criar_cartao_service(1, "Cartão", Decimal("500.00"), 10, 20)
        fatura_id = cartao["fatura_atual"]["id"]
        with self.assertRaisesRegex(ValueError, "futura"):
            pagar_fatura_service(fatura_id, conta["id"], 1, UTC_TOMORROW)


class TimezoneApiTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        remove_test_database()

    def _register(self, email: str, zone: str | None):
        payload = {"usuario": email.split("@")[0], "email": email, "senha": "senha-segura-123"}
        if zone is not None:
            payload["fuso_horario"] = zone
        token = issue_csrf(self.client)
        return self.client.post("/api/auth/register", headers={"X-CSRF-Token": token}, json=payload)

    def test_registration_stores_browser_zone_and_defaults_invalid_or_missing(self):
        created = self._register("manaus@example.com", "America/Manaus")
        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(created.json()["fuso_horario"], "America/Manaus")
        self.assertEqual(self.client.get("/api/auth/me").json()["fuso_horario"], "America/Manaus")

        self.client.cookies.clear()
        invalid = self._register("invalido@example.com", "Mars/Base")
        self.assertEqual(invalid.json()["fuso_horario"], "America/Sao_Paulo")

        self.client.cookies.clear()
        legacy_client = self._register("legado@example.com", None)
        self.assertEqual(legacy_client.status_code, 201, legacy_client.text)
        self.assertEqual(legacy_client.json()["fuso_horario"], "America/Sao_Paulo")

    def test_timezone_update_requires_csrf_and_a_real_zone(self):
        self._register("muda@example.com", None)
        token = self.client.cookies.get("nivra_csrf")

        without_csrf = self.client.put("/api/auth/timezone", json={"fuso_horario": "America/Manaus"})
        invalid = self.client.put(
            "/api/auth/timezone", headers={"X-CSRF-Token": token}, json={"fuso_horario": "Nowhere/City"}
        )
        valid = self.client.put(
            "/api/auth/timezone", headers={"X-CSRF-Token": token}, json={"fuso_horario": "America/Manaus"}
        )

        self.assertEqual(without_csrf.status_code, 403, without_csrf.text)
        self.assertEqual(invalid.status_code, 400, invalid.text)
        self.assertEqual(valid.status_code, 200, valid.text)
        self.assertEqual(self.client.get("/api/auth/me").json()["fuso_horario"], "America/Manaus")


if __name__ == "__main__":
    unittest.main()
