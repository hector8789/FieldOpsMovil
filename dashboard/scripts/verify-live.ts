/**
 * Prueba de punta a punta: abre el panel en Chromium, cambia un estatus como técnico
 * desde fuera del navegador y comprueba que la lista y el mapa lo muestran sin recargar.
 *
 * Requiere el servidor y el panel en marcha. Variables: ver .env.example.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const API = process.env.VERIFY_API ?? 'http://localhost:4100/graphql';
const APP = process.env.VERIFY_APP ?? 'http://localhost:5173';
const PASSWORD = process.env.VERIFY_PASSWORD ?? 'fieldops-demo';
const ADMIN = process.env.VERIFY_ADMIN ?? 'admin@fieldops.test';
const TECHNICIAN = process.env.VERIFY_TECHNICIAN ?? 'diego@fieldops.test';
const SHOTS = process.env.VERIFY_SHOTS ?? 'docs/capturas';

const gql = async <T>(query: string, variables: object, token?: string): Promise<T> => {
  const response = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await response.json()) as { data: T; errors?: { message: string }[] };
  if (body.errors) throw new Error(body.errors[0]?.message);
  return body.data;
};

const { login } = await gql<{ login: { accessToken: string } }>(
  'mutation($i: LoginInput!) { login(input: $i) { accessToken } }', { i: { email: TECHNICIAN, password: PASSWORD } });
const { serviceOrders } = await gql<{ serviceOrders: { edges: { node: { id: string; code: string; version: number } }[] } }>(
  '{ serviceOrders(first: 1, sort: PRIORITY_DESC, filter: { statuses: [ASSIGNED] }) { edges { node { id code version } } } }',
  {}, login.accessToken);
const order = serviceOrders.edges[0]?.node;
if (!order) throw new Error('El técnico no tiene órdenes asignadas. Reinicia los datos de prueba.');

mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(10_000);
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  let navigations = 0;
  page.on('framenavigated', () => { navigations += 1; });

  await page.goto(APP);
  await page.getByLabel('Correo').fill(ADMIN);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByText('En vivo', { exact: true }).waitFor();
  await page.getByLabel('Buscar').fill(order.code);
  const row = page.locator(`tr[data-order="${order.code}"]`);
  await page.getByText('1 resultado', { exact: true }).waitFor();
  await row.getByText('Asignada').waitFor();
  const pin = (status: string) => page.getByRole('button', { name: new RegExp(`^${order.code}, .*, ${status}, prioridad`) });
  await pin('Asignada').waitFor();
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${SHOTS}/1-antes.png` });
  navigations = 0;

  const started = performance.now();
  await gql('mutation($i: ChangeOrderStatusInput!) { changeOrderStatus(input: $i) { id } }',
    { i: { orderId: order.id, expectedVersion: order.version, status: 'EN_ROUTE' } }, login.accessToken);
  await row.getByText('En camino').waitFor({ timeout: 5_000 });
  const elapsed = Math.round(performance.now() - started);
  await pin('En camino').waitFor({ timeout: 5_000 });
  await page.screenshot({ path: `${SHOTS}/2-despues.png` });

  if (navigations > 0) throw new Error('La página se recargó.');
  if (problems.length > 0) throw new Error(`Errores en la página: ${problems.join('; ')}`);
  console.log(`OK: ${order.code} pasó de «Asignada» a «En camino» en la lista en ${elapsed} ms y también en el mapa, sin recargar.`);

  await page.getByLabel('Buscar').fill('');
  await page.getByText('Cargar más').waitFor();
  await page.getByText('1 resultado', { exact: true }).waitFor({ state: 'detached' });
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${SHOTS}/3-panel.png` });
  await page.locator(`tr[data-order]`).first().click();
  await page.getByRole('heading', { name: 'Historial' }).waitFor();
  await page.screenshot({ path: `${SHOTS}/4-detalle.png` });
} finally {
  await browser.close();
}
