import { ApolloClient, ApolloLink, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GraphQLError } from 'graphql';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { createCache } from '../src/lib/cache';
import { generatePassword } from '../src/lib/password';
import { CustomersScreen } from '../src/screens/CustomersScreen';
import { UsersScreen } from '../src/screens/UsersScreen';
import { makeLocation } from './fixtures';

type Variables = Record<string, any>;
type Handler = (variables: Variables) => { data?: Record<string, unknown>; errors?: GraphQLError[] };

const makeCustomer = (changes: object = {}) => ({
  __typename: 'Customer', id: 'c-1', name: 'Hotel Mirador', contactName: null, email: null, phone: '555 100', isActive: true,
  defaultLocation: makeLocation(19.4, -99.1), ...changes,
});
const makeUser = (changes: object = {}) => ({
  __typename: 'User', id: 'u-1', fullName: 'Diego Ramírez', email: 'diego@test.dev', phone: null, role: 'TECHNICIAN',
  isActive: true, customer: null, ...changes,
});
const page = (type: string, nodes: { id: string }[], next: string | null = null) => ({
  __typename: `${type}Connection`, totalCount: nodes.length + (next ? 1 : 0),
  pageInfo: { __typename: 'PageInfo', hasNextPage: next !== null, endCursor: next },
  edges: nodes.map((node) => ({ __typename: `${type}Edge`, cursor: node.id, node })),
});
const rejected = (code: string, message: string, fields?: object[]) => ({
  errors: [new GraphQLError(message, { extensions: { code, ...(fields && { fields }) } })],
});

const setup = (ui: ReactNode, handlers: Record<string, Handler>) => {
  const requests: { name: string; variables: Variables }[] = [];
  const link = new ApolloLink((operation) => new Observable((observer) => {
    const name = operation.operationName ?? '';
    requests.push({ name, variables: operation.variables });
    const timer = setTimeout(() => {
      observer.next(handlers[name]!(operation.variables));
      observer.complete();
    }, 5);
    return () => clearTimeout(timer);
  }));
  render(<ApolloProvider client={new ApolloClient({ cache: createCache(), link })}>{ui}</ApolloProvider>);
  return { last: (name: string) => requests.findLast((r) => r.name === name)?.variables };
};

describe('CustomersScreen', () => {
  it('da de alta un cliente y lo muestra en la lista', async () => {
    const customers = [makeCustomer()];
    const { last } = setup(<CustomersScreen />, {
      Customers: () => ({ data: { customers: page('Customer', customers) } }),
      CreateCustomer: ({ input }) => {
        const created = makeCustomer({ ...input, id: 'c-2', defaultLocation: null });
        customers.push(created);
        return { data: { createCustomer: created } };
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo cliente' }));
    await userEvent.type(screen.getByLabelText('Nombre'), ' Museo Central ');
    await userEvent.type(screen.getByLabelText('Correo (opcional)'), 'hola@museo.test');
    await userEvent.click(screen.getByRole('button', { name: 'Crear cliente' }));

    expect(await screen.findByRole('button', { name: 'Museo Central' })).toBeInTheDocument();
    expect(screen.getByText('Se creó el cliente Museo Central.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(last('CreateCustomer')?.input).toEqual({
      name: 'Museo Central', contactName: null, email: 'hola@museo.test', phone: null, defaultLocation: null,
    });
  });

  it('marca el campo que el servidor rechaza y conserva lo escrito', async () => {
    setup(<CustomersScreen />, {
      Customers: () => ({ data: { customers: page('Customer', [makeCustomer()]) } }),
      CreateCustomer: () => rejected('BAD_USER_INPUT', 'Revisa los datos enviados.', [{ path: 'email', message: 'Escribe un correo válido.' }]),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo cliente' }));
    await userEvent.type(screen.getByLabelText('Nombre'), 'Museo');
    await userEvent.type(screen.getByLabelText('Correo (opcional)'), 'a@b');
    await userEvent.click(screen.getByRole('button', { name: 'Crear cliente' }));
    expect(await screen.findByText('Escribe un correo válido.')).toBeInTheDocument();
    expect(screen.getByLabelText('Correo (opcional)')).toBeInvalid();
    expect(screen.getByLabelText('Nombre')).toHaveValue('Museo');
  });

  it('al editar conserva el pin solo si la dirección no cambió', async () => {
    const { last } = setup(<CustomersScreen />, {
      Customers: () => ({ data: { customers: page('Customer', [makeCustomer()]) } }),
      UpdateCustomer: () => ({ data: { updateCustomer: makeCustomer() } }),
    });
    const save = async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      return last('UpdateCustomer')?.input;
    };
    await userEvent.click(await screen.findByRole('button', { name: 'Hotel Mirador' }));
    expect(await save()).toMatchObject({
      customerId: 'c-1', isActive: true, defaultLocation: { address: 'Reforma 325', latitude: 19.4, longitude: -99.1 },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Hotel Mirador' }));
    await userEvent.clear(screen.getByLabelText('Dirección habitual (opcional)'));
    await userEvent.type(screen.getByLabelText('Dirección habitual (opcional)'), 'Calle Nueva 12');
    expect((await save())?.defaultLocation).toEqual({ address: 'Calle Nueva 12' });
  });
});

describe('UsersScreen', () => {
  const customerPages: Handler = ({ after }) => ({
    data: { customers: after
      ? page('Customer', [makeCustomer({ id: 'c-2', name: 'Zapatería Luna' })])
      : page('Customer', [makeCustomer()], 'c-1') },
  });

  it('crea el acceso de un cliente y muestra la contraseña una vez', async () => {
    const { last } = setup(<UsersScreen viewerId="u-9" />, {
      Users: () => ({ data: { users: page('User', [makeUser()]) } }),
      Customers: customerPages,
      CreateUser: ({ input }) => ({ data: { createUser: makeUser({ id: 'u-2', fullName: input.fullName, email: input.email, role: input.role }) } }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo usuario' }));
    const form = within(screen.getByRole('dialog'));
    await userEvent.type(form.getByLabelText('Nombre completo'), 'Ana Ruiz');
    await userEvent.type(form.getByLabelText('Correo'), 'ana@test.dev');
    expect(form.queryByLabelText('Cliente al que pertenece')).not.toBeInTheDocument();
    await userEvent.selectOptions(form.getByLabelText('Rol'), 'CLIENT');
    // Está en la segunda página: el selector las pide todas.
    await form.findByRole('option', { name: 'Zapatería Luna' });
    await userEvent.selectOptions(form.getByLabelText('Cliente al que pertenece'), 'c-2');
    await userEvent.click(form.getByRole('button', { name: 'Crear usuario' }));

    const credentials = within(await screen.findByRole('dialog', { name: 'Cuenta creada' }));
    const input = last('CreateUser')?.input;
    expect(input).toMatchObject({ role: 'CLIENT', customerId: 'c-2', email: 'ana@test.dev' });
    expect(credentials.getByText(input.initialPassword)).toBeInTheDocument();
    await userEvent.click(credentials.getByRole('button', { name: 'Listo' }));
    expect(screen.queryByText(input.initialPassword)).not.toBeInTheDocument();
  });

  it('no manda el cliente si al final se elige otro rol', async () => {
    const { last } = setup(<UsersScreen viewerId="u-9" />, {
      Users: () => ({ data: { users: page('User', []) } }),
      Customers: () => ({ data: { customers: page('Customer', [makeCustomer()]) } }),
      CreateUser: () => rejected('CONFLICT', 'Ese correo ya está registrado.'),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo usuario' }));
    const form = within(screen.getByRole('dialog'));
    await userEvent.type(form.getByLabelText('Nombre completo'), 'Ana Ruiz');
    await userEvent.type(form.getByLabelText('Correo'), 'ana@test.dev');
    await userEvent.selectOptions(form.getByLabelText('Rol'), 'CLIENT');
    await form.findByRole('option', { name: 'Hotel Mirador' });
    await userEvent.selectOptions(form.getByLabelText('Cliente al que pertenece'), 'c-1');
    await userEvent.selectOptions(form.getByLabelText('Rol'), 'TECHNICIAN');
    await userEvent.click(form.getByRole('button', { name: 'Crear usuario' }));
    expect(await form.findByRole('alert')).toHaveTextContent('Ese correo ya está registrado.');
    expect(last('CreateUser')?.input).not.toHaveProperty('customerId');
  });

  it('explica por qué no se puede dar de baja a un técnico y no permite la baja propia', async () => {
    setup(<UsersScreen viewerId="u-9" />, {
      Users: () => ({ data: { users: page('User', [makeUser(), makeUser({ id: 'u-9', fullName: 'Laura Méndez', role: 'ADMIN' })]) } }),
      UpdateUser: () => rejected('CONFLICT', 'El técnico tiene órdenes activas. Reasígnalas primero.'),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Diego Ramírez' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Usuario activo' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Reasígnalas primero');
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    await userEvent.click(screen.getByRole('button', { name: 'Laura Méndez' }));
    expect(screen.getByRole('checkbox', { name: 'Usuario activo' })).toBeDisabled();
  });
});

describe('generatePassword', () => {
  it('genera contraseñas distintas que el servidor acepta', () => {
    const passwords = new Set(Array.from({ length: 200 }, generatePassword));
    expect(passwords.size).toBe(200);
    for (const p of passwords) expect(p).toMatch(/^([a-zA-Z2-9]{4}-){3}[a-zA-Z2-9]{4}$/);
  });
});
