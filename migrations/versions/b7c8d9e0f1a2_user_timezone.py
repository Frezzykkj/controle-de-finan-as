"""Store each user's civil timezone.

Additive and non-destructive: existing users get America/Sao_Paulo, which
matches how the product was designed for Brazilian users. The value decides
which calendar day counts as "today" for balances, futures and due dates.

Revision ID: b7c8d9e0f1a2
Revises: a6b7c8d9e0f1
"""

from alembic import op
import sqlalchemy as sa


revision = "b7c8d9e0f1a2"
down_revision = "a6b7c8d9e0f1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("usuarios") as batch:
        batch.add_column(
            sa.Column(
                "fuso_horario",
                sa.String(length=64),
                nullable=False,
                server_default="America/Sao_Paulo",
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("usuarios") as batch:
        batch.drop_column("fuso_horario")
