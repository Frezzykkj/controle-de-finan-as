"""Lumi: keep proposal cards in conversations and count daily token usage.

Additive. `lumi_messages.proposta` stores the action proposal shown with an
assistant message (and its latest status), so reopening a conversation shows
the card again. `lumi_uso_diario` sums tokens per user and civil day, which a
daily budget checks before each request.

Revision ID: d9e0f1a2b3c4
Revises: c8d9e0f1a2b3
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "d9e0f1a2b3c4"
down_revision = "c8d9e0f1a2b3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    json_type = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")
    with op.batch_alter_table("lumi_messages") as batch:
        batch.add_column(sa.Column("proposta", json_type, nullable=True))
    op.create_table(
        "lumi_uso_diario",
        sa.Column("usuario_id", sa.Integer(), sa.ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False),
        sa.Column("dia", sa.Date(), nullable=False),
        sa.Column("tokens_entrada", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("tokens_saida", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("mensagens", sa.Integer(), nullable=False, server_default="0"),
        sa.PrimaryKeyConstraint("usuario_id", "dia", name="pk_lumi_uso_diario"),
        sa.CheckConstraint("tokens_entrada >= 0 AND tokens_saida >= 0 AND mensagens >= 0", name="ck_lumi_uso_diario_positivo"),
    )


def downgrade() -> None:
    op.drop_table("lumi_uso_diario")
    with op.batch_alter_table("lumi_messages") as batch:
        batch.drop_column("proposta")
