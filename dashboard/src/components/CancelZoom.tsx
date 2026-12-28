import { useEffect } from 'react';
import { useMap } from 'react-leaflet';

/**
 * Cancela la animación de zoom si el mapa se quita a la mitad, por ejemplo al cambiar de sección.
 * Leaflet 1.9 la termina con un temporizador que `remove()` no limpia y que falla sin el mapa.
 * No hay una opción pública para esto.
 */
export const CancelZoom = () => {
  const map = useMap();
  useEffect(() => () => {
    (map as unknown as { _animatingZoom: boolean })._animatingZoom = false;
  }, [map]);
  return null;
};
