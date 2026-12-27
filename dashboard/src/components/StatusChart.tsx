import type { Metrics } from '../hooks/useMetrics';
import type { OrderFilterState } from '../hooks/useOrders';
import { ACTIVE_STATUSES, STATUS_LABEL } from '../lib/labels';

interface Props {
  metrics: Metrics | undefined;
  selected: OrderFilterState['status'];
  onSelect: (status: OrderFilterState['status']) => void;
}

/** Barras de una sola serie. Cada una filtra la lista; el valor va siempre escrito. */
export const StatusChart = ({ metrics, selected, onSelect }: Props) => {
  const counts = new Map(metrics?.countsByStatus.map((c) => [c.status, c.count]));
  const max = Math.max(1, ...ACTIVE_STATUSES.map((s) => counts.get(s) ?? 0));
  return (
    <section className="panel" aria-labelledby="chart-title">
      <h2 id="chart-title">Activas por estatus</h2>
      <ul className="bars">
        {ACTIVE_STATUSES.map((status) => {
          const count = counts.get(status) ?? 0;
          const isSelected = selected === status;
          return (
            <li key={status}>
              <button
                type="button"
                className="bar"
                aria-pressed={isSelected}
                title={isSelected ? 'Quitar filtro' : `Ver solo: ${STATUS_LABEL[status]}`}
                onClick={() => onSelect(isSelected ? 'ACTIVE' : status)}
              >
                <span className="bar-label">{STATUS_LABEL[status]}</span>
                <span className="bar-track">
                  <span className="bar-fill" style={{ width: `${(count / max) * 100}%` }} />
                </span>
                <span className="bar-value">{count}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
