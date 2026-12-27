import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from './Banner';

interface Notice {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface NoticeApi {
  showError: (notice: Notice) => void;
  dismiss: () => void;
}

const NoticeContext = createContext<NoticeApi | null>(null);
const VISIBLE_MS = 12_000;

export function useNotice(): NoticeApi {
  const api = use(NoticeContext);
  if (!api) throw new Error('useNotice necesita NoticeProvider');
  return api;
}

/** Un solo lugar para los errores que ocurren después de tocar un botón, en cualquier pantalla. */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const insets = useSafeAreaInsets();
  const dismiss = useCallback(() => setNotice(null), []);
  const api = useMemo(() => ({ showError: setNotice, dismiss }), [dismiss]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(dismiss, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [notice, dismiss]);

  return (
    <NoticeContext value={api}>
      <View style={styles.content}>{children}</View>
      {notice ? (
        <View style={{ paddingBottom: insets.bottom }}>
          <Banner
            tone="error"
            message={notice.message}
            actionLabel={notice.actionLabel ?? 'Cerrar'}
            onAction={() => {
              dismiss();
              notice.onAction?.();
            }}
          />
        </View>
      ) : null}
    </NoticeContext>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1 },
});
