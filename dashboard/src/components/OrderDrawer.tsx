import { useQuery } from '@apollo/client/react';
import { useEffect, useRef, useState } from 'react';
import type { OrderPriority, OrderStatus } from '../graphql/generated/graphql';
import { ORDER_DETAIL } from '../graphql/operations';
import { useOrderActions } from '../hooks/useOrderActions';
import { errorMessage } from '../lib/errors';
import { formatDateTime } from '../lib/format';
import { EVENT_LABEL, needsNote, PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, transitionLabel } from '../lib/labels';
import { Icon } from './Icon';
import { Notice } from './Notice';
import { PriorityTag, StatusTag } from './Tags';

interface Props {
  orderId: string;
  technicians: { id: string; fullName: string }[];
  /** Cambia con cada evento en vivo de esta orden, para recargar su historial. */
  changeKey: string | undefined;
  onChanged: () => void;
  onClose: () => void;
}

const REASSIGNABLE: OrderStatus[] = ['NEW', 'ASSIGNED', 'EN_ROUTE', 'ON_HOLD'];

export const OrderDrawer = ({ orderId, technicians, changeKey, onChanged, onClose }: Props) => {
  const { data, error, refetch } = useQuery(ORDER_DETAIL, { variables: { id: orderId } });
  const reload = (): void => void refetch().catch(() => undefined);
  const actions = useOrderActions(() => { onChanged(); reload(); }, reload);
  const [pending, setPending] = useState<OrderStatus | null>(null);
  const [note, setNote] = useState('');
  const closeButton = useRef<HTMLButtonElement>(null);
  const order = data?.serviceOrder;

  useEffect(() => closeButton.current?.focus(), []);
  useEffect(() => {
    if (changeKey) void refetch().catch(() => undefined);
  }, [changeKey, refetch]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const choose = (next: OrderStatus): void => {
    if (!order) return;
    if (needsNote(order.status, next)) setPending(next);
    else void actions.changeStatus(order, next);
  };
  const confirm = async (): Promise<void> => {
    if (!order || !pending) return;
    if (await actions.changeStatus(order, pending, note.trim())) {
      setPending(null);
      setNote('');
    }
  };
  const canReassign = order !== undefined && REASSIGNABLE.includes(order.status);
  const isClosed = order?.status === 'COMPLETED' || order?.status === 'CANCELLED';

  return (
    <aside className="drawer" aria-label="Detalle de la orden">
      <header className="drawer-head">
        <div>
          <span className="code">{order?.code ?? 'Cargando'}</span>
          <h2>{order?.title ?? 'Orden'}</h2>
        </div>
        <button ref={closeButton} type="button" className="icon-button" aria-label="Cerrar detalle" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>

      {error && !order && <Notice message={errorMessage(error)} onRetry={reload} />}
      {actions.error && <Notice message={actions.error} />}

      {order && (
        <>
          <div className="drawer-tags">
            <StatusTag status={order.status} />
            <PriorityTag priority={order.priority} />
          </div>
          <dl className="facts">
            <dt>Cliente</dt><dd>{order.customer.name}</dd>
            <dt>Dirección</dt><dd>{order.location.address}</dd>
            <dt>Cita</dt><dd>{formatDateTime(order.scheduledAt)}</dd>
          </dl>
          {order.description && <p>{order.description}</p>}

          <div className="fields">
            <label>
              <span>Técnico</span>
              <select
                value={order.assignedTechnician?.id ?? ''}
                disabled={!canReassign || actions.busy}
                onChange={(e) => void actions.assign(order, technicians.find((t) => t.id === e.target.value) ?? null)}
              >
                <option value="">Sin técnico</option>
                {order.assignedTechnician && !technicians.some((t) => t.id === order.assignedTechnician?.id) && (
                  <option value={order.assignedTechnician.id}>{order.assignedTechnician.fullName}</option>
                )}
                {technicians.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
              </select>
            </label>
            <label>
              <span>Prioridad</span>
              <select
                value={order.priority}
                disabled={isClosed || actions.busy}
                onChange={(e) => void actions.changePriority(order, e.target.value as OrderPriority)}
              >
                {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
            </label>
          </div>
          {order.status === 'IN_PROGRESS' && (
            <p className="muted">Para cambiar de técnico, pon la orden en pausa primero.</p>
          )}

          {order.availableTransitions.length > 0 && (
            <div>
              <h3>Cambiar estatus</h3>
              <div className="transitions">
                {order.availableTransitions.map((next) => (
                  <button
                    key={next}
                    type="button"
                    className="button"
                    aria-pressed={pending === next}
                    disabled={actions.busy}
                    onClick={() => choose(next)}
                  >
                    <Icon name={next} />
                    {transitionLabel(order.status, next)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {pending && order.availableTransitions.includes(pending) && (
            <form className="note-form" onSubmit={(e) => { e.preventDefault(); void confirm(); }}>
              <label>
                <span>Nota para «{transitionLabel(order.status, pending)}»</span>
                <textarea required rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              <button type="submit" className="button button-primary" disabled={!note.trim() || actions.busy}>
                Confirmar cambio
              </button>
            </form>
          )}

          {order.evidence.length > 0 && (
            <div>
              <h3>Evidencia</h3>
              <ul className="evidence">
                {order.evidence.map((item) => (
                  <li key={item.id}>
                    {item.photoUrl && <img src={item.photoUrl} alt={item.note ?? 'Foto de evidencia'} loading="lazy" />}
                    {item.note && <p>{item.note}</p>}
                    <span className="muted">{item.createdBy.fullName}, {formatDateTime(item.capturedAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3>Historial</h3>
            <ol className="history">
              {order.events.map((event) => (
                <li key={event.id}>
                  <strong>
                    {event.type === 'STATUS_CHANGED' && event.toStatus ? STATUS_LABEL[event.toStatus] : EVENT_LABEL[event.type]}
                  </strong>
                  {event.note && <p>{event.note}</p>}
                  <span className="muted">{event.actor.fullName}, {formatDateTime(event.createdAt)}</span>
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
    </aside>
  );
};
