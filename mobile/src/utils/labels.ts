import type { OrderEventType, OrderPriority, OrderStatus } from '../graphql/generated';
import { colors } from '../theme';

export const STATUS_LABELS: Record<OrderStatus, string> = {
  NEW: 'Nueva',
  ASSIGNED: 'Asignada',
  EN_ROUTE: 'En camino',
  IN_PROGRESS: 'En curso',
  ON_HOLD: 'En pausa',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
};

/** Texto del botón que lleva la orden a cada estatus. */
const STATUS_ACTIONS: Record<OrderStatus, string> = {
  NEW: 'Marcar como nueva',
  ASSIGNED: 'Marcar como asignada',
  EN_ROUTE: 'Voy en camino',
  IN_PROGRESS: 'Iniciar trabajo',
  ON_HOLD: 'Pausar',
  COMPLETED: 'Completar orden',
  CANCELLED: 'Cancelar orden',
};

export function getStatusAction(from: OrderStatus, to: OrderStatus): string {
  return from === 'ON_HOLD' && to === 'IN_PROGRESS' ? 'Reanudar trabajo' : STATUS_ACTIONS[to];
}

export const STATUS_COLORS: Record<OrderStatus, { foreground: string; background: string }> = {
  NEW: { foreground: colors.textMuted, background: colors.neutralSoft },
  ASSIGNED: { foreground: colors.text, background: colors.neutralSoft },
  EN_ROUTE: { foreground: colors.primary, background: colors.primarySoft },
  IN_PROGRESS: { foreground: colors.primary, background: colors.primarySoft },
  ON_HOLD: { foreground: colors.warning, background: colors.warningSoft },
  COMPLETED: { foreground: colors.success, background: colors.successSoft },
  CANCELLED: { foreground: colors.danger, background: colors.dangerSoft },
};

/** Estatus que el servidor solo acepta con una nota. */
export const NOTE_PROMPTS: Partial<Record<OrderStatus, string>> = {
  ON_HOLD: 'Motivo de la pausa',
  COMPLETED: 'Nota de cierre',
  CANCELLED: 'Motivo de la cancelación',
};

export const PRIORITY_LABELS: Record<OrderPriority, string> = {
  URGENT: 'Urgente',
  HIGH: 'Alta',
  MEDIUM: 'Media',
  LOW: 'Baja',
};

export const EVENT_LABELS: Record<OrderEventType, string> = {
  CREATED: 'Orden creada',
  UPDATED: 'Datos actualizados',
  ASSIGNED: 'Técnico asignado',
  UNASSIGNED: 'Técnico retirado',
  STATUS_CHANGED: 'Cambio de estatus',
  EVIDENCE_ADDED: 'Evidencia agregada',
  EVIDENCE_VISIBILITY_CHANGED: 'Cambió quién ve una evidencia',
};

const dateTime = new Intl.DateTimeFormat('es-MX', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}
