"""Public endpoints (no login): instance facts for the public pages, and browser error reports."""
import logging
import os
import re
from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from services.open_finance_service import bank_connection_enabled
from services.rate_limit_service import RateLimitExceeded, consumir_limite, hash_rate_subject

router = APIRouter(prefix="/public", tags=["public"])
logger = logging.getLogger("nivra.client")

APP_VERSION = "1.0.0"
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
# Anything that looks like an e-mail, a long number or a token is masked before logging.
_SENSITIVE = re.compile(r"[^\s@]+@[^\s@]+|\d{4,}|[A-Za-z0-9_-]{24,}")


class PublicInfoResponse(BaseModel):
    versao: str
    contato_email: str | None
    responsavel: str | None
    conexao_bancaria: bool


class ClientErrorReport(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mensagem: str = Field(min_length=1, max_length=500)
    rota: str = Field(min_length=1, max_length=200)
    origem: Literal["boundary", "window"]


def _env_text(name: str, limit: int) -> str | None:
    value = " ".join(os.environ.get(name, "").split())[:limit]
    return value or None


def support_email() -> str | None:
    """The configured support inbox, or None when it is missing or malformed."""
    email = _env_text("SUPPORT_EMAIL", 120)
    return email if email and _EMAIL.match(email) else None


@router.get("/info", response_model=PublicInfoResponse)
def public_info() -> PublicInfoResponse:
    return PublicInfoResponse(
        versao=APP_VERSION,
        contato_email=support_email(),
        responsavel=_env_text("LEGAL_CONTROLLER_NAME", 120),
        conexao_bancaria=bank_connection_enabled(),
    )


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-vercel-forwarded-for") or request.headers.get("x-forwarded-for")
    if forwarded and (os.environ.get("VERCEL") == "1" or os.environ.get("VERCEL_ENV")):
        return forwarded.split(",", 1)[0].strip()
    return request.client.host if request.client else "unknown"


def mask(text: str) -> str:
    return _SENSITIVE.sub("***", text)


@router.post("/client-errors", status_code=204)
def report_client_error(payload: ClientErrorReport, request: Request) -> Response:
    """A screen crashed in someone's browser. Logged without personal data; never fails loudly."""
    try:
        consumir_limite("client_error", hash_rate_subject("client-error", _client_ip(request)), 20, 3600)
    except RateLimitExceeded:
        return Response(status_code=204)
    route = mask(payload.rota.split("?", 1)[0].split("#", 1)[0])
    logger.warning("client_error origin=%s route=%s message=%s", payload.origem, route, mask(payload.mensagem))
    return Response(status_code=204)
