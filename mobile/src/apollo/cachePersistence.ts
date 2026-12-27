import type { NormalizedCacheObject } from '@apollo/client';

import type { ObservableCache } from './cache';

/** Sube la versión si cambia la forma de los datos: la caché anterior se ignora. */
const KEY = 'fieldops.cache.v1';
const SAVE_DELAY_MS = 1_000;

export interface KeyValueStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

export interface CachePersistence {
  restore: () => Promise<void>;
  purge: () => Promise<void>;
}

/**
 * Guarda la caché en disco para que el técnico vea sus órdenes al abrir la app sin señal.
 * Los datos optimistas quedan fuera: solo se guarda lo que el servidor confirmó.
 */
export function createCachePersistence(
  cache: ObservableCache,
  storage: KeyValueStorage,
): CachePersistence {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  cache.onChange = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      storage.setItem(KEY, JSON.stringify(cache.extract())).catch(() => undefined);
    }, SAVE_DELAY_MS);
  };

  return {
    async restore() {
      try {
        const raw = await storage.getItem(KEY);
        if (raw) cache.restore(JSON.parse(raw) as NormalizedCacheObject);
      } catch {
        // Una caché dañada no debe impedir que la app abra.
        await storage.removeItem(KEY).catch(() => undefined);
      }
    },
    async purge() {
      cancel();
      await storage.removeItem(KEY);
    },
  };
}
