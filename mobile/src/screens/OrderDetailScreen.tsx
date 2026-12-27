import { useQuery } from '@apollo/client/react';
import { useRef, type ReactNode } from 'react';
import {
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { EvidenceSection } from '../components/EvidenceSection';
import { ErrorView, LoadingView } from '../components/StateViews';
import { StatusActions } from '../components/StatusActions';
import { PriorityLabel, StatusBadge } from '../components/StatusBadge';
import { OrderDetailDocument, type OrderDetailFragment } from '../graphql/generated';
import type { ScreenProps } from '../navigation/types';
import { useViewer } from '../services/ServicesContext';
import { colors, radius, spacing, typography } from '../theme';
import { getErrorCode, getErrorMessage } from '../utils/errors';
import { EVENT_LABELS, formatDateTime, STATUS_LABELS } from '../utils/labels';

function mapsUrl({ address, latitude, longitude }: OrderDetailFragment['location']): string {
  const query = latitude !== null && longitude !== null ? `${latitude},${longitude}` : address;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export function OrderDetailScreen({ route }: ScreenProps<'OrderDetail'>) {
  const insets = useSafeAreaInsets();
  const isClient = useViewer().role === 'CLIENT';
  const { orderId, recovered } = route.params;
  const scrollView = useRef<ScrollViewInstance>(null);
  const scrolledToEvidence = useRef(false);
  const { data, error, loading, refetch } = useQuery(OrderDetailDocument, {
    variables: { id: orderId },
  });
  const reload = () => {
    refetch().catch(() => undefined);
  };

  const order = data?.serviceOrder;

  if (error && (!order || getErrorCode(error) === 'NOT_FOUND')) {
    return (
      <ErrorView
        title="No pudimos abrir la orden"
        message={getErrorMessage(error)}
        onRetry={reload}
        retrying={loading}
      />
    );
  }
  if (!order) return <LoadingView label="Cargando la orden…" />;

  const { phone, contactName, name } = order.customer;

  return (
    <ScrollView
      ref={scrollView}
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: spacing.xxl + insets.bottom }}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={false} onRefresh={reload} />}
    >
      {error ? (
        <Banner
          tone="error"
          message={`Estás viendo datos guardados. ${getErrorMessage(error)}`}
          actionLabel="Reintentar"
          onAction={reload}
        />
      ) : null}

      <View style={styles.header}>
        <View style={styles.row}>
          <StatusBadge status={order.status} />
          <Text style={styles.muted}>{order.code}</Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {order.title}
        </Text>
        <View style={styles.row}>
          <Text style={styles.schedule}>
            {order.scheduledAt ? formatDateTime(order.scheduledAt) : 'Sin fecha'}
          </Text>
          <PriorityLabel priority={order.priority} />
        </View>
        <StatusActions order={order} />
      </View>

      <Section title="Visita">
        {isClient ? (
          <>
            <Text style={styles.body}>
              {order.assignedTechnician
                ? `Técnico: ${order.assignedTechnician.fullName}`
                : 'Aún no hay técnico asignado.'}
            </Text>
            <Text style={styles.muted}>{order.location.address}</Text>
          </>
        ) : (
          <>
            <Text style={styles.body}>{name}</Text>
            {contactName ? <Text style={styles.muted}>Contacto: {contactName}</Text> : null}
            <Text style={styles.muted}>{order.location.address}</Text>
            <View style={styles.links}>
              <View style={styles.flex}>
                <Button
                  label="Cómo llegar"
                  variant="secondary"
                  onPress={() => void Linking.openURL(mapsUrl(order.location))}
                />
              </View>
              {phone ? (
                <View style={styles.flex}>
                  <Button
                    label="Llamar"
                    variant="secondary"
                    onPress={() => void Linking.openURL(`tel:${phone.replace(/\s/g, '')}`)}
                  />
                </View>
              ) : null}
            </View>
          </>
        )}
      </Section>

      {order.description ? (
        <Section title="Trabajo">
          <Text style={styles.body}>{order.description}</Text>
        </Section>
      ) : null}

      <View
        onLayout={({ nativeEvent }) => {
          // Tras recuperar una foto, la persona vuelve al punto donde la estaba enviando.
          if (recovered && !scrolledToEvidence.current) {
            scrolledToEvidence.current = true;
            scrollView.current?.scrollTo({ y: nativeEvent.layout.y, animated: false });
          }
        }}
      >
        <Section title="Evidencia">
          <EvidenceSection
            orderId={order.id}
            evidence={order.evidence}
            recovered={recovered}
            readOnly={isClient}
          />
        </Section>
      </View>

      <Section title="Historial">
        {order.events.map((event) => (
          <View key={event.id}>
            <Text style={styles.body}>
              {event.type === 'STATUS_CHANGED' && event.toStatus
                ? `Pasó a ${STATUS_LABELS[event.toStatus].toLowerCase()}`
                : EVENT_LABELS[event.type]}
            </Text>
            {event.note ? <Text style={styles.body}>{event.note}</Text> : null}
            <Text style={styles.muted}>
              {event.actor.fullName} · {formatDateTime(event.createdAt)}
            </Text>
          </View>
        ))}
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    gap: spacing.md,
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  links: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  flex: { flex: 1 },
  title: { ...typography.title, color: colors.text },
  schedule: { ...typography.caption, color: colors.text, fontWeight: '600' },
  section: {
    gap: spacing.sm,
    margin: spacing.lg,
    marginBottom: 0,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  sectionTitle: { ...typography.heading, color: colors.text },
  body: { ...typography.body, color: colors.text },
  muted: { ...typography.caption, color: colors.textMuted },
});
