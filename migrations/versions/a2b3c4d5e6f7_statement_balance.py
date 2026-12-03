"""Account balance that follows imported statements, and a linked savings account.

Additive. One optional row per account: the real balance on a reference date.
From then on the balance is that value plus the account's statement lines,
plus manual entries newer than the last statement. `conta_reserva_id` names
the savings account ("caixinha") that receives the statement's RDB moves.

Revision ID: a2b3c4d5e6f7
Revises: f1a2b3c4d5e6
"""

from alembic import op
import sqlalchemy as sa


revision = "a2b3c4d5e6f7"
down_revision = "f1a2b3c4d5e6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "saldo_extrato_contas",
        sa.Column("conta_id", sa.Integer(), sa.ForeignKey("contas.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("usuario_id", sa.Integer(), sa.ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False),
        sa.Column("saldo_referencia", sa.Numeric(14, 2), nullable=False),
        sa.Column("data_referencia", sa.Date(), nullable=False),
        sa.Column("conta_reserva_id", sa.Integer(), sa.ForeignKey("contas.id", ondelete="SET NULL"), nullable=True),
        sa.Column("atualizado_em", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("conta_reserva_id IS NULL OR conta_reserva_id <> conta_id", name="ck_saldo_extrato_reserva_diferente"),
    )
    op.create_index("ix_saldo_extrato_contas_usuario", "saldo_extrato_contas", ["usuario_id"])


def downgrade() -> None:
    op.drop_index("ix_saldo_extrato_contas_usuario", table_name="saldo_extrato_contas")
    op.drop_table("saldo_extrato_contas")
