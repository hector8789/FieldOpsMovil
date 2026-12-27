import type { SessionStorage } from './types';

/**
 * La web solo se usa para la demo. No hay almacén seguro equivalente, así que la
 * sesión vive en memoria y se pierde al recargar, en vez de quedar en localStorage.
 */
export const sessionStorage: SessionStorage = {
  load: async () => null,
  save: async () => undefined,
  clear: async () => undefined,
};
