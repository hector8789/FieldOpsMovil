import { describe, expect, it } from 'vitest';
import { ORDER_FIELDS, ORDERS } from '../src/graphql/operations';
import { toVariables, INITIAL_FILTER } from '../src/hooks/useOrders';
import { createCache } from '../src/lib/cache';
import { makeOrder } from './fixtures';

const variables = toVariables(INITIAL_FILTER);
const page = (ids: string[], hasNextPage: boolean) => ({
  serviceOrders: {
    __typename: 'ServiceOrderConnection' as const,
    totalCount: 4,
    pageInfo: { __typename: 'PageInfo' as const, hasNextPage, endCursor: ids.at(-1) ?? null },
    edges: ids.map((id) => ({ __typename: 'ServiceOrderEdge' as const, cursor: id, node: makeOrder({ id }) })),
  },
});
const idsIn = (cache: ReturnType<typeof createCache>): string[] | undefined =>
  cache.readQuery({ query: ORDERS, variables })?.serviceOrders.edges.map((e) => e.node.id);

describe('caché de órdenes', () => {
  it('acumula páginas por cursor y reemplaza la lista al revalidar', () => {
    const cache = createCache();
    cache.writeQuery({ query: ORDERS, variables, data: page(['o-1', 'o-2'], true) });
    cache.writeQuery({ query: ORDERS, variables: { ...variables, after: 'o-2' }, data: page(['o-3', 'o-4'], false) });
    expect(idsIn(cache)).toEqual(['o-1', 'o-2', 'o-3', 'o-4']);

    cache.writeQuery({ query: ORDERS, variables: { ...variables, first: 4 }, data: page(['o-1', 'o-3'], false) });
    expect(idsIn(cache)).toEqual(['o-1', 'o-3']);
  });

  it('comparte una sola copia de la orden entre listas con filtros distintos', () => {
    const cache = createCache();
    const all = toVariables({ ...INITIAL_FILTER, status: 'ALL' });
    cache.writeQuery({ query: ORDERS, variables, data: page(['o-1'], false) });
    cache.writeQuery({ query: ORDERS, variables: all, data: page(['o-1'], false) });
    cache.writeFragment({
      fragment: ORDER_FIELDS, fragmentName: 'OrderFields', data: makeOrder({ status: 'ON_HOLD', version: 4 }),
    });
    for (const v of [variables, all]) {
      expect(cache.readQuery({ query: ORDERS, variables: v })?.serviceOrders.edges[0]?.node.status).toBe('ON_HOLD');
    }
  });
});
