import { useMemo } from 'react';
import type { OrderPriority, OrderStatus, OrdersQueryVariables } from '../graphql/generated/graphql';
import { ORDERS } from '../graphql/operations';
import { ACTIVE_STATUSES } from '../lib/labels';
import { PAGE_SIZE, usePagedList } from './usePagedList';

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

export const useOrders = (filter: OrderFilterState) => {
  const variables = useMemo(() => toVariables(filter), [filter]);
  const { items, ...list } = usePagedList(ORDERS, variables, (data) => data.serviceOrders);
  return { orders: items, ...list };
};
