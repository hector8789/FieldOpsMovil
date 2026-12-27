import { NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { useCallback, useMemo } from 'react';
import type { OrderFieldsFragment, OrderPriority, OrderStatus, OrdersQueryVariables } from '../graphql/generated/graphql';
import { ORDERS } from '../graphql/operations';
import { ACTIVE_STATUSES } from '../lib/labels';

export const PAGE_SIZE = 15;
const MAX_PAGE = 100;

export interface OrderFilterState {
  search: string;
  status: OrderStatus | 'ACTIVE' | 'ALL';
  priority: OrderPriority | 'ALL';
  technicianId: string;
}
export const INITIAL_FILTER: OrderFilterState = { search: '', status: 'ACTIVE', priority: 'ALL', technicianId: '' };

export const toVariables = ({ search, status, priority, technicianId }: OrderFilterState): OrdersQueryVariables => {
  const text = search.trim();
  return {
    first: PAGE_SIZE,
    sort: 'PRIORITY_DESC',
    filter: {
      ...(status === 'ACTIVE' && { statuses: ACTIVE_STATUSES }),
      ...(status !== 'ACTIVE' && status !== 'ALL' && { statuses: [status] }),
      ...(priority !== 'ALL' && { priorities: [priority] }),
      ...(technicianId && { technicianId }),
      ...(text.length >= 2 && { search: text }),
    },
  };
};

interface UseOrders {
  orders: OrderFieldsFragment[];
  totalCount: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: Error | undefined;
  loadMore: () => Promise<void>;
  /** Vuelve a pedir las filas ya cargadas sin perder la posición. */
  revalidate: () => Promise<void>;
}

export const useOrders = (filter: OrderFilterState): UseOrders => {
  const variables = useMemo(() => toVariables(filter), [filter]);
  const { data, previousData, error, networkStatus, fetchMore, client } = useQuery(ORDERS, {
    variables,
    notifyOnNetworkStatusChange: true,
  });
  const connection = (data ?? previousData)?.serviceOrders;
  const loaded = data?.serviceOrders.edges.length ?? 0;
  const endCursor = data?.serviceOrders.pageInfo.endCursor;

  const loadMore = useCallback(async () => {
    if (endCursor) await fetchMore({ variables: { after: endCursor } });
  }, [endCursor, fetchMore]);

  const revalidate = useCallback(async () => {
    // `first` no forma parte de la clave de la lista, así que esto la reemplaza en la caché.
    const first = Math.min(MAX_PAGE, Math.max(PAGE_SIZE, loaded));
    await client.query({ query: ORDERS, variables: { ...variables, first }, fetchPolicy: 'network-only' });
  }, [client, loaded, variables]);

  return {
    orders: connection?.edges.map((edge) => edge.node) ?? [],
    totalCount: connection?.totalCount ?? 0,
    hasMore: data?.serviceOrders.pageInfo.hasNextPage ?? false,
    loading: networkStatus === NetworkStatus.loading || networkStatus === NetworkStatus.setVariables,
    loadingMore: networkStatus === NetworkStatus.fetchMore,
    error,
    loadMore,
    revalidate,
  };
};
