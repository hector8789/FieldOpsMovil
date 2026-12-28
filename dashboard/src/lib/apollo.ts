import { ApolloClient, ApolloLink, CombinedGraphQLErrors, HttpLink, Observable } from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { ErrorLink } from '@apollo/client/link/error';
import { RetryLink } from '@apollo/client/link/retry';
import { GraphQLWsLink } from '@apollo/client/link/subscriptions';
import { getMainDefinition } from '@apollo/client/utilities';
import { createClient } from 'graphql-ws';
import { REFRESH_SESSION } from '../graphql/operations';
import { createCache } from './cache';
import { connection } from './connection';
import { errorCode } from './errors';
import { session, type Tokens } from './session';

// Con una ruta como /graphql, la API está en el mismo sitio que el panel.
const HTTP_URL = new URL(import.meta.env.VITE_GRAPHQL_URL ?? 'http://localhost:4000/graphql', window.location.href).href;
const WS_URL = import.meta.env.VITE_WS_URL ?? HTTP_URL.replace(/^http/, 'ws');
const PUBLIC_OPERATIONS = new Set(['Login', 'RefreshSession', 'Logout']);

// Cliente aparte para renovar la sesión, sin los enlaces que dependen de ella.
const authClient = new ApolloClient({ cache: createCache(), link: new HttpLink({ uri: HTTP_URL }) });

const refresh = async (refreshToken: string): Promise<Tokens | null> => {
  try {
    const { data } = await authClient.mutate({
      mutation: REFRESH_SESSION, variables: { refreshToken }, fetchPolicy: 'no-cache',
    });
    return data?.refreshSession ?? null;
  } catch (error) {
    // Un corte de red no cierra la sesión; un rechazo del servidor sí.
    if (CombinedGraphQLErrors.is(error)) return null;
    throw error;
  }
};
const validToken = (): Promise<string | null> => session.getValidAccessToken(refresh);

const authLink = new SetContextLink(async (previous, operation) => {
  if (PUBLIC_OPERATIONS.has(operation.operationName ?? '')) return previous;
  const token = await validToken();
  return { ...previous, headers: { ...previous.headers, ...(token && { authorization: `Bearer ${token}` }) } };
});

/** Si el servidor rechaza el token, renueva la sesión y repite la operación una vez. */
const errorLink = new ErrorLink(({ error, operation, forward }) => {
  if (errorCode(error) !== 'UNAUTHENTICATED') return;
  if (PUBLIC_OPERATIONS.has(operation.operationName ?? '') || operation.getContext().retriedAuth) return;
  session.invalidateAccess();
  operation.setContext({ retriedAuth: true });
  return new Observable((observer) => {
    const subscription = forward(operation).subscribe(observer);
    return () => subscription.unsubscribe();
  });
});

/** Repetir una mutación es seguro solo si el servidor puede reconocer el reintento. */
const isSafeToRepeat = (operation: ApolloLink.Operation): boolean => {
  if (!isKind(operation.query, 'mutation')) return true;
  const input: unknown = operation.variables.input;
  return typeof input === 'object' && input !== null && ('expectedVersion' in input || 'idempotencyKey' in input);
};

const retryLink = new RetryLink({
  delay: { initial: 300, max: 5_000, jitter: true },
  attempts: { max: 4, retryIf: (error, operation) => !CombinedGraphQLErrors.is(error) && isSafeToRepeat(operation) },
});

const wsClient = createClient({
  url: WS_URL,
  retryAttempts: Infinity,
  shouldRetry: () => true,
  keepAlive: 10_000,
  connectionParams: async () => {
    const token = await validToken();
    return token ? { accessToken: token } : {};
  },
  on: {
    connecting: () => connection.set(connection.get() === 'offline' ? 'offline' : 'connecting'),
    connected: () => connection.set('live'),
    closed: (event) => {
      // 1000: el propio panel cerró porque ninguna pantalla escucha. No es un corte.
      if (event instanceof CloseEvent && event.code === 1000) {
        connection.reset();
        return;
      }
      // 4403: el servidor cerró porque el token venció. Al reconectar se pide otro.
      if (event instanceof CloseEvent && event.code === 4403) session.invalidateAccess();
      connection.set('offline');
    },
  },
});

function isKind(query: Parameters<typeof getMainDefinition>[0], kind: string): boolean {
  const definition = getMainDefinition(query);
  return definition.kind === 'OperationDefinition' && definition.operation === kind;
}

export const client = new ApolloClient({
  cache: createCache(),
  link: ApolloLink.split(
    ({ query }) => isKind(query, 'subscription'),
    new GraphQLWsLink(wsClient),
    ApolloLink.from([errorLink, retryLink, authLink, new HttpLink({ uri: HTTP_URL })]),
  ),
  defaultOptions: { watchQuery: { fetchPolicy: 'cache-and-network' } },
});

export const disconnectLive = (): void => {
  wsClient.terminate();
  connection.reset();
};
