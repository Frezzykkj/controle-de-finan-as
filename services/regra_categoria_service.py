"""Category rules: "every line from this merchant goes to this category".

A rule matches the merchant key (utils.categorizacao_extrato) and the side the
line counts on: spending ("saida", refunds included, since they reduce
spending) or income ("entrada"). Rules are read when lines are listed, so
applying or removing one changes past lines and the next imports at once.
"""

from __future__ import annotations

import json

from repositories.regra_categoria_repo import (
    limpar_categorias_manuais,
    listar_linhas_bancarias,
    listar_regras,
    remover_regra,
    remover_regra_por_chave,
    salvar_regra,
)
from utils.categorizacao_extrato import chave_estabelecimento


class CategoryRuleError(ValueError):
    pass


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


def tipo_da_regra(direcao: str, metadata: dict) -> str:
    """Refunds count as (negative) spending, so they follow the spending rule."""
    if str(direcao) == "entrada" and metadata.get("abate_gasto") is True:
        return "saida"
    return str(direcao)


def mapa_regras(usuario_id: int) -> dict[tuple[str, str], tuple[int, str, str | None]]:
    """(chave, tipo) -> (categoria_id, nome, chave_sistema), for the history listing."""
    return {
        (str(chave), str(tipo)): (int(categoria_id), str(nome), str(sistema) if sistema else None)
        for _id, chave, tipo, categoria_id, nome, sistema, _criada in listar_regras(usuario_id)
    }


def _semelhantes(usuario_id: int, bank_id: int) -> tuple[str, str, list[int]]:
    linhas = listar_linhas_bancarias(usuario_id)
    alvo = next((linha for linha in linhas if int(linha[0]) == bank_id), None)
    if alvo is None:
        raise CategoryRuleError("Lançamento do banco não encontrado.")
    chave = chave_estabelecimento(alvo[1])
    if chave is None:
        raise CategoryRuleError("Este lançamento não tem um nome de estabelecimento para criar uma regra.")
    tipo = tipo_da_regra(alvo[2], _metadata(alvo[3]))
    ids = [
        int(linha_id)
        for linha_id, descricao, direcao, metadata in linhas
        if chave_estabelecimento(descricao) == chave and tipo_da_regra(direcao, _metadata(metadata)) == tipo
    ]
    return chave, tipo, ids


def semelhantes_service(usuario_id: int, bank_id: int) -> dict:
    """How many lines a rule made from this line would cover (this one included)."""
    try:
        chave, tipo, ids = _semelhantes(usuario_id, bank_id)
    except CategoryRuleError:
        return {"chave": None, "tipo": None, "quantidade": 0, "regra_categoria_id": None}
    regra = mapa_regras(usuario_id).get((chave, tipo))
    return {"chave": chave, "tipo": tipo, "quantidade": len(ids), "regra_categoria_id": regra[0] if regra else None}


def aplicar_regra_service(usuario_id: int, bank_id: int, categoria_id: int | None) -> int:
    """Saves (or, with no category, removes) the rule for this line's merchant.

    The covered lines lose their one-off category so the rule decides for all
    of them. Returns how many lines the rule covers now.
    """
    chave, tipo, ids = _semelhantes(usuario_id, bank_id)
    if categoria_id is None:
        remover_regra_por_chave(usuario_id, chave, tipo)
    elif not salvar_regra(usuario_id, chave, tipo, categoria_id):
        raise CategoryRuleError("Categoria não encontrada.")
    limpar_categorias_manuais(usuario_id, ids)
    return len(ids)


def listar_regras_service(usuario_id: int) -> list[dict]:
    return [
        {
            "id": int(regra_id),
            "chave": str(chave),
            "tipo": str(tipo),
            "categoria_id": int(categoria_id),
            "categoria": str(nome),
        }
        for regra_id, chave, tipo, categoria_id, nome, _sistema, _criada in listar_regras(usuario_id)
    ]


def remover_regra_service(usuario_id: int, regra_id: int) -> bool:
    return remover_regra(regra_id, usuario_id)
