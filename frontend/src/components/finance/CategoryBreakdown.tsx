import { ArrowRight, PieChart } from "lucide-react";
import { Link } from "react-router-dom";

import { Card } from "../ui/Card";
import type { FinancialInsights } from "../../types";
import { formatCurrency } from "../../utils/formatters";
import { averageComparison, barWidth, buildCategoryRows, formatShare } from "./categoryRows.js";

interface CategoryBreakdownProps {
  insights: FinancialInsights | null;
  loading: boolean;
}

/** "Gastos por categoria" for the current month. Each row opens the filtered transactions. */
export function CategoryBreakdown({ insights, loading }: CategoryBreakdownProps) {
  const rows = insights
    ? buildCategoryRows(
      insights.top_expense_categories,
      insights.expense_total ?? 0,
      insights.other_expense_total ?? 0,
      insights.other_expense_category_count ?? 0,
    )
    : [];
  // Older API responses lack expense_total; the rows still add up to the shown total.
  const total = insights?.expense_total || rows.reduce((sum, row) => sum + row.amount, 0);

  return (
    <Card className="insight-detail-card category-breakdown-card">
      <div className="card-heading card-heading-row">
        <div>
          <span className="section-kicker">Gastos por categoria</span>
          <h2>Para onde foi o dinheiro</h2>
        </div>
        <span className="insight-overview-icon"><PieChart aria-hidden="true" size={20} /></span>
      </div>
      {loading ? (
        <div aria-label="Calculando gastos por categoria" className="insight-overview-loading">
          {[1, 2, 3, 4].map((item) => <span className="skeleton skeleton-row" key={item} />)}
        </div>
      ) : insights === null ? (
        <p className="section-unavailable">Os gastos por categoria estão temporariamente indisponíveis.</p>
      ) : rows.length === 0 ? (
        <div className="insight-empty">
          <strong>Nenhum gasto neste mês</strong>
          <p>Quando houver despesas, a divisão por categoria aparecerá aqui.</p>
        </div>
      ) : (
        <>
          <ul aria-label="Gastos do mês por categoria" className="category-breakdown">
            {rows.map((row) => {
              const comparison = averageComparison(row);
              const content = (
                <>
                  <span className="category-breakdown-label">
                    <strong>{row.label}</strong>
                    <span>{formatCurrency(row.amount)} · {formatShare(row.share)}</span>
                    {comparison ? (
                      <small className={`category-average${comparison.above ? " is-above" : ""}`}>
                        {comparison.above ? `${comparison.percent}% acima da média de ${formatCurrency(comparison.average)}/mês` : `Média: ${formatCurrency(comparison.average)}/mês`}
                      </small>
                    ) : null}
                  </span>
                  <span aria-hidden="true" className="category-breakdown-track">
                    <i className={row.isOther ? "is-other" : ""} style={{ width: `${barWidth(row, rows)}%` }} />
                  </span>
                </>
              );
              const description = `${row.label}: ${formatCurrency(row.amount)}, ${formatShare(row.share)} dos gastos do mês${comparison ? `, média de ${formatCurrency(comparison.average)} por mês` : ""}`;
              return (
                <li key={row.key}>
                  {row.categoryId !== null ? (
                    <Link aria-label={`${description}. Ver transações`} className="category-breakdown-row" to={`/transactions?tipo=saida&categoria=${row.categoryId}&periodo=mes`}>
                      {content}
                    </Link>
                  ) : (
                    <div aria-label={description} className="category-breakdown-row" role="group">{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="insight-overview-note">Total de {formatCurrency(total)} em despesas no mês, sem contar transferências entre suas contas. A média usa os últimos 3 meses com gastos.</p>
          <Link className="text-link insight-overview-link" to="/transactions?tipo=saida&periodo=mes">Ver despesas do mês <ArrowRight aria-hidden="true" size={16} /></Link>
        </>
      )}
    </Card>
  );
}
