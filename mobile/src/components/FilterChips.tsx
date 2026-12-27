import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { colors, radius, spacing } from '../theme';

interface FilterChipsProps<T extends string> {
  label: string;
  options: readonly T[];
  labels: Record<T, string>;
  selected: readonly T[];
  onChange: (next: T[]) => void;
}

/** Selección múltiple. Sin nada seleccionado no se filtra. */
export function FilterChips<T extends string>({
  label,
  options,
  labels,
  selected,
  onChange,
}: FilterChipsProps<T>) {
  const toggle = (option: T) =>
    onChange(
      selected.includes(option) ? selected.filter((item) => item !== option) : [...selected, option],
    );

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={label}
      style={styles.scroll}
      contentContainerStyle={styles.row}
    >
      {options.map((option) => {
        const checked = selected.includes(option);
        return (
          <Pressable
            key={option}
            accessibilityRole="checkbox"
            accessibilityLabel={`${label}: ${labels[option]}`}
            accessibilityState={{ checked }}
            aria-checked={checked}
            hitSlop={6}
            onPress={() => toggle(option)}
            style={[styles.chip, checked && styles.chipChecked]}
          >
            <Text style={[styles.chipLabel, checked && styles.chipLabelChecked]}>{labels[option]}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  row: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: 2 },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  chipChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipLabel: { fontSize: 14, color: colors.text },
  chipLabelChecked: { color: colors.onPrimary, fontWeight: '600' },
});
