import { useSyncExternalStore } from 'react';

/** Estado del WebSocket de suscripciones, para mostrarlo en la interfaz. */
export type LiveStatus = 'connecting' | 'live' | 'offline';

let status: LiveStatus = 'connecting';
const listeners = new Set<() => void>();
const reconnectListeners = new Set<() => void>();
let connectedOnce = false;

export const connection = {
  get: (): LiveStatus => status,
  set(next: LiveStatus): void {
    if (next === 'live') {
      if (connectedOnce && status !== 'live') reconnectListeners.forEach((l) => l());
      connectedOnce = true;
    }
    status = next;
    listeners.forEach((l) => l());
  },
  reset(): void {
    connectedOnce = false;
    connection.set('connecting');
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Se llama al volver de un corte: pudo haber cambios que no llegaron. */
  onReconnect(listener: () => void): () => void {
    reconnectListeners.add(listener);
    return () => reconnectListeners.delete(listener);
  },
};

export const useLiveStatus = (): LiveStatus =>
  useSyncExternalStore(connection.subscribe, connection.get);
