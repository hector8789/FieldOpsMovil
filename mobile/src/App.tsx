import { StatusBar } from 'expo-status-bar';
import { KeyboardAvoidingView, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { MockBanner } from './components/MockBanner';
import { NoticeProvider } from './components/NoticeProvider';
import { RootNavigator } from './navigation/RootNavigator';
import type { AppServices } from './services/createServices';
import { ServicesProvider } from './services/ServicesContext';
import { colors } from './theme';

export function App({ services }: { services: AppServices }) {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <ServicesProvider services={services}>
        {/* Android dibuja de borde a borde y no encoge la ventana: sin esto el teclado tapa los campos. */}
        <KeyboardAvoidingView behavior="padding" style={styles.root}>
          <NoticeProvider>
            <RootNavigator />
          </NoticeProvider>
          {services.mock ? (
            <SafeAreaView edges={['bottom']} style={styles.mock}>
              <MockBanner mock={services.mock} />
            </SafeAreaView>
          ) : null}
        </KeyboardAvoidingView>
      </ServicesProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  mock: { backgroundColor: colors.surface },
});
