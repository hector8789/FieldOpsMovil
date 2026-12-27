import type { ApolloLink } from '@apollo/client';
import { HttpLink } from '@apollo/client/link/http';
import { GraphQLWsLink } from '@apollo/client/link/subscriptions';
import { createClient } from 'graphql-ws';

import type { Session } from '../auth/session';

const REQUEST_TIMEOUT_MS = 15_000;

/** fetch con límite de tiempo: con mala señal, una petición puede quedar colgada minutos. */
const fetchWithTimeout: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, REQUEST_TIMEOUT_MS);
  init?.signal?.addEventListener('abort', abort);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', abort);
  }
};

export function createHttpTransport(url: string): ApolloLink {
  return new HttpLink({ uri: url, fetch: fetchWithTimeout });
}

export function createWebSocketTransport(
  url: string,
  session: Session,
  onReconnected: () => void,
): ApolloLink {
  let connectedBefore = false;

  return new GraphQLWsLink(
    createClient({
      url,
      lazy: true,
      retryAttempts: Infinity,
      shouldRetry: () => true,
      keepAlive: 20_000,
      connectionParams: async () => {
        const token = await session.getFreshAccessToken();
        return token ? { accessToken: token } : {};
      },
      on: {
        connected: () => {
          // Lo que cambió durante el corte no llega por la suscripción: hay que pedirlo.
          if (connectedBefore) onReconnected();
          connectedBefore = true;
        },
      },
    }),
  );
}
