import { ApolloClient, ApolloLink, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { MockSubscriptionLink } from '@apollo/client/testing';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GraphQLError } from 'graphql';
import { describe, expect, it } from 'vitest';
import { createCache } from '../src/lib/cache';
import { DashboardScreen } from '../src/screens/DashboardScreen';
import { makeLocation, makeOrder } from './fixtures';

const viewer = {
  id: 'u-9', fullName: 'Laura Méndez', role: 'ADMIN' as const,
  organization: { id: 'org', name: 'Servicios del Valle', timezone: 'America/Mexico_City' },
};
const metrics = (activeCount: number) => ({
  dashboardMetrics: {
    __typename: 'DashboardMetrics', activeCount, unassignedCount: 0, overdueCount: 0, urgentActiveCount: 0,
    completedInPeriod: 0, averageResolutionMinutes: null,
    countsByStatus: [{ __typename: 'StatusCount', status: 'ASSIGNED', count: activeCount }],
  },
});

type Handler = (variables: Record<string, unknown>) => { data?: Record<string, unknown>; errors?: GraphQLError[] };

/** Monta la pantalla con un servidor falso y una suscripción que el test controla. */
const setup = (overrides: Record<string, Handler> = {}) => {
  const requests: { name: string; variables: Record<string, unknown> }[] = [];
  const live = new MockSubscriptionLink();
  const list = (order: ReturnType<typeof makeOrder>) => ({
    data: { serviceOrders: {
      __typename: 'ServiceOrderConnection', totalCount: 1,
      pageInfo: { __typename: 'PageInfo', hasNextPage: false, endCursor: null },
      edges: [{ __typename: 'ServiceOrderEdge', cursor: 'c', node: order }],
    } },
  });
  const handlers: Record<string, Handler> = {
    Orders: () => list(makeOrder()),
    MapOrders: () => list(makeOrder()),
    Metrics: () => ({ data: metrics(1) }),
    Technicians: () => ({ data: { users: { __typename: 'UserConnection', edges: [] } } }),
    OrderDetail: () => ({ data: { serviceOrder: {
      ...makeOrder(), description: null, createdAt: '2027-01-10T10:00:00.000Z', startedAt: null, completedAt: null, evidence: [], events: [],
    } } }),
    ...overrides,
  };
  const http = new ApolloLink((operation) => new Observable((observer) => {
    const name = operation.operationName ?? '';
    requests.push({ name, variables: operation.variables });
    const timer = setTimeout(() => {
      observer.next(handlers[name]!(operation.variables));
      observer.complete();
    }, 20);
    return () => clearTimeout(timer);
  }));
  const client = new ApolloClient({
    cache: createCache(),
    link: ApolloLink.split((op) => op.operationName === 'OrderChanged', live, http),
  });
  render(<ApolloProvider client={client}><DashboardScreen viewer={viewer} onSignOut={() => undefined} /></ApolloProvider>);
  const push = (order: ReturnType<typeof makeOrder>) => act(() => live.simulateResult({ result: { data: { serviceOrderChanged: {
    __typename: 'ServiceOrderChange', orderId: order.id, type: 'STATUS_CHANGED', order,
    event: {
      __typename: 'ServiceOrderEvent', id: 'e-1', type: 'STATUS_CHANGED', fromStatus: 'ASSIGNED', toStatus: order.status,
      note: null, createdAt: '2027-01-10T11:00:00.000Z', actor: { __typename: 'User', id: 'u-1', fullName: 'Diego Ramírez' },
    },
  } } } }));
  return { requests, push, count: (name: string) => requests.filter((r) => r.name === name).length };
};
const row = async () => (await screen.findByText('OS-000001', { selector: 'td .code' })).closest('tr')!;

describe('DashboardScreen', () => {
  it('muestra un cambio de estatus que llega por suscripción sin volver a pedir la lista', async () => {
    const { push, count } = setup();
    expect(within(await row()).getByText('Asignada')).toBeInTheDocument();
    const before = count('Orders');

    push(makeOrder({ status: 'EN_ROUTE', version: 4 }));

    await waitFor(async () => expect(within(await row()).getByText('En camino')).toBeInTheDocument());
    expect(count('Orders')).toBe(before);
    expect(screen.getByText('Asignada → En camino')).toBeInTheDocument();
  });

  it('agrupa una ráfaga de eventos en una sola revalidación', async () => {
    const { push, count } = setup();
    await row();
    const before = count('Metrics');
    push(makeOrder({ status: 'EN_ROUTE', version: 4 }));
    push(makeOrder({ status: 'IN_PROGRESS', version: 5 }));
    await waitFor(() => expect(count('Metrics')).toBe(before + 1), { timeout: 2_000 });
    expect(count('Orders')).toBe(2);
  });

  it('actualiza el pin del mapa con el mismo evento y abre el detalle al pulsarlo', async () => {
    const { push, count } = setup();
    const pin = await screen.findByRole('button', { name: /^OS-000001, Fuga en cocina, Asignada/ });
    expect(pin).toBeInTheDocument();
    const before = count('MapOrders');

    push(makeOrder({ status: 'EN_ROUTE', version: 4 }));
    const updated = await screen.findByRole('button', { name: /^OS-000001, Fuga en cocina, En camino/ });
    expect(count('MapOrders')).toBe(before);

    // userEvent no manda coordenadas del puntero, y Leaflet las usa al procesar el clic.
    fireEvent.click(updated, { clientX: 0, clientY: 0 });
    expect(await screen.findByRole('complementary', { name: 'Detalle de la orden' })).toBeInTheDocument();
  });

  it('abre el detalle desde el pin con el teclado', async () => {
    setup();
    fireEvent.keyDown(await screen.findByRole('button', { name: /^OS-000001/ }), { key: 'Enter' });
    expect(await screen.findByRole('complementary', { name: 'Detalle de la orden' })).toBeInTheDocument();
  });

  it('avisa de las órdenes sin coordenadas en lugar de omitirlas en silencio', async () => {
    const order = makeOrder({ location: makeLocation(null, null) });
    setup({ MapOrders: () => ({ data: { serviceOrders: {
      __typename: 'ServiceOrderConnection', totalCount: 1, edges: [{ __typename: 'ServiceOrderEdge', node: order }],
    } } }) });
    expect(await screen.findByText('0 órdenes en el mapa, 1 sin coordenadas')).toBeInTheDocument();
    expect(screen.getByText('Ninguna orden de este filtro tiene ubicación.')).toBeInTheDocument();
  });

  it('manda la búsqueda al servidor una vez que se deja de escribir', async () => {
    const { requests, count } = setup();
    await row();
    await userEvent.type(screen.getByLabelText('Buscar'), 'hotel');
    await waitFor(() => expect(requests.at(-1)?.variables.filter).toMatchObject({ search: 'hotel' }));
    expect(count('Orders')).toBe(2);
  });

  it('aplica el estatus de forma optimista y lo revierte si el servidor lo rechaza', async () => {
    setup({ ChangeStatus: () => ({ errors: [new GraphQLError('no', { extensions: { code: 'INVALID_TRANSITION' } })] }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Fuga en cocina' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar en camino' }));
    expect(within(await row()).getByText('En camino')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('no puede pasar a ese estatus');
    expect(within(await row()).getByText('Asignada')).toBeInTheDocument();
  });
});
