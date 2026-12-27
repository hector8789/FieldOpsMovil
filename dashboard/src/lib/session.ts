/**
 * Sesión del panel. El access token vive solo en memoria; el refresh token se
 * guarda en sessionStorage para sobrevivir a una recarga de la pestaña.
 */
const REFRESH_KEY = 'fieldops.refreshToken';
/** Se renueva un poco antes de vencer para no perder la petición en curso. */
const EXPIRY_MARGIN_MS = 30_000;

export interface Tokens {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
}

let access: { token: string; expiresAt: number } | null = null;
let refreshing: Promise<string | null> | null = null;
const listeners = new Set<() => void>();
const notify = (): void => listeners.forEach((l) => l());

export const session = {
  hasSession: (): boolean => sessionStorage.getItem(REFRESH_KEY) !== null,
  getRefreshToken: (): string | null => sessionStorage.getItem(REFRESH_KEY),
  set(tokens: Tokens): void {
    access = { token: tokens.accessToken, expiresAt: Date.parse(tokens.accessTokenExpiresAt) };
    sessionStorage.setItem(REFRESH_KEY, tokens.refreshToken);
    notify();
  },
  clear(): void {
    access = null;
    sessionStorage.removeItem(REFRESH_KEY);
    notify();
  },
  /** Descarta el access token cuando el servidor lo rechaza. */
  invalidateAccess(): void {
    access = null;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /**
   * Devuelve un access token vigente. El refresh token es de un solo uso, así
   * que las llamadas simultáneas comparten una sola renovación.
   */
  async getValidAccessToken(refresh: (refreshToken: string) => Promise<Tokens | null>): Promise<string | null> {
    if (access && access.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return access.token;
    const refreshToken = session.getRefreshToken();
    if (!refreshToken) return null;
    refreshing ??= refresh(refreshToken)
      .then((tokens) => {
        if (tokens) session.set(tokens);
        else session.clear();
        return tokens?.accessToken ?? null;
      })
      .finally(() => {
        refreshing = null;
      });
    return refreshing;
  },
};
