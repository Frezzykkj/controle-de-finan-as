"""Category rules for bank and statement lines.

Additive. One row says "lines from this merchant, in this direction, belong to
this category". Rules are applied when lines are listed, so they reach past
imports and the next statements without rewriting any bank data.

Revision ID: f1a2b3c4d5e6
Revises: e0f1a2b3c4d5
"""

from alembic import op
import sqlalchemy as sa


revision = "f1a2b3c4d5e6"
down_revision = "e0f1a2b3c4d5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "regras_categoria",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("usuario_id", sa.Integer(), sa.ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False),
        sa.Column("chave", sa.String(length=120), nullable=False),
        sa.Column("tipo", sa.String(length=10), nullable=False),
        sa.Column("categoria_id", sa.Integer(), sa.ForeignKey("categorias.id", ondelete="CASCADE"), nullable=False),
        sa.Column("criada_em", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("usuario_id", "chave", "tipo", name="uq_regras_categoria_usuario_chave_tipo"),
        sa.CheckConstraint("tipo IN ('entrada', 'saida')", name="ck_regras_categoria_tipo"),
    )


def downgrade() -> None:
    op.drop_table("regras_categoria")
