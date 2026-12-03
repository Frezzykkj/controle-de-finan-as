"""Recurring transactions created by the user.

Additive and non-destructive. A recurrence generates ordinary rows in
`transacoes` (linked by `recorrencia_id` + `data_ocorrencia`) up to a short
horizon; `gerada_ate` remembers how far it went, so an occurrence the user
deleted is never recreated. `recorrencia_ajustada` marks occurrences the user
edited by hand, which later edits of the recurrence leave alone.

Revision ID: c8d9e0f1a2b3
Revises: b7c8d9e0f1a2
"""

from alembic import op
import sqlalchemy as sa


revision = "c8d9e0f1a2b3"
down_revision = "b7c8d9e0f1a2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "recorrencias",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("usuario_id", sa.Integer(), sa.ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False),
        sa.Column("tipo", sa.String(length=10), nullable=False),
        sa.Column("valor", sa.Numeric(14, 2), nullable=False),
        sa.Column("categoria_id", sa.Integer(), sa.ForeignKey("categorias.id"), nullable=True),
        sa.Column("conta_id", sa.Integer(), sa.ForeignKey("contas.id"), nullable=False),
        sa.Column("descricao", sa.Text(), nullable=False),
        sa.Column("dia_do_mes", sa.SmallInteger(), nullable=False),
        sa.Column("data_inicio", sa.Date(), nullable=False),
        sa.Column("data_fim", sa.Date(), nullable=True),
        sa.Column("ativa", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("gerada_ate", sa.Date(), nullable=False),
        sa.Column("criado_em", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("atualizado_em", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("id", "usuario_id", name="uq_recorrencias_id_usuario"),
        sa.CheckConstraint("valor > 0", name="ck_recorrencias_valor_positivo"),
        sa.CheckConstraint("tipo IN ('entrada', 'saida')", name="ck_recorrencias_tipo"),
        sa.CheckConstraint("dia_do_mes BETWEEN 1 AND 31", name="ck_recorrencias_dia"),
        sa.CheckConstraint("data_fim IS NULL OR data_fim >= data_inicio", name="ck_recorrencias_periodo"),
    )
    op.create_index("ix_recorrencias_usuario_ativa", "recorrencias", ["usuario_id", "ativa"])

    with op.batch_alter_table("transacoes") as batch:
        batch.add_column(sa.Column("recorrencia_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("data_ocorrencia", sa.Date(), nullable=True))
        batch.add_column(sa.Column("recorrencia_ajustada", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch.create_foreign_key(
            "fk_transacoes_recorrencia_usuario",
            "recorrencias",
            ["recorrencia_id", "usuario_id"],
            ["id", "usuario_id"],
            ondelete="RESTRICT",
        )
        batch.create_unique_constraint(
            "uq_transacoes_recorrencia_ocorrencia", ["recorrencia_id", "data_ocorrencia"]
        )
        batch.create_check_constraint(
            "ck_transacoes_recorrencia_completa",
            "(recorrencia_id IS NULL AND data_ocorrencia IS NULL) OR "
            "(recorrencia_id IS NOT NULL AND data_ocorrencia IS NOT NULL)",
        )
        batch.create_check_constraint(
            "ck_transacoes_origem_unica",
            "parcelamento_id IS NULL OR recorrencia_id IS NULL",
        )
    op.create_index("ix_transacoes_recorrencia", "transacoes", ["recorrencia_id"])


def downgrade() -> None:
    op.drop_index("ix_transacoes_recorrencia", table_name="transacoes")
    with op.batch_alter_table("transacoes") as batch:
        batch.drop_constraint("ck_transacoes_origem_unica", type_="check")
        batch.drop_constraint("ck_transacoes_recorrencia_completa", type_="check")
        batch.drop_constraint("uq_transacoes_recorrencia_ocorrencia", type_="unique")
        batch.drop_constraint("fk_transacoes_recorrencia_usuario", type_="foreignkey")
        batch.drop_column("recorrencia_ajustada")
        batch.drop_column("data_ocorrencia")
        batch.drop_column("recorrencia_id")
    op.drop_index("ix_recorrencias_usuario_ativa", table_name="recorrencias")
    op.drop_table("recorrencias")
