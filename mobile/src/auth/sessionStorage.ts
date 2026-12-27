import * as SecureStore from 'expo-secure-store';

import type { SessionData, SessionStorage } from './types';

const KEY = 'fieldops.session';

/** iOS y Android: Keychain / Keystore a través de expo-secure-store. */
export const sessionStorage: SessionStorage = {
  async load() {
    const raw = await SecureStore.getItemAsync(KEY);
    return raw ? (JSON.parse(raw) as SessionData) : null;
  },
  save: (session) => SecureStore.setItemAsync(KEY, JSON.stringify(session)),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
