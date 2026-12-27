import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import { App } from '../App';
import { fakePhotos, openOrder, openOrders, setup } from './helpers';

const button = (name: string) => screen.findByRole('button', { name });

describe('inicio de sesión', () => {
  it('explica que las credenciales no coinciden', async () => {
    const { services, user } = setup();
    await render(<App services={services} />);
    await user.type(await screen.findByLabelText('Correo'), 'tecnico@demo.fieldops.dev');
    await user.type(screen.getByLabelText('Contraseña'), 'incorrecta');
    await user.press(await button('Iniciar sesión'));
    expect(await screen.findByText('El correo o la contraseña no coinciden.')).toBeOnTheScreen();
  });

  it('no deja entrar a un administrador', async () => {
    const { services, user } = setup();
    await render(<App services={services} />);
    await user.type(await screen.findByLabelText('Correo'), 'admin@demo.fieldops.dev');
    await user.type(screen.getByLabelText('Contraseña'), 'FieldOps-Demo-2027');
    await user.press(await button('Iniciar sesión'));
    expect(await screen.findByText(/Esta app es para técnicos y clientes/)).toBeOnTheScreen();
    expect(services.session.get()).toBeNull();
  });

  it('al salir borra los datos del técnico', async () => {
    const { services, user } = await openOrders();
    expect(Object.keys(services.client.cache.extract() as object)).toContain('ServiceOrder:order-1');
    await user.press(await button('Salir'));
    await button('Iniciar sesión');
    await waitFor(() => expect(services.client.extract()).toEqual({}));
  });
});

describe('lista de órdenes', () => {
  it('muestra las activas y carga más páginas por cursor sin repetir', async () => {
    const { services } = await openOrders();
    expect(screen.getByText('18 órdenes')).toBeOnTheScreen();

    await fireEvent(screen.getByText('Fuga en cuarto de máquinas'), 'endReached');

    await waitFor(() => {
      const root = services.client.extract() as Record<string, Record<string, unknown>>;
      const key = Object.keys(root.ROOT_QUERY ?? {}).find((name) => name.startsWith('serviceOrders'));
      const connection = root.ROOT_QUERY?.[key ?? ''] as { edges: { node: { __ref: string } }[] };
      const refs = connection.edges.map((edge) => edge.node.__ref);
      expect(refs).toHaveLength(18);
      expect(new Set(refs).size).toBe(18);
    });
  });

  it('busca en el servidor y permite volver a verlas todas', async () => {
    const { user } = await openOrders();
    await user.type(screen.getByLabelText('Buscar'), 'autoclave');
    expect(await screen.findByText('1 orden')).toBeOnTheScreen();
    expect(screen.getByText('Calibrar autoclave')).toBeOnTheScreen();

    await user.type(screen.getByLabelText('Buscar'), ' zzz');
    await screen.findByText('Ninguna orden coincide');
    await user.press(await button('Ver todas mis órdenes'));
    expect(await screen.findByText('24 órdenes')).toBeOnTheScreen();
  });

  it('combina filtros de estatus y prioridad', async () => {
    const { user } = await openOrders();
    await user.press(screen.getByRole('checkbox', { name: 'Prioridad: Urgente' }));
    expect(await screen.findByText('3 órdenes')).toBeOnTheScreen();
    expect(screen.queryByText('Mantenimiento de horno')).not.toBeOnTheScreen();
  });

  it('sin conexión muestra el error y se recupera al reintentar', async () => {
    const { backend, services, user } = setup();
    await render(<App services={services} />);
    await button('Iniciar sesión');
    await services.login(backend.demoCredentials.TECHNICIAN);
    backend.setOnline(false);
    expect(await screen.findByText('No pudimos cargar tus órdenes')).toBeOnTheScreen();
    backend.setOnline(true);
    await user.press(await button('Reintentar'));
    expect(await screen.findByText('Fuga en cuarto de máquinas')).toBeOnTheScreen();
  });
});

describe('cambio de estatus', () => {
  it('se ve antes de que responda el servidor, y la lista cambia también', async () => {
    const { backend, user } = await openOrder('Fuga en cuarto de máquinas', { latencyMs: 150 });
    await user.press(await button('Voy en camino'));

    // La respuesta todavía no llega: esto es la capa optimista.
    expect(screen.getByText('Guardando el cambio…')).toBeOnTheScreen();
    expect(backend.orders[0]?.status).toBe('ASSIGNED');
    expect(screen.getAllByText('En camino').length).toBeGreaterThan(0);

    expect(await button('Iniciar trabajo')).toBeOnTheScreen();
    expect(backend.orders[0]?.status).toBe('EN_ROUTE');
    expect(screen.getByText('Pasó a en camino')).toBeOnTheScreen();
  });

  it('se revierte al agotar los reintentos y ofrece reintentar', async () => {
    const { backend, user } = await openOrder('Fuga en cuarto de máquinas');
    backend.setOnline(false);
    backend.requests.length = 0;
    await user.press(await button('Voy en camino'));

    expect(await screen.findByText(/No se cambió el estatus\. No hay conexión/)).toBeOnTheScreen();
    expect(backend.requests).toEqual(Array(4).fill('ChangeOrderStatus'));
    expect(await button('Voy en camino')).toBeOnTheScreen();

    backend.setOnline(true);
    await user.press(await button('Reintentar'));
    expect(await button('Iniciar trabajo')).toBeOnTheScreen();
    expect(backend.orders[0]?.status).toBe('EN_ROUTE');
  });

  it('exige la nota de cierre antes de completar', async () => {
    const { backend, user } = await openOrder('Cambio de tablero eléctrico');
    await user.press(await button('Completar orden'));
    await user.press(await button('Completar orden'));
    expect(await screen.findByText('Escribe una nota para continuar.')).toBeOnTheScreen();
    expect(backend.requests).not.toContain('ChangeOrderStatus');

    await user.type(screen.getByLabelText('Nota de cierre'), 'Tablero cambiado y probado');
    await user.press(await button('Completar orden'));
    expect(await screen.findByText('Esta orden ya está cerrada.')).toBeOnTheScreen();
    expect(await screen.findByText('Tablero cambiado y probado')).toBeOnTheScreen();
  });

  it('si la orden cambió en otro lado, la recarga y avisa', async () => {
    const { backend, user } = await openOrder('Fuga en cuarto de máquinas');
    // Un cambio que no llegó por la suscripción, por ejemplo durante un corte.
    Object.assign(backend.orders[0]!, { version: 5, title: 'Fuga controlada' });
    await user.press(await button('Voy en camino'));
    expect(await screen.findByText(/La orden cambió mientras la veías/)).toBeOnTheScreen();
    expect(await screen.findByRole('header', { name: 'Fuga controlada' })).toBeOnTheScreen();
    expect(await button('Voy en camino')).toBeOnTheScreen();
  });
});

describe('evidencia', () => {
  it('agrega una nota sin duplicarla', async () => {
    const { backend, user } = await openOrder('Fuga en cuarto de máquinas');
    await user.type(screen.getByLabelText('Nota'), 'Válvula cerrada');
    await user.press(await button('Enviar evidencia'));
    await waitFor(() => expect(backend.orders[0]?.evidence).toHaveLength(1));
    await waitFor(() => expect(screen.getByLabelText('Nota')).toHaveDisplayValue(''));
    expect(screen.getAllByText('Válvula cerrada')).toHaveLength(1);
  });

  it('sube la foto en tres pasos y conserva el borrador si falla la red', async () => {
    const { backend, user } = await openOrder('Fuga en cuarto de máquinas');
    await user.press(await button('Tomar foto'));
    await user.type(await screen.findByLabelText('Pie de foto (opcional)'), 'Bomba 2');

    backend.setOnline(false);
    await user.press(await button('Enviar evidencia'));
    expect(await screen.findByText(/No se envió la evidencia/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Foto por enviar')).toBeOnTheScreen();

    backend.setOnline(true);
    await user.press(await button('Enviar evidencia'));
    expect(await screen.findByLabelText('Bomba 2')).toBeOnTheScreen();
    expect(backend.orders[0]?.evidence[0]).toMatchObject({
      kind: 'PHOTO',
      note: 'Bomba 2',
      photoUrl: 'file:///foto.jpg',
    });
  });
});

describe('foto recuperada', () => {
  it('vuelve a la orden con la foto y el texto si Android cerró la app en la cámara', async () => {
    const { user } = await openOrders({
      photos: {
        ...fakePhotos,
        recover: async () => ({
          orderId: 'order-1',
          text: 'Fuga sellada',
          photo: { uri: 'file:///camara.jpg', capturedAt: '2027-01-10T10:00:00.000Z' },
        }),
      },
    });
    expect(await screen.findByLabelText('Foto por enviar')).toBeOnTheScreen();
    expect(screen.getByLabelText('Pie de foto (opcional)')).toHaveDisplayValue('Fuga sellada');

    await user.press(await button('Enviar evidencia'));
    expect(await screen.findByLabelText('Fuga sellada')).toBeOnTheScreen();
  });
});

describe('tiempo real', () => {
  it('muestra el cambio de un admin sin recargar', async () => {
    const { backend } = await openOrders();
    backend.changeAsAdmin('order-1', { title: 'Fuga mayor en cuarto de máquinas' });
    expect(await screen.findByText('Fuga mayor en cuarto de máquinas')).toBeOnTheScreen();
  });

  it('quita de la lista la orden que reasignan', async () => {
    const { backend } = await openOrders();
    backend.unassign('order-1');
    await waitFor(() =>
      expect(screen.queryByText('Fuga en cuarto de máquinas')).not.toBeOnTheScreen(),
    );
    expect(await screen.findByText('17 órdenes')).toBeOnTheScreen();
    expect(within(screen.root!).getByText('Aire acondicionado sin enfriar')).toBeOnTheScreen();
  });
});
