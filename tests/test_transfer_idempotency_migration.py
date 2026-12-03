import unittest
from pathlib import Path

from tests.db_support import scratch_db_path

from alembic import command
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError

from database.migrations import get_alembic_config


class TransferIdempotencyMigrationTests(unittest.TestCase):
    def setUp(self):
        self.path = scratch_db_path("test_p11_migration.db")
        self.path.unlink(missing_ok=True)
        self.engine = create_engine(
            f"sqlite+pysqlite:///{self.path.as_posix()}", future=True
        )

    def tearDown(self):
        self.engine.dispose()
        self.path.unlink(missing_ok=True)

    def test_upgrade_enforces_unique_key_and_downgrade_restores_previous_schema(self):
        with self.engine.connect() as connection:
            config = get_alembic_config()
            config.attributes["connection"] = connection
            command.upgrade(config, "f5a6b7c8d9e0")
            self.assertNotIn(
                "chave_idempotencia",
                {column["name"] for column in inspect(connection).get_columns("transferencias")},
            )

            command.upgrade(config, "head")
            inspector = inspect(connection)
            self.assertIn(
                "chave_idempotencia",
                {column["name"] for column in inspector.get_columns("transferencias")},
            )
            self.assertIn(
                "uq_transferencias_usuario_idempotencia",
                {
                    constraint["name"]
                    for constraint in inspector.get_unique_constraints("transferencias")
                },
            )

            connection.execute(text(
                "INSERT INTO usuarios (id,usuario,email,senha) "
                "VALUES (1,'A','a@example.com','x')"
            ))
            connection.execute(text(
                "INSERT INTO contas (id,nome,tipo,saldo_inicial,usuario_id) VALUES "
                "(1,'A','digital',1000,1),(2,'B','digital',0,1)"
            ))
            connection.execute(text(
                "INSERT INTO transferencias "
                "(conta_origem_id,conta_destino_id,valor,data,usuario_id,chave_idempotencia) "
                "VALUES (1,2,100,'2026-10-17',1,'p11-migration-key')"
            ))
            connection.commit()
            with self.assertRaises(IntegrityError):
                connection.execute(text(
                    "INSERT INTO transferencias "
                    "(conta_origem_id,conta_destino_id,valor,data,usuario_id,chave_idempotencia) "
                    "VALUES (1,2,100,'2026-10-17',1,'p11-migration-key')"
                ))
            connection.rollback()

            command.downgrade(config, "f5a6b7c8d9e0")
            self.assertNotIn(
                "chave_idempotencia",
                {column["name"] for column in inspect(connection).get_columns("transferencias")},
            )


if __name__ == "__main__":
    unittest.main()
