import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, Text } from 'react-native';

import { LoadingView } from '../components/StateViews';
import { useOrderUpdates } from '../hooks/useOrderUpdates';
import { LoginScreen } from '../screens/LoginScreen';
import { NewRequestScreen } from '../screens/NewRequestScreen';
import { OrderDetailScreen } from '../screens/OrderDetailScreen';
import { OrdersScreen } from '../screens/OrdersScreen';
import { useAuthState, useServices, ViewerProvider } from '../services/ServicesContext';
import { colors, TOUCH_TARGET } from '../theme';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: colors.primary, background: colors.background },
};

function OrderUpdates() {
  useOrderUpdates();
  return null;
}

function LogoutButton() {
  const { logout } = useServices();
  return (
    <Pressable accessibilityRole="button" onPress={() => void logout()} style={styles.logout}>
      <Text style={styles.logoutLabel}>Salir</Text>
    </Pressable>
  );
}

export function RootNavigator() {
  const auth = useAuthState();

  if (auth.status === 'restoring') return <LoadingView label="Abriendo FieldOps…" />;

  const viewer = auth.status === 'signedIn' ? auth.user : null;

  return (
    <ViewerProvider value={viewer}>
      <NavigationContainer theme={theme}>
        {viewer ? <OrderUpdates /> : null}
        <Stack.Navigator screenOptions={{ headerTintColor: colors.primary }}>
          {viewer ? (
            <>
              <Stack.Screen
                name="Orders"
                component={OrdersScreen}
                options={{ title: 'Mis órdenes', headerRight: LogoutButton }}
              />
              <Stack.Screen
                name="OrderDetail"
                component={OrderDetailScreen}
                options={{ title: 'Orden', headerBackTitle: 'Órdenes' }}
              />
              {viewer.role === 'CLIENT' ? (
                <Stack.Screen
                  name="NewRequest"
                  component={NewRequestScreen}
                  options={{ title: 'Solicitar servicio', headerBackTitle: 'Órdenes' }}
                />
              ) : null}
            </>
          ) : (
            <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
          )}
        </Stack.Navigator>
      </NavigationContainer>
    </ViewerProvider>
  );
}

const styles = StyleSheet.create({
  logout: { minHeight: TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: 12 },
  logoutLabel: { fontSize: 16, color: colors.primary },
});
