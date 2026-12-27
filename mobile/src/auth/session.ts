import { getErrorCode } from '../utils/errors';
import type { SessionData, SessionStorage } from './types';

/** Renueva un poco antes del vencimiento para no chocar con el reloj del servidor. */
const EXPIRY_MARGIN_MS = 30_000;

export interface Session {
  get: () => SessionData | null;
  restore: () => Promise<SessionData | null>;
  set: (data: SessionData) => Promise<void>;
  clear: () => Promise<void>;
  /** Renueva la sesión. Las llamadas simultáneas comparten una sola petición. */
  refresh: () => Promise<SessionData>;
  /** Access token vigente, renovado si está por vencer. */
  getFreshAccessToken: () => Promise<string | null>;
  subscribe: (listener: (data: SessionData | null) => void) => () => void;
}

interface SessionOptions {
  storage: SessionStorage;
  requestRefresh: (refreshToken: string) => Promise<SessionData>;
}

export function createSession({ storage, requestRefresh }: SessionOptions): Session {
  let current: SessionData | null = null;
  let pendingRefresh: Promise<SessionData> | null = null;
  const listeners = new Set<(data: SessionData | null) => void>();

  const publish = (data: SessionData | null) => {
    current = data;
    listeners.forEach((listener) => listener(data));
  };

  const set = async (data: SessionData) => {
    publish(data);
    await storage.save(data);
  };

  const clear = async () => {
    publish(null);
    await storage.clear();
  };

  const runRefresh = async (): Promise<SessionData> => {
    const started = current;
    if (!started) throw new Error('No hay sesión que renovar');
    try {
      const next = await requestRefresh(started.refreshToken);
      // Si la persona cerró sesión mientras tanto, no la revivimos.
      if (current === started) await set(next);
      return next;
    } catch (error) {
      // Un fallo de red no cierra la sesión: el técnico puede estar sin señal.
      if (getErrorCode(error) === 'UNAUTHENTICATED' && current === started) await clear();
      throw error;
    }
  };

  const refresh = () => {
    // El refresh token es de un solo uso: dos renovaciones en paralelo cerrarían la sesión.
    pendingRefresh ??= runRefresh().finally(() => {
      pendingRefresh = null;
    });
    return pendingRefresh;
  };

  return {
    get: () => current,
    async restore() {
      const stored = await storage.load().catch(() => null);
      if (stored) publish(stored);
      return stored;
    },
    set,
    clear,
    refresh,
    async getFreshAccessToken() {
      if (!current) return null;
      const expiresAt = Date.parse(current.accessTokenExpiresAt);
      if (expiresAt - EXPIRY_MARGIN_MS > Date.now()) return current.accessToken;
      return (await refresh()).accessToken;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
