import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '../components/Banner';
import { FilterChips } from '../components/FilterChips';
import { OrderCard } from '../components/OrderCard';
import { EmptyView, ErrorView, LoadingView } from '../components/StateViews';
import { TextField } from '../components/TextField';
import type { OrderPriority, OrderStatus } from '../graphql/generated';
import { useAssignedOrders } from '../hooks/useAssignedOrders';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useServices } from '../services/ServicesContext';
import type { ScreenProps } from '../navigation/types';
import { colors, spacing, typography } from '../theme';
import { getErrorMessage } from '../utils/errors';
import { PRIORITY_LABELS, STATUS_LABELS } from '../utils/labels';

/** NEW no aparece: una orden sin técnico nunca llega a esta app. */
const STATUS_OPTIONS = [
  'ASSIGNED',
  'EN_ROUTE',
  'IN_PROGRESS',
  'ON_HOLD',
  'COMPLETED',
  'CANCELLED',
] as const satisfies readonly OrderStatus[];
const PRIORITY_OPTIONS = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'] as const satisfies readonly OrderPriority[];
const DEFAULT_STATUSES: OrderStatus[] = ['ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_HOLD'];
const SEARCH_DELAY_MS = 350;

export function OrdersScreen({ navigation }: ScreenProps<'Orders'>) {
  const insets = useSafeAreaInsets();
  const { photos } = useServices();
  const [search, setSearch] = useState('');
  const [statuses, setStatuses] = useState<OrderStatus[]>(DEFAULT_STATUSES);
  const [priorities, setPriorities] = useState<OrderPriority[]>([]);

  const list = useAssignedOrders({
    search: useDebouncedValue(search, SEARCH_DELAY_MS),
    statuses,
    priorities,
    sort: 'SCHEDULED_AT_ASC',
  });

  const openOrder = useCallback(
    (orderId: string) => navigation.navigate('OrderDetail', { orderId }),
    [navigation],
  );

  useEffect(() => {
    photos
      .recover()
      .then((recovered) => {
        if (recovered) navigation.navigate('OrderDetail', { orderId: recovered.orderId, recovered });
      })
      .catch(() => undefined);
  }, [photos, navigation]);

  const showAll = () => {
    setSearch('');
    setStatuses([]);
    setPriorities([]);
  };

  const filtered = search.trim() !== '' || statuses.length > 0 || priorities.length > 0;

  return (
    <View style={styles.screen}>
      <View style={styles.filters}>
        <View style={styles.search}>
          <TextField
            label="Buscar"
            placeholder="Folio, título, cliente o dirección"
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
            returnKeyType="search"
          />
        </View>
        <FilterChips
          label="Estatus"
          options={STATUS_OPTIONS}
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
              title={filtered ? 'Ninguna orden coincide' : 'No tienes órdenes asignadas'}
              message={
                filtered
                  ? 'Cambia la búsqueda o los filtros.'
                  : 'Cuando te asignen una, aparecerá aquí sin recargar.'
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
  search: { paddingHorizontal: spacing.lg },
  list: { flexGrow: 1, gap: spacing.md, padding: spacing.lg },
  count: { ...typography.caption, color: colors.textMuted },
});
