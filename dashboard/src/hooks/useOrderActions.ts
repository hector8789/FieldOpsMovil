import { useMutation } from '@apollo/client/react';
import { useState } from 'react';
import type { OrderFieldsFragment, OrderPriority, OrderStatus } from '../graphql/generated/graphql';
import { ASSIGN_TECHNICIAN, CHANGE_LOCATION, CHANGE_PRIORITY, CHANGE_STATUS, SHARE_EVIDENCE } from '../graphql/operations';
import { errorCode, errorMessage } from '../lib/errors';
import type { Position } from '../lib/mapGroups';

interface Technician {
  id: string;
  fullName: string;
}

/**
 * Cambios sobre una orden con UI optimista: la fila y el detalle cambian al
 * instante, y Apollo los revierte solo si el servidor rechaza la mutación.
 */
export const useOrderActions = (onSettled: () => void, onConflict: () => void) => {
  const [error, setError] = useState<string | null>(null);
  const [mutateStatus, status] = useMutation(CHANGE_STATUS);
  const [mutateTechnician, technician] = useMutation(ASSIGN_TECHNICIAN);
  const [mutatePriority, priority] = useMutation(CHANGE_PRIORITY);
  const [mutateLocation, location] = useMutation(CHANGE_LOCATION);
  const [mutateEvidence, evidence] = useMutation(SHARE_EVIDENCE);

  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    setError(null);
    try {
      await action();
      onSettled();
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      if (errorCode(cause) === 'VERSION_CONFLICT') onConflict();
      return false;
    }
  };
  // Hasta que el servidor responda no se sabe qué transiciones siguen.
  const optimistic = (order: OrderFieldsFragment, changes: Partial<OrderFieldsFragment>): OrderFieldsFragment => ({
    ...order, availableTransitions: [], updatedAt: new Date().toISOString(), version: order.version + 1, ...changes,
  });
  const base = (order: OrderFieldsFragment) => ({ orderId: order.id, expectedVersion: order.version });

  return {
    error,
    busy: status.loading || technician.loading || priority.loading || location.loading || evidence.loading,
    changeStatus: (order: OrderFieldsFragment, next: OrderStatus, note?: string) =>
      run(() => mutateStatus({
        variables: { input: { ...base(order), status: next, ...(note && { note }) } },
        optimisticResponse: { changeOrderStatus: optimistic(order, { status: next }) },
      })),
    assign: (order: OrderFieldsFragment, next: Technician | null) =>
      run(() => mutateTechnician({
        variables: { input: { ...base(order), technicianId: next?.id ?? null } },
        optimisticResponse: {
          assignTechnician: optimistic(order, {
            status: next ? 'ASSIGNED' : 'NEW',
            assignedTechnician: next,
          }),
        },
      })),
    changePriority: (order: OrderFieldsFragment, next: OrderPriority) =>
      run(() => mutatePriority({
        variables: { input: { ...base(order), priority: next } },
        optimisticResponse: {
          updateServiceOrder: optimistic(order, { priority: next, availableTransitions: order.availableTransitions }),
        },
      })),
    /** Solo mueve el pin: la dirección escrita no cambia. */
    placeOnMap: (order: OrderFieldsFragment, [latitude, longitude]: Position) => {
      const next = { address: order.location.address, latitude, longitude };
      return run(() => mutateLocation({
        variables: { input: { ...base(order), location: next } },
        optimisticResponse: {
          updateServiceOrder: optimistic(order, { location: next, availableTransitions: order.availableTransitions }),
        },
      }));
    },
    shareEvidence: (evidenceId: string, visibleToClient: boolean) => {
      // Con `__typename`, Apollo encuentra la evidencia normalizada y la casilla cambia al momento.
      const setEvidenceVisibility = { __typename: 'Evidence' as const, id: evidenceId, visibleToClient };
      return run(() => mutateEvidence({
        variables: { evidenceId, visibleToClient },
        optimisticResponse: { setEvidenceVisibility },
      }));
    },
  };
};
