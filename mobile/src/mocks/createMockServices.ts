import { ApolloLink } from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';

import type { KeyValueStorage } from '../apollo/cachePersistence';
import type { SessionStorage } from '../auth/types';
import { createServices, type AppServices } from '../services/createServices';
import type { PhotoService } from '../services/photos';
import type { MockBackend } from './mockBackend';

/** El servidor simulado se reinicia con la app, así que no tiene sentido guardar nada en disco. */
const noSessionStorage: SessionStorage = {
  load: async () => null,
  save: async () => undefined,
  clear: async () => undefined,
};
const noCacheStorage: KeyValueStorage = {
  getItem: async () => null,
  setItem: async () => undefined,
  removeItem: async () => undefined,
};

interface MockServiceOptions {
  photos: PhotoService;
  sessionStorage?: SessionStorage;
  cacheStorage?: KeyValueStorage;
  retryDelayMs?: number;
}

export function createMockServices(
  backend: MockBackend,
  { photos, sessionStorage, cacheStorage, retryDelayMs }: MockServiceOptions,
): AppServices {
  return createServices({
    sessionStorage: sessionStorage ?? noSessionStorage,
    cacheStorage: cacheStorage ?? noCacheStorage,
    photos: { ...photos, ...backend.photos },
    httpLink: backend.link,
    createSubscriptionLink: (session) =>
      ApolloLink.from([
        new SetContextLink(async () => ({
          headers: { authorization: `Bearer ${await session.getFreshAccessToken()}` },
        })),
        backend.link,
      ]),
    mock: backend,
    retryDelayMs,
  });
}
