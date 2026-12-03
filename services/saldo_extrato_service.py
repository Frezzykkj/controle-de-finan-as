"""Account balances that follow imported statements.

The statement is the source of truth for the bank account: from a reference
date the balance is

    real balance on that date
  + every statement line after it (refunds, RDB moves and card bills included:
    they all move real money in or out of the account)
  + manual entries newer than the last statement (not covered by it yet).

Manual entries up to the last statement date are left out, because the
statement already has them; this is what keeps "I typed it and then imported
it" from counting twice.

A linked savings account ("caixinha") follows the same idea: its real balance
on its reference date, minus the parent account's RDB lines after it (an
"Aplicação RDB" leaves the account and enters the caixinha), plus its own
manual entries newer than the parent's last statement.
"""

from __future__ import annotations

import json
from datetime import date
from decimal import Decimal

from repositories.saldo_extrato_repo import (
    listar_configuracoes,
    listar_linhas_extrato,
    movimentos_manuais,
    remover_configuracao,
    salvar_configuracao,
    ultima_data_extrato,
)


class StatementBalanceError(ValueError):
    pass


def _data(value: object) -> date:
    return value if isinstance(value, date) else date.fromisoformat(str(value)[:10])


def _metadata(value: object) -> dict:
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError:
            return {}
        return parsed if isinstance(parsed, dict) else {}
    return {}


def configuracoes(usuario_id: int) -> dict[int, dict]:
    return {
        int(conta_id): {
            "saldo_referencia": Decimal(str(saldo)),
            "data_referencia": _data(data_ref),
            "conta_reserva_id": int(reserva) if reserva is not None else None,
        }
        for conta_id, saldo, data_ref, reserva in listar_configuracoes(usuario_id)
    }


def saldos_pelo_extrato(usuario_id: int, hoje: date, config: dict[int, dict] | None = None) -> dict[int, Decimal]:
    """Balance of every account that follows its statements, as of `hoje`."""
    config = configuracoes(usuario_id) if config is None else config
    if not config:
        return {}
    linhas = [
        (int(conta), _data(dia), Decimal(str(valor)), str(direcao), _metadata(meta))
        for conta, dia, valor, direcao, meta in listar_linhas_extrato(usuario_id, hoje)
    ]
    ultimas = ultima_data_extrato(usuario_id)
    pai_da_reserva = {
        dados["conta_reserva_id"]: conta_id
        for conta_id, dados in config.items()
        if dados["conta_reserva_id"] is not None
    }
    saldos: dict[int, Decimal] = {}
    for conta_id, dados in config.items():
        referencia = dados["data_referencia"]
        saldo = dados["saldo_referencia"]
        corte = max(referencia, ultimas.get(conta_id, referencia))
        for conta, dia, valor, direcao, _meta in linhas:
            if conta == conta_id and dia > referencia:
                saldo += valor if direcao == "entrada" else -valor
        pai = pai_da_reserva.get(conta_id)
        if pai is not None:
            for conta, dia, valor, direcao, meta in linhas:
                if conta == pai and dia > referencia and meta.get("tipo_extrato") == "interna":
                    # Money leaving the parent into RDB enters the caixinha, and back.
                    saldo += -valor if direcao == "entrada" else valor
            corte = max(corte, ultimas.get(pai, corte))
        saldo += movimentos_manuais(usuario_id, conta_id, corte, hoje)
        saldos[conta_id] = saldo.quantize(Decimal("0.01"))
    return saldos


def configurar_saldo_extrato_service(
    usuario_id: int,
    conta_id: int,
    *,
    ativo: bool,
    saldo_referencia: Decimal | None,
    data_referencia: date | None,
    conta_reserva_id: int | None,
    hoje: date,
    contas: list[dict],
) -> None:
    """`contas` is the user's formatted account list (ownership and origin checks)."""
    por_id = {int(conta["id"]): conta for conta in contas}
    conta = por_id.get(conta_id)
    if conta is None:
        raise StatementBalanceError("Conta não encontrada.")
    if not ativo:
        remover_configuracao(usuario_id, conta_id)
        return
    if conta.get("origem") == "open_finance":
        raise StatementBalanceError("Esta conta já mostra o saldo informado pelo banco conectado.")
    if saldo_referencia is None or data_referencia is None:
        raise StatementBalanceError("Informe o saldo real e a data dele.")
    if data_referencia > hoje:
        raise StatementBalanceError("A data do saldo não pode estar no futuro.")
    if conta_reserva_id is not None:
        reserva = por_id.get(conta_reserva_id)
        if reserva is None or not reserva.get("ativo") or conta_reserva_id == conta_id:
            raise StatementBalanceError("Escolha outra conta ativa como caixinha.")
    salvar_configuracao(usuario_id, conta_id, saldo_referencia, data_referencia, conta_reserva_id)
    if conta_reserva_id is not None and conta_reserva_id not in configuracoes(usuario_id):
        # The caixinha starts from the balance it shows today, then follows the
        # parent's RDB moves.
        salvar_configuracao(
            usuario_id, conta_reserva_id,
            Decimal(str(por_id[conta_reserva_id]["saldo_atual"])).quantize(Decimal("0.01")), hoje, None,
        )
