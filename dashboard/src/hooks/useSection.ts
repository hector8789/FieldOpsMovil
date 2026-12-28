import { useSyncExternalStore } from 'react';

export const SECTIONS = [
  { id: 'ordenes', label: 'Órdenes' },
  { id: 'clientes', label: 'Clientes' },
  { id: 'usuarios', label: 'Usuarios' },
] as const;
export type Section = (typeof SECTIONS)[number]['id'];

const subscribe = (listener: () => void): (() => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};
const current = (): Section => SECTIONS.find(({ id }) => window.location.hash === `#/${id}`)?.id ?? 'ordenes';

/** Sección abierta según la URL, para que funcionen el botón Atrás y recargar la página. */
export const useSection = (): Section => useSyncExternalStore(subscribe, current);
