import { useQuery } from '@apollo/client/react';
import { useEffect } from 'react';
import type { CustomerFieldsFragment } from '../graphql/generated/graphql';
import { CUSTOMERS } from '../graphql/operations';
import { MAX_PAGE } from './usePagedList';

const NONE: CustomerFieldsFragment[] = [];

/** Todos los clientes activos, para elegir uno. Pide las páginas que hagan falta. */
export const useActiveCustomers = (options: { skip?: boolean } = {}) => {
  const { data, error, refetch, fetchMore } = useQuery(CUSTOMERS, {
    variables: { first: MAX_PAGE, isActive: true },
    skip: options.skip ?? false,
  });
  const next = data?.customers.pageInfo.hasNextPage ? data.customers.pageInfo.endCursor : null;
  useEffect(() => {
    // Si una página falla, quedan las anteriores; al reabrir el formulario se vuelve a intentar.
    if (next) void fetchMore({ variables: { after: next } }).catch(() => undefined);
  }, [next, fetchMore]);
  return { customers: data?.customers.edges.map((e) => e.node) ?? NONE, error, refetch };
};
