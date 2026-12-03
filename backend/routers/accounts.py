from sqlalchemy.exc import IntegrityError

from fastapi import APIRouter, HTTPException, Query, status

from backend.schemas.accounts import (
    AccountCreate,
    AccountResponse,
    AccountStatusUpdate,
    AccountUpdate,
    StatementBalanceUpdate,
    TransferCreate,
    TransferListItem,
    TransferResponse,
    TransferUpdate,
)
from backend.dependencies.auth import CurrentUser, CurrentUserCsrf
from services.conta_service import (
    alterar_status_conta_service,
    atualizar_conta_service,
    criar_conta_service,
    listar_contas_formatadas,
    definir_conta_principal_service,
)
from services.civil_date import user_today
from services.saldo_extrato_service import StatementBalanceError, configurar_saldo_extrato_service
from services.transferencia_service import (
    TransferConflictError,
    atualizar_transferencia_service,
    criar_transferencia_service,
    deletar_transferencia_service,
    listar_transferencias_formatadas,
)

router = APIRouter(tags=["accounts"])


@router.get("/accounts", response_model=list[AccountResponse])
def list_accounts(
    current_user: CurrentUser,
    incluir_inativas: bool = Query(False),
) -> list[AccountResponse]:
    return [
        AccountResponse(**conta)
        for conta in listar_contas_formatadas(current_user.id, incluir_inativas)
    ]


@router.post("/accounts", response_model=AccountResponse, status_code=status.HTTP_201_CREATED)
def create_account(payload: AccountCreate, current_user: CurrentUserCsrf) -> AccountResponse:
    try:
        return AccountResponse(
            **criar_conta_service(
                payload.nome,
                payload.tipo,
                payload.saldo_inicial,
                current_user.id,
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Ja existe uma conta com esse nome.") from exc


@router.put("/accounts/{conta_id}", response_model=AccountResponse)
def update_account(conta_id: int, payload: AccountUpdate, current_user: CurrentUserCsrf) -> AccountResponse:
    try:
        return AccountResponse(
            **atualizar_conta_service(
                conta_id,
                payload.nome,
                payload.tipo,
                payload.saldo_inicial,
                current_user.id,
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Ja existe uma conta com esse nome.") from exc


@router.patch("/accounts/{conta_id}/status", response_model=AccountResponse)
def update_account_status(conta_id: int, payload: AccountStatusUpdate, current_user: CurrentUserCsrf) -> AccountResponse:
    try:
        return AccountResponse(
            **alterar_status_conta_service(conta_id, payload.ativo, current_user.id)
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.put("/accounts/{conta_id}/statement-balance", response_model=AccountResponse)
def update_account_statement_balance(
    conta_id: int, payload: StatementBalanceUpdate, current_user: CurrentUserCsrf,
) -> AccountResponse:
    contas = listar_contas_formatadas(current_user.id, incluir_inativas=True)
    try:
        configurar_saldo_extrato_service(
            current_user.id,
            conta_id,
            ativo=payload.ativo,
            saldo_referencia=payload.saldo_referencia,
            data_referencia=payload.data_referencia,
            conta_reserva_id=payload.conta_reserva_id,
            hoje=user_today(current_user.id),
            contas=contas,
        )
    except StatementBalanceError as exc:
        status_code = 404 if str(exc) == "Conta não encontrada." else 400
        raise HTTPException(status_code=status_code, detail=str(exc)) from exc
    conta = next(item for item in listar_contas_formatadas(current_user.id, incluir_inativas=True) if int(item["id"]) == conta_id)
    return AccountResponse(**conta)


@router.patch("/accounts/{conta_id}/primary", response_model=AccountResponse)
def update_account_primary(conta_id: int, current_user: CurrentUserCsrf) -> AccountResponse:
    try:
        return AccountResponse(
            **definir_conta_principal_service(conta_id, current_user.id)
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/transfers", response_model=list[TransferListItem])
def list_transfers(current_user: CurrentUser) -> list[TransferListItem]:
    return [
        TransferListItem(**transferencia)
        for transferencia in listar_transferencias_formatadas(current_user.id)
    ]


@router.post("/transfers", response_model=TransferResponse, status_code=status.HTTP_201_CREATED)
def create_transfer(payload: TransferCreate, current_user: CurrentUserCsrf) -> TransferResponse:
    try:
        return TransferResponse(
            **criar_transferencia_service(
                payload.conta_origem_id,
                payload.conta_destino_id,
                payload.valor,
                payload.descricao,
                payload.data,
                current_user.id,
                payload.idempotency_key,
            )
        )
    except TransferConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.put("/transfers/{transferencia_id}", response_model=TransferListItem)
def update_transfer(transferencia_id: int, payload: TransferUpdate, current_user: CurrentUserCsrf) -> TransferListItem:
    try:
        return TransferListItem(
            **atualizar_transferencia_service(
                transferencia_id,
                payload.conta_origem_id,
                payload.conta_destino_id,
                payload.valor,
                payload.descricao,
                payload.data,
                current_user.id,
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/transfers/{transferencia_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transfer(
    transferencia_id: int,
    current_user: CurrentUserCsrf,
) -> None:
    if not deletar_transferencia_service(transferencia_id, current_user.id):
        raise HTTPException(status_code=404, detail="Transferencia nao encontrada.")
