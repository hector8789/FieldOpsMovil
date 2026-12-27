import type { OrderFilterState } from '../hooks/useOrders';
import { ACTIVE_STATUSES, PRIORITIES, PRIORITY_LABEL, STATUS_LABEL } from '../lib/labels';

interface Props {
  value: OrderFilterState;
  technicians: { id: string; fullName: string }[];
  onChange: (changes: Partial<OrderFilterState>) => void;
}

export const OrderFilters = ({ value, technicians, onChange }: Props) => (
  <div className="filters" role="search">
    <label className="filter-search">
      <span>Buscar</span>
      <input
        type="search"
        placeholder="Folio, título, cliente o dirección"
        value={value.search}
        onChange={(e) => onChange({ search: e.target.value })}
      />
    </label>
    <label>
      <span>Estatus</span>
      <select value={value.status} onChange={(e) => onChange({ status: e.target.value as OrderFilterState['status'] })}>
        <option value="ACTIVE">Activas</option>
        <option value="ALL">Todas</option>
        {[...ACTIVE_STATUSES, 'COMPLETED' as const, 'CANCELLED' as const].map((s) => (
          <option key={s} value={s}>{STATUS_LABEL[s]}</option>
        ))}
      </select>
    </label>
    <label>
      <span>Prioridad</span>
      <select value={value.priority} onChange={(e) => onChange({ priority: e.target.value as OrderFilterState['priority'] })}>
        <option value="ALL">Todas</option>
        {PRIORITIES.map((p) => (
          <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>
        ))}
      </select>
    </label>
    <label>
      <span>Técnico</span>
      <select value={value.technicianId} onChange={(e) => onChange({ technicianId: e.target.value })}>
        <option value="">Todos</option>
        {technicians.map((t) => (
          <option key={t.id} value={t.id}>{t.fullName}</option>
        ))}
      </select>
    </label>
  </div>
);
