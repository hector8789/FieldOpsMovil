import type { OrderEventType, OrderPriority, OrderStatus, Role } from '../graphql/generated/graphql';

export const STATUS_LABEL: Record<OrderStatus, string> = {
  NEW: 'Sin asignar',
  ASSIGNED: 'Asignada',
  EN_ROUTE: 'En camino',
  IN_PROGRESS: 'En curso',
  ON_HOLD: 'En pausa',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
};
/** Texto del botón que lleva la orden a cada estatus. */
const TRANSITION_LABEL: Record<OrderStatus, string> = {
  NEW: 'Quitar técnico',
  ASSIGNED: 'Asignar',
  EN_ROUTE: 'Marcar en camino',
  IN_PROGRESS: 'Iniciar trabajo',
  ON_HOLD: 'Pausar',
  COMPLETED: 'Completar',
  CANCELLED: 'Cancelar orden',
};
export const PRIORITY_LABEL: Record<OrderPriority, string> = {
  URGENT: 'Urgente',
  HIGH: 'Alta',
  MEDIUM: 'Media',
  LOW: 'Baja',
};
export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Administrador',
  TECHNICIAN: 'Técnico',
  CLIENT: 'Cliente',
};
export const ROLES: Role[] = ['TECHNICIAN', 'CLIENT', 'ADMIN'];
export const EVENT_LABEL: Record<OrderEventType, string> = {
  CREATED: 'Orden creada',
  UPDATED: 'Datos actualizados',
  ASSIGNED: 'Técnico asignado',
  UNASSIGNED: 'Técnico retirado',
  STATUS_CHANGED: 'Cambio de estatus',
  EVIDENCE_ADDED: 'Evidencia agregada',
  EVIDENCE_VISIBILITY_CHANGED: 'Visibilidad de evidencia',
};

export const ACTIVE_STATUSES: OrderStatus[] = ['NEW', 'ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_HOLD'];
export const PRIORITIES: OrderPriority[] = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];

export const transitionLabel = (from: OrderStatus, to: OrderStatus): string => {
  if (from === 'COMPLETED') return 'Reabrir';
  return from === 'ON_HOLD' && to === 'IN_PROGRESS' ? 'Reanudar' : TRANSITION_LABEL[to];
};

/** Estatus que el servidor solo acepta con una nota. */
export const needsNote = (from: OrderStatus, to: OrderStatus): boolean =>
  to === 'ON_HOLD' || to === 'COMPLETED' || to === 'CANCELLED' || from === 'COMPLETED';
