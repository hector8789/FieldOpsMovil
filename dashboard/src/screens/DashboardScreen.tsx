import { useQuery } from '@apollo/client/react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { LiveBadge } from '../components/LiveBadge';
import { LiveFeed } from '../components/LiveFeed';
import { MetricTiles } from '../components/MetricTiles';
import { NewOrderDialog } from '../components/NewOrderDialog';
import { Notice } from '../components/Notice';
import { OrderDrawer } from '../components/OrderDrawer';
import { OrderFilters } from '../components/OrderFilters';
import { OrdersTable } from '../components/OrdersTable';
import { StatusChart } from '../components/StatusChart';
import type { ViewerFieldsFragment } from '../graphql/generated/graphql';
import { TECHNICIANS } from '../graphql/operations';
import { useDebounced } from '../hooks/useDebounced';
import { useLiveOrders } from '../hooks/useLiveOrders';
import { useMapOrders } from '../hooks/useMapOrders';
import { useMetrics } from '../hooks/useMetrics';
import { INITIAL_FILTER, useOrders, type OrderFilterState } from '../hooks/useOrders';
import { errorMessage } from '../lib/errors';
import { initials } from '../lib/format';

// Leaflet va en su propio archivo: la lista no espera a que se descargue.
const OrdersMap = lazy(() => import('../components/OrdersMap'));

const HIGHLIGHT_MS = 2_500;
const NOBODY: { id: string; fullName: string }[] = [];

interface Props {
  viewer: ViewerFieldsFragment;
  onSignOut: () => void;
}

export const DashboardScreen = ({ viewer, onSignOut }: Props) => {
  const [filter, setFilter] = useState(INITIAL_FILTER);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const search = useDebounced(filter.search, 300);
  const applied = useMemo(() => ({ ...filter, search }), [filter, search]);

  const list = useOrders(applied);
  const map = useMapOrders(applied);
  const { metrics, error: metricsError, revalidate: revalidateMetrics } = useMetrics(viewer.organization.timezone);
  const technicians = useQuery(TECHNICIANS, { fetchPolicy: 'cache-first' }).data?.users.edges.map((e) => e.node) ?? NOBODY;

  // Si la red falla, se conserva lo que ya está en pantalla y el indicador en vivo avisa.
  const revalidate = (): void => void Promise.allSettled([list.revalidate(), map.revalidate(), revalidateMetrics()]);
  const feed = useLiveOrders(revalidate);
  const recentIds = useRecentIds(feed[0]);

  const change = (changes: Partial<OrderFilterState>): void => setFilter((current) => ({ ...current, ...changes }));
  const closeDrawer = useCallback(() => setSelectedId(null), []);

  return (
    <div className="app">
      <header className="topbar">
        <p className="brand">FieldOps</p>
        <span className="org">{viewer.organization.name}</span>
        <LiveBadge />
        <span className="viewer">
          <span className="avatar" aria-hidden="true">{initials(viewer.fullName)}</span>
          <span className="viewer-name">{viewer.fullName}</span>
        </span>
        <button type="button" className="button button-quiet" onClick={onSignOut}>Salir</button>
      </header>

      <main>
        <div className="page-head">
          <h1>Órdenes de servicio</h1>
          <button type="button" className="button button-primary" onClick={() => setCreating(true)}>
            <Icon name="plus" />
            Nueva orden
          </button>
        </div>
        {metricsError && !metrics && <Notice message={errorMessage(metricsError)} onRetry={() => void revalidateMetrics().catch(() => undefined)} />}
        <MetricTiles metrics={metrics} />

        <div className="columns">
          <section className="panel orders" aria-labelledby="orders-title" aria-busy={list.loading}>
            <div className="orders-head">
              <h2 id="orders-title">Mapa y lista de órdenes</h2>
              <span className="muted" role="status">{list.totalCount === 1 ? '1 resultado' : `${list.totalCount} resultados`}</span>
            </div>
            <OrderFilters value={filter} technicians={technicians} onChange={change} />
            <Suspense fallback={<div className="map map-loading muted">Cargando mapa</div>}>
              <OrdersMap {...map} recentIds={recentIds} selectedId={selectedId} onOpen={setSelectedId} />
            </Suspense>
            {list.error && <Notice message={errorMessage(list.error)} onRetry={() => void list.revalidate().catch(() => undefined)} />}
            {list.orders.length > 0 && (
              <OrdersTable orders={list.orders} recentIds={recentIds} selectedId={selectedId} onOpen={setSelectedId} />
            )}
            {list.orders.length === 0 && !list.error && (
              <div className="empty">
                {list.loading ? <p>Cargando órdenes</p> : (
                  <>
                    <p>Ninguna orden coincide con estos filtros.</p>
                    <button type="button" className="button" onClick={() => setFilter(INITIAL_FILTER)}>Quitar filtros</button>
                  </>
                )}
              </div>
            )}
            {list.hasMore && (
              <button type="button" className="button more" disabled={list.loadingMore} onClick={() => void list.loadMore().catch(() => undefined)}>
                {list.loadingMore ? 'Cargando' : `Cargar más (${list.orders.length} de ${list.totalCount})`}
              </button>
            )}
          </section>

          <div className="side">
            <StatusChart metrics={metrics} selected={filter.status} onSelect={(status) => change({ status })} />
            <LiveFeed changes={feed} onOpen={setSelectedId} />
          </div>
        </div>
      </main>

      {selectedId && (
        <OrderDrawer
          key={selectedId}
          orderId={selectedId}
          technicians={technicians}
          changeKey={feed.find((c) => c.orderId === selectedId)?.key}
          onChanged={revalidate}
          onClose={closeDrawer}
        />
      )}
      {creating && (
        <NewOrderDialog
          technicians={technicians}
          onCreated={(id) => { setCreating(false); setSelectedId(id); revalidate(); }}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
};

/** Ids con un cambio en los últimos segundos. */
const useRecentIds = (latest: { key: string; orderId: string } | undefined): ReadonlySet<string> => {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set<string>());
  const key = latest?.key;
  const orderId = latest?.orderId;
  useEffect(() => {
    if (!orderId) return;
    setIds((current) => new Set([...current, orderId]));
    // No se cancela al llegar otro evento: cada fila termina su propio resaltado.
    setTimeout(() => setIds((current) => new Set([...current].filter((id) => id !== orderId))), HIGHLIGHT_MS);
  }, [key, orderId]);
  return ids;
};
