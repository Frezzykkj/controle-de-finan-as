from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status

from backend.dependencies.auth import CurrentUser, CurrentUserCsrf
from backend.schemas.open_finance import (
    BankTransactionCategoryResponse,
    BankTransactionCategoryUpdate,
    CategoryRuleResponse,
    SimilarBankTransactionsResponse,
    ConnectTokenRequest,
    OpenFinanceConnectionWithAccounts,
    OpenFinanceDisconnectResponse,
    StatementImportResponse,
    ConnectTokenResponse,
    OpenFinanceConnectionComplete,
    OpenFinanceConnectionResponse,
    OpenFinanceAccountLink,
    OpenFinanceAccountLinkResponse,
    OpenFinanceExternalAccountResponse,
    OpenFinanceSyncResponse,
    PluggyWebhookPayload,
    PluggyWebhookResponse,
)
from services.open_finance_provider import (
    OpenFinanceConfigurationError,
    OpenFinanceItemNotFoundError,
    OpenFinanceProviderError,
)
from services.open_finance_service import (
    bank_connection_enabled,
    OpenFinanceAccountLinkConflictError,
    OpenFinanceAccountLinkError,
    OpenFinanceItemStateError,
    OpenFinanceConnectionNotFoundError,
    OpenFinanceOwnershipError,
    concluir_conexao_service,
    criar_connect_token_service,
    criar_conta_nivra_da_externa_service,
    desconectar_conexao_service,
    listar_conexoes_com_contas_service,
    listar_conexoes_service,
    recategorizar_transacao_bancaria_service,
    listar_contas_externas_service,
    sincronizar_conexao_service,
    vincular_conta_externa_service,
)
from services.open_finance_webhook_service import (
    WEBHOOK_HEADER_NAME,
    WebhookAuthenticationError,
    WebhookConfigurationError,
    WebhookPayloadConflictError,
    WebhookPermanentError,
    WebhookTemporaryError,
    processar_webhook_pluggy_service,
)


from fastapi.concurrency import run_in_threadpool  # noqa: E402

from services.rate_limit_service import RateLimitExceeded, consumir_limite, hash_rate_subject  # noqa: E402
from services.regra_categoria_service import listar_regras_service, remover_regra_service, semelhantes_service  # noqa: E402
from services.statement_import_service import MAX_FILE_BYTES, StatementImportError, importar_extrato_service  # noqa: E402


router = APIRouter(tags=["open-finance"])


@router.post(
    "/open-finance/webhooks/pluggy",
    response_model=PluggyWebhookResponse,
)
def receive_pluggy_webhook(
    payload: PluggyWebhookPayload,
    webhook_secret: str | None = Header(default=None, alias=WEBHOOK_HEADER_NAME),
) -> PluggyWebhookResponse:
    try:
        return PluggyWebhookResponse(
            **processar_webhook_pluggy_service(payload, webhook_secret)
        )
    except WebhookAuthenticationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Webhook nao autenticado.",
        ) from exc
    except WebhookConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Webhook Open Finance ainda nao configurado.",
        ) from exc
    except WebhookPayloadConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except WebhookPermanentError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except WebhookTemporaryError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


def _require_bank_connection() -> None:
    """Live bank connection is not offered in this deployment: behave as if the route did not exist."""
    if not bank_connection_enabled():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")


@router.post("/open-finance/connect-token", response_model=ConnectTokenResponse, response_model_exclude_none=True, dependencies=[Depends(_require_bank_connection)])
def create_connect_token(current_user: CurrentUserCsrf, payload: ConnectTokenRequest | None = None) -> ConnectTokenResponse:
    try:
        return ConnectTokenResponse(**criar_connect_token_service(
            current_user.id, conexao_id=payload.conexao_id if payload else None,
        ))
    except OpenFinanceConnectionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OpenFinanceConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Open Finance ainda nao foi configurado neste ambiente.",
        ) from exc
    except OpenFinanceProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc


@router.post(
    "/open-finance/connections/complete",
    response_model=OpenFinanceConnectionResponse,
    dependencies=[Depends(_require_bank_connection)],
)
def complete_connection(
    payload: OpenFinanceConnectionComplete,
    current_user: CurrentUserCsrf,
) -> OpenFinanceConnectionResponse:
    try:
        connection = concluir_conexao_service(current_user.id, str(payload.item_id))
        return OpenFinanceConnectionResponse(**connection)
    except OpenFinanceConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Open Finance ainda nao foi configurado neste ambiente.",
        ) from exc
    except OpenFinanceItemNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conexao bancaria nao encontrada.",
        ) from exc
    except OpenFinanceOwnershipError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Esta conexao bancaria nao pode ser vinculada a esta conta.",
        ) from exc
    except OpenFinanceItemStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except OpenFinanceProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc


@router.get(
    "/open-finance/connections",
    response_model=list[OpenFinanceConnectionWithAccounts],
)
def list_connections(
    current_user: CurrentUser,
    include: str | None = Query(default=None, pattern="^accounts$"),
) -> list[OpenFinanceConnectionWithAccounts]:
    rows = listar_conexoes_com_contas_service(current_user.id) if include == "accounts" else listar_conexoes_service(current_user.id)
    return [OpenFinanceConnectionWithAccounts(**connection) for connection in rows]


@router.delete(
    "/open-finance/connections/{connection_id}",
    response_model=OpenFinanceDisconnectResponse,
)
def disconnect_connection(
    connection_id: int,
    current_user: CurrentUserCsrf,
    apagar_dados: bool = Query(default=False),
) -> OpenFinanceDisconnectResponse:
    try:
        return OpenFinanceDisconnectResponse(**desconectar_conexao_service(current_user.id, connection_id, apagar_dados=apagar_dados))
    except OpenFinanceConnectionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OpenFinanceConfigurationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Open Finance ainda nao foi configurado neste ambiente.") from exc
    except OpenFinanceProviderError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.patch(
    "/open-finance/bank-transactions/{bank_transaction_id}/category",
    response_model=BankTransactionCategoryResponse,
)
def set_bank_transaction_category(
    bank_transaction_id: int,
    payload: BankTransactionCategoryUpdate,
    current_user: CurrentUserCsrf,
) -> BankTransactionCategoryResponse:
    try:
        return BankTransactionCategoryResponse(**recategorizar_transacao_bancaria_service(
            current_user.id, bank_transaction_id, payload.categoria_id, payload.aplicar_semelhantes,
        ))
    except OpenFinanceConnectionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transação ou categoria não encontrada.") from exc


@router.get(
    "/open-finance/bank-transactions/{bank_transaction_id}/similar",
    response_model=SimilarBankTransactionsResponse,
)
def get_similar_bank_transactions(bank_transaction_id: int, current_user: CurrentUser) -> SimilarBankTransactionsResponse:
    """How many lines share this line's merchant (for "apply to all of them")."""
    return SimilarBankTransactionsResponse(**semelhantes_service(current_user.id, bank_transaction_id))


@router.get("/categorization-rules", response_model=list[CategoryRuleResponse])
def list_category_rules(current_user: CurrentUser) -> list[CategoryRuleResponse]:
    return [CategoryRuleResponse(**item) for item in listar_regras_service(current_user.id)]


@router.delete("/categorization-rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category_rule(rule_id: int, current_user: CurrentUserCsrf) -> Response:
    if not remover_regra_service(current_user.id, rule_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regra não encontrada.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/open-finance/import", response_model=StatementImportResponse)
async def import_statement(
    request: Request,
    current_user: CurrentUserCsrf,
    conta_id: int = Query(ge=1),
    nome_arquivo: str = Query(default="extrato", max_length=120),
    confirmar: bool = Query(default=False),
) -> StatementImportResponse:
    """The file travels as the raw request body (no multipart dependency)."""
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail="O arquivo passa de 2 MB. Exporte um período menor.")
    try:
        consumir_limite("statement_import", hash_rate_subject("statement", str(current_user.id)), 30, 3600)
    except RateLimitExceeded as exc:
        raise HTTPException(status_code=429, detail="Muitas importações em pouco tempo. Tente mais tarde.", headers={"Retry-After": str(exc.retry_after)}) from exc
    content = await request.body()
    if len(content) > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail="O arquivo passa de 2 MB. Exporte um período menor.")
    try:
        return StatementImportResponse(**await run_in_threadpool(
            importar_extrato_service, current_user.id, conta_id, nome_arquivo, content, confirmar=confirmar,
        ))
    except StatementImportError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post(
    "/open-finance/connections/{connection_id}/sync",
    response_model=OpenFinanceSyncResponse,
    dependencies=[Depends(_require_bank_connection)],
)
def sync_connection(
    connection_id: int,
    current_user: CurrentUserCsrf,
    solicitar_dados_novos: bool = Query(default=False),
) -> OpenFinanceSyncResponse:
    try:
        return OpenFinanceSyncResponse(
            **sincronizar_conexao_service(current_user.id, connection_id, solicitar_dados_novos=solicitar_dados_novos)
        )
    except OpenFinanceConnectionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OpenFinanceConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Open Finance ainda nao foi configurado neste ambiente.",
        ) from exc
    except OpenFinanceOwnershipError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Esta conexao bancaria nao pertence a esta conta.",
        ) from exc
    except OpenFinanceItemStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except OpenFinanceProviderError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.get(
    "/open-finance/connections/{connection_id}/accounts",
    response_model=list[OpenFinanceExternalAccountResponse],
)
def list_external_accounts(
    connection_id: int,
    current_user: CurrentUser,
) -> list[OpenFinanceExternalAccountResponse]:
    try:
        return [
            OpenFinanceExternalAccountResponse(**account)
            for account in listar_contas_externas_service(current_user.id, connection_id)
        ]
    except OpenFinanceConnectionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


def _raise_account_link_http_error(exc: Exception) -> None:
    if isinstance(exc, OpenFinanceConnectionNotFoundError):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    if isinstance(exc, OpenFinanceAccountLinkConflictError):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    if isinstance(exc, OpenFinanceAccountLinkError):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc
    raise exc


@router.patch(
    "/open-finance/external-accounts/{external_account_id}/link",
    response_model=OpenFinanceAccountLinkResponse,
)
def link_external_account(
    external_account_id: int,
    payload: OpenFinanceAccountLink,
    current_user: CurrentUserCsrf,
) -> OpenFinanceAccountLinkResponse:
    try:
        return OpenFinanceAccountLinkResponse(
            **vincular_conta_externa_service(
                current_user.id,
                external_account_id,
                payload.conta_nivra_id,
            )
        )
    except (
        OpenFinanceConnectionNotFoundError,
        OpenFinanceAccountLinkConflictError,
        OpenFinanceAccountLinkError,
    ) as exc:
        _raise_account_link_http_error(exc)
        raise AssertionError("unreachable")


@router.post(
    "/open-finance/external-accounts/{external_account_id}/nivra-account",
    response_model=OpenFinanceAccountLinkResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_nivra_account_from_external(
    external_account_id: int,
    current_user: CurrentUserCsrf,
) -> OpenFinanceAccountLinkResponse:
    try:
        return OpenFinanceAccountLinkResponse(
            **criar_conta_nivra_da_externa_service(current_user.id, external_account_id)
        )
    except (
        OpenFinanceConnectionNotFoundError,
        OpenFinanceAccountLinkConflictError,
        OpenFinanceAccountLinkError,
    ) as exc:
        _raise_account_link_http_error(exc)
        raise AssertionError("unreachable")
