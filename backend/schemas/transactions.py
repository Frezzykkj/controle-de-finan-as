from datetime import datetime
from typing import Annotated, Literal, Union

from pydantic import BaseModel, ConfigDict, Field

from backend.schemas.accounts import TransferListItem
from backend.schemas.money import PositiveMoney


class TransactionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    valor: PositiveMoney
    tipo: Literal["entrada", "saida"]
    categoria_id: int | None = Field(default=None, ge=1)
    comentario: str | None = Field(default=None, max_length=255)
    data: str
    conta_id: int | None = Field(default=None, ge=1)


class TransactionUpdate(TransactionCreate):
    pass


class BulkCategoryUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    transacoes: list[Annotated[int, Field(ge=1)]] = Field(default_factory=list, max_length=200)
    transacoes_bancarias: list[Annotated[int, Field(ge=1)]] = Field(default_factory=list, max_length=200)
    categoria_id: int | None = Field(default=None, ge=1)


class BulkCategoryResponse(BaseModel):
    atualizadas: int
    ignoradas: int


class TransactionListItem(BaseModel):
    id: int
    valor: float
    tipo: str
    categoria_id: int | None = None
    categoria: str
    comentario: str | None = None
    data: str
    conta_id: int | None = None
    conta: str = "Sem conta"
    origem: Literal["manual", "open_finance"] = "manual"
    editavel: bool = True
    status_conciliacao: Literal[
        "pendente", "possivel_correspondencia", "ambigua", "conciliada", "ignorada", "reaberta"
    ] | None = None
    transacao_nivra_id: int | None = None
    conciliada_com_banco: bool = False
    neutra: bool = False
    instituicao_nome: str | None = None
    ultima_sincronizacao_em: datetime | None = None
    parcelamento_id: int | None = None
    numero_parcela: int | None = None
    quantidade_parcelas: int | None = None
    recorrencia_id: int | None = None
    # Bank row merged into this manual one (only when reconciled), for "Desfazer".
    transacao_bancaria_id: int | None = None
    # A bank transaction whose category the user changed.
    categoria_ajustada: bool = False
    categoria_regra: bool = False
    # An imported refund: a negative expense (reduces spending, never income).
    estorno: bool = False


class TransactionSummary(BaseModel):
    entradas: float
    saidas: float
    saldo: float


class MovementTransactionItem(BaseModel):
    kind: Literal["transaction"] = "transaction"
    transaction: TransactionListItem


class MovementTransferItem(BaseModel):
    kind: Literal["transfer"] = "transfer"
    transfer: TransferListItem


MovementListItem = Annotated[
    Union[MovementTransactionItem, MovementTransferItem],
    Field(discriminator="kind"),
]


class MovementPage(BaseModel):
    items: list[MovementListItem]
    total: int = Field(ge=0)
    limit: int = Field(ge=1, le=100)
    offset: int = Field(ge=0)
    has_more: bool
    summary: TransactionSummary


class ReconciliationResponse(BaseModel):
    transacao_bancaria_id: int
    transacao_nivra_id: int | None = None
    status: Literal["conciliada", "rejeitada"]


class ReconciliationCandidate(BaseModel):
    transacao_nivra_id: int
    descricao: str
    valor: float
    data: str
    direcao: Literal["entrada", "saida"]
    confianca: Literal["alta", "media", "baixa"]
    motivos: list[str]


class ReconciliationSuggestion(BaseModel):
    transacao_bancaria_id: int
    descricao: str
    valor: float
    data: str
    direcao: Literal["entrada", "saida"]
    conta_id: int
    conta: str
    instituicao_nome: str
    ambigua: bool
    candidatos: list[ReconciliationCandidate]


class ReconciliationBatchResponse(BaseModel):
    confirmadas: int
    solicitadas: int
