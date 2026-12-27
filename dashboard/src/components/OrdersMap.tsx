import { divIcon, type DivIcon, type LeafletEventHandlerFnMap, type Map as LeafletMap } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { MapContainer, Marker, Popup, TileLayer, Tooltip, useMap, ZoomControl } from 'react-leaflet';
import type { MapOrders } from '../hooks/useMapOrders';
import { errorMessage } from '../lib/errors';
import { PRIORITY_LABEL, STATUS_LABEL } from '../lib/labels';
import { groupByPixel, placeOrders, type PlacedOrder } from '../lib/mapGroups';
import { ICON_PATHS } from './Icon';
import { Notice } from './Notice';
import { StatusTag } from './Tags';

const TILE_URL = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = import.meta.env.VITE_MAP_ATTRIBUTION
  || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';
const PIN_SIZE = 32;
/** Solo se ve mientras no hay ninguna orden que encuadrar: México completo. */
const INITIAL_VIEW = { center: [23.6, -102.5] as [number, number], zoom: 4 };

interface Props extends MapOrders {
  recentIds: ReadonlySet<string>;
  selectedId: string | null;
  onOpen: (id: string) => void;
}

const OrdersMap = ({ orders, totalCount, filterKey, error, revalidate, recentIds, selectedId, onOpen }: Props) => {
  const map = useRef<LeafletMap>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const placed = useMemo(() => placeOrders(orders), [orders]);
  const unplaced = orders.length - placed.length;
  const tileEvents = useMemo(() => ({
    tileerror: () => setTilesFailed(true),
    tileload: () => setTilesFailed(false),
  }), []);

  return (
    <div className="map-block" role="region" aria-label="Mapa de órdenes">
      {error && <Notice message={errorMessage(error)} onRetry={() => void revalidate().catch(() => undefined)} />}
      <div className="map">
        {/* Sin zoom con la rueda: atraparía el desplazamiento de la página. */}
        <MapContainer ref={map} {...INITIAL_VIEW} maxZoom={19} scrollWheelZoom={false} zoomControl={false}>
          <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} eventHandlers={tileEvents} />
          <ZoomControl zoomInTitle="Acercar" zoomOutTitle="Alejar" />
          <FitOnFilter placed={placed} filterKey={filterKey} />
          <Pins placed={placed} recentIds={recentIds} selectedId={selectedId} onOpen={onOpen} />
        </MapContainer>
        <div className="map-message" role="status">
          {filterKey !== undefined && orders.length > 0 && placed.length === 0 && <span>Ninguna orden de este filtro tiene ubicación.</span>}
          {tilesFailed && <span>No se pudo cargar el fondo del mapa. Los pines siguen al día.</span>}
        </div>
      </div>
      <div className="map-foot">
        <span className="muted">
          {placed.length === 1 ? '1 orden en el mapa' : `${placed.length} órdenes en el mapa`}
          {unplaced > 0 && `, ${unplaced} sin coordenadas`}
          {totalCount > orders.length && `. Son las ${orders.length} con cita más próxima de ${totalCount}: usa los filtros para ver el resto`}
        </span>
        <button type="button" className="button" disabled={placed.length === 0} onClick={() => map.current && fit(map.current, placed)}>
          Centrar mapa
        </button>
      </div>
    </div>
  );
};
export default OrdersMap;

const fit = (map: LeafletMap, placed: PlacedOrder[]): void => {
  map.fitBounds(placed.map((p) => p.position), { padding: [36, 36], maxZoom: 15 });
};

/** Encuadra al cambiar de filtro, y no con cada evento en vivo: movería el mapa mientras alguien lo usa. */
const FitOnFilter = ({ placed, filterKey }: { placed: PlacedOrder[]; filterKey: string | undefined }) => {
  const map = useMap();
  const fitted = useRef<string>(undefined);
  useEffect(() => {
    if (filterKey === undefined || filterKey === fitted.current || placed.length === 0) return;
    fitted.current = filterKey;
    fit(map, placed);
  }, [map, placed, filterKey]);
  return null;
};

const Pins = ({ placed, recentIds, selectedId, onOpen }: Pick<Props, 'recentIds' | 'selectedId' | 'onOpen'> & { placed: PlacedOrder[] }) => {
  const map = useMap();
  // El encuadre inicial cambia el zoom antes de que un `useEffect` alcance a escucharlo.
  // useSyncExternalStore vuelve a leerlo al suscribirse, así que no se pierde.
  const subscribe = useCallback((notify: () => void) => {
    map.on('zoomend', notify);
    return () => void map.off('zoomend', notify);
  }, [map]);
  const zoom = useSyncExternalStore(subscribe, () => map.getZoom());
  const groups = useMemo(
    () => groupByPixel(placed, (position) => map.project(position, zoom), PIN_SIZE),
    [map, placed, zoom],
  );
  return groups.map((group) => (
    <Pin
      key={`${group.length > 1 ? 'grupo' : 'orden'}-${group[0]!.order.id}`}
      group={group}
      changed={group.find(({ order }) => recentIds.has(order.id))?.order.version}
      selected={group.some(({ order }) => order.id === selectedId)}
      onOpen={onOpen}
    />
  ));
};

interface PinProps {
  group: PlacedOrder[];
  /** Versión de la orden que acaba de cambiar, para resaltar el pin. */
  changed: number | undefined;
  selected: boolean;
  onOpen: (id: string) => void;
}

const Pin = ({ group, changed, selected, onOpen }: PinProps) => {
  const map = useMap();
  const { order, position } = group[0]!;
  const single = group.length === 1;
  const urgent = group.some((p) => p.order.priority === 'URGENT');
  const label = single
    ? `${order.code}, ${order.title}, ${STATUS_LABEL[order.status]}, prioridad ${PRIORITY_LABEL[order.priority]}`
    : `${group.length} órdenes en esta zona${urgent ? ', alguna urgente' : ''}`;
  const className = [
    'pin',
    single && `pin-${order.status.toLowerCase()}`,
    urgent && 'pin-urgent',
    selected && 'pin-selected',
    changed !== undefined && `pin-changed-${changed % 2}`,
  ].filter(Boolean).join(' ');
  const path = single ? ICON_PATHS[order.status] : null;
  const icon = useMemo(() => pinIcon(className, path, String(group.length), label), [className, path, group.length, label]);
  const handlers = useMemo<LeafletEventHandlerFnMap>(() => (single ? {
    click: () => onOpen(order.id),
    // Leaflet solo traduce Enter en clic para abrir ventanas emergentes.
    keydown: ({ originalEvent }) => {
      if (originalEvent.key !== 'Enter' && originalEvent.key !== ' ') return;
      originalEvent.preventDefault();
      onOpen(order.id);
    },
  } : {}), [single, order.id, onOpen]);
  const choose = useCallback((id: string) => { map.closePopup(); onOpen(id); }, [map, onOpen]);

  return (
    <Marker position={position} icon={icon} eventHandlers={handlers} zIndexOffset={selected ? 2000 : urgent ? 1000 : 0}>
      {single ? (
        <Tooltip direction="top" offset={[0, -PIN_SIZE / 2]}>
          <strong>{order.title}</strong><br />
          {order.customer.name}<br />
          {STATUS_LABEL[order.status]}, {order.assignedTechnician?.fullName ?? 'sin técnico'}
        </Tooltip>
      ) : (
        <Popup minWidth={230} offset={[0, -PIN_SIZE / 2 + 6]}>
          <div className="map-group">
            <strong>{group.length} órdenes en esta zona</strong>
            {group.map(({ order: member }) => (
              <button key={member.id} type="button" onClick={() => choose(member.id)}>
                <span>{member.title}</span>
                <span className="muted">{member.code}, {member.customer.name}{member.priority === 'URGENT' && ', urgente'}</span>
                <span><StatusTag status={member.status} /></span>
              </button>
            ))}
          </div>
        </Popup>
      )}
    </Marker>
  );
};

/** Con nodos y `textContent`, no con HTML: el título de la orden lo escribe una persona. */
const pinIcon = (className: string, path: string | null, count: string, label: string): DivIcon => {
  const pin = document.createElement('span');
  pin.className = className;
  if (path) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    shape.setAttribute('d', path);
    svg.append(shape);
    pin.append(svg);
  } else {
    const number = document.createElement('span');
    number.setAttribute('aria-hidden', 'true');
    number.textContent = count;
    pin.append(number);
  }
  const text = document.createElement('span');
  text.className = 'sr-only';
  text.textContent = label;
  pin.append(text);
  return divIcon({ html: pin, className: '', iconSize: [PIN_SIZE, PIN_SIZE] });
};
