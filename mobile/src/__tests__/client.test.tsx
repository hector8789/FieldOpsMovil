import { screen, waitFor } from '@testing-library/react-native';

import { openAsClient } from './helpers';

const button = (name: string) => screen.findByRole('button', { name });

describe('cliente', () => {
  it('ve solo las órdenes de su empresa, sin acciones de técnico', async () => {
    const { user } = await openAsClient();
    expect(await screen.findByText('4 órdenes')).toBeOnTheScreen();
    expect(screen.queryByText('Aire acondicionado sin enfriar')).not.toBeOnTheScreen();

    await user.press(screen.getByText('Fuga en cuarto de máquinas'));
    expect(await screen.findByText('Técnico: Diego Salas')).toBeOnTheScreen();
    for (const name of ['Voy en camino', 'Enviar evidencia', 'Cómo llegar', 'Cancelar orden']) {
      expect(screen.queryByRole('button', { name })).not.toBeOnTheScreen();
    }
  });

  it('ve solo la evidencia compartida, y los cambios llegan en vivo', async () => {
    const { backend, user } = await openAsClient();
    await user.press(screen.getByRole('checkbox', { name: 'Estatus: Completada' }));
    await user.press(await screen.findByText('Cambio de filtros'));
    expect(await screen.findByText(/Filtros nuevos en las tres unidades/)).toBeOnTheScreen();
    expect(screen.queryByText(/Pedir más filtros/)).not.toBeOnTheScreen();

    const [shared, internal] = backend.orders[20]!.evidence;
    backend.setEvidenceVisibility(internal!.id, true);
    expect(await screen.findByText(/Pedir más filtros/)).toBeOnTheScreen();
    backend.setEvidenceVisibility(shared!.id, false);
    await waitFor(() =>
      expect(screen.queryByText(/Filtros nuevos en las tres unidades/)).not.toBeOnTheScreen(),
    );
  });

  it('solicita un servicio y ve cuándo le asignan técnico', async () => {
    const { backend, user } = await openAsClient();
    await user.press(await button('Solicitar servicio'));
    await waitFor(() =>
      expect(screen.getByLabelText('Dirección')).toHaveDisplayValue('Av. Reforma 210, Cuauhtémoc'),
    );
    await user.press(await button('Enviar solicitud'));
    expect(await screen.findByText('Describe en pocas palabras qué necesitas.')).toBeOnTheScreen();
    expect(backend.requests).not.toContain('CreateServiceOrder');

    await user.type(screen.getByLabelText('Qué necesitas'), 'Lámpara fundida');
    await user.press(await button('Enviar solicitud'));
    expect(await screen.findByRole('header', { name: 'Lámpara fundida' })).toBeOnTheScreen();
    expect(screen.getByText('Aún no hay técnico asignado.')).toBeOnTheScreen();
    expect(await button('Cancelar orden')).toBeOnTheScreen();

    backend.assign(backend.orders.at(-1)!.id);
    expect(await screen.findByText('Técnico: Diego Salas')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Cancelar orden' })).not.toBeOnTheScreen();
  });

  it('si falla la red conserva el formulario y al reintentar no duplica la orden', async () => {
    const { backend, user } = await openAsClient();
    const before = backend.orders.length;
    await user.press(await button('Solicitar servicio'));
    await user.type(await screen.findByLabelText('Qué necesitas'), 'Lámpara fundida');
    await user.clear(screen.getByLabelText('Dirección'));
    await user.type(screen.getByLabelText('Dirección'), 'Calle Nueva 12');

    backend.setOnline(false);
    await user.press(await button('Enviar solicitud'));
    expect(await screen.findByText(/No se envió la solicitud/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Qué necesitas')).toHaveDisplayValue('Lámpara fundida');

    backend.setOnline(true);
    await user.press(await button('Enviar solicitud'));
    await screen.findByRole('header', { name: 'Lámpara fundida' });
    expect(backend.orders).toHaveLength(before + 1);
    expect(backend.orders.at(-1)?.location.address).toBe('Calle Nueva 12');
  });

  it('cancela con motivo una solicitud sin técnico', async () => {
    const { backend, user } = await openAsClient();
    await user.press(await button('Solicitar servicio'));
    await user.type(await screen.findByLabelText('Qué necesitas'), 'Lámpara fundida');
    await user.press(await button('Enviar solicitud'));
    await user.press(await button('Cancelar orden'));
    await user.type(await screen.findByLabelText('Motivo de la cancelación'), 'Ya quedó');
    await user.press(await button('Cancelar orden'));
    expect(await screen.findByText('Esta orden ya está cerrada.')).toBeOnTheScreen();
    expect(backend.orders.at(-1)?.status).toBe('CANCELLED');
  });
});
