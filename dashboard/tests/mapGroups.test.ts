import { describe, expect, it } from 'vitest';
import { groupByPixel, placeOrders } from '../src/lib/mapGroups';
import { makeLocation, makeOrder } from './fixtures';

const at = (id: string, latitude: number | null, longitude: number | null) =>
  makeOrder({ id, location: makeLocation(latitude, longitude) });
const ids = (groups: ReturnType<typeof groupByPixel>) => groups.map((g) => g.map((p) => p.order.id));

describe('pines del mapa', () => {
  it('deja fuera las órdenes sin coordenadas, y no las que están en 0', () => {
    expect(placeOrders([at('a', null, null), at('b', 0, 0)]).map((p) => p.order.id)).toEqual(['b']);
  });

  it('junta los pines que se taparían y los separa al acercar', () => {
    const placed = placeOrders([at('a', 0, 0), at('b', 0, 1), at('c', 0, 50)]);
    const scale = (factor: number) => ([y, x]: [number, number]) => ({ x: x * factor, y: y * factor });
    expect(ids(groupByPixel(placed, scale(10), 32))).toEqual([['a', 'b'], ['c']]);
    expect(ids(groupByPixel(placed, scale(100), 32))).toEqual([['a'], ['b'], ['c']]);
  });

  it('mantiene juntas las órdenes con la misma ubicación en cualquier zoom', () => {
    const placed = placeOrders([at('a', 1, 1), at('b', 1, 1)]);
    expect(ids(groupByPixel(placed, ([y, x]) => ({ x: x * 1e6, y: y * 1e6 }), 32))).toEqual([['a', 'b']]);
  });
});
