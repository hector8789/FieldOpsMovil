import type { ApolloCache } from '@apollo/client';
import { useMutation } from '@apollo/client/react';
import { randomUUID } from 'expo-crypto';
import { useCallback, useState } from 'react';

import {
  AddNoteEvidenceDocument,
  AddPhotoEvidenceDocument,
  EvidenceItemFragmentDoc,
  RequestPhotoUploadDocument,
  type EvidenceItemFragment,
} from '../graphql/generated';
import type { PickedPhoto, RecoveredPhoto } from '../services/photos';
import { useServices } from '../services/ServicesContext';

/** Agrega la evidencia al inicio de la orden, sin repetirla si la suscripción llegó antes. */
function prependEvidence(cache: ApolloCache, evidence: EvidenceItemFragment) {
  const added = cache.writeFragment({
    fragment: EvidenceItemFragmentDoc,
    fragmentName: 'EvidenceItem',
    data: evidence,
  });
  if (!added) return;
  cache.modify<{ evidence: { __ref: string }[] }>({
    id: cache.identify({ __typename: 'ServiceOrder', id: evidence.orderId }),
    fields: {
      evidence: (existing) => {
        const current = existing as { __ref: string }[];
        return current.some((item) => item.__ref === added.__ref) ? current : [added, ...current];
      },
    },
  });
}

export interface EvidenceDraft {
  /** Se conserva entre reintentos: el servidor la usa para no duplicar la evidencia. */
  idempotencyKey: string;
  text: string;
  photo: PickedPhoto | null;
}

export const newEvidenceDraft = (recovered?: RecoveredPhoto): EvidenceDraft => ({
  idempotencyKey: randomUUID(),
  text: recovered?.text ?? '',
  photo: recovered?.photo ?? null,
});

export function useAddEvidence(orderId: string) {
  const { photos, session } = useServices();
  const [sending, setSending] = useState(false);
  const [addNote] = useMutation(AddNoteEvidenceDocument);
  const [requestUpload] = useMutation(RequestPhotoUploadDocument);
  const [addPhoto] = useMutation(AddPhotoEvidenceDocument);

  const sendNote = useCallback(
    async (draft: EvidenceDraft) => {
      const user = session.get()?.user;
      const note = draft.text.trim();
      const capturedAt = new Date().toISOString();
      await addNote({
        variables: {
          input: { idempotencyKey: draft.idempotencyKey, orderId, note, capturedAt, visibleToClient: false },
        },
        optimisticResponse: {
          __typename: 'Mutation',
          addNoteEvidence: {
            __typename: 'Evidence',
            id: `pending:${draft.idempotencyKey}`,
            orderId,
            kind: 'NOTE',
            note,
            photoUrl: null,
            capturedAt,
            createdBy: { __typename: 'User', id: user?.id ?? '', fullName: user?.fullName ?? '' },
          },
        },
        update: (cache, { data }) => {
          if (data) prependEvidence(cache, data.addNoteEvidence);
        },
      });
    },
    [addNote, orderId, session],
  );

  const sendPhoto = useCallback(
    async (draft: EvidenceDraft, photo: PickedPhoto) => {
      const prepared = await photos.prepare(photo);
      const { data } = await requestUpload({
        variables: {
          input: { orderId, contentType: prepared.contentType, byteSize: prepared.blob.size },
        },
      });
      if (!data) throw new Error('El servidor no entregó una URL de subida');
      await photos.upload(data.requestPhotoUpload, prepared);
      await addPhoto({
        variables: {
          input: {
            idempotencyKey: draft.idempotencyKey,
            orderId,
            uploadId: data.requestPhotoUpload.uploadId,
            caption: draft.text.trim() || null,
            capturedAt: photo.capturedAt,
            visibleToClient: false,
          },
        },
        update: (cache, result) => {
          if (result.data) prependEvidence(cache, result.data.addPhotoEvidence);
        },
      });
    },
    [photos, requestUpload, addPhoto, orderId],
  );

  const send = useCallback(
    async (draft: EvidenceDraft) => {
      setSending(true);
      try {
        await (draft.photo ? sendPhoto(draft, draft.photo) : sendNote(draft));
      } finally {
        setSending(false);
      }
    },
    [sendNote, sendPhoto],
  );

  return { send, sending };
}
