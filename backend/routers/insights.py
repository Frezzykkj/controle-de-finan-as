from fastapi import APIRouter, HTTPException, Query

from backend.dependencies.auth import CurrentUser
from backend.schemas.insights import FinancialInsights, MonthlyEvolution
from services.insight_service import obter_evolucao_mensal_service, obter_insights_financeiros_service


router = APIRouter(prefix="/insights", tags=["insights"])


@router.get("", response_model=FinancialInsights)
def get_financial_insights(
    current_user: CurrentUser,
    data_inicio: str = Query(...),
    data_fim: str = Query(...),
) -> FinancialInsights:
    try:
        return FinancialInsights(
            **obter_insights_financeiros_service(
                current_user.id,
                data_inicio,
                data_fim,
                emitir_notificacoes=True,
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/evolution", response_model=MonthlyEvolution)
def get_monthly_evolution(
    current_user: CurrentUser,
    months: int = Query(default=6),
) -> MonthlyEvolution:
    try:
        return MonthlyEvolution(**obter_evolucao_mensal_service(current_user.id, months))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
