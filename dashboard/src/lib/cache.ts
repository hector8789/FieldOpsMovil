import { InMemoryCache } from '@apollo/client';
import { relayStylePagination } from '@apollo/client/utilities';

/**
 * Caché normalizada. Cada orden se guarda una sola vez como `ServiceOrder:<id>`,
 * así que un evento de la suscripción actualiza la tabla y el detalle a la vez.
 */
export const createCache = (): InMemoryCache =>
  new InMemoryCache({
    typePolicies: {
      Query: {
        fields: {
          // Una lista por combinación de filtro y orden; las páginas se acumulan.
          serviceOrders: relayStylePagination(['filter', 'sort']),
          customers: relayStylePagination(['search', 'isActive']),
          users: relayStylePagination(['filter']),
        },
      },
      ServiceOrder: {
        fields: {
          availableTransitions: { merge: false },
          events: { merge: false },
          evidence: { merge: false },
        },
      },
      DashboardMetrics: { merge: true },
    },
  });
