import { useMutation } from '@apollo/client/react';
import { randomUUID } from 'expo-crypto';
import { useCallback, useState } from 'react';

import {
  AssignedOrdersDocument,
  CreateServiceOrderDocument,
  type CreateServiceOrderInput,
} from '../graphql/generated';

type RequestDraft = Pick<CreateServiceOrderInput, 'title' | 'description' | 'location'>;

/** Crea una solicitud del cliente. El servidor le pone su Customer, y un admin la prioridad y el técnico. */
export function useCreateRequest() {
  // Se conserva entre reintentos: si la primera respuesta se perdió, no se crea otra orden.
  const [idempotencyKey] = useState(randomUUID);
  const [mutate, { loading }] = useMutation(CreateServiceOrderDocument, {
    refetchQueries: [AssignedOrdersDocument],
  });

  const create = useCallback(
    async (draft: RequestDraft): Promise<string> => {
      const { data } = await mutate({ variables: { input: { idempotencyKey, ...draft } } });
      if (!data) throw new Error('Respuesta vacía al crear la solicitud');
      return data.createServiceOrder.id;
    },
    [mutate, idempotencyKey],
  );

  return { create, saving: loading };
}
