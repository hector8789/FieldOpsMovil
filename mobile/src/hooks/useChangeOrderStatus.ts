import { useMutation } from '@apollo/client/react';
import { useCallback } from 'react';

import { useNotice } from '../components/NoticeProvider';
import {
  ChangeOrderStatusDocument,
  OrderDetailDocument,
  type OrderDetailFragment,
  type OrderStatus,
} from '../graphql/generated';
import { getErrorCode, getErrorMessage, isTransientError } from '../utils/errors';

/**
 * Cambia el estatus con UI optimista. La orden normalizada se actualiza en la caché al
 * momento, así que lista y detalle cambian juntos. Si el servidor rechaza el cambio o se
 * agotan los reintentos, Apollo descarta la capa optimista y ambos vuelven al valor real.
 */
export function useChangeOrderStatus() {
  const { showError, dismiss } = useNotice();
  const [mutate, { loading, client }] = useMutation(ChangeOrderStatusDocument);

  const changeStatus = useCallback(
    async function change(
      order: OrderDetailFragment,
      status: OrderStatus,
      note?: string,
    ): Promise<void> {
      dismiss();
      try {
        await mutate({
          variables: {
            input: { orderId: order.id, expectedVersion: order.version, status, note: note ?? null },
          },
          optimisticResponse: {
            __typename: 'Mutation',
            // Sin transiciones hasta que responda el servidor: él decide qué sigue.
            changeOrderStatus: { ...order, status, availableTransitions: [] },
          },
        });
      } catch (error) {
        const code = getErrorCode(error);
        if (code === 'VERSION_CONFLICT' || code === 'INVALID_TRANSITION' || code === 'NOT_FOUND') {
          await client
            .query({
              query: OrderDetailDocument,
              variables: { id: order.id },
              fetchPolicy: 'network-only',
            })
            .catch(() => undefined);
        }
        showError({
          message: `No se cambió el estatus. ${getErrorMessage(error)}`,
          ...(isTransientError(error)
            ? { actionLabel: 'Reintentar', onAction: () => void change(order, status, note) }
            : {}),
        });
      }
    },
    [mutate, client, showError, dismiss],
  );

  return { changeStatus, saving: loading };
}
