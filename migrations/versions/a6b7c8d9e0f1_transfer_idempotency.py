"""Add idempotency keys to transfers.

Revision ID: a6b7c8d9e0f1
Revises: f5a6b7c8d9e0
"""

from alembic import op
import sqlalchemy as sa


revision = "a6b7c8d9e0f1"
down_revision = "f5a6b7c8d9e0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("transferencias") as batch:
        batch.add_column(sa.Column("chave_idempotencia", sa.String(length=64)))
        batch.create_check_constraint(
            "ck_transferencias_chave_idempotencia",
            "chave_idempotencia IS NULL OR length(chave_idempotencia) BETWEEN 8 AND 64",
        )
        batch.create_unique_constraint(
            "uq_transferencias_usuario_idempotencia",
            ["usuario_id", "chave_idempotencia"],
        )


def downgrade() -> None:
    with op.batch_alter_table("transferencias") as batch:
        batch.drop_constraint(
            "uq_transferencias_usuario_idempotencia", type_="unique"
        )
        batch.drop_constraint(
            "ck_transferencias_chave_idempotencia", type_="check"
        )
        batch.drop_column("chave_idempotencia")
