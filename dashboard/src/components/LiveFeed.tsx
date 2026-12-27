import type { LiveChange } from '../hooks/useLiveOrders';
import { formatTime } from '../lib/format';
import { EVENT_LABEL, STATUS_LABEL } from '../lib/labels';

interface Props {
  changes: LiveChange[];
  onOpen: (orderId: string) => void;
}

export const LiveFeed = ({ changes, onOpen }: Props) => (
  <section className="panel" aria-labelledby="feed-title">
    <h2 id="feed-title">Actividad en vivo</h2>
    {changes.length === 0 ? (
      <p className="muted">Los cambios que hagan los técnicos aparecerán aquí al momento.</p>
    ) : (
      <ol className="feed" aria-live="polite">
        {changes.map(({ key, order, orderId, event, type, receivedAt }) => (
          <li key={key}>
            <button type="button" className="feed-item" onClick={() => onOpen(orderId)}>
              <span className="feed-top">
                <strong>{order?.code ?? 'Orden'}</strong>
                <time>{formatTime(event?.createdAt ?? receivedAt)}</time>
              </span>
              <span>
                {event?.fromStatus && event.toStatus
                  ? `${STATUS_LABEL[event.fromStatus]} → ${STATUS_LABEL[event.toStatus]}`
                  : EVENT_LABEL[type]}
              </span>
              {event && <span className="muted">{event.actor.fullName}</span>}
            </button>
          </li>
        ))}
      </ol>
    )}
  </section>
);
