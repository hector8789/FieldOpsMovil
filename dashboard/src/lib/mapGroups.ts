import type { OrderFieldsFragment } from '../graphql/generated/graphql';

export type Position = [latitude: number, longitude: number];

export interface PlacedOrder {
  order: OrderFieldsFragment;
  position: Position;
}
interface Point { x: number; y: number }

/** Null si faltan coordenadas. */
export const toPosition = (
  location: { latitude: number | null; longitude: number | null } | null | undefined,
): Position | null =>
  location && location.latitude !== null && location.longitude !== null ? [location.latitude, location.longitude] : null;

/** Las órdenes sin coordenadas se quedan solo en la lista. */
export const placeOrders = (orders: OrderFieldsFragment[]): PlacedOrder[] =>
  orders.flatMap((order) => {
    const position = toPosition(order.location);
    return position ? [{ order, position }] : [];
  });

/**
 * Junta los pines que se taparían entre sí. Varias órdenes de un mismo cliente comparten
 * coordenadas, así que acercar el mapa no basta para separarlas.
 */
export const groupByPixel = (
  placed: PlacedOrder[],
  project: (position: Position) => Point,
  distance: number,
): PlacedOrder[][] => {
  const groups: { at: Point; members: PlacedOrder[] }[] = [];
  for (const item of placed) {
    const at = project(item.position);
    const near = groups.find((g) => Math.hypot(g.at.x - at.x, g.at.y - at.y) < distance);
    if (near) near.members.push(item);
    else groups.push({ at, members: [item] });
  }
  return groups.map((g) => g.members);
};
