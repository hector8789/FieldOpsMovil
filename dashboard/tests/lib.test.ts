import { CombinedGraphQLErrors } from '@apollo/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_FILTER, toVariables } from '../src/hooks/useOrders';
import { errorMessage } from '../src/lib/errors';
import { todayIn } from '../src/lib/period';
import { session } from '../src/lib/session';

describe('todayIn', () => {
  it('usa el día de la empresa y no el de UTC', () => {
    expect(todayIn('America/Mexico_City', new Date('2027-01-16T03:00:00Z'))).toEqual({
      from: '2027-01-15T06:00:00.000Z', to: '2027-01-16T06:00:00.000Z',
    });
  });
  it('respeta un día de 23 horas por cambio de horario', () => {
    expect(todayIn('America/New_York', new Date('2027-03-14T15:00:00Z'))).toEqual({
      from: '2027-03-14T05:00:00.000Z', to: '2027-03-15T04:00:00.000Z',
    });
  });
});

describe('toVariables', () => {
  it('omite búsquedas de un solo carácter, que el servidor rechaza', () => {
    expect(toVariables({ ...INITIAL_FILTER, search: ' a ' }).filter).not.toHaveProperty('search');
    expect(toVariables({ ...INITIAL_FILTER, search: ' hotel ' }).filter).toMatchObject({ search: 'hotel' });
  });
  it('no manda filtros cuando se eligen todas', () => {
    expect(toVariables({ ...INITIAL_FILTER, status: 'ALL' }).filter).toEqual({});
  });
});

describe('errorMessage', () => {
  it('traduce los códigos del contrato y distingue un fallo de red', () => {
    const conflict = new CombinedGraphQLErrors({ errors: [{ message: 'x', extensions: { code: 'VERSION_CONFLICT' } }] });
    expect(errorMessage(conflict)).toMatch(/Alguien cambió esta orden/);
    expect(errorMessage(new TypeError('Failed to fetch'))).toMatch(/No hay conexión/);
  });
});

describe('session', () => {
  beforeEach(() => session.clear());
  const tokens = (n: number, ms: number) => ({
    accessToken: `a${n}`, refreshToken: `r${n}`, accessTokenExpiresAt: new Date(Date.now() + ms).toISOString(),
  });

  it('comparte una sola renovación entre peticiones simultáneas', async () => {
    session.set(tokens(1, 1_000));
    const refresh = vi.fn(async () => tokens(2, 900_000));
    const all = await Promise.all([session.getValidAccessToken(refresh), session.getValidAccessToken(refresh)]);
    expect(all).toEqual(['a2', 'a2']);
    expect(refresh).toHaveBeenCalledExactlyOnceWith('r1');
    expect(session.getRefreshToken()).toBe('r2');
  });
  it('cierra la sesión cuando el servidor rechaza el refresh token', async () => {
    session.set(tokens(1, 0));
    expect(await session.getValidAccessToken(async () => null)).toBeNull();
    expect(session.hasSession()).toBe(false);
  });
});
