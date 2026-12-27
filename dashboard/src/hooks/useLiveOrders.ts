import { useSubscription } from '@apollo/client/react';
import { useEffect, useRef, useState } from 'react';
import type { OrderChangedSubscription } from '../graphql/generated/graphql';
import { ORDER_CHANGED } from '../graphql/operations';
import { connection } from '../lib/connection';

export type LiveChange = OrderChangedSubscription['serviceOrderChanged'] & {
  key: string;
  receivedAt: string;
};

const FEED_SIZE = 20;
const STALE_DELAY_MS = 800;

/**
 * Escucha los cambios de todas las órdenes. Apollo normaliza la orden que trae
 * cada evento, así que las filas visibles cambian sin pedir nada al servidor.
 *
 * `onStale` avisa de lo que la caché no puede deducir: qué filas entran o salen
 * del filtro, los totales y las métricas. Una ráfaga de eventos avisa una vez.
 */
export const useLiveOrders = (onStale: () => void): LiveChange[] => {
  const [feed, setFeed] = useState<LiveChange[]>([]);
  const sequence = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latestOnStale = useRef(onStale);
  useEffect(() => {
    latestOnStale.current = onStale;
  });

  useSubscription(ORDER_CHANGED, {
    onData: ({ data }) => {
      const change = data.data?.serviceOrderChanged;
      if (!change) return;
      sequence.current += 1;
      const entry = { ...change, key: String(sequence.current), receivedAt: new Date().toISOString() };
      setFeed((current) => [entry, ...current].slice(0, FEED_SIZE));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => latestOnStale.current(), STALE_DELAY_MS);
    },
  });

  // Tras un corte del WebSocket pudo haber cambios que nunca llegaron.
  useEffect(() => connection.onReconnect(() => latestOnStale.current()), []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return feed;
};
