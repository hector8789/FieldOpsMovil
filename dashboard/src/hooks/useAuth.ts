import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import { useCallback, useState, useSyncExternalStore } from 'react';
import type { ViewerFieldsFragment } from '../graphql/generated/graphql';
import { LOGIN, LOGOUT, ME } from '../graphql/operations';
import { disconnectLive } from '../lib/apollo';
import { errorCode, errorMessage } from '../lib/errors';
import { session } from '../lib/session';

interface Auth {
  viewer: ViewerFieldsFragment | undefined;
  restoring: boolean;
  error: string | null;
  signingIn: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const useAuth = (): Auth => {
  const client = useApolloClient();
  const hasSession = useSyncExternalStore(session.subscribe, session.hasSession);
  const me = useQuery(ME, { skip: !hasSession, fetchPolicy: 'cache-first' });
  const [login, { loading }] = useMutation(LOGIN);
  const [loginError, setLoginError] = useState<string | null>(null);

  const signIn = useCallback(async (email: string, password: string) => {
    setLoginError(null);
    try {
      const { data } = await login({ variables: { input: { email, password } } });
      if (!data) return;
      if (data.login.user.role !== 'ADMIN') {
        await client.mutate({ mutation: LOGOUT, variables: { refreshToken: data.login.refreshToken } }).catch(() => undefined);
        setLoginError('Este panel es solo para administradores. Los técnicos y los clientes usan la app móvil.');
        return;
      }
      client.writeQuery({ query: ME, data: { me: data.login.user } });
      session.set(data.login);
    } catch (cause) {
      setLoginError(errorCode(cause) === 'UNAUTHENTICATED' ? 'Correo o contraseña incorrectos.' : errorMessage(cause));
    }
  }, [client, login]);

  const signOut = useCallback(async () => {
    const refreshToken = session.getRefreshToken();
    disconnectLive();
    session.clear();
    await client.clearStore();
    // La sesión local ya terminó; si esto falla, el token vence por su cuenta.
    if (refreshToken) await client.mutate({ mutation: LOGOUT, variables: { refreshToken } }).catch(() => undefined);
  }, [client]);

  return {
    viewer: hasSession ? me.data?.me : undefined,
    restoring: hasSession && me.loading,
    error: loginError ?? (hasSession && me.error ? errorMessage(me.error) : null),
    signingIn: loading,
    signIn,
    signOut,
  };
};
