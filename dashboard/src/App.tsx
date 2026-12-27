import { useAuth } from './hooks/useAuth';
import { DashboardScreen } from './screens/DashboardScreen';
import { LoginScreen } from './screens/LoginScreen';

export const App = () => {
  const auth = useAuth();
  if (auth.restoring) return <main className="login"><p role="status">Abriendo tu sesión</p></main>;
  return auth.viewer
    ? <DashboardScreen viewer={auth.viewer} onSignOut={() => void auth.signOut()} />
    : <LoginScreen error={auth.error} signingIn={auth.signingIn} onSignIn={auth.signIn} />;
};
