export const TILE_URL = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const ATTRIBUTION = import.meta.env.VITE_MAP_ATTRIBUTION
  || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';
/** México completo: se ve mientras no hay ningún punto que encuadrar. */
export const INITIAL_VIEW = { center: [23.6, -102.5] as [number, number], zoom: 4 };
