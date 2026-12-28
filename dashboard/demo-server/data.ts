/** Datos en memoria del servidor simulado. Se reinician en cada arranque. */
export type Role = 'ADMIN' | 'TECHNICIAN' | 'CLIENT';
export type Status =
  | 'NEW' | 'ASSIGNED' | 'EN_ROUTE' | 'IN_PROGRESS' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export const organization = { id: 'org-1', name: 'Servicios del Valle', timezone: 'America/Mexico_City' };

export interface User {
  id: string; fullName: string; role: Role; email: string; phone: string | null;
  isActive: boolean; customer: Customer | null; organization: typeof organization; createdAt: string;
}
export interface Customer {
  id: string; name: string; contactName: string | null; email: string | null; phone: string | null;
  defaultLocation: Location | null; isActive: boolean; createdAt: string;
}
export interface Location { address: string; latitude: number | null; longitude: number | null }
export interface OrderEvent {
  id: string; orderId: string; type: string; fromStatus: Status | null; toStatus: Status | null;
  note: string | null; actor: User; createdAt: string;
}
export interface Order {
  id: string; code: string; title: string; description: string | null; status: Status;
  priority: Priority; customer: Customer; assignedTechnician: User | null; location: Location;
  scheduledAt: string | null; startedAt: string | null; completedAt: string | null;
  createdBy: User; createdAt: string; updatedAt: string; version: number;
  evidence: Evidence[]; events: OrderEvent[];
}
export interface Evidence {
  id: string; orderId: string; kind: 'NOTE'; note: string; photoUrl: null; visibleToClient: boolean;
  capturedAt: string; createdBy: User; createdAt: string;
}

const now = Date.now();
const hoursFromNow = (h: number): string => new Date(now + h * 3_600_000).toISOString();

const user = (id: string, fullName: string, role: Role, email: string): User => ({
  id, fullName, role, email, phone: null, isActive: true, customer: null, organization,
  createdAt: hoursFromNow(-24 * 90),
});

export const users: User[] = [
  user('u-admin', 'Laura Méndez', 'ADMIN', 'admin@fieldops.test'),
  user('u-t1', 'Diego Ramírez', 'TECHNICIAN', 'diego@fieldops.test'),
  user('u-t2', 'Sofía Herrera', 'TECHNICIAN', 'sofia@fieldops.test'),
  user('u-t3', 'Marco Ibarra', 'TECHNICIAN', 'marco@fieldops.test'),
];

const customer = (id: string, name: string, address: string, latitude: number, longitude: number): Customer => ({
  id, name, contactName: null, email: null, phone: null, isActive: true,
  defaultLocation: { address, latitude, longitude }, createdAt: hoursFromNow(-24 * 60),
});

export const customers: Customer[] = [
  customer('c1', 'Clínica Santa Elena', 'Av. Universidad 1200, Benito Juárez', 19.3702, -99.1722),
  customer('c2', 'Hotel Mirador', 'Paseo de la Reforma 325, Cuauhtémoc', 19.4285, -99.1677),
  customer('c3', 'Panadería La Espiga', 'Calle Orizaba 87, Roma Norte', 19.4178, -99.1607),
  customer('c4', 'Colegio Los Álamos', 'Av. Toluca 540, Álvaro Obregón', 19.3489, -99.2157),
  customer('c5', 'Bodegas Norteña', 'Eje Central 2210, Gustavo A. Madero', 19.4826, -99.1391),
];

const titles = [
  'Aire acondicionado sin enfriar', 'Fuga en tubería de cocina', 'Revisión de planta de emergencia',
  'Cámara frigorífica fuera de rango', 'Cambio de tablero eléctrico', 'Mantenimiento de elevador de carga',
  'Falla en bomba de agua', 'Instalación de luminarias', 'Calibración de termostatos',
];
const statuses: Status[] = [
  'NEW', 'ASSIGNED', 'IN_PROGRESS', 'EN_ROUTE', 'NEW', 'ON_HOLD', 'ASSIGNED', 'COMPLETED', 'IN_PROGRESS', 'CANCELLED',
];
const priorities: Priority[] = ['HIGH', 'MEDIUM', 'URGENT', 'LOW', 'MEDIUM', 'HIGH', 'MEDIUM'];

let eventSeq = 0;
export const makeEvent = (
  order: Order, type: string, actor: User, fromStatus: Status | null, toStatus: Status | null,
  note: string | null, createdAt = new Date().toISOString(),
): OrderEvent => ({ id: `e-${++eventSeq}`, orderId: order.id, type, fromStatus, toStatus, note, actor, createdAt });

users.push({ ...user('u-c1', 'Gabriela Solís', 'CLIENT', 'gabriela@fieldops.test'), customer: customers[1]! });

export const orders: Order[] = Array.from({ length: 48 }, (_, i) => {
  const status = statuses[i % statuses.length]!;
  const site = customers[(i * 3) % customers.length]!;
  const location = site.defaultLocation!;
  const admin = users[0]!;
  const technician = status === 'NEW' ? null : users[1 + (i % 3)]!;
  const createdAt = hoursFromNow(-(48 - i) * 2.5 - 1);
  const started = status === 'IN_PROGRESS' || status === 'COMPLETED';
  const order: Order = {
    id: `o-${i + 1}`, code: `OS-${String(i + 1).padStart(6, '0')}`, title: titles[i % titles.length]!,
    description: 'Reporte recibido por teléfono. Confirmar acceso con recepción.',
    status, priority: priorities[i % priorities.length]!, customer: site, assignedTechnician: technician,
    location, scheduledAt: i % 6 === 4 ? null : hoursFromNow((i % 12) * 4 - 8),
    startedAt: started ? hoursFromNow(-2.5) : null,
    completedAt: status === 'COMPLETED' ? hoursFromNow(-(i % 4) * 0.4 - 0.2) : null,
    createdBy: admin, createdAt, updatedAt: createdAt, version: 1, evidence: [], events: [],
  };
  order.events.push(makeEvent(order, 'CREATED', admin, null, 'NEW', null, createdAt));
  if (started && technician) {
    order.evidence.push({
      id: `ev-${i + 1}`, orderId: order.id, kind: 'NOTE', note: 'Diagnóstico inicial hecho en sitio.', photoUrl: null,
      visibleToClient: false, capturedAt: order.startedAt!, createdBy: technician, createdAt: order.startedAt!,
    });
  }
  return order;
});
