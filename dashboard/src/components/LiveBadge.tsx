import { useLiveStatus, type LiveStatus } from '../lib/connection';

const TEXT: Record<LiveStatus, string> = {
  live: 'En vivo',
  connecting: 'Conectando',
  offline: 'Sin conexión, reintentando',
};

export const LiveBadge = () => {
  const status = useLiveStatus();
  return (
    <span className={`live live-${status}`} role="status">
      {TEXT[status]}
    </span>
  );
};
