"""Recurring transactions (fixed bills and income the user sets up once).

A recurrence materialises ordinary rows in `transacoes` up to the end of the
next month. Future-dated rows never touch balances (see civil_date.user_today),
so they work like installments: visible in the history and the projection,
counted only when their date arrives.
"""

from __future__ import annotations

import calendar
import logging
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP

from database.connection import get_connection
from repositories.recorrencia_repo import (
    atualizar_recorrencia,
    bloquear_recorrencia,
    buscar_recorrencia,
    contar_recorrencias_ativas,
    criar_recorrencia,
    definir_ativa,
    excluir_recorrencia,
    inserir_ocorrencia,
    listar_ids_recorrencias_ativas,
    listar_recorrencias,
    marcar_gerada_ate,
    meses_com_ocorrencia,
)
from services.civil_date import user_today
from services.finance_validations import limpar_descricao
from services.transacao_service import validar_dados_transacao


logger = logging.getLogger("nivra.recurrences")

MAX_ACTIVE_RECURRENCES = 50
MAX_DESCRIPTION_LENGTH = 120
CENTAVO = Decimal("0.01")


class RecurrenceNotFoundError(LookupError):
    pass


def horizonte_geracao(hoje: date) -> date:
    """Last day of the month after `hoje`."""
    year = hoje.year + (1 if hoje.month == 12 else 0)
    month = 1 if hoje.month == 12 else hoje.month + 1
    return date(year, month, calendar.monthrange(year, month)[1])


def data_no_mes(year: int, month: int, dia_do_mes: int) -> date:
    """The rule's day in a month, clamped to the month's last day (31 -> 30/28)."""
    return date(year, month, min(dia_do_mes, calendar.monthrange(year, month)[1]))


def ocorrencias_entre(dia_do_mes: int, inicio: date, fim: date) -> list[date]:
    """Scheduled dates d with inicio <= d <= fim, one per month."""
    if fim < inicio:
        return []
    datas: list[date] = []
    year, month = inicio.year, inicio.month
    while (year, month) <= (fim.year, fim.month):
        candidate = data_no_mes(year, month, dia_do_mes)
        if inicio <= candidate <= fim:
            datas.append(candidate)
        month += 1
        if month == 13:
            year, month = year + 1, 1
    return datas


def _validar(
    usuario_id: int,
    *,
    tipo: str,
    valor: Decimal | float | str,
    categoria_id: int | None,
    conta_id: int | None,
    descricao: str | None,
    dia_do_mes: int,
    data_inicio: date,
    data_fim: date | None,
) -> tuple[Decimal, str]:
    try:
        amount = Decimal(str(valor)).quantize(CENTAVO, rounding=ROUND_HALF_UP)
    except Exception as exc:  # noqa: BLE001 - any parse failure is a validation error
        raise ValueError("Informe um valor válido.") from exc
    if amount <= 0:
        raise ValueError("O valor deve ser maior que zero.")
    if conta_id is None:
        raise ValueError("Escolha a conta da recorrência.")
    if not 1 <= int(dia_do_mes) <= 31:
        raise ValueError("O dia do mês deve estar entre 1 e 31.")
    if data_fim is not None and data_fim < data_inicio:
        raise ValueError("A data final não pode ser anterior ao início.")
    clean = limpar_descricao(descricao)
    if not clean:
        raise ValueError("Descreva a recorrência (ex.: Aluguel).")
    if len(clean) > MAX_DESCRIPTION_LENGTH:
        raise ValueError(f"A descrição deve ter no máximo {MAX_DESCRIPTION_LENGTH} caracteres.")
    validar_dados_transacao(amount, tipo, categoria_id, data_inicio.isoformat(), usuario_id, conta_id)
    return amount, clean


def _formatar(row: tuple, hoje: date) -> dict:
    (
        recorrencia_id, tipo, valor, categoria_id, categoria, conta_id, conta, descricao,
        dia_do_mes, data_inicio, data_fim, ativa, _gerada_ate, proxima_data, ocorrencias_passadas,
    ) = row
    return {
        "id": int(recorrencia_id),
        "tipo": str(tipo),
        "valor": float(valor),
        "categoria_id": int(categoria_id) if categoria_id is not None else None,
        "categoria": str(categoria),
        "conta_id": int(conta_id),
        "conta": str(conta),
        "descricao": str(descricao),
        "dia_do_mes": int(dia_do_mes),
        "data_inicio": str(data_inicio),
        "data_fim": str(data_fim) if data_fim is not None else None,
        "ativa": bool(ativa),
        "proxima_data": str(proxima_data) if proxima_data is not None else None,
        "ocorrencias_registradas": int(ocorrencias_passadas or 0),
        "encerrada": data_fim is not None and str(data_fim) < hoje.isoformat(),
    }


def materializar_recorrencia(recorrencia_id: int, usuario_id: int, hoje: date | None = None) -> int:
    """Creates the missing occurrences up to the horizon. Idempotent; returns how many were created."""
    today = hoje or user_today(usuario_id)
    horizon = horizonte_geracao(today)
    conn = get_connection()
    try:
        row = bloquear_recorrencia(conn, recorrencia_id, usuario_id)
        if row is None:
            conn.rollback()
            return 0
        (_id, tipo, valor, categoria_id, conta_id, descricao, dia_do_mes,
         data_inicio, data_fim, ativa, gerada_ate) = row
        if not ativa:
            conn.rollback()
            return 0
        data_inicio = date.fromisoformat(str(data_inicio))
        gerada_ate = date.fromisoformat(str(gerada_ate))
        limite = min(horizon, date.fromisoformat(str(data_fim))) if data_fim is not None else horizon
        inicio = max(data_inicio, gerada_ate + timedelta(days=1))
        existentes = meses_com_ocorrencia(conn, recorrencia_id, usuario_id)
        criadas = 0
        for occurrence in ocorrencias_entre(int(dia_do_mes), inicio, limite):
            if occurrence.isoformat()[:7] in existentes:
                continue  # a hand-edited or earlier occurrence already covers this month
            if inserir_ocorrencia(conn, recorrencia_id, usuario_id, str(tipo), Decimal(str(valor)), categoria_id, int(conta_id), str(descricao), occurrence):
                criadas += 1
        if horizon > gerada_ate:
            marcar_gerada_ate(conn, recorrencia_id, usuario_id, horizon)
        conn.commit()
        return criadas
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _apos_mudanca(usuario_id: int, criadas: int) -> None:
    if not criadas:
        return
    # Lazy imports: reconciliation and alerts are best effort here.
    try:
        from services.open_finance_reconciliation_service import detectar_candidatos_conciliacao_service
        from services.transacao_service import best_effort_evaluate_spending

        detectar_candidatos_conciliacao_service(usuario_id)
        best_effort_evaluate_spending(usuario_id)
    except Exception:  # noqa: BLE001 - never fail the user's action over a side effect
        logger.warning("recurrence_side_effects_failed", exc_info=True)


def materializar_recorrencias_usuario(usuario_id: int, hoje: date | None = None) -> int:
    today = hoje or user_today(usuario_id)
    total = 0
    for recorrencia_id in listar_ids_recorrencias_ativas(usuario_id):
        total += materializar_recorrencia(recorrencia_id, usuario_id, today)
    _apos_mudanca(usuario_id, total)
    return total


def listar_recorrencias_service(usuario_id: int) -> list[dict]:
    hoje = user_today(usuario_id)
    return [_formatar(row, hoje) for row in listar_recorrencias(usuario_id, hoje)]


def obter_recorrencia_service(recorrencia_id: int, usuario_id: int) -> dict:
    hoje = user_today(usuario_id)
    row = buscar_recorrencia(recorrencia_id, usuario_id, hoje)
    if row is None:
        raise RecurrenceNotFoundError("Recorrência não encontrada.")
    return _formatar(row, hoje)


def criar_recorrencia_service(
    usuario_id: int,
    *,
    tipo: str,
    valor: Decimal | float | str,
    categoria_id: int | None,
    conta_id: int | None,
    descricao: str | None,
    dia_do_mes: int,
    data_inicio: date,
    data_fim: date | None = None,
) -> dict:
    if contar_recorrencias_ativas(usuario_id) >= MAX_ACTIVE_RECURRENCES:
        raise ValueError(f"Você já tem {MAX_ACTIVE_RECURRENCES} recorrências ativas. Pause ou exclua alguma antes de criar outra.")
    amount, clean = _validar(
        usuario_id, tipo=tipo, valor=valor, categoria_id=categoria_id, conta_id=conta_id,
        descricao=descricao, dia_do_mes=dia_do_mes, data_inicio=data_inicio, data_fim=data_fim,
    )
    recorrencia_id = criar_recorrencia(
        usuario_id, tipo, amount, categoria_id, int(conta_id), clean, int(dia_do_mes),
        data_inicio, data_fim, data_inicio - timedelta(days=1),
    )
    _apos_mudanca(usuario_id, materializar_recorrencia(recorrencia_id, usuario_id))
    return obter_recorrencia_service(recorrencia_id, usuario_id)


def atualizar_recorrencia_service(
    recorrencia_id: int,
    usuario_id: int,
    *,
    tipo: str,
    valor: Decimal | float | str,
    categoria_id: int | None,
    conta_id: int | None,
    descricao: str | None,
    dia_do_mes: int,
    data_fim: date | None = None,
) -> dict:
    atual = obter_recorrencia_service(recorrencia_id, usuario_id)
    amount, clean = _validar(
        usuario_id, tipo=tipo, valor=valor, categoria_id=categoria_id, conta_id=conta_id,
        descricao=descricao, dia_do_mes=dia_do_mes,
        data_inicio=date.fromisoformat(atual["data_inicio"]), data_fim=data_fim,
    )
    hoje = user_today(usuario_id)
    if not atualizar_recorrencia(
        recorrencia_id, usuario_id, hoje, tipo=tipo, valor=amount, categoria_id=categoria_id,
        conta_id=int(conta_id), descricao=clean, dia_do_mes=int(dia_do_mes), data_fim=data_fim,
    ):
        raise RecurrenceNotFoundError("Recorrência não encontrada.")
    _apos_mudanca(usuario_id, materializar_recorrencia(recorrencia_id, usuario_id, hoje) or 1)
    return obter_recorrencia_service(recorrencia_id, usuario_id)


def definir_ativa_service(recorrencia_id: int, usuario_id: int, ativa: bool) -> dict:
    hoje = user_today(usuario_id)
    if ativa and not obter_recorrencia_service(recorrencia_id, usuario_id)["ativa"]:
        if contar_recorrencias_ativas(usuario_id) >= MAX_ACTIVE_RECURRENCES:
            raise ValueError(f"Você já tem {MAX_ACTIVE_RECURRENCES} recorrências ativas.")
    if not definir_ativa(recorrencia_id, usuario_id, ativa, hoje):
        raise RecurrenceNotFoundError("Recorrência não encontrada.")
    criadas = materializar_recorrencia(recorrencia_id, usuario_id, hoje) if ativa else 0
    _apos_mudanca(usuario_id, criadas or 1)
    return obter_recorrencia_service(recorrencia_id, usuario_id)


def excluir_recorrencia_service(recorrencia_id: int, usuario_id: int) -> None:
    if not excluir_recorrencia(recorrencia_id, usuario_id, user_today(usuario_id)):
        raise RecurrenceNotFoundError("Recorrência não encontrada.")
    _apos_mudanca(usuario_id, 1)


def recurrence_jobs_enabled() -> bool:
    import os

    return os.environ.get("RECURRENCE_JOBS_ENABLED", "").strip().lower() == "true"


def executar_job_recorrencias(limite_usuarios: int = 500) -> dict:
    """Scheduler entry point: materialises every active recurrence, one user at a time."""
    from repositories.recorrencia_repo import listar_usuarios_com_recorrencias_ativas

    processed = generated = failed = 0
    for usuario_id in listar_usuarios_com_recorrencias_ativas(limite_usuarios):
        processed += 1
        try:
            generated += materializar_recorrencias_usuario(usuario_id)
        except Exception:  # noqa: BLE001 - one user's failure must not stop the others
            failed += 1
            logger.warning("recurrence_job_user_failed", extra={"usuario_id": usuario_id}, exc_info=True)
    status = "failed" if processed and failed == processed else "partial_success" if failed else "success"
    return {"status": status, "processed": processed, "generated": generated, "failed": failed}
