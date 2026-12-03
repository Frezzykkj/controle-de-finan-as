from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.schemas.money import PositiveMoney


class SaleCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    cliente: str = Field(min_length=1, max_length=100)
    tipo: str = Field(min_length=1, max_length=50)
    valor_total: PositiveMoney
    comentario: str | None = Field(default=None, max_length=255)
    data: str


class SaleResponse(BaseModel):
    id: int
    cliente: str
    tipo: str
    valor_total: float
    comentario: str | None = None
    data: str


class InstallmentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    venda_id: int = Field(ge=1)
    quantidade: int = Field(gt=0)
    valor: PositiveMoney
    status: Literal["pendente", "pago"]
    data: str


class InstallmentItem(BaseModel):
    id: int
    venda_id: int
    valor: float
    status: str
    data: str


class ClientInstallmentsSummary(BaseModel):
    total_pago: float
    valor_total_vendas: float
    ainda_falta: float


class ClientInstallmentsResponse(BaseModel):
    cliente: str
    parcelas: list[InstallmentItem]
    resumo: ClientInstallmentsSummary


class InstallmentCreateResponse(BaseModel):
    venda_id: int
    quantidade: int
    valor_parcela: float
    status: str
    data: str
    valor_total_venda: float
    valor_ja_parcelado: float


class PaymentResponse(BaseModel):
    message: str
