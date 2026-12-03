"""Open Finance: user category, item state detail and statement files.

Additive. `transacoes_bancarias.categoria_id_usuario` lets the user override
the category mapped from the bank. `conexoes_bancarias.status_detalhe` keeps
why a connection needs attention (login, user input, outdated). The `local`
environment marks statements the user imported from an OFX/CSV file.

Revision ID: e0f1a2b3c4d5
Revises: d9e0f1a2b3c4
"""

from alembic import op
import sqlalchemy as sa


revision = "e0f1a2b3c4d5"
down_revision = "d9e0f1a2b3c4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("transacoes_bancarias") as batch:
        batch.add_column(sa.Column("categoria_id_usuario", sa.Integer(), nullable=True))
        batch.create_foreign_key(
            "fk_transacoes_bancarias_categoria_usuario", "categorias",
            ["categoria_id_usuario"], ["id"], ondelete="SET NULL",
        )
    with op.batch_alter_table("conexoes_bancarias") as batch:
        batch.add_column(sa.Column("status_detalhe", sa.String(length=40), nullable=True))
        batch.drop_constraint("ck_conexoes_ambiente", type_="check")
        batch.create_check_constraint("ck_conexoes_ambiente", "ambiente IN ('sandbox', 'production', 'local')")


def downgrade() -> None:
    op.execute("DELETE FROM conexoes_bancarias WHERE ambiente = 'local'")
    with op.batch_alter_table("conexoes_bancarias") as batch:
        batch.drop_constraint("ck_conexoes_ambiente", type_="check")
        batch.create_check_constraint("ck_conexoes_ambiente", "ambiente IN ('sandbox', 'production')")
        batch.drop_column("status_detalhe")
    with op.batch_alter_table("transacoes_bancarias") as batch:
        batch.drop_constraint("fk_transacoes_bancarias_categoria_usuario", type_="foreignkey")
        batch.drop_column("categoria_id_usuario")
