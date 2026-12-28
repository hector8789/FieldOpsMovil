import { NetworkStatus, type OperationVariables, type TypedDocumentNode } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { useCallback } from 'react';

export const PAGE_SIZE = 15;
export const MAX_PAGE = 100;

interface Connection<Node> {
  totalCount: number;
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  edges: { node: Node }[];
}
type PageVariables = OperationVariables & { first: number; after?: string | null | undefined };

export interface PagedList<Node> {
  items: Node[];
  totalCount: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: Error | undefined;
  loadMore: () => Promise<void>;
  /** Vuelve a pedir las filas ya cargadas sin perder la posición. */
  revalidate: () => Promise<void>;
}

/** Lista paginada por cursor. La caché acumula las páginas (ver `lib/cache.ts`). */
export const usePagedList = <Data, Variables extends PageVariables, Node>(
  query: TypedDocumentNode<Data, Variables>,
  variables: Variables,
  select: (data: Data) => Connection<Node>,
): PagedList<Node> => {
  const result = useQuery<Data, PageVariables>(query as unknown as TypedDocumentNode<Data, PageVariables>, {
    variables,
    notifyOnNetworkStatusChange: true,
  });
  const { previousData, error, networkStatus, fetchMore, client } = result;
  const data = result.data as Data | undefined;
  const current = data && select(data);
  const shown = current ?? (previousData && select(previousData as Data));
  const loaded = current?.edges.length ?? 0;
  const endCursor = current?.pageInfo.endCursor;

  const loadMore = useCallback(async () => {
    if (endCursor) await fetchMore({ variables: { after: endCursor } });
  }, [endCursor, fetchMore]);

  const revalidate = useCallback(async () => {
    // `first` no forma parte de la clave de la lista, así que esto la reemplaza en la caché.
    const first = Math.min(MAX_PAGE, Math.max(PAGE_SIZE, loaded));
    await client.query({ query, variables: { ...variables, first }, fetchPolicy: 'network-only' });
  }, [client, loaded, query, variables]);

  return {
    items: shown?.edges.map((edge) => edge.node) ?? [],
    totalCount: shown?.totalCount ?? 0,
    hasMore: current?.pageInfo.hasNextPage ?? false,
    loading: networkStatus === NetworkStatus.loading || networkStatus === NetworkStatus.setVariables,
    loadingMore: networkStatus === NetworkStatus.fetchMore,
    error,
    loadMore,
    revalidate,
  };
};
