from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.schemas.money import Money, PositiveMoney


AccountType = Literal["corrente", "poupanca", "digital", "dinheiro", "outro"]


class AccountCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    nome: str = Field(min_length=1, max_length=60)
    tipo: AccountType = "digital"
    saldo_inicial: Money = Decimal("0.00")


class AccountUpdate(AccountCreate):
    pass


class AccountStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ativo: bool


class StatementBalanceInfo(BaseModel):
    saldo_referencia: float
    data_referencia: str
    conta_reserva_id: int | None = None


class StatementBalanceUpdate(BaseModel):
    """Balance follows the imported statements from a real balance on a date."""

    model_config = ConfigDict(extra="forbid")
    ativo: bool
    saldo_referencia: Money | None = None
    data_referencia: date | None = None
    conta_reserva_id: int | None = Field(default=None, ge=1)


class AccountResponse(BaseModel):
    id: int
    nome: str
    tipo: AccountType
    saldo_inicial: float
    saldo_atual: float
    ativo: bool
    principal: bool = False
    percentual_uso: float = 0
    mais_utilizada: bool = False
    origem: Literal["manual", "open_finance"] = "manual"
    conta_externa_id: int | None = None
    instituicao_nome: str | None = None
    ultima_sincronizacao_em: datetime | None = None
    saldo_extrato: StatementBalanceInfo | None = None


class TransferPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    conta_origem_id: int = Field(ge=1)
    conta_destino_id: int = Field(ge=1)
    valor: PositiveMoney
    descricao: str | None = Field(default=None, max_length=255)
    data: str


class TransferCreate(TransferPayload):
    idempotency_key: str | None = Field(default=None, min_length=8, max_length=64)


class TransferUpdate(TransferPayload):
    pass


class TransferResponse(BaseModel):
    id: int
    conta_origem_id: int
    conta_destino_id: int
    valor: float
    descricao: str | None = None
    data: str


class TransferListItem(TransferResponse):
    conta_origem: str
    conta_destino: str
