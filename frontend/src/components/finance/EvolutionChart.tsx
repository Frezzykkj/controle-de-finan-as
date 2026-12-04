import { BarChart3 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api } from "../../services/api";
import type { MonthlyEvolution } from "../../types";
import { monthRange } from "../../utils/dateRanges.js";
import { formatCurrency, formatMonth, formatSignedCurrency } from "../../utils/formatters";
import { Card } from "../ui/Card";
import { Feedback } from "../ui/Feedback";
import { evolutionGeometry, isEmptyEvolution } from "./evolutionScale.js";

type Months = 6 | 12;

/** "Evolução mensal": income and expense bars with the month's result as a line. */
export function EvolutionChart() {
  const [months, setMonths] = useState<Months>(6);
  const [data, setData] = useState<MonthlyEvolution | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    api.getEvolution(months)
      .then((result) => { if (current) setData(result); })
      .catch((err) => { if (current) setError(err instanceof Error ? err.message : "Não foi possível carregar a evolução mensal."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [months, attempt]);

  const points = data?.points ?? [];
  const geometry = evolutionGeometry(points);
  const activePoint = points.find((point) => point.month === active) ?? null;
  const totals = points.reduce((sum, point) => ({ income: sum.income + point.income, expenses: sum.expenses + point.expenses }), { income: 0, expenses: 0 });

  return (
    <Card className="insight-detail-card evolution-card">
      <div className="card-heading card-heading-row">
        <div>
          <span className="section-kicker">Evolução mensal</span>
          <h2>Entradas, gastos e resultado</h2>
        </div>
        <div aria-label="Período do gráfico" className="segmented-control evolution-toggle" role="group">
          {([6, 12] as Months[]).map((option) => (
            <button aria-pressed={months === option} className={months === option ? "is-active" : ""} key={option} onClick={() => setMonths(option)} type="button">{option} meses</button>
          ))}
        </div>
      </div>

      {error ? (
        <Feedback onRetry={() => setAttempt((value) => value + 1)}>{error}</Feedback>
      ) : loading && !data ? (
        <div aria-label="Calculando a evolução mensal" className="insight-overview-loading">
          <span className="skeleton skeleton-line" />
          <span className="skeleton evolution-skeleton" />
        </div>
      ) : isEmptyEvolution(points) ? (
        <div className="insight-empty">
          <strong>Ainda não há histórico suficiente</strong>
          <p>Conforme você registrar transações, a evolução de cada mês aparecerá aqui.</p>
        </div>
      ) : (
        <>
          <ul aria-label="Legenda" className="evolution-legend">
            <li><i className="is-income" />Entradas</li>
            <li><i className="is-expense" />Gastos</li>
            <li><i className="is-result" />Resultado</li>
          </ul>
          <div className={`evolution-plot${loading ? " is-refreshing" : ""}`}>
            <svg aria-hidden="true" className="evolution-svg" preserveAspectRatio="none" viewBox={`0 0 ${geometry.width} ${geometry.height}`}>
              <line className="evolution-baseline" x1={0} x2={geometry.width} y1={geometry.baseline} y2={geometry.baseline} />
              {geometry.columns.map((column) => (
                <g className={active && active !== column.month ? "is-dimmed" : ""} key={column.month}>
                  <rect className="evolution-bar is-income" height={column.income.height} rx={2} width={column.income.width} x={column.income.x} y={column.income.y} />
                  <rect className="evolution-bar is-expense" height={column.expenses.height} rx={2} width={column.expenses.width} x={column.expenses.x} y={column.expenses.y} />
                </g>
              ))}
              <polyline className="evolution-line" points={geometry.resultPath} vectorEffect="non-scaling-stroke" />
            </svg>
            {/* One link per month over the plot: hover/focus shows the values, click opens that month. */}
            <div className="evolution-hit-areas" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
              {points.map((point) => {
                const range = monthRange(point.month);
                return (
                  <Link
                    aria-label={`${formatMonth(point.month, "long")}: entradas ${formatCurrency(point.income)}, gastos ${formatCurrency(point.expenses)}, resultado ${formatSignedCurrency(point.result)}${point.partial ? " (até hoje)" : ""}. Ver transações`}
                    key={point.month}
                    onBlur={() => setActive(null)}
                    onFocus={() => setActive(point.month)}
                    onMouseEnter={() => setActive(point.month)}
                    onMouseLeave={() => setActive(null)}
                    to={`/transactions?de=${range.start}&ate=${range.end}`}
                  />
                );
              })}
            </div>
          </div>
          <div aria-hidden="true" className="evolution-months" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
            {points.map((point) => <span className={active === point.month ? "is-active" : ""} key={point.month}>{formatMonth(point.month)}</span>)}
          </div>
          <p aria-live="polite" className="evolution-detail">
            {activePoint ? (
              <>
                <strong>{formatMonth(activePoint.month, "long")}{activePoint.partial ? " (até hoje)" : ""}</strong>
                <span className="amount-income">Entradas {formatCurrency(activePoint.income)}</span>
                <span className="amount-expense">Gastos {formatCurrency(activePoint.expenses)}</span>
                <span className={activePoint.result < 0 ? "amount-expense" : "amount-income"}>Resultado {formatSignedCurrency(activePoint.result)}</span>
              </>
            ) : (
              <>
                <strong>Nos últimos {months} meses</strong>
                <span className="amount-income">Entradas {formatCurrency(totals.income)}</span>
                <span className="amount-expense">Gastos {formatCurrency(totals.expenses)}</span>
                <span className={totals.income - totals.expenses < 0 ? "amount-expense" : "amount-income"}>Resultado {formatSignedCurrency(totals.income - totals.expenses)}</span>
              </>
            )}
          </p>
          {/* The wrapper hides the table: a table ignores width: 1px and would widen the page on phones. */}
          <div className="sr-only"><table>
            <caption>Evolução mensal de entradas, gastos e resultado</caption>
            <thead><tr><th scope="col">Mês</th><th scope="col">Entradas</th><th scope="col">Gastos</th><th scope="col">Resultado</th></tr></thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.month}><th scope="row">{formatMonth(point.month, "long")}{point.partial ? " (até hoje)" : ""}</th><td>{formatCurrency(point.income)}</td><td>{formatCurrency(point.expenses)}</td><td>{formatSignedCurrency(point.result)}</td></tr>
              ))}
            </tbody>
          </table></div>
          <p className="insight-overview-note"><BarChart3 aria-hidden="true" size={14} /> Inclui compras no cartão; transferências entre suas contas ficam de fora. O mês atual conta até hoje.</p>
        </>
      )}
    </Card>
  );
}
