from fastapi import APIRouter, HTTPException, Response, status

from backend.dependencies.auth import CurrentUser, CurrentUserCsrf
from backend.schemas.recurrences import (
    RecurrenceCreate,
    RecurrenceMaterializeResponse,
    RecurrenceResponse,
    RecurrenceStatusUpdate,
    RecurrenceUpdate,
)
from services.rate_limit_service import RateLimitExceeded, consumir_limite, hash_rate_subject
from services.recorrencia_service import (
    RecurrenceNotFoundError,
    atualizar_recorrencia_service,
    criar_recorrencia_service,
    definir_ativa_service,
    excluir_recorrencia_service,
    listar_recorrencias_service,
    materializar_recorrencias_usuario,
    obter_recorrencia_service,
)


router = APIRouter(prefix="/recurrences", tags=["recurrences"])


@router.get("", response_model=list[RecurrenceResponse])
def list_recurrences(current_user: CurrentUser) -> list[RecurrenceResponse]:
    return [RecurrenceResponse(**item) for item in listar_recorrencias_service(current_user.id)]


@router.post("", response_model=RecurrenceResponse, status_code=status.HTTP_201_CREATED)
def create_recurrence(payload: RecurrenceCreate, current_user: CurrentUserCsrf) -> RecurrenceResponse:
    try:
        return RecurrenceResponse(**criar_recorrencia_service(current_user.id, **payload.model_dump()))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/materialize", response_model=RecurrenceMaterializeResponse)
def materialize_recurrences(current_user: CurrentUserCsrf) -> RecurrenceMaterializeResponse:
    """Called once per session by the app; idempotent and cheap when nothing is due."""
    try:
        consumir_limite("recurrence_materialize", hash_rate_subject("recurrence", str(current_user.id)), 30, 3600)
    except RateLimitExceeded as exc:
        raise HTTPException(status_code=429, detail="Tente novamente mais tarde.", headers={"Retry-After": str(exc.retry_after)}) from exc
    return RecurrenceMaterializeResponse(criadas=materializar_recorrencias_usuario(current_user.id))


@router.get("/{recurrence_id}", response_model=RecurrenceResponse)
def get_recurrence(recurrence_id: int, current_user: CurrentUser) -> RecurrenceResponse:
    try:
        return RecurrenceResponse(**obter_recorrencia_service(recurrence_id, current_user.id))
    except RecurrenceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.put("/{recurrence_id}", response_model=RecurrenceResponse)
def update_recurrence(recurrence_id: int, payload: RecurrenceUpdate, current_user: CurrentUserCsrf) -> RecurrenceResponse:
    try:
        return RecurrenceResponse(**atualizar_recorrencia_service(recurrence_id, current_user.id, **payload.model_dump()))
    except RecurrenceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/{recurrence_id}/status", response_model=RecurrenceResponse)
def set_recurrence_status(recurrence_id: int, payload: RecurrenceStatusUpdate, current_user: CurrentUserCsrf) -> RecurrenceResponse:
    try:
        return RecurrenceResponse(**definir_ativa_service(recurrence_id, current_user.id, payload.ativa))
    except RecurrenceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/{recurrence_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
def delete_recurrence(recurrence_id: int, current_user: CurrentUserCsrf) -> Response:
    try:
        excluir_recorrencia_service(recurrence_id, current_user.id)
    except RecurrenceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
