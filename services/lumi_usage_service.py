"""Daily token budget per user for Lumi (protects free provider tiers)."""

from __future__ import annotations

import os
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from database.connection import get_connection
from services.civil_date import user_timezone


DEFAULT_DAILY_TOKEN_BUDGET = 60_000


class LumiDailyBudgetExceeded(RuntimeError):
    def __init__(self, retry_after: int):
        super().__init__("Limite diário da Lumi atingido.")
        self.retry_after = max(60, retry_after)


def lumi_daily_token_budget() -> int:
    """Tokens per user per civil day; 0 turns the budget off."""
    raw = os.environ.get("LUMI_DAILY_TOKEN_BUDGET", str(DEFAULT_DAILY_TOKEN_BUDGET)).strip()
    try:
        value = int(raw)
    except ValueError as exc:
        raise RuntimeError("LUMI_DAILY_TOKEN_BUDGET deve ser um número inteiro.") from exc
    if value != 0 and not 1_000 <= value <= 5_000_000:
        raise RuntimeError("LUMI_DAILY_TOKEN_BUDGET deve ser 0 ou ficar entre 1000 e 5000000.")
    return value


def _seconds_until_midnight(timezone_name: str, now: datetime | None = None) -> int:
    zone = ZoneInfo(timezone_name)
    current = (now or datetime.now(zone)).astimezone(zone)
    midnight = datetime.combine(current.date() + timedelta(days=1), datetime.min.time(), tzinfo=zone)
    return int((midnight - current).total_seconds())


def tokens_usados(usuario_id: int, dia: date) -> int:
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT tokens_entrada + tokens_saida FROM lumi_uso_diario WHERE usuario_id = ? AND dia = ?",
            (usuario_id, dia),
        ).fetchone()
        return int(row[0]) if row else 0
    finally:
        conn.close()


def verificar_orcamento_diario(usuario_id: int, dia: date, *, now: datetime | None = None) -> None:
    budget = lumi_daily_token_budget()
    if budget and tokens_usados(usuario_id, dia) >= budget:
        raise LumiDailyBudgetExceeded(_seconds_until_midnight(user_timezone(usuario_id), now))


def registrar_uso(usuario_id: int, dia: date, input_tokens: int, output_tokens: int) -> None:
    conn = get_connection()
    try:
        conn.execute(
            """
            INSERT INTO lumi_uso_diario (usuario_id, dia, tokens_entrada, tokens_saida, mensagens)
            VALUES (?, ?, ?, ?, 1)
            ON CONFLICT (usuario_id, dia) DO UPDATE SET
                tokens_entrada = lumi_uso_diario.tokens_entrada + excluded.tokens_entrada,
                tokens_saida = lumi_uso_diario.tokens_saida + excluded.tokens_saida,
                mensagens = lumi_uso_diario.mensagens + 1
            """,
            (usuario_id, dia, max(0, int(input_tokens)), max(0, int(output_tokens))),
        )
        conn.commit()
    finally:
        conn.close()
