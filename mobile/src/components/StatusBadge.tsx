import { StyleSheet, Text, View } from 'react-native';

import type { OrderPriority, OrderStatus } from '../graphql/generated';
import { colors, radius, spacing } from '../theme';
import { PRIORITY_LABELS, STATUS_COLORS, STATUS_LABELS } from '../utils/labels';

export function StatusBadge({ status }: { status: OrderStatus }) {
  const { foreground, background } = STATUS_COLORS[status];
  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <Text style={[styles.label, { color: foreground }]}>{STATUS_LABELS[status]}</Text>
    </View>
  );
}

export function PriorityLabel({ priority }: { priority: OrderPriority }) {
  const urgent = priority === 'URGENT';
  return (
    <Text style={[styles.label, { color: urgent ? colors.danger : colors.textMuted }]}>
      Prioridad {PRIORITY_LABELS[priority].toLowerCase()}
    </Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  label: { fontSize: 13, fontWeight: '600' },
});
