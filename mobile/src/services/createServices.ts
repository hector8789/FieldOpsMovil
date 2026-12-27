import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';

import { ObservableCache } from '../apollo/cache';
import {
  createCachePersistence,
  type CachePersistence,
  type KeyValueStorage,
} from '../apollo/cachePersistence';
import { createApolloClient } from '../apollo/client';
import { createSession, type Session } from '../auth/session';
import { isAppRole, type AppRole, type SessionStorage } from '../auth/types';
import {
  LoginDocument,
  LogoutDocument,
  RefreshSessionDocument,
  type LoginInput,
} from '../graphql/generated';
import type { PhotoService } from './photos';

/** Control del servidor simulado. Null cuando la app habla con un servidor real. */
export interface MockControls {
  demoCredentials: Record<AppRole, LoginInput>;
  isOnline: () => boolean;
  setOnline: (online: boolean) => void;
}

export interface AppServices {
  client: ApolloClient;
  session: Session;
  persistence: CachePersistence;
  photos: PhotoService;
  mock: MockControls | null;
  login: (input: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
}

/** El administrador trabaja en el panel web, así que no entra aquí. */
export class WrongRoleError extends Error {
  constructor() {
    super('Esta app es para técnicos y clientes. Entra al panel web con tu cuenta.');
    this.name = 'WrongRoleError';
  }
}

interface ServiceOptions {
  httpLink: ApolloLink;
  createSubscriptionLink: (session: Session, onReconnected: () => void) => ApolloLink;
  sessionStorage: SessionStorage;
  cacheStorage: KeyValueStorage;
  photos: PhotoService;
  mock?: MockControls | null;
  retryDelayMs?: number;
}

export function createServices(options: ServiceOptions): AppServices {
  // Las operaciones públicas van por un cliente aparte: sin token, sin reintentos y sin caché.
  const authClient = new ApolloClient({ link: options.httpLink, cache: new InMemoryCache() });

  const revoke = (refreshToken: string) =>
    authClient
      .mutate({ mutation: LogoutDocument, variables: { refreshToken }, fetchPolicy: 'no-cache' })
      .catch(() => undefined);

  const session = createSession({
    storage: options.sessionStorage,
    requestRefresh: async (refreshToken) => {
      const { data } = await authClient.mutate({
        mutation: RefreshSessionDocument,
        variables: { refreshToken },
        fetchPolicy: 'no-cache',
      });
      if (!data) throw new Error('Respuesta vacía al renovar la sesión');
      return data.refreshSession;
    },
  });

  const cache = new ObservableCache();
  const persistence = createCachePersistence(cache, options.cacheStorage);
  const client = createApolloClient({
    cache,
    session,
    httpLink: options.httpLink,
    subscriptionLink: options.createSubscriptionLink(session, () => {
      void client.refetchQueries({ include: 'active' });
    }),
    retryDelayMs: options.retryDelayMs,
  });

  return {
    client,
    session,
    persistence,
    photos: options.photos,
    mock: options.mock ?? null,
    async login(input) {
      const { data } = await authClient.mutate({
        mutation: LoginDocument,
        variables: { input },
        fetchPolicy: 'no-cache',
      });
      if (!data) throw new Error('Respuesta vacía al iniciar sesión');
      if (!isAppRole(data.login.user.role)) {
        void revoke(data.login.refreshToken);
        throw new WrongRoleError();
      }
      await session.set(data.login);
    },
    async logout() {
      const refreshToken = session.get()?.refreshToken;
      await session.clear();
      if (refreshToken) void revoke(refreshToken);
    },
  };
}
