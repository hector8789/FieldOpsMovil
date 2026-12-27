import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { OrderCardFragment } from '../graphql/generated';
import { colors, radius, spacing, typography } from '../theme';
import { formatDateTime, PRIORITY_LABELS, STATUS_LABELS } from '../utils/labels';
import { PriorityLabel, StatusBadge } from './StatusBadge';

interface OrderCardProps {
  order: OrderCardFragment;
  onPress: (orderId: string) => void;
}

export const OrderCard = memo(function OrderCard({ order, onPress }: OrderCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${order.title}, ${STATUS_LABELS[order.status]}, prioridad ${PRIORITY_LABELS[order.priority].toLowerCase()}`}
      onPress={() => onPress(order.id)}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.row}>
        <StatusBadge status={order.status} />
        <Text style={styles.muted}>{order.code}</Text>
      </View>
      <Text style={styles.title}>{order.title}</Text>
      <Text style={styles.muted}>
        {order.customer.name} · {order.location.address}
      </Text>
      <View style={styles.row}>
        <Text style={styles.schedule}>
          {order.scheduledAt ? formatDateTime(order.scheduledAt) : 'Sin fecha'}
        </Text>
        <PriorityLabel priority={order.priority} />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.primarySoft },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { ...typography.heading, color: colors.text },
  muted: { ...typography.caption, color: colors.textMuted },
  schedule: { ...typography.caption, color: colors.text, fontWeight: '600' },
});
