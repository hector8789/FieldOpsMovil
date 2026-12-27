import type { OrderFieldsFragment } from '../src/graphql/generated/graphql';

export const makeLocation = (latitude: number | null, longitude: number | null) => ({
  __typename: 'Location' as const, address: 'Reforma 325', latitude, longitude,
});

export const makeOrder = (changes: Partial<OrderFieldsFragment> = {}) => ({
  __typename: 'ServiceOrder' as const,
  id: 'o-1',
  code: 'OS-000001',
  title: 'Fuga en cocina',
  status: 'ASSIGNED' as const,
  priority: 'HIGH' as const,
  version: 3,
  scheduledAt: null,
  updatedAt: '2027-01-10T10:00:00.000Z',
  availableTransitions: ['EN_ROUTE' as const],
  customer: { __typename: 'Customer' as const, id: 'c-1', name: 'Hotel Mirador' },
  assignedTechnician: { __typename: 'User' as const, id: 'u-1', fullName: 'Diego Ramírez' },
  location: makeLocation(19.4285, -99.1663),
  ...changes,
});
