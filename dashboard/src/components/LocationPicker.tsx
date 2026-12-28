import { divIcon, type LeafletMouseEvent, type Map as LeafletMap, type Marker as LeafletMarker } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents, ZoomControl } from 'react-leaflet';
import { ATTRIBUTION, INITIAL_VIEW, TILE_URL } from '../lib/mapConfig';
import type { Position } from '../lib/mapGroups';
import { CancelZoom } from './CancelZoom';

const STREET_ZOOM = 15;
const PIN_SIZE = 32;

interface Props {
  position: Position | null;
  /** Punto que encuadra el mapa mientras no hay pin, por ejemplo la sede del cliente. */
  near: Position | null;
  onChange: (position: Position) => void;
}

/** Ubica una dirección a mano. No la busca: eso enviaría los datos del cliente a otro servicio. */
const LocationPicker = ({ position, near, onChange }: Props) => {
  const map = useRef<LeafletMap>(null);
  /** Último punto elegido en este mapa, para distinguirlo de uno que llega de fuera. */
  const chosen = useRef<Position>(null);
  const place = useCallback((next: Position): void => {
    chosen.current = next;
    onChange(next);
  }, [onChange]);
  const focus = position ?? near;
  const view = focus ? { center: focus, zoom: STREET_ZOOM } : INITIAL_VIEW;
  const placeAtCenter = (): void => {
    if (!map.current) return;
    const { lat, lng } = map.current.getCenter();
    place([lat, lng]);
  };

  return (
    <div className="picker" role="group" aria-label="Ubicación en el mapa">
      <div className="map map-small">
        <MapContainer ref={map} {...view} maxZoom={19} scrollWheelZoom={false} zoomControl={false}>
          <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} />
          <ZoomControl zoomInTitle="Acercar" zoomOutTitle="Alejar" />
          <CancelZoom />
          <KeepSized />
          <Follow focus={focus} chosen={chosen} />
          <PlaceOnClick onChange={place} />
          {position && <DraggablePin position={position} onChange={place} />}
        </MapContainer>
      </div>
      <span className="muted" role="status">
        {position ? 'Arrastra el pin o pulsa otro punto para ajustarlo.' : 'Sin pin. Pulsa el mapa donde será el servicio.'}
      </span>
      {/* Para quien usa teclado: las flechas mueven el mapa y este botón pone el pin. */}
      <button type="button" className="button" onClick={placeAtCenter}>Poner el pin en el centro</button>
    </div>
  );
};
export default LocationPicker;

/** El mapa puede montarse antes de que el diálogo sea visible, cuando todavía mide cero. */
const KeepSized = () => {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
};

/** Acerca el mapa al punto que llega de fuera, como la sede del cliente. Pulsar o arrastrar no lo mueve. */
const Follow = ({ focus, chosen }: { focus: Position | null; chosen: RefObject<Position | null> }) => {
  const map = useMap();
  const latitude = focus?.[0];
  const longitude = focus?.[1];
  useEffect(() => {
    if (latitude === undefined || longitude === undefined) return;
    if (chosen.current?.[0] === latitude && chosen.current[1] === longitude) return;
    map.setView([latitude, longitude], STREET_ZOOM);
  }, [map, latitude, longitude, chosen]);
  return null;
};

const PlaceOnClick = ({ onChange }: Pick<Props, 'onChange'>) => {
  useMapEvents({ click: ({ latlng }: LeafletMouseEvent) => onChange([latlng.lat, latlng.lng]) });
  return null;
};

const DraggablePin = ({ position, onChange }: { position: Position; onChange: Props['onChange'] }) => {
  const marker = useRef<LeafletMarker>(null);
  const icon = useMemo(() => divIcon({
    className: '', html: '<span class="pin" role="img" aria-label="Pin elegido"></span>', iconSize: [PIN_SIZE, PIN_SIZE],
  }), []);
  const handlers = useMemo(() => ({
    dragend: () => {
      const at = marker.current?.getLatLng();
      if (at) onChange([at.lat, at.lng]);
    },
  }), [onChange]);
  return <Marker ref={marker} position={position} icon={icon} draggable eventHandlers={handlers} />;
};
