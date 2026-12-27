import { ObservableCache } from '../apollo/cache';
import { createCachePersistence } from '../apollo/cachePersistence';
import type { SessionStorage } from '../auth/types';
import { AssignedOrdersDocument, OrderDetailDocument, type AssignedOrdersQueryVariables } from '../graphql/generated';
import { createMockServices } from '../mocks/createMockServices';
import { createMockBackend } from '../mocks/mockBackend';
import { getErrorCode } from '../utils/errors';
import { fakePhotos } from './helpers';

const listVariables: AssignedOrdersQueryVariables = { first: 5, sort: 'SCHEDULED_AT_ASC' };

async function signedIn() {
  const backend = createMockBackend({ latencyMs: 1 });
  const saved: SessionStorage = {
    load: async () => null,
    save: jest.fn(async () => undefined),
    clear: jest.fn(async () => undefined),
  };
  const services = createMockServices(backend, {
    photos: fakePhotos,
    sessionStorage: saved,
    retryDelayMs: 1,
  });
  await services.login(backend.demoCredentials.TECHNICIAN);
  backend.requests.length = 0;
  return { backend, services, storage: saved };
}

describe('renovación de sesión', () => {
  it('varias consultas con token vencido comparten una sola renovación', async () => {
    const { backend, services } = await signedIn();
    backend.expireAccessTokens();
    const results = await Promise.all([
      services.client.query({ query: AssignedOrdersDocument, variables: listVariables }),
      services.client.query({ query: OrderDetailDocument, variables: { id: 'order-1' } }),
      services.client.query({ query: OrderDetailDocument, variables: { id: 'order-2' } }),
    ]);
    expect(results.every((result) => result.data)).toBe(true);
    expect(backend.requests.filter((name) => name === 'RefreshSession')).toHaveLength(1);
  });

  it('cierra la sesión si el servidor rechaza el refresh token', async () => {
    const { backend, services, storage } = await signedIn();
    const current = services.session.get()!;
    await services.session.set({ ...current, refreshToken: 'ya-usado' });
    backend.expireAccessTokens();
    await expect(
      services.client.query({ query: AssignedOrdersDocument, variables: listVariables }),
    ).rejects.toThrow();
    expect(services.session.get()).toBeNull();
    expect(storage.clear).toHaveBeenCalled();
  });

  it('un fallo de red al renovar no cierra la sesión', async () => {
    const { backend, services } = await signedIn();
    const current = services.session.get()!;
    await services.session.set({ ...current, accessTokenExpiresAt: new Date(0).toISOString() });
    backend.setOnline(false);
    const error = await services.client
      .query({ query: AssignedOrdersDocument, variables: listVariables })
      .catch((cause: unknown) => cause);
    expect(getErrorCode(error)).toBe('NETWORK');
    expect(services.session.get()).not.toBeNull();
  });
});

describe('caché en disco', () => {
  it('guarda, restaura y borra', async () => {
    jest.useFakeTimers();
    const disk = new Map<string, string>();
    const storage = {
      getItem: async (key: string) => disk.get(key) ?? null,
      setItem: async (key: string, value: string) => void disk.set(key, value),
      removeItem: async (key: string) => void disk.delete(key),
    };
    const first = new ObservableCache();
    const persistence = createCachePersistence(first, storage);
    first.restore({ 'User:1': { __typename: 'User', id: '1' } });
    first.evict({ id: 'User:2' });
    first.modify({ id: 'User:1', fields: { id: () => '1b' } });
    await jest.advanceTimersByTimeAsync(1_500);
    expect(disk.size).toBe(1);

    const second = new ObservableCache();
    const restored = createCachePersistence(second, storage);
    await restored.restore();
    expect(second.extract()).toEqual(first.extract());

    await persistence.purge();
    expect(disk.size).toBe(0);
    jest.useRealTimers();
  });
});
