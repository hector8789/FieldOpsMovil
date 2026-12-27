import type { OrderFieldsFragment } from '../graphql/generated/graphql';
import { formatDateTime } from '../lib/format';
import { ACTIVE_STATUSES } from '../lib/labels';
import { PriorityTag, StatusTag } from './Tags';

interface Props {
  orders: OrderFieldsFragment[];
  /** Órdenes con un cambio reciente: su fila se resalta un momento. */
  recentIds: ReadonlySet<string>;
  selectedId: string | null;
  onOpen: (id: string) => void;
}

const isOverdue = (order: OrderFieldsFragment): boolean =>
  order.scheduledAt !== null && Date.parse(order.scheduledAt) < Date.now() && ACTIVE_STATUSES.includes(order.status);

export const OrdersTable = ({ orders, recentIds, selectedId, onOpen }: Props) => (
  <div className="table-scroll">
    <table>
      <thead>
        <tr>
          <th scope="col">Orden</th>
          <th scope="col">Cliente</th>
          <th scope="col">Estatus</th>
          <th scope="col">Prioridad</th>
          <th scope="col">Técnico</th>
          <th scope="col">Cita</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr
            key={order.id}
            data-order={order.code}
            aria-selected={order.id === selectedId}
            // La paridad de la versión reinicia la animación en cada cambio seguido.
            className={recentIds.has(order.id) ? `row-changed-${order.version % 2}` : undefined}
            onClick={() => onOpen(order.id)}
          >
            <td>
              <button type="button" className="row-link" onClick={(e) => { e.stopPropagation(); onOpen(order.id); }}>
                {order.title}
              </button>
              <span className="code">{order.code}</span>
            </td>
            <td>{order.customer.name}</td>
            <td><StatusTag status={order.status} /></td>
            <td><PriorityTag priority={order.priority} /></td>
            <td>{order.assignedTechnician?.fullName ?? <span className="muted">Sin técnico</span>}</td>
            <td className="nowrap">
              {formatDateTime(order.scheduledAt)}
              {isOverdue(order) && <span className="overdue">Atrasada</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
