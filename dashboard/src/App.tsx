import { Shell } from './components/Shell';
import { useAuth } from './hooks/useAuth';
import { useSection } from './hooks/useSection';
import { CustomersScreen } from './screens/CustomersScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { LoginScreen } from './screens/LoginScreen';
import { UsersScreen } from './screens/UsersScreen';

export const App = () => {
  const auth = useAuth();
  const section = useSection();
  if (auth.restoring) return <main className="login"><p role="status">Abriendo tu sesión</p></main>;
  if (!auth.viewer) return <LoginScreen error={auth.error} signingIn={auth.signingIn} onSignIn={auth.signIn} />;
  return (
    <Shell viewer={auth.viewer} section={section} onSignOut={() => void auth.signOut()}>
      {section === 'ordenes' && <DashboardScreen viewer={auth.viewer} />}
      {section === 'clientes' && <CustomersScreen />}
      {section === 'usuarios' && <UsersScreen viewerId={auth.viewer.id} />}
    </Shell>
  );
};
