import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { EvidenceItemFragment } from '../graphql/generated';
import { newEvidenceDraft, useAddEvidence } from '../hooks/useAddEvidence';
import { PhotoPermissionError, type PhotoSource, type RecoveredPhoto } from '../services/photos';
import { useServices } from '../services/ServicesContext';
import { colors, radius, spacing, typography } from '../theme';
import { getErrorMessage } from '../utils/errors';
import { formatDateTime } from '../utils/labels';
import { Button } from './Button';
import { TextField } from './TextField';

interface EvidenceSectionProps {
  orderId: string;
  evidence: readonly EvidenceItemFragment[];
  recovered?: RecoveredPhoto;
  /** El cliente ve lo que se comparte con él, pero no agrega. */
  readOnly?: boolean;
}

export function EvidenceSection({ orderId, evidence, recovered, readOnly = false }: EvidenceSectionProps) {
  return (
    <View style={styles.section}>
      {readOnly ? null : <EvidenceComposer orderId={orderId} recovered={recovered} />}
      {evidence.length === 0 ? (
        <Text style={styles.muted}>
          {readOnly
            ? 'Cuando compartan fotos o notas del trabajo, aparecerán aquí.'
            : 'Todavía no hay evidencias en esta orden.'}
        </Text>
      ) : (
        evidence.map((item) => <EvidenceItem key={item.id} item={item} />)
      )}
    </View>
  );
}

function EvidenceComposer({ orderId, recovered }: Pick<EvidenceSectionProps, 'orderId' | 'recovered'>) {
  const { photos } = useServices();
  const { send, sending } = useAddEvidence(orderId);
  const [draft, setDraft] = useState(() => newEvidenceDraft(recovered));
  const [error, setError] = useState<string | null>(null);

  const pickPhoto = async (source: PhotoSource) => {
    setError(null);
    try {
      const photo = await photos.pick(source, { orderId, text: draft.text });
      if (photo) setDraft((current) => ({ ...current, photo }));
    } catch (cause) {
      setError(
        cause instanceof PhotoPermissionError
          ? 'Permite el uso de la cámara en los ajustes del teléfono, o elige una foto de la galería.'
          : 'No se pudo abrir la foto. Intenta con otra.',
      );
    }
  };

  const submit = async () => {
    setError(null);
    try {
      await send(draft);
      setDraft(newEvidenceDraft());
    } catch (cause) {
      // El borrador se queda como está para que reintentar sea un solo toque.
      setError(`No se envió la evidencia. ${getErrorMessage(cause)}`);
    }
  };

  const canSend = draft.photo !== null || draft.text.trim() !== '';

  return (
    <View style={styles.composer}>
      <TextField
        label={draft.photo ? 'Pie de foto (opcional)' : 'Nota'}
        placeholder="Qué encontraste o qué hiciste"
        value={draft.text}
        onChangeText={(text) => setDraft((current) => ({ ...current, text }))}
        editable={!sending}
        multiline
      />
      {draft.photo ? (
        <View style={styles.preview}>
          <Image
            source={draft.photo.uri}
            accessibilityLabel="Foto por enviar"
            style={styles.previewImage}
            contentFit="cover"
          />
          <Button
            label="Quitar foto"
            variant="secondary"
            disabled={sending}
            onPress={() => setDraft((current) => ({ ...current, photo: null }))}
          />
        </View>
      ) : (
        <View style={styles.row}>
          <View style={styles.flex}>
            <Button
              label="Tomar foto"
              variant="secondary"
              disabled={sending}
              onPress={() => void pickPhoto('camera')}
            />
          </View>
          <View style={styles.flex}>
            <Button
              label="Galería"
              variant="secondary"
              disabled={sending}
              onPress={() => void pickPhoto('library')}
            />
          </View>
        </View>
      )}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button
        label="Enviar evidencia"
        onPress={() => void submit()}
        loading={sending}
        disabled={!canSend}
      />
    </View>
  );
}

function EvidenceItem({ item }: { item: EvidenceItemFragment }) {
  return (
    <View style={styles.item}>
      {item.photoUrl ? (
        <Image
          source={item.photoUrl}
          accessibilityLabel={item.note ?? 'Foto de evidencia'}
          style={styles.photo}
          contentFit="cover"
        />
      ) : null}
      {item.note ? <Text style={styles.note}>{item.note}</Text> : null}
      <Text style={styles.muted}>
        {item.createdBy.fullName} · {formatDateTime(item.capturedAt)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.lg },
  composer: { gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  preview: { gap: spacing.sm },
  previewImage: { width: '100%', height: 180, borderRadius: radius.md },
  item: {
    gap: spacing.xs,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  photo: { width: '100%', height: 200, borderRadius: radius.md, backgroundColor: colors.neutralSoft },
  note: { ...typography.body, color: colors.text },
  muted: { ...typography.caption, color: colors.textMuted },
  error: { ...typography.caption, color: colors.danger },
});
