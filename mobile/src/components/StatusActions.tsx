import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { OrderDetailFragment, OrderStatus } from '../graphql/generated';
import { useChangeOrderStatus } from '../hooks/useChangeOrderStatus';
import { useViewer } from '../services/ServicesContext';
import { colors, spacing, typography } from '../theme';
import { getStatusAction, NOTE_PROMPTS } from '../utils/labels';
import { Button } from './Button';
import { TextField } from './TextField';

const isFinal = (status: OrderStatus) => status === 'COMPLETED' || status === 'CANCELLED';

export function StatusActions({ order }: { order: OrderDetailFragment }) {
  const isClient = useViewer().role === 'CLIENT';
  const { changeStatus, saving } = useChangeOrderStatus();
  const [pending, setPending] = useState<OrderStatus | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);

  const closeNote = () => {
    setPending(null);
    setNote('');
    setNoteError(null);
  };

  const choose = (status: OrderStatus) => {
    if (NOTE_PROMPTS[status]) setPending(status);
    else void changeStatus(order, status);
  };

  const confirmNote = (status: OrderStatus) => {
    const text = note.trim();
    if (!text) {
      setNoteError('Escribe una nota para continuar.');
      return;
    }
    closeNote();
    void changeStatus(order, status, text);
  };

  if (saving) {
    return (
      <Text accessibilityLiveRegion="polite" style={styles.hint}>
        Guardando el cambio…
      </Text>
    );
  }

  // Si otra persona movió la orden mientras se escribía la nota, esa acción ya no aplica.
  if (pending && order.availableTransitions.includes(pending)) {
    return (
      <View style={styles.stack}>
        <TextField
          label={NOTE_PROMPTS[pending] ?? 'Nota'}
          value={note}
          onChangeText={(text) => {
            setNote(text);
            setNoteError(null);
          }}
          error={noteError}
          multiline
          autoFocus
        />
        <Button label={getStatusAction(order.status, pending)} onPress={() => confirmNote(pending)} />
        <Button label="Volver" variant="secondary" onPress={closeNote} />
      </View>
    );
  }

  if (order.availableTransitions.length === 0) {
    // El cliente solo sigue el avance: el estatus ya está arriba.
    if (isClient && !isFinal(order.status)) return null;
    return (
      <Text style={styles.hint}>
        {isFinal(order.status) ? 'Esta orden ya está cerrada.' : 'No hay cambios disponibles por ahora.'}
      </Text>
    );
  }

  return (
    <View style={styles.stack}>
      {order.availableTransitions.map((status, index) => (
        <Button
          key={status}
          label={getStatusAction(order.status, status)}
          variant={status === 'CANCELLED' ? 'danger' : index === 0 ? 'primary' : 'secondary'}
          onPress={() => choose(status)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.sm },
  hint: { ...typography.body, color: colors.textMuted },
});
