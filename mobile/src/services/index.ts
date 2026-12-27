import AsyncStorage from '@react-native-async-storage/async-storage';

import { createHttpTransport, createWebSocketTransport } from '../apollo/transport';
import { sessionStorage } from '../auth/sessionStorage';
import { config } from '../config';
import { createMockBackend } from '../mocks/mockBackend';
import { createMockServices } from '../mocks/createMockServices';
import { createServices, type AppServices } from './createServices';
import { photoService } from './photos';

export function createAppServices(): AppServices {
  if (config.useMocks) return createMockServices(createMockBackend(), { photos: photoService });

  return createServices({
    sessionStorage,
    cacheStorage: AsyncStorage,
    photos: photoService,
    httpLink: createHttpTransport(config.graphqlUrl),
    createSubscriptionLink: (session, onReconnected) =>
      createWebSocketTransport(config.graphqlWsUrl, session, onReconnected),
  });
}
