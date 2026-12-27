import type { MutationResolvers, QueryResolvers } from "../generated/graphql.js";
import { allow, ANY_ROLE, open } from "../graphql/access.js";

export const sessionQueries = {
  me: allow(ANY_ROLE, (_parent, _args, { services, viewer }) => services.users.me(viewer)),
} satisfies QueryResolvers;

export const sessionMutations = {
  registerOrganization: open((_parent, { input }, { services, ip }) => services.auth.register(input, ip)),
  login: open((_parent, { input }, { services, ip }) => services.auth.login(input, ip)),
  refreshSession: open((_parent, { refreshToken }, { services }) => services.auth.refresh(refreshToken)),
  logout: open((_parent, { refreshToken }, { services }) => services.auth.logout(refreshToken)),
} satisfies MutationResolvers;
