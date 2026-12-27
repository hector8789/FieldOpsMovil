import { useQuery } from '@apollo/client/react';
import { useCallback, useMemo } from 'react';
import type { MapOrdersQueryVariables, OrderFieldsFragment } from '../graphql/generated/graphql';
import { MAP_ORDERS } from '../graphql/operations';
import { toVariables, type OrderFilterState } from './useOrders';

/** Máximo que el servidor entrega por página. */
export const MAP_LIMIT = 100;

export interface MapOrders {
  orders: OrderFieldsFragment[];
  totalCount: number;
  /** Identifica el filtro de las órdenes recibidas. Undefined mientras cargan las de un filtro nuevo. */
  filterKey: string | undefined;
  error: Error | undefined;
  revalidate: () => Promise<void>;
}

/** Órdenes para el mapa: mismo filtro que la lista, pero sin esperar a que se carguen sus páginas. */
export const useMapOrders = (state: OrderFilterState): MapOrders => {
  const variables = useMemo<MapOrdersQueryVariables>(() => ({
    first: MAP_LIMIT,
    filter: toVariables(state).filter,
    // Distinto del orden de la lista a propósito: `filter` y `sort` son la clave de la caché,
    // y así ninguna de las dos consultas reemplaza las páginas de la otra.
    sort: 'SCHEDULED_AT_ASC',
  }), [state]);
  const { data, previousData, error, client } = useQuery(MAP_ORDERS, { variables });
  const connection = (data ?? previousData)?.serviceOrders;

  const revalidate = useCallback(async () => {
    await client.query({ query: MAP_ORDERS, variables, fetchPolicy: 'network-only' });
  }, [client, variables]);

  return {
    orders: useMemo(() => connection?.edges.map((edge) => edge.node) ?? [], [connection]),
    totalCount: connection?.totalCount ?? 0,
    filterKey: data ? JSON.stringify(variables.filter) : undefined,
    error,
    revalidate,
  };
};
