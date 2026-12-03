"""The user's civil calendar: which day is "today" for money decisions.

Single source for every "has this date happened yet?" decision (balances,
future items, due invoices, budget periods, goal movements). The server clock
and the database run in UTC, so a plain `date.today()` or `CURRENT_DATE` is a
day ahead of Brazilian users from 21:00 onwards. Everything financial asks
this module instead, with the user's stored IANA timezone.
"""

from __future__ import annotations

import logging
import os
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

FALLBACK_TIMEZONE = "America/Sao_Paulo"
logger = logging.getLogger("nivra.civil_date")


def valid_timezone(name: object) -> str | None:
    """Return the canonical IANA name, or None when it is not a real zone."""
    if not isinstance(name, str):
        return None
    candidate = name.strip()
    if not candidate or len(candidate) > 64 or candidate.startswith(("/", ".")):
        return None
    try:
        ZoneInfo(candidate)
    except (ZoneInfoNotFoundError, ValueError):
        return None
    return candidate


def default_timezone() -> str:
    configured = valid_timezone(os.environ.get("NIVRA_DEFAULT_TIMEZONE", ""))
    return configured or FALLBACK_TIMEZONE


def utc_now() -> datetime:
    """The one clock read; tests patch this to freeze time."""
    return datetime.now(timezone.utc)


def today_in(timezone_name: str | None, *, now: datetime | None = None) -> date:
    zone = ZoneInfo(valid_timezone(timezone_name) or default_timezone())
    moment = now if now is not None else utc_now()
    if moment.tzinfo is None:
        raise ValueError("now precisa ter fuso horário.")
    return moment.astimezone(zone).date()


def user_timezone(usuario_id: int) -> str:
    """The user's zone; the default zone (never UTC) if it cannot be read.

    A failed lookup must not take down a feature that can still answer
    correctly for the vast majority of users (all of them Brazilian today);
    the failure is logged so it stays visible.
    """
    from sqlalchemy.exc import SQLAlchemyError

    from repositories.usuario_repo import buscar_fuso_horario

    try:
        stored = buscar_fuso_horario(usuario_id)
    except SQLAlchemyError:
        logger.warning("civil_date_timezone_lookup_failed outcome=default_timezone")
        return default_timezone()
    return valid_timezone(stored) or default_timezone()


def user_today(usuario_id: int, *, now: datetime | None = None) -> date:
    return today_in(user_timezone(usuario_id), now=now)
