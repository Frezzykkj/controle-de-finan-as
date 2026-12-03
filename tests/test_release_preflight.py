import json
import unittest
from contextlib import redirect_stdout
from io import StringIO
from unittest.mock import patch

from database.connection import get_connection, get_database_url
from database.migrations import upgrade_database
from scripts import release_preflight
from tests.db_support import remove_test_database, wipe_test_database


def _current_head() -> str:
    from alembic.script import ScriptDirectory

    from database.migrations import get_alembic_config

    return ScriptDirectory.from_config(get_alembic_config()).get_current_head()


class ReleasePreflightTests(unittest.TestCase):
    def setUp(self):
        wipe_test_database()
        # State of a database that still has the legacy `limites` table.
        upgrade_database("b1c2d3e4f5a6")
        connection = get_connection()
        connection.execute(
            "INSERT INTO usuarios (id,usuario,email,senha) VALUES "
            "(1,'A','pre-a@example.com','x'),(2,'B','pre-b@example.com','x')"
        )
        connection.execute(
            "INSERT INTO categorias (id,nome,usuario_id) VALUES (10,'Mercado',1),(20,'Outro',2)"
        )
        connection.execute(
            "INSERT INTO limites (id,categoria_id,valor,mes,usuario_id) VALUES "
            "(1,10,500.00,'2026-10',1),"  # valid
            "(2,20,300.00,'2026-10',1)"  # category owned by another user
        )
        connection.commit()
        connection.close()
        self.url = get_database_url()

    def tearDown(self):
        remove_test_database()

    def _limites_rows(self) -> int:
        connection = get_connection()
        try:
            return connection.execute("SELECT COUNT(*) FROM limites").fetchone()[0]
        finally:
            connection.close()

    def test_flags_invalid_legacy_rows_without_writing(self):
        report = release_preflight.run_preflight(self.url, "abc123def456")

        self.assertEqual(report["current_revision"], "b1c2d3e4f5a6")
        self.assertEqual(report["pending_revisions"][0], "c2d3e4f5a6b7")
        self.assertEqual(report["pending_revisions"][-1], _current_head())
        self.assertTrue(report["drops_legacy_limites_table"])
        self.assertEqual(report["legacy_budget_rows"], 2)
        self.assertEqual(report["legacy_budget_invalid_ids"], [2])
        self.assertFalse(report["safe_to_migrate"])
        self.assertEqual(self._limites_rows(), 2)

    def test_clean_legacy_data_is_safe_and_report_has_no_values(self):
        connection = get_connection()
        connection.execute("DELETE FROM limites WHERE id = 2")
        connection.commit()
        connection.close()

        report = release_preflight.run_preflight(self.url, "abc123def456")

        self.assertTrue(report["safe_to_migrate"])
        serialized = json.dumps(report)
        self.assertNotIn("500", serialized)
        self.assertNotIn("example.com", serialized)

    def test_refuses_unexpected_fingerprint_before_reading(self):
        output = StringIO()
        with patch.object(release_preflight, "run_preflight") as run, redirect_stdout(output):
            code = release_preflight.main(["--expect-fingerprint", "000000000000"])
        self.assertEqual(code, 2)
        run.assert_not_called()
        self.assertIn("Fingerprint", output.getvalue())


if __name__ == "__main__":
    unittest.main()
