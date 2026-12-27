import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AppRole } from '../auth/types';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { FilterChips } from '../components/FilterChips';
import { OrderCard } from '../components/OrderCard';
import { EmptyView, ErrorView, LoadingView } from '../components/StateViews';
import { TextField } from '../components/TextField';
import type { OrderPriority, OrderSort, OrderStatus } from '../graphql/generated';
import { useAssignedOrders } from '../hooks/useAssignedOrders';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useServices, useViewer } from '../services/ServicesContext';
import type { ScreenProps } from '../navigation/types';
import { colors, spacing, typography } from '../theme';
import { getErrorMessage } from '../utils/errors';
import { PRIORITY_LABELS, STATUS_LABELS } from '../utils/labels';

const STATUS_OPTIONS = [
  'NEW',
  'ASSIGNED',
  'EN_ROUTE',
  'IN_PROGRESS',
  'ON_HOLD',
  'COMPLETED',
  'CANCELLED',
] as const satisfies readonly OrderStatus[];
const PRIORITY_OPTIONS = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'] as const satisfies readonly OrderPriority[];
const ACTIVE_STATUSES: OrderStatus[] = ['ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_HOLD'];

interface RoleView {
  statusOptions: readonly OrderStatus[];
  defaultStatuses: OrderStatus[];
  sort: OrderSort;
  searchHint: string;
  emptyTitle: string;
  emptyMessage: string;
}

const ROLE_VIEWS: Record<AppRole, RoleView> = {
  TECHNICIAN: {
    // Sin NEW: una orden sin técnico nunca le llega.
    statusOptions: STATUS_OPTIONS.filter((status) => status !== 'NEW'),
    defaultStatuses: ACTIVE_STATUSES,
    sort: 'SCHEDULED_AT_ASC',
    searchHint: 'Folio, título, cliente o dirección',
    emptyTitle: 'No tienes órdenes asignadas',
    emptyMessage: 'Cuando te asignen una, aparecerá aquí sin recargar.',
  },
  CLIENT: {
    statusOptions: STATUS_OPTIONS,
    defaultStatuses: ['NEW', ...ACTIVE_STATUSES],
    // Una solicitud nueva no tiene cita: por fecha de visita quedaría hasta el final.
    sort: 'CREATED_AT_DESC',
    searchHint: 'Folio, título o dirección',
    emptyTitle: 'No tienes órdenes de servicio',
    emptyMessage: 'Solicita un servicio y sigue aquí su avance.',
  },
};
const SEARCH_DELAY_MS = 350;

export function OrdersScreen({ navigation }: ScreenProps<'Orders'>) {
  const insets = useSafeAreaInsets();
  const { photos } = useServices();
  const isClient = useViewer().role === 'CLIENT';
  const roleView = ROLE_VIEWS[isClient ? 'CLIENT' : 'TECHNICIAN'];
  const [search, setSearch] = useState('');
  const [statuses, setStatuses] = useState<OrderStatus[]>(roleView.defaultStatuses);
  const [priorities, setPriorities] = useState<OrderPriority[]>([]);

  const list = useAssignedOrders({
    search: useDebouncedValue(search, SEARCH_DELAY_MS),
    statuses,
    priorities,
    sort: roleView.sort,
  });

  const openOrder = useCallback(
    (orderId: string) => navigation.navigate('OrderDetail', { orderId }),
    [navigation],
  );

  useEffect(() => {
    if (isClient) return;
    photos
      .recover()
      .then((recovered) => {
        if (recovered) navigation.navigate('OrderDetail', { orderId: recovered.orderId, recovered });
      })
      .catch(() => undefined);
  }, [isClient, photos, navigation]);

  const showAll = () => {
    setSearch('');
    setStatuses([]);
    setPriorities([]);
  };

  const filtered = search.trim() !== '' || statuses.length > 0 || priorities.length > 0;

  return (
    <View style={styles.screen}>
      <View style={styles.filters}>
        {isClient ? (
          <View style={styles.inset}>
            <Button label="Solicitar servicio" onPress={() => navigation.navigate('NewRequest')} />
          </View>
        ) : null}
        <View style={styles.inset}>
          <TextField
            label="Buscar"
            placeholder={roleView.searchHint}
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
            returnKeyType="search"
          />
        </View>
        <FilterChips
          label="Estatus"
          options={roleView.statusOptions}
          labels={STATUS_LABELS}
          selected={statuses}
          onChange={setStatuses}
        />
        <FilterChips
          label="Prioridad"
          options={PRIORITY_OPTIONS}
          labels={PRIORITY_LABELS}
          selected={priorities}
          onChange={setPriorities}
        />
      </View>

      {list.error && list.hasData ? (
        <Banner
          tone="error"
          message={`Estás viendo datos guardados. ${getErrorMessage(list.error)}`}
          actionLabel="Reintentar"
          onAction={list.reload}
        />
      ) : null}

      <FlatList
        data={list.orders}
        keyExtractor={(order) => order.id}
        renderItem={({ item }) => <OrderCard order={item} onPress={openOrder} />}
        contentContainerStyle={[styles.list, { paddingBottom: spacing.xl + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.reload} />}
        ListHeaderComponent={
          list.hasData && list.orders.length > 0 ? (
            <Text style={styles.count}>
              {list.totalCount === 1 ? '1 orden' : `${list.totalCount} órdenes`}
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          list.error && !list.hasData ? (
            <ErrorView
              title="No pudimos cargar tus órdenes"
              message={getErrorMessage(list.error)}
              onRetry={list.reload}
            />
          ) : !list.hasData || list.hasNextPage ? (
            <LoadingView label="Cargando tus órdenes…" />
          ) : (
            <EmptyView
              title={filtered ? 'Ninguna orden coincide' : roleView.emptyTitle}
              message={
                filtered
                  ? 'Cambia la búsqueda o los filtros.'
                  : roleView.emptyMessage
              }
              {...(filtered ? { actionLabel: 'Ver todas mis órdenes', onAction: showAll } : {})}
            />
          )
        }
        ListFooterComponent={
          list.loadingMore ? (
            <ActivityIndicator accessibilityLabel="Cargando más órdenes" color={colors.primary} />
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  filters: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  inset: { paddingHorizontal: spacing.lg },
  list: { flexGrow: 1, gap: spacing.md, padding: spacing.lg },
  count: { ...typography.caption, color: colors.textMuted },
});
