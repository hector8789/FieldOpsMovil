import type { SessionFragment } from '../graphql/generated';

/** Lo que devuelven login y refreshSession: tokens, vencimiento y usuario. */
export type SessionData = SessionFragment;

export interface SessionStorage {
  load: () => Promise<SessionData | null>;
  save: (session: SessionData) => Promise<void>;
  clear: () => Promise<void>;
}
