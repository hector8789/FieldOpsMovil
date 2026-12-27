import { useQuery } from '@apollo/client/react';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import { MyDefaultLocationDocument } from '../graphql/generated';
import { useCreateRequest } from '../hooks/useCreateRequest';
import type { ScreenProps } from '../navigation/types';
import { colors, spacing, typography } from '../theme';
import { getErrorCode, getErrorMessage } from '../utils/errors';

const MIN_TITLE_LENGTH = 3;

export function NewRequestScreen({ navigation }: ScreenProps<'NewRequest'>) {
  const insets = useSafeAreaInsets();
  const { data } = useQuery(MyDefaultLocationDocument);
  const { create, saving } = useCreateRequest();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  /** Null mientras no se edita: así la dirección habitual puede llegar después de abrir la pantalla. */
  const [typedAddress, setTypedAddress] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usual = data?.me.customer?.defaultLocation;
  const address = (typedAddress ?? usual?.address ?? '').trim();
  const titleError =
    title.trim().length < MIN_TITLE_LENGTH ? 'Describe en pocas palabras qué necesitas.' : null;
  const addressError = address ? null : 'Escribe la dirección del servicio.';

  const submit = async () => {
    setSubmitted(true);
    setError(null);
    if (titleError || addressError) return;
    try {
      const orderId = await create({
        title: title.trim(),
        description: description.trim() || null,
        location: {
          address,
          // Las coordenadas guardadas solo valen para la dirección habitual.
          ...(usual && usual.address === address
            ? { latitude: usual.latitude, longitude: usual.longitude }
            : {}),
        },
      });
      navigation.replace('OrderDetail', { orderId });
    } catch (cause) {
      setError(
        getErrorCode(cause) === 'CONFLICT'
          ? 'Tu cuenta no puede solicitar servicios por ahora. Comunícate con la empresa.'
          : `No se envió la solicitud. ${getErrorMessage(cause)}`,
      );
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: spacing.xxl + insets.bottom }]}
      keyboardShouldPersistTaps="handled"
    >
      <TextField
        label="Qué necesitas"
        placeholder="Por ejemplo, fuga en el baño"
        value={title}
        onChangeText={setTitle}
        maxLength={140}
        editable={!saving}
        error={submitted ? titleError : null}
      />
      <TextField
        label="Detalles (opcional)"
        placeholder="Qué pasa, desde cuándo y qué horario te conviene"
        value={description}
        onChangeText={setDescription}
        maxLength={4000}
        editable={!saving}
        multiline
      />
      <TextField
        label="Dirección"
        value={typedAddress ?? usual?.address ?? ''}
        onChangeText={setTypedAddress}
        maxLength={300}
        editable={!saving}
        error={submitted ? addressError : null}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button label="Enviar solicitud" onPress={() => void submit()} loading={saving} />
      <Text style={styles.hint}>Puedes cancelarla mientras no tenga técnico asignado.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { gap: spacing.lg, padding: spacing.lg },
  error: { ...typography.body, color: colors.danger },
  hint: { ...typography.caption, color: colors.textMuted },
});
