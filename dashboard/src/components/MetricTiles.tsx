import type { Metrics } from '../hooks/useMetrics';

const formatMinutes = (minutes: number): string => {
  const total = Math.round(minutes);
  return total < 60 ? `${total} min` : `${Math.floor(total / 60)} h ${total % 60} min`;
};

export const MetricTiles = ({ metrics }: { metrics: Metrics | undefined }) => {
  const average = metrics?.averageResolutionMinutes;
  const tiles = [
    { label: 'Órdenes activas', value: metrics?.activeCount, hint: `${metrics?.urgentActiveCount ?? 0} urgentes` },
    { label: 'Sin asignar', value: metrics?.unassignedCount, hint: 'Esperan técnico' },
    { label: 'Atrasadas', value: metrics?.overdueCount, hint: 'Su cita ya pasó' },
    {
      label: 'Completadas hoy',
      value: metrics?.completedInPeriod,
      hint: average == null ? 'Sin tiempo promedio aún' : `Promedio ${formatMinutes(average)}`,
    },
  ];
  return (
    <dl className="tiles" aria-busy={!metrics}>
      {tiles.map(({ label, value, hint }) => (
        <div className="tile" key={label}>
          <dt>{label}</dt>
          <dd className="tile-value">{value ?? '–'}</dd>
          <dd className="tile-hint">{metrics ? hint : 'Cargando'}</dd>
        </div>
      ))}
    </dl>
  );
};
