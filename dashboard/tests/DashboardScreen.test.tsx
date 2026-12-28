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

const detail = (changes: Parameters<typeof makeOrder>[0] = {}, evidence: object[] = []) => ({
  data: { serviceOrder: {
    ...makeOrder(changes), customer: { __typename: 'Customer', id: 'c-1', name: 'Hotel Mirador', defaultLocation: makeLocation(19.4, -99.1) },
    description: null, createdAt: '2027-01-10T10:00:00.000Z', startedAt: null, completedAt: null, evidence, events: [],
  } },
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
    OrderDetail: () => detail(),
    ...overrides,
  };
  const http = new ApolloLink((operation) => new Observable((observer) => {
    const name = operation.operationName ?? '';
    requests.push({ name, variables: operation.variables });
    const timer = setTimeout(() => {
      observer.next(handlers[name]!(operation.variables));
      observer.complete();
      // Más lento al cambiar el estatus: da tiempo a ver la capa optimista aunque la máquina esté cargada.
    }, name === 'ChangeStatus' ? 300 : 20);
    return () => clearTimeout(timer);
  }));
  const client = new ApolloClient({
    cache: createCache(),
    link: ApolloLink.split((op) => op.operationName === 'OrderChanged', live, http),
  });
  render(<ApolloProvider client={client}><DashboardScreen viewer={viewer} /></ApolloProvider>);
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

  it('comparte una evidencia con el cliente y lo revierte si el servidor falla', async () => {
    let attempts = 0;
    const evidence = {
      __typename: 'Evidence', id: 'ev-1', kind: 'NOTE', note: 'Bomba revisada', photoUrl: null, visibleToClient: false,
      capturedAt: '2027-01-10T10:00:00.000Z', createdBy: { __typename: 'User', id: 'u-1', fullName: 'Diego Ramírez' },
    };
    const { requests } = setup({
      OrderDetail: () => detail({}, [{ ...evidence, visibleToClient: attempts > 1 }]),
      ShareEvidence: ({ visibleToClient }) => {
        attempts += 1;
        return attempts === 1
          ? { errors: [new GraphQLError('no', { extensions: { code: 'NOT_FOUND' } })] }
          : { data: { setEvidenceVisibility: { __typename: 'Evidence', id: 'ev-1', visibleToClient } } };
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Fuga en cocina' }));
    const box = await screen.findByRole('checkbox', { name: 'Visible para el cliente' });
    expect(box).not.toBeChecked();

    fireEvent.click(box);
    // El servidor lo va a rechazar: solo puede marcarse por la capa optimista.
    await waitFor(() => expect(box).toBeChecked());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(box).not.toBeChecked();

    await userEvent.click(box);
    await waitFor(() => expect(box).toBeEnabled());
    expect(box).toBeChecked();
    expect(requests.findLast((r) => r.name === 'ShareEvidence')?.variables).toEqual({ evidenceId: 'ev-1', visibleToClient: true });
  });

  it('ubica en el mapa una orden sin coordenadas sin cambiar su dirección', async () => {
    const placed = makeOrder({ location: makeLocation(19.4, -99.1), version: 4 });
    let saved = false;
    const { requests } = setup({
      OrderDetail: () => detail(saved ? placed : { location: makeLocation(null, null) }),
      ChangeLocation: () => { saved = true; return { data: { updateServiceOrder: placed } }; },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Fuga en cocina' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Ubicar en el mapa' }));
    expect(screen.getByRole('button', { name: 'Guardar ubicación' })).toBeDisabled();
    await userEvent.click(await screen.findByRole('button', { name: 'Poner el pin en el centro' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar ubicación' }));

    expect(await screen.findByRole('button', { name: 'Mover el pin' })).toBeInTheDocument();
    // El mapa abre en la sede del cliente, así que su centro es ese punto.
    expect(requests.find((r) => r.name === 'ChangeLocation')?.variables.input).toEqual({
      orderId: 'o-1', expectedVersion: 3,
      location: { address: 'Reforma 325', latitude: expect.closeTo(19.4, 3), longitude: expect.closeTo(-99.1, 3) },
    });
  });

  it('crea una orden en otra dirección con las coordenadas del pin y no las del cliente', async () => {
    const { requests } = setup({
      Customers: () => ({ data: { customers: { __typename: 'CustomerConnection', totalCount: 1,
        pageInfo: { __typename: 'PageInfo', hasNextPage: false, endCursor: null }, edges: [{ __typename: 'CustomerEdge', cursor: 'c', node: {
        __typename: 'Customer', id: 'c-1', name: 'Hotel Mirador', contactName: null, email: null, phone: null, isActive: true, defaultLocation: makeLocation(19.4, -99.1),
      } }] } } }),
      CreateOrder: () => ({ errors: [new GraphQLError('no', { extensions: { code: 'CONFLICT' } })] }),
    });
    const location = () => (requests.findLast((r) => r.name === 'CreateOrder')?.variables.input as { location: object }).location;
    const submit = async (times: number) => {
      await userEvent.click(screen.getByRole('button', { name: 'Crear orden' }));
      await waitFor(() => expect(requests.filter((r) => r.name === 'CreateOrder')).toHaveLength(times));
      await screen.findByRole('button', { name: 'Crear orden' });
    };
    await userEvent.click(await screen.findByRole('button', { name: 'Nueva orden' }));
    await screen.findByRole('option', { name: 'Hotel Mirador' });
    await userEvent.selectOptions(screen.getByLabelText('Cliente'), 'c-1');
    await userEvent.type(screen.getByLabelText('Título'), 'Fuga');
    await submit(1);
    expect(location()).toEqual({ address: 'Reforma 325', latitude: 19.4, longitude: -99.1 });

    await userEvent.clear(screen.getByLabelText('Dirección'));
    await userEvent.type(screen.getByLabelText('Dirección'), 'Calle Nueva 12');
    await submit(2);
    expect(location()).toEqual({ address: 'Calle Nueva 12' });

    await userEvent.click(screen.getByRole('button', { name: 'Poner el pin en el centro' }));
    await submit(3);
    expect(location()).toMatchObject({ address: 'Calle Nueva 12', latitude: expect.any(Number), longitude: expect.any(Number) });
  });
});
