from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class RecurrenceBase(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tipo: Literal["entrada", "saida"]
    valor: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    categoria_id: int | None = Field(default=None, ge=1)
    conta_id: int = Field(ge=1)
    descricao: str = Field(min_length=1, max_length=120)
    dia_do_mes: int = Field(ge=1, le=31)
    data_fim: date | None = None


class RecurrenceCreate(RecurrenceBase):
    data_inicio: date


class RecurrenceUpdate(RecurrenceBase):
    pass


class RecurrenceStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ativa: bool


class RecurrenceResponse(BaseModel):
    id: int
    tipo: Literal["entrada", "saida"]
    valor: float
    categoria_id: int | None
    categoria: str
    conta_id: int
    conta: str
    descricao: str
    dia_do_mes: int
    data_inicio: str
    data_fim: str | None
    ativa: bool
    proxima_data: str | None
    ocorrencias_registradas: int
    encerrada: bool


class RecurrenceMaterializeResponse(BaseModel):
    criadas: int
