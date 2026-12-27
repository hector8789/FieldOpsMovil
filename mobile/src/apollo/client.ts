import { ApolloClient, ApolloLink } from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { ErrorLink } from '@apollo/client/link/error';
import { RetryLink } from '@apollo/client/link/retry';
import { getMainDefinition } from '@apollo/client/utilities';
import { OperationTypeNode } from 'graphql';
import { from, switchMap } from 'rxjs';

import type { Session } from '../auth/session';
import { getErrorCode, isTransientError } from '../utils/errors';
import type { ObservableCache } from './cache';

/**
 * Mutaciones que el esquema garantiza seguras de repetir: por idempotencyKey, o porque
 * volver a pedir el mismo estatus no crea otro evento. Las demás no se reintentan solas.
 */
const RETRY_SAFE_MUTATIONS = new Set([
  'ChangeOrderStatus',
  'CreateServiceOrder',
  'AddNoteEvidence',
  'AddPhotoEvidence',
  'RequestPhotoUpload',
]);

const MAX_ATTEMPTS = 4;

function operationType(operation: ApolloLink.Operation): OperationTypeNode | null {
  const definition = getMainDefinition(operation.query);
  return definition.kind === 'OperationDefinition' ? definition.operation : null;
}

function canRetry(operation: ApolloLink.Operation): boolean {
  if (operationType(operation) !== OperationTypeNode.MUTATION) return true;
  return RETRY_SAFE_MUTATIONS.has(operation.operationName ?? '');
}

interface ClientOptions {
  cache: ObservableCache;
  session: Session;
  /** Transporte de queries y mutations. */
  httpLink: ApolloLink;
  /** Transporte de subscriptions. Se autentica y reconecta por su cuenta. */
  subscriptionLink: ApolloLink;
  retryDelayMs?: number;
}

export function createApolloClient({
  cache,
  session,
  httpLink,
  subscriptionLink,
  retryDelayMs = 500,
}: ClientOptions): ApolloClient {
  const refreshOnUnauthenticated = new ErrorLink(({ error, operation, forward }) => {
    if (getErrorCode(error) !== 'UNAUTHENTICATED' || !session.get()) return;
    return from(session.refresh()).pipe(switchMap(() => forward(operation)));
  });

  const retry = new RetryLink({
    delay: { initial: retryDelayMs, max: 5_000, jitter: true },
    attempts: (attempt, operation, error) =>
      attempt < MAX_ATTEMPTS && canRetry(operation) && isTransientError(error),
  });

  const authenticate = new SetContextLink(async (context) => {
    const token = await session.getFreshAccessToken();
    const headers = (context.headers ?? {}) as Record<string, string>;
    return { headers: token ? { ...headers, authorization: `Bearer ${token}` } : headers };
  });

  return new ApolloClient({
    cache,
    link: ApolloLink.split(
      (operation) => operationType(operation) === OperationTypeNode.SUBSCRIPTION,
      subscriptionLink,
      ApolloLink.from([refreshOnUnauthenticated, retry, authenticate, httpLink]),
    ),
    defaultOptions: {
      watchQuery: { fetchPolicy: 'cache-and-network', nextFetchPolicy: 'cache-first' },
    },
  });
}
