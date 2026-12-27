import { availableTransitions } from "../domain/orderStatus.js";
import type {
  EvidenceResolvers,
  MutationResolvers,
  QueryResolvers,
  ServiceOrderEventResolvers,
  ServiceOrderResolvers,
} from "../generated/graphql.js";
import { ADMIN, allow, ANY_ROLE, FIELD } from "../graphql/access.js";

export const orderQueries = {
  serviceOrders: allow(ANY_ROLE, (_parent, args, { services, viewer }) => services.orders.list(viewer, args)),
  serviceOrder: allow(ANY_ROLE, (_parent, { id }, { services, viewer }) => services.orders.get(viewer, id)),
  dashboardMetrics: allow(ADMIN, (_parent, { from, to }, { services, viewer }) =>
    services.metrics.dashboard(viewer, from, to),
  ),
} satisfies QueryResolvers;

export const orderMutations = {
  createServiceOrder: allow(["ADMIN", "CLIENT"], (_parent, { input }, { services, viewer }) =>
    services.orders.create(viewer, input),
  ),
  updateServiceOrder: allow(ADMIN, (_parent, { input }, { services, viewer }) =>
    services.orders.update(viewer, input),
  ),
  assignTechnician: allow(ADMIN, (_parent, { input }, { services, viewer }) => services.orders.assign(viewer, input)),
  changeOrderStatus: allow(ANY_ROLE, (_parent, { input }, { services, viewer }) =>
    services.orders.changeStatus(viewer, input),
  ),
  requestPhotoUpload: allow(FIELD, (_parent, { input }, { services, viewer }) =>
    services.evidence.requestUpload(viewer, input),
  ),
  addPhotoEvidence: allow(FIELD, (_parent, { input }, { services, viewer }) =>
    services.evidence.addPhoto(viewer, input),
  ),
  addNoteEvidence: allow(FIELD, (_parent, { input }, { services, viewer }) =>
    services.evidence.addNote(viewer, input),
  ),
  setEvidenceVisibility: allow(ADMIN, (_parent, { evidenceId, visibleToClient }, { services, viewer }) =>
    services.evidence.setVisibility(viewer, evidenceId, visibleToClient),
  ),
} satisfies MutationResolvers;

export const ServiceOrder: ServiceOrderResolvers = {
  code: ({ number }) => `OS-${String(number).padStart(6, "0")}`,
  customer: ({ customerId }, _args, { loaders }) => loaders.customer.load(customerId),
  assignedTechnician: ({ technicianId }, _args, { loaders }) =>
    technicianId ? loaders.user.load(technicianId) : null,
  createdBy: ({ createdById }, _args, { loaders }) => loaders.user.load(createdById),
  location: ({ address, latitude, longitude }) => ({ address, latitude, longitude }),
  availableTransitions: ({ status }, _args, { viewer }) => (viewer ? availableTransitions(status, viewer.role) : []),
  evidence: ({ id }, _args, { loaders }) => loaders.evidence.load(id),
  events: ({ id }, _args, { loaders }) => loaders.events.load(id),
};

export const Evidence: EvidenceResolvers = {
  photoUrl: async ({ photoUploadId }, _args, { services, loaders }) =>
    photoUploadId ? services.evidence.photoUrl(await loaders.photoUpload.load(photoUploadId)) : null,
  createdBy: ({ createdById }, _args, { loaders }) => loaders.user.load(createdById),
};

export const ServiceOrderEvent: ServiceOrderEventResolvers = {
  // El motivo de una pausa es interno: el cliente solo lee las notas de cierre y cancelación.
  note: ({ note, toStatus }, _args, { viewer }) =>
    viewer?.role === "CLIENT" && toStatus !== "COMPLETED" && toStatus !== "CANCELLED" ? null : note,
  actor: ({ actorId }, _args, { loaders }) => loaders.user.load(actorId),
};
