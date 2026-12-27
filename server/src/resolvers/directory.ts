import type {
  CustomerResolvers,
  MutationResolvers,
  QueryResolvers,
  UserResolvers,
} from "../generated/graphql.js";
import type { User as UserRow } from "../generated/prisma/client.js";
import { ADMIN, allow } from "../graphql/access.js";
import type { GraphQLContext } from "../graphql/context.js";

export const directoryQueries = {
  customers: allow(ADMIN, (_parent, args, { services, viewer }) => services.customers.list(viewer, args)),
  customer: allow(ADMIN, (_parent, { id }, { services, viewer }) => services.customers.get(viewer, id)),
  users: allow(ADMIN, (_parent, args, { services, viewer }) => services.users.list(viewer, args)),
} satisfies QueryResolvers;

export const directoryMutations = {
  createCustomer: allow(ADMIN, (_parent, { input }, { services, viewer }) => services.customers.create(viewer, input)),
  updateCustomer: allow(ADMIN, (_parent, { input }, { services, viewer }) => services.customers.update(viewer, input)),
  createUser: allow(ADMIN, (_parent, { input }, { services, viewer }) => services.users.create(viewer, input)),
  updateUser: allow(ADMIN, (_parent, { input }, { services, viewer }) => services.users.update(viewer, input)),
} satisfies MutationResolvers;

/** Un cliente ve el nombre del técnico, pero no su correo ni su teléfono. */
const contactHidden = (user: UserRow, { viewer }: GraphQLContext) =>
  viewer?.role === "CLIENT" && viewer.id !== user.id;

export const User: UserResolvers = {
  email: (user, _args, context) => (contactHidden(user, context) ? null : user.email),
  phone: (user, _args, context) => (contactHidden(user, context) ? null : user.phone),
  customer: ({ customerId }, _args, { loaders }) => (customerId ? loaders.customer.load(customerId) : null),
  organization: ({ organizationId }, _args, { loaders }) => loaders.organization.load(organizationId),
};

export const Customer: CustomerResolvers = {
  defaultLocation: ({ defaultAddress, defaultLat, defaultLng }) =>
    defaultAddress ? { address: defaultAddress, latitude: defaultLat, longitude: defaultLng } : null,
};
