import type { OrderPriority, OrderStatus } from '../graphql/generated';

/** [título, cliente, dirección, prioridad, estatus, horas desde ahora, descripción] */
type OrderSeed = readonly [string, number, string, OrderPriority, OrderStatus, number, string];

/** Cliente de la cuenta de demostración, por posición en `customers`. */
export const DEMO_CUSTOMER = 0;

/** Evidencias iniciales: [orden, texto, visible para el cliente]. */
export const evidence: readonly (readonly [number, string, boolean])[] = [
  [20, 'Filtros nuevos en las tres unidades. Próximo cambio en seis meses.', true],
  [20, 'Pedir más filtros al almacén antes de la siguiente visita.', false],
];

export const customers = [
  { name: 'Hotel Mirador', contactName: 'Lucía Paredes', phone: '+52 55 5550 0101' },
  { name: 'Clínica Santa Elena', contactName: 'Dr. Iván Robles', phone: '+52 55 5550 0102' },
  { name: 'Panadería La Espiga', contactName: 'Rosa Medina', phone: '+52 55 5550 0103' },
  { name: 'Torre Altavista', contactName: 'Marco Quiroz', phone: '+52 55 5550 0104' },
  { name: 'Colegio Nuevo Horizonte', contactName: 'Elena Fuentes', phone: null },
] as const;

export const orders: readonly OrderSeed[] = [
  ['Fuga en cuarto de máquinas', 0, 'Av. Reforma 210, Cuauhtémoc', 'URGENT', 'ASSIGNED', 1, 'Agua en el piso junto a la bomba 2. Cerrar la llave de paso antes de revisar.'],
  ['Aire acondicionado sin enfriar', 1, 'Calle Durango 85, Roma Norte', 'HIGH', 'EN_ROUTE', 2, 'Consultorio 4. La unidad enciende pero no baja de 27 °C.'],
  ['Cambio de tablero eléctrico', 3, 'Insurgentes Sur 1450, Del Valle', 'HIGH', 'IN_PROGRESS', 0, 'Tablero del piso 7. Pedir acceso en recepción.'],
  ['Mantenimiento de horno', 2, 'Madero 32, Centro', 'MEDIUM', 'ON_HOLD', -3, 'Limpieza de quemadores y revisión de termostato.'],
  ['Revisión de detectores de humo', 4, 'Calz. de Tlalpan 900, Portales', 'MEDIUM', 'ASSIGNED', 5, 'Doce detectores en planta baja.'],
  ['Puerta automática trabada', 0, 'Av. Reforma 210, Cuauhtémoc', 'HIGH', 'ASSIGNED', 6, 'Entrada principal. Se queda a la mitad.'],
  ['Calibrar autoclave', 1, 'Calle Durango 85, Roma Norte', 'URGENT', 'ASSIGNED', 8, 'Dejar el certificado de calibración con administración.'],
  ['Cambio de luminarias', 3, 'Insurgentes Sur 1450, Del Valle', 'LOW', 'ASSIGNED', 24, 'Estacionamiento, nivel 2.'],
  ['Refrigerador con escarcha', 2, 'Madero 32, Centro', 'MEDIUM', 'ASSIGNED', 26, 'Revisar empaque y ciclo de deshielo.'],
  ['Bomba de agua ruidosa', 4, 'Calz. de Tlalpan 900, Portales', 'MEDIUM', 'ASSIGNED', 28, 'El ruido empieza al arrancar.'],
  ['Limpieza de ductos', 0, 'Av. Reforma 210, Cuauhtémoc', 'LOW', 'ASSIGNED', 30, 'Pisos 3 y 4.'],
  ['Falla en planta de emergencia', 1, 'Calle Durango 85, Roma Norte', 'URGENT', 'ASSIGNED', 32, 'No arrancó en la prueba semanal.'],
  ['Sensor de temperatura', 2, 'Madero 32, Centro', 'LOW', 'ASSIGNED', 48, 'Cámara fría, sensor izquierdo.'],
  ['Elevador fuera de nivel', 3, 'Insurgentes Sur 1450, Del Valle', 'HIGH', 'ASSIGNED', 50, 'Elevador B, queda 3 cm abajo en el piso 5.'],
  ['Instalar contactos', 4, 'Calz. de Tlalpan 900, Portales', 'LOW', 'ASSIGNED', 52, 'Sala de cómputo, seis contactos con tierra física.'],
  ['Mantenimiento de calderas', 0, 'Av. Reforma 210, Cuauhtémoc', 'MEDIUM', 'ASSIGNED', 72, 'Mantenimiento trimestral.'],
  ['Cámara de seguridad sin imagen', 3, 'Insurgentes Sur 1450, Del Valle', 'MEDIUM', 'ASSIGNED', 74, 'Cámara 12, acceso de proveedores.'],
  ['Lavabo tapado', 1, 'Calle Durango 85, Roma Norte', 'MEDIUM', 'ASSIGNED', 76, 'Baño de pacientes, planta baja.'],
  ['Extractor de cocina', 2, 'Madero 32, Centro', 'MEDIUM', 'COMPLETED', -26, 'Cambio de banda.'],
  ['Pintura en pasillo', 4, 'Calz. de Tlalpan 900, Portales', 'LOW', 'COMPLETED', -30, 'Retoque después de la obra.'],
  ['Cambio de filtros', 0, 'Av. Reforma 210, Cuauhtémoc', 'LOW', 'COMPLETED', -50, 'Unidades de azotea.'],
  ['Alarma sonando sin causa', 3, 'Insurgentes Sur 1450, Del Valle', 'HIGH', 'COMPLETED', -54, 'Zona 3 del panel.'],
  ['Revisión de gas', 2, 'Madero 32, Centro', 'HIGH', 'COMPLETED', -74, 'Prueba de hermeticidad.'],
  ['Persianas eléctricas', 1, 'Calle Durango 85, Roma Norte', 'LOW', 'CANCELLED', -80, 'El cliente canceló la visita.'],
];
