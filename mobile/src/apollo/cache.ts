import { InMemoryCache } from '@apollo/client';
import type { InMemoryCacheConfig } from '@apollo/client/cache';
import { relayStylePagination } from '@apollo/client/utilities';

const cacheConfig: InMemoryCacheConfig = {
  typePolicies: {
    Query: {
      fields: {
        // Una lista por combinación de filtro y orden. Las páginas se unen por cursor.
        serviceOrders: relayStylePagination(['filter', 'sort']),
        // La orden pedida por id se resuelve desde la entidad normalizada, si ya está completa.
        serviceOrder: {
          read: (existing, { args, toReference }) =>
            existing ?? toReference({ __typename: 'ServiceOrder', id: args?.id }),
        },
      },
    },
    ServiceOrder: {
      fields: {
        // El servidor manda siempre la lista completa: se reemplaza, no se une.
        availableTransitions: { merge: false },
        evidence: { merge: false },
        events: { merge: false },
        location: { merge: true },
      },
    },
  },
};

/** InMemoryCache que avisa cuando cambia, para poder guardarla en disco. */
export class ObservableCache extends InMemoryCache {
  onChange: (() => void) | null = null;

  constructor() {
    super(cacheConfig);
  }

  protected override broadcastWatches(
    ...args: Parameters<InMemoryCache['broadcastWatches']>
  ): void {
    super.broadcastWatches(...args);
    this.onChange?.();
  }
}
