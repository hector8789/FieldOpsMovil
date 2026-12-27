import { render, screen, userEvent } from '@testing-library/react-native';

import { App } from '../App';
import { createMockBackend } from '../mocks/mockBackend';
import { createMockServices } from '../mocks/createMockServices';
import type { PhotoService } from '../services/photos';

export const fakePhotos: PhotoService = {
  pick: async () => ({ uri: 'file:///foto.heic', capturedAt: '2027-01-10T10:00:00.000Z' }),
  recover: async () => null,
  prepare: async () => ({
    uri: 'file:///foto.jpg',
    blob: { size: 2048 } as Blob,
    contentType: 'image/jpeg',
  }),
  upload: async () => undefined,
};

export function setup({ latencyMs = 5, photos = fakePhotos } = {}) {
  const backend = createMockBackend({ latencyMs });
  const services = createMockServices(backend, { photos, retryDelayMs: 5 });
  return { backend, services, user: userEvent.setup() };
}

/** Abre la app con la sesión iniciada y espera la primera página. */
export async function openOrders(options?: Parameters<typeof setup>[0]) {
  const context = setup(options);
  await render(<App services={context.services} />);
  await context.user.press(
    await screen.findByRole('button', { name: 'Entrar como técnico' }),
  );
  await screen.findByText('Fuga en cuarto de máquinas');
  return context;
}

/** Lo mismo con la cuenta del cliente. */
export async function openAsClient(options?: Parameters<typeof setup>[0]) {
  const context = setup(options);
  await render(<App services={context.services} />);
  await context.user.press(await screen.findByRole('button', { name: 'Entrar como cliente' }));
  await screen.findByRole('button', { name: 'Solicitar servicio' });
  return context;
}

export async function openOrder(title: string, options?: Parameters<typeof setup>[0]) {
  const context = await openOrders(options);
  await context.user.press(screen.getByText(title));
  await screen.findByRole('header', { name: title });
  return context;
}
