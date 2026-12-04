"""Change the category of many movements at once (Transações → Selecionar).

Manual transactions get the new category directly. Statement lines (bank rows)
get a one-off category, like the single-line "Mudar categoria" without
"aplicar aos semelhantes". Installment parcels are skipped: their category
belongs to the whole installment plan.
"""

from __future__ import annotations

from database.connection import get_connection


MAX_ITEMS = 200


class BulkEditError(ValueError):
    pass


def _placeholders(values: list[int]) -> str:
    return ", ".join("?" for _ in values)


def recategorizar_em_lote_service(
    usuario_id: int,
    transacao_ids: list[int],
    transacao_bancaria_ids: list[int],
    categoria_id: int | None,
) -> dict:
    manual = sorted(set(transacao_ids))
    bank = sorted(set(transacao_bancaria_ids))
    if not manual and not bank:
        raise BulkEditError("Selecione ao menos uma transação.")
    if len(manual) + len(bank) > MAX_ITEMS:
        raise BulkEditError(f"Selecione no máximo {MAX_ITEMS} transações por vez.")
    if categoria_id is None and manual:
        raise BulkEditError("Escolha uma categoria.")

    updated = 0
    skipped = 0
    conn = get_connection()
    try:
        if categoria_id is not None:
            category = conn.execute(
                "SELECT id FROM categorias WHERE id = ? AND usuario_id = ?",
                (categoria_id, usuario_id),
            ).fetchone()
            if category is None:
                raise BulkEditError("Categoria não encontrada.")
        if manual:
            owned = conn.execute(
                f"""
                SELECT id, parcelamento_id FROM transacoes
                WHERE usuario_id = ? AND id IN ({_placeholders(manual)})
                """,
                (usuario_id, *manual),
            ).fetchall()
            editable = [int(row[0]) for row in owned if row[1] is None]
            skipped += len(manual) - len(editable)
            if editable:
                result = conn.execute(
                    f"""
                    UPDATE transacoes SET categoria_id = ?
                    WHERE usuario_id = ? AND parcelamento_id IS NULL AND id IN ({_placeholders(editable)})
                    """,
                    (categoria_id, usuario_id, *editable),
                )
                updated += int(result.rowcount or 0)
        if bank:
            result = conn.execute(
                f"""
                UPDATE transacoes_bancarias SET categoria_id_usuario = ?, atualizada_em = CURRENT_TIMESTAMP
                WHERE id IN ({_placeholders(bank)}) AND EXISTS (
                    SELECT 1 FROM contas_bancarias_externas ce
                    JOIN conexoes_bancarias cb ON cb.id = ce.conexao_id
                    WHERE ce.id = transacoes_bancarias.conta_bancaria_externa_id AND cb.usuario_id = ?
                )
                """,
                (categoria_id, *bank, usuario_id),
            )
            changed = int(result.rowcount or 0)
            updated += changed
            skipped += len(bank) - changed
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    try:
        from services.transacao_service import best_effort_evaluate_spending

        best_effort_evaluate_spending(usuario_id)
    except Exception:  # noqa: BLE001 - alerts are secondary
        pass
    return {"atualizadas": updated, "ignoradas": skipped}
