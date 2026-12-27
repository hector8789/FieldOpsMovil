import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import type { LoginInput } from '../graphql/generated';
import { WrongRoleError } from '../services/createServices';
import { useServices } from '../services/ServicesContext';
import { colors, spacing, typography } from '../theme';
import { getErrorCode, getErrorMessage } from '../utils/errors';

function loginErrorMessage(error: unknown): string {
  if (error instanceof WrongRoleError) return error.message;
  if (getErrorCode(error) === 'UNAUTHENTICATED') return 'El correo o la contraseña no coinciden.';
  return getErrorMessage(error);
}

export function LoginScreen() {
  const { login, mock } = useServices();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (input: LoginInput) => {
    if (!input.email.trim() || !input.password) {
      setError('Escribe tu correo y tu contraseña.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await login({ email: input.email.trim(), password: input.password });
    } catch (cause) {
      setError(loginErrorMessage(cause));
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.brand}>FieldOps</Text>
          <Text style={styles.subtitle}>Entra para ver tus órdenes de servicio.</Text>
        </View>
        <TextField
          label="Correo"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
        />
        <TextField
          label="Contraseña"
          value={password}
          onChangeText={setPassword}
          autoComplete="current-password"
          secureTextEntry
          onSubmitEditing={() => void submit({ email, password })}
        />
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        <Button
          label="Iniciar sesión"
          loading={submitting}
          onPress={() => void submit({ email, password })}
        />
        {mock ? (
          <View style={styles.demo}>
            <Text style={styles.subtitle}>Cuentas de demostración</Text>
            <Button
              label="Entrar como técnico"
              variant="secondary"
              disabled={submitting}
              onPress={() => void submit(mock.demoCredentials.TECHNICIAN)}
            />
            <Button
              label="Entrar como cliente"
              variant="secondary"
              disabled={submitting}
              onPress={() => void submit(mock.demoCredentials.CLIENT)}
            />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  header: { gap: spacing.xs, marginBottom: spacing.sm },
  brand: { fontSize: 32, fontWeight: '800', color: colors.primary },
  subtitle: { ...typography.body, color: colors.textMuted },
  demo: { gap: spacing.sm },
  error: { ...typography.body, color: colors.danger },
});
