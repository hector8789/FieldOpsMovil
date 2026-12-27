import type { OrderFieldsFragment } from '../graphql/generated/graphql';

export interface PlacedOrder {
  order: OrderFieldsFragment;
  position: [latitude: number, longitude: number];
}
interface Point { x: number; y: number }

/** Las órdenes sin coordenadas se quedan solo en la lista. */
export const placeOrders = (orders: OrderFieldsFragment[]): PlacedOrder[] =>
  orders.flatMap((order) => {
    const { latitude, longitude } = order.location;
    return latitude === null || longitude === null ? [] : [{ order, position: [latitude, longitude] }];
  });

/**
 * Junta los pines que se taparían entre sí. Varias órdenes de un mismo cliente comparten
 * coordenadas, así que acercar el mapa no basta para separarlas.
 */
export const groupByPixel = (
  placed: PlacedOrder[],
  project: (position: PlacedOrder['position']) => Point,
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
