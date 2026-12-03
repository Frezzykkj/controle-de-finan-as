"""Sign-up with an existing e-mail: compatible 409, slowed probing, owner told."""

import unittest

from fastapi.testclient import TestClient

from backend.main import app
from backend.routers.auth import REGISTER_CONFLICT_LIMIT
from services.email_service import MemoryEmailProvider, set_email_provider_for_tests
from tests.auth_support import issue_csrf
from tests.db_support import remove_test_database, reset_test_database


class SignupEnumerationTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.mail = MemoryEmailProvider()
        set_email_provider_for_tests(self.mail)
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        set_email_provider_for_tests(None)
        remove_test_database()

    def _register(self, name: str, email: str):
        self.client.cookies.clear()
        token = issue_csrf(self.client)
        return self.client.post(
            "/api/auth/register",
            headers={"X-CSRF-Token": token},
            json={"usuario": name, "email": email, "senha": "senha-segura-123"},
        )

    def _notices(self, recipient: str) -> list:
        return [
            message for message in self.mail.outbox
            if message.recipient == recipient and "Tentativa de cadastro" in message.subject
        ]

    def test_duplicate_email_keeps_409_and_warns_owner_once_a_day(self):
        first = self._register("Dono", "dono@example.com")
        self.assertEqual(first.status_code, 201, first.text)

        duplicate = self._register("Outra Pessoa", "Dono@Example.com")
        again = self._register("Mais Uma", "dono@example.com")

        self.assertEqual(duplicate.status_code, 409, duplicate.text)
        self.assertEqual(again.status_code, 409, again.text)
        self.assertEqual(duplicate.json()["detail"], "Usuário ou e-mail já cadastrado.")
        notices = self._notices("dono@example.com")
        self.assertEqual(len(notices), 1)
        self.assertNotIn("token=", notices[0].text)
        self.assertIn("/forgot-password", notices[0].text)

    def test_unknown_conflict_sends_nothing(self):
        self._register("Nome Unico", "a@example.com")
        clash = self._register("Nome Unico", "b@example.com")
        self.assertEqual(clash.status_code, 409, clash.text)
        self.assertEqual(self._notices("b@example.com"), [])

    def test_repeated_conflicts_from_one_ip_are_throttled(self):
        self._register("Base", "base@example.com")
        statuses = [
            self._register(f"Sonda {index}", "base@example.com").status_code
            for index in range(REGISTER_CONFLICT_LIMIT + 1)
        ]
        self.assertEqual(statuses[:REGISTER_CONFLICT_LIMIT], [409] * REGISTER_CONFLICT_LIMIT)
        self.assertEqual(statuses[-1], 429)


if __name__ == "__main__":
    unittest.main()
