const graphqlUrl = process.env.EXPO_PUBLIC_GRAPHQL_URL?.trim() ?? '';

function toWebSocketUrl(url: string): string {
  return url.replace(/^http/, 'ws');
}

export const config = {
  graphqlUrl,
  graphqlWsUrl: process.env.EXPO_PUBLIC_GRAPHQL_WS_URL?.trim() || toWebSocketUrl(graphqlUrl),
  /** Sin URL de servidor la app corre contra el servidor simulado en memoria. */
  useMocks: process.env.EXPO_PUBLIC_USE_MOCKS === 'true' || graphqlUrl === '',
} as const;
