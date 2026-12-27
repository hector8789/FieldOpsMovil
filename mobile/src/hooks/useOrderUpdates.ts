import { useSubscription } from '@apollo/client/react';

import { AssignedOrdersDocument, ServiceOrderChangedDocument } from '../graphql/generated';

/**
 * Escucha los cambios de las órdenes del técnico mientras haya sesión. La orden que llega
 * se normaliza sola en la caché; aquí solo se atiende lo que mueve la lista.
 */
export function useOrderUpdates() {
  useSubscription(ServiceOrderChangedDocument, {
    onData: ({ client, data: { data } }) => {
      const change = data?.serviceOrderChanged;
      if (!change) return;

      if (!change.order) {
        client.cache.evict({
          id: client.cache.identify({ __typename: 'ServiceOrder', id: change.orderId }),
        });
        client.cache.gc();
      }
      if (!change.order || change.type === 'ASSIGNED' || change.type === 'CREATED') {
        void client.refetchQueries({ include: [AssignedOrdersDocument] });
      }
    },
  });
}
