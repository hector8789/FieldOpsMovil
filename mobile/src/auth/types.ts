import type { Role, SessionFragment } from '../graphql/generated';

/** Lo que devuelven login y refreshSession: tokens, vencimiento y usuario. */
export type SessionData = SessionFragment;

/** Roles que usan la app. El administrador trabaja en el panel web. */
export type AppRole = Exclude<Role, 'ADMIN'>;

export const isAppRole = (role: Role): role is AppRole => role !== 'ADMIN';

export interface SessionStorage {
  load: () => Promise<SessionData | null>;
  save: (session: SessionData) => Promise<void>;
  clear: () => Promise<void>;
}
