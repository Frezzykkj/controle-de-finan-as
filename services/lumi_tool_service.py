from collections.abc import Callable
from datetime import date
from decimal import Decimal

from services.insight_service import (
    obter_contexto_financeiro_lumi_service,
    obter_insights_financeiros_service,
)
from services.transacao_service import localizar_transacoes_lumi_service


LUMI_TOOL_CATALOG = {
    "get_financial_insights": {
        "description": "Retorna resumo, comparação, categorias e alertas financeiros do usuário autenticado.",
        "required": ["data_inicio", "data_fim"],
        "read_only": True,
        "model_enabled": False,
    },
    "get_financial_context": {
        "description": "Retorna o contexto financeiro consolidado e estruturado do usuário autenticado.",
        "required": ["data_inicio", "data_fim"],
        "read_only": True,
        "model_enabled": True,
    },
    "find_transactions": {
        "description": "Localiza transações manuais do usuário autenticado para possível edição, sem executar alterações. Retorna o id de cada candidata.",
        "required": [],
        "read_only": True,
        "model_enabled": False,
        "action_tool": True,
    },
    "draft_transaction_proposal": {
        "description": (
            "Prepara uma PROPOSTA de lançamento ou edição para o usuário revisar e confirmar. "
            "Não registra nada: a Nivra mostra um cartão e só executa se o usuário confirmar. "
            "Use quando o usuário pedir para registrar uma despesa/receita ou alterar uma transação."
        ),
        "required": ["acao"],
        "read_only": True,
        "model_enabled": False,
        "action_tool": True,
    },
}

DRAFT_ARGUMENTS = {"acao", "valor", "descricao", "categoria", "conta", "data", "transacao_id"}


class LumiToolValidationError(ValueError):
    pass


def _draft_definition() -> dict:
    return {
        "type": "function",
        "name": "draft_transaction_proposal",
        "description": LUMI_TOOL_CATALOG["draft_transaction_proposal"]["description"],
        "parameters": {
            "type": "object",
            "properties": {
                "acao": {"type": "string", "enum": ["criar_despesa", "criar_receita", "editar"]},
                "valor": {"type": "string", "description": "Valor positivo com ponto decimal, ex.: 50.00.", "pattern": r"^\d+(?:\.\d{1,2})?$"},
                "descricao": {"type": "string", "description": "Descrição curta, ex.: Mercado."},
                "categoria": {"type": "string", "description": "Nome de uma categoria do usuário."},
                "conta": {"type": "string", "description": "Nome de uma conta do usuário; omita para usar a principal."},
                "data": {"type": "string", "description": "YYYY-MM-DD; calcule 'ontem'/'hoje' a partir da data atual do sistema.", "pattern": r"^\d{4}-\d{2}-\d{2}$"},
                "transacao_id": {"type": "string", "description": "Somente para editar: id retornado por find_transactions.", "pattern": r"^\d{1,12}$"},
            },
            "required": ["acao"],
            "additionalProperties": False,
        },
    }


def listar_definicoes_tools_lumi(*, include_actions: bool = False) -> list[dict]:
    """Expõe ao provider apenas tools liberadas; as de ação só quando as propostas estão ligadas.

    Nenhuma tool executa mudança financeira: a de proposta só prepara um cartão
    que o usuário precisa confirmar explicitamente.
    """
    definitions = [
        ({
            "type": "function",
            "name": tool_name,
            "description": definition["description"],
            "parameters": {
                "type": "object",
                "properties": {
                    "data_inicio": {
                        "type": "string",
                        "description": "Data inicial inclusiva no formato YYYY-MM-DD.",
                        "pattern": r"^\d{4}-\d{2}-\d{2}$",
                    },
                    "data_fim": {
                        "type": "string",
                        "description": "Data final inclusiva no formato YYYY-MM-DD.",
                        "pattern": r"^\d{4}-\d{2}-\d{2}$",
                    },
                },
                "required": ["data_inicio", "data_fim"],
                "additionalProperties": False,
            },
            "strict": True,
        } if tool_name != "find_transactions" else {
            "type": "function",
            "name": tool_name,
            "description": definition["description"],
            "parameters": {
                "type": "object",
                "properties": {
                    "descricao": {"type": "string"},
                    "valor": {"type": "string", "pattern": r"^\d+(?:\.\d{2})?$"},
                    "data": {"type": "string", "pattern": r"^\d{4}-\d{2}-\d{2}$"},
                    "tipo": {"type": "string", "enum": ["entrada", "saida"]},
                },
                "required": [],
                "additionalProperties": False,
            },
            "strict": True,
        })
        for tool_name, definition in LUMI_TOOL_CATALOG.items()
        if tool_name != "draft_transaction_proposal" and definition["read_only"] and (
            definition["model_enabled"] or (include_actions and definition.get("action_tool"))
        )
    ]
    if include_actions:
        definitions.append(_draft_definition())
    return definitions


def validar_argumentos_lumi_tool(tool_name: str, arguments: object) -> dict[str, str]:
    definition = LUMI_TOOL_CATALOG.get(tool_name)
    if definition is None or not definition["read_only"]:
        raise LumiToolValidationError("Ferramenta da Lumi não permitida.")
    if not isinstance(arguments, dict):
        raise LumiToolValidationError("Argumentos da ferramenta devem ser um objeto JSON.")
    if tool_name == "draft_transaction_proposal":
        if set(arguments) - DRAFT_ARGUMENTS:
            raise LumiToolValidationError("Argumentos da ferramenta inválidos.")
        result = {key: str(value).strip()[:255] for key, value in arguments.items() if value not in (None, "")}
        if result.get("acao") not in {"criar_despesa", "criar_receita", "editar"}:
            raise LumiToolValidationError("Ação da proposta inválida.")
        if "data" in result:
            try:
                result["data"] = date.fromisoformat(result["data"]).isoformat()
            except ValueError as exc:
                raise LumiToolValidationError("Data da proposta inválida.") from exc
        if "transacao_id" in result and not result["transacao_id"].isdigit():
            raise LumiToolValidationError("Transação da proposta inválida.")
        return result
    if tool_name == "find_transactions":
        allowed = {"descricao", "valor", "data", "tipo"}
        if set(arguments) - allowed:
            raise LumiToolValidationError("Argumentos da ferramenta inválidos.")
        result = {key: str(value).strip() for key, value in arguments.items() if value is not None}
        if "data" in result:
            try:
                result["data"] = date.fromisoformat(result["data"]).isoformat()
            except ValueError as exc:
                raise LumiToolValidationError("Data da ferramenta inválida.") from exc
        if "tipo" in result and result["tipo"] not in {"entrada", "saida"}:
            raise LumiToolValidationError("Tipo da ferramenta inválido.")
        if "valor" in result:
            try:
                result["valor"] = format(Decimal(result["valor"]).quantize(Decimal("0.01")), "f")
            except Exception as exc:
                raise LumiToolValidationError("Valor da ferramenta inválido.") from exc
        return result
    expected = set(definition["required"])
    received = set(arguments)
    if received != expected:
        raise LumiToolValidationError("Argumentos da ferramenta inválidos.")
    try:
        start = date.fromisoformat(str(arguments["data_inicio"]))
        end = date.fromisoformat(str(arguments["data_fim"]))
    except (TypeError, ValueError) as exc:
        raise LumiToolValidationError("Período da ferramenta inválido.") from exc
    if start > end:
        raise LumiToolValidationError("A data inicial deve ser anterior ou igual à data final.")
    return {"data_inicio": start.isoformat(), "data_fim": end.isoformat()}


def executar_lumi_tool(
    tool_name: str,
    arguments: dict,
    usuario_id: int,
    *,
    handlers: dict[str, Callable[..., dict]] | None = None,
) -> dict:
    validated_arguments = validar_argumentos_lumi_tool(tool_name, arguments)
    allowed_handlers = handlers or {
        "get_financial_insights": obter_insights_financeiros_service,
        "get_financial_context": obter_contexto_financeiro_lumi_service,
        "find_transactions": localizar_transacoes_lumi_service,
    }
    handler = allowed_handlers.get(tool_name)
    if handler is None or tool_name not in LUMI_TOOL_CATALOG:
        raise ValueError("Ferramenta da Lumi não permitida.")
    if tool_name == "find_transactions":
        from decimal import Decimal
        return handler(
            usuario_id,
            descricao=validated_arguments.get("descricao"),
            valor=Decimal(validated_arguments["valor"]) if validated_arguments.get("valor") else None,
            data=validated_arguments.get("data"),
            tipo=validated_arguments.get("tipo"),
        )
    return handler(usuario_id, validated_arguments["data_inicio"], validated_arguments["data_fim"])
