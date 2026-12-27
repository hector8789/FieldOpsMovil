import type { Resolvers } from "../generated/graphql.js";
import { DateTime } from "../graphql/scalars.js";
import { Customer, directoryMutations, directoryQueries, User } from "./directory.js";
import { serviceOrderChanged } from "./orderChanged.js";
import { Evidence, orderMutations, orderQueries, ServiceOrder, ServiceOrderEvent } from "./orders.js";
import { sessionMutations, sessionQueries } from "./session.js";

export const resolvers = {
  DateTime,
  Query: { ...sessionQueries, ...orderQueries, ...directoryQueries },
  Mutation: { ...sessionMutations, ...orderMutations, ...directoryMutations },
  Subscription: { serviceOrderChanged },
  User,
  Customer,
  ServiceOrder,
  ServiceOrderEvent,
  Evidence,
} satisfies Resolvers;
