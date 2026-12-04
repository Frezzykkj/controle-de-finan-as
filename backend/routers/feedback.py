"""In-app "Enviar sugestão": forwards a short message to the support inbox."""
import logging
import re
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, Field

from backend.dependencies.auth import CurrentUserCsrf
from backend.routers.public import support_email
from services.email_service import EmailDeliveryError, enviar_sugestao_usuario
from services.rate_limit_service import RateLimitExceeded, consumir_limite, hash_rate_subject

router = APIRouter(prefix="/feedback", tags=["feedback"])
logger = logging.getLogger("nivra.feedback")
_ROUTE = re.compile(r"^/[A-Za-z0-9/_-]{0,80}$")


class FeedbackRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tipo: Literal["sugestao", "problema", "elogio"]
    mensagem: str = Field(min_length=10, max_length=2000)
    pagina: str | None = Field(default=None, max_length=100)


@router.post("", status_code=status.HTTP_204_NO_CONTENT)
def send_feedback(payload: FeedbackRequest, current_user: CurrentUserCsrf) -> Response:
    destination = support_email()
    if destination is None:
        raise HTTPException(status_code=503, detail="O canal de sugestões ainda não foi configurado.")
    message = payload.mensagem.strip()
    if len(message) < 10:
        raise HTTPException(status_code=422, detail="Escreva pelo menos 10 caracteres.")
    try:
        consumir_limite("feedback", hash_rate_subject("feedback", str(current_user.id)), 5, 3600)
    except RateLimitExceeded as exc:
        raise HTTPException(
            status_code=429,
            detail="Você já enviou várias mensagens nesta hora. Tente novamente mais tarde.",
            headers={"Retry-After": str(exc.retry_after)},
        ) from exc
    page = payload.pagina.split("?", 1)[0] if payload.pagina else None
    try:
        enviar_sugestao_usuario(
            destination,
            usuario_id=current_user.id,
            nome=current_user.usuario,
            email=current_user.email,
            tipo=payload.tipo,
            mensagem=message,
            pagina=page if page and _ROUTE.match(page) else None,
            enviado_em=datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC"),
        )
    except EmailDeliveryError as exc:
        logger.error("feedback_delivery_failed user=%s", current_user.id)
        raise HTTPException(status_code=503, detail="Não foi possível enviar agora. Tente novamente mais tarde.") from exc
    logger.info("feedback_sent user=%s kind=%s length=%s", current_user.id, payload.tipo, len(message))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
