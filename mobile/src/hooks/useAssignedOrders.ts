import { NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { useCallback, useMemo } from 'react';

import {
  AssignedOrdersDocument,
  type OrderPriority,
  type OrderSort,
  type OrderStatus,
} from '../graphql/generated';

export const PAGE_SIZE = 10;
const MIN_SEARCH_LENGTH = 2;

export interface OrderFilters {
  search: string;
  statuses: OrderStatus[];
  priorities: OrderPriority[];
  sort: OrderSort;
}

export function useAssignedOrders({ search, statuses, priorities, sort }: OrderFilters) {
  const term = search.trim();
  // La clave de caché incluye el filtro: se ordena para que el orden de los toques no importe.
  const variables = useMemo(
    () => ({
      first: PAGE_SIZE,
      sort,
      filter: {
        ...(term.length >= MIN_SEARCH_LENGTH ? { search: term } : {}),
        ...(statuses.length ? { statuses: [...statuses].sort() } : {}),
        ...(priorities.length ? { priorities: [...priorities].sort() } : {}),
      },
    }),
    [term, statuses, priorities, sort],
  );

  const { data, error, networkStatus, refetch, fetchMore } = useQuery(AssignedOrdersDocument, {
    variables,
    notifyOnNetworkStatusChange: true,
  });

  const connection = data?.serviceOrders;

  const orders = useMemo(() => {
    const nodes = connection?.edges.map((edge) => edge.node) ?? [];
    // Tras un cambio de estatus la orden puede ya no cumplir el filtro. Se oculta al
    // leer, no en la caché: si el cambio optimista se revierte, reaparece sola.
    return statuses.length ? nodes.filter((order) => statuses.includes(order.status)) : nodes;
  }, [connection, statuses]);

  const hidden = (connection?.edges.length ?? 0) - orders.length;
  const pageInfo = connection?.pageInfo;
  const idle = networkStatus === NetworkStatus.ready || networkStatus === NetworkStatus.error;

  const loadMore = useCallback(() => {
    if (!idle || !pageInfo?.hasNextPage) return;
    // El error queda en `error`; aquí solo se evita una promesa sin manejar.
    fetchMore({ variables: { after: pageInfo.endCursor } }).catch(() => undefined);
  }, [idle, pageInfo, fetchMore]);

  const reload = useCallback(() => {
    refetch().catch(() => undefined);
  }, [refetch]);

  return {
    orders,
    totalCount: connection ? connection.totalCount - hidden : 0,
    hasData: Boolean(connection),
    hasNextPage: Boolean(pageInfo?.hasNextPage),
    error,
    loadingMore: networkStatus === NetworkStatus.fetchMore,
    refreshing: networkStatus === NetworkStatus.refetch,
    loadMore,
    reload,
  };
}
