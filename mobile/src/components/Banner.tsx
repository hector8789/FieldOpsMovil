import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, spacing, TOUCH_TARGET, typography } from '../theme';

interface BannerProps {
  tone: 'info' | 'error';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function Banner({ tone, message, actionLabel, onAction }: BannerProps) {
  const isError = tone === 'error';
  const color = isError ? colors.danger : colors.warning;

  return (
    <View style={[styles.banner, { backgroundColor: isError ? colors.dangerSoft : colors.warningSoft }]}>
      <Text accessibilityRole={isError ? 'alert' : undefined} style={[styles.message, { color }]}>
        {message}
      </Text>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} style={styles.action}>
          <Text style={[styles.actionLabel, { color }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  message: { ...typography.caption, flex: 1 },
  action: { minHeight: TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: spacing.sm },
  actionLabel: { ...typography.caption, fontWeight: '700' },
});
