import { ApolloProvider } from '@apollo/client/react';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';

import type { SessionData } from '../auth/types';
import type { AppServices } from './createServices';

const ServicesContext = createContext<AppServices | null>(null);

export function useServices(): AppServices {
  const services = use(ServicesContext);
  if (!services) throw new Error('useServices necesita ServicesProvider');
  return services;
}

export function ServicesProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  return (
    <ServicesContext value={services}>
      <ApolloProvider client={services.client}>{children}</ApolloProvider>
    </ServicesContext>
  );
}

const ViewerContext = createContext<SessionData['user'] | null>(null);

export const ViewerProvider = ViewerContext;

/** Quien tiene la sesión abierta. Solo dentro de las pantallas con sesión. */
export function useViewer(): SessionData['user'] {
  const viewer = use(ViewerContext);
  if (!viewer) throw new Error('useViewer necesita ViewerProvider');
  return viewer;
}

export type AuthState =
  | { status: 'restoring' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; user: SessionData['user'] };

/** Restaura sesión y caché al abrir, y borra los datos locales al cerrar sesión. */
export function useAuthState(): AuthState {
  const { client, session, persistence } = useServices();
  const [state, setState] = useState<AuthState>({ status: 'restoring' });

  useEffect(() => {
    let active = true;

    const unsubscribe = session.subscribe((data) => {
      if (!active) return;
      setState(data ? { status: 'signedIn', user: data.user } : { status: 'signedOut' });
      if (!data) {
        void client.clearStore().then(() => persistence.purge());
      }
    });

    // La caché se restaura antes de publicar la sesión: la lista abre con datos.
    void persistence
      .restore()
      .then(() => session.restore())
      .then((data) => {
        if (active && !data) setState({ status: 'signedOut' });
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [client, session, persistence]);

  return state;
}
