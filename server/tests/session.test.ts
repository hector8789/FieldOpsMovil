import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { RateLimiter } from "../src/infra/rateLimiter.js";
import { PASSWORD, useApi } from "./helpers.js";

const REFRESH = `mutation($t: String!) { refreshSession(refreshToken: $t) { accessToken refreshToken } }`;
const LOGIN = `mutation($input: LoginInput!) { login(input: $input) { accessToken user { id email } } }`;

describe("sesión", () => {
  const api = useApi();

  it("identifica al usuario y no revela si falló el correo o la contraseña", async () => {
    const { admin } = await api.company();
    const { me } = await api.ok(`{ me { id email role organization { name } } }`, {}, admin);
    expect(me).toEqual({ id: admin.id, email: admin.email, role: "ADMIN", organization: { name: "Prueba" } });

    const wrongPassword = await api.fails("UNAUTHENTICATED", LOGIN, { input: { email: admin.email, password: "otra" } });
    const wrongEmail = await api.fails("UNAUTHENTICATED", LOGIN, { input: { email: "nadie@test.dev", password: "otra" } });
    expect(wrongPassword.message).toBe(wrongEmail.message);
  });

  it("exige un token válido", async () => {
    await api.fails("UNAUTHENTICATED", `{ me { id } }`);
    const { admin } = await api.company();
    await api.fails("UNAUTHENTICATED", `{ me { id } }`, {}, { ...admin, accessToken: `${admin.accessToken.slice(0, -4)}AAAA` });
  });

  it("permite iniciar sesión aunque llegue un token vencido", async () => {
    const { admin } = await api.company();
    await api.ok(LOGIN, { input: { email: admin.email, password: PASSWORD } }, { ...admin, accessToken: "vencido" });
  });

  it("rota el refresh token y cierra la familia si se reutiliza uno", async () => {
    const { admin } = await api.company();
    const first = (await api.ok(REFRESH, { t: admin.refreshToken })).refreshSession;
    expect(first.refreshToken).not.toBe(admin.refreshToken);
    await api.fails("UNAUTHENTICATED", REFRESH, { t: admin.refreshToken });
    await api.fails("UNAUTHENTICATED", REFRESH, { t: first.refreshToken });
  });

  it("solo una de dos renovaciones simultáneas gana", async () => {
    const { admin } = await api.company();
    const results = await Promise.all([1, 2].map(() => api.request(REFRESH, { t: admin.refreshToken })));
    expect(results.filter((r) => !r.errors)).toHaveLength(1);
  });

  it("logout revoca el token y es repetible", async () => {
    const { admin } = await api.company();
    const LOGOUT = `mutation($t: String!) { logout(refreshToken: $t) }`;
    for (let i = 0; i < 2; i++) expect((await api.ok(LOGOUT, { t: admin.refreshToken })).logout).toBe(true);
    await api.fails("UNAUTHENTICATED", REFRESH, { t: admin.refreshToken });
  });

  it("valida el registro campo por campo y rechaza correos repetidos", async () => {
    const REGISTER = `mutation($input: RegisterOrganizationInput!) { registerOrganization(input: $input) { accessToken } }`;
    const input = { organizationName: "X", timezone: "Marte/Olimpo", fullName: "X", email: "no-es-correo", password: "corta" };
    const error = await api.fails("BAD_USER_INPUT", REGISTER, { input });
    expect(error.extensions.fields?.map((f) => f.path).sort()).toEqual(["email", "password", "timezone"]);

    const valid = { ...input, timezone: "UTC", email: `${randomUUID()}@test.dev`, password: PASSWORD };
    await api.ok(REGISTER, { input: valid });
    await api.fails("CONFLICT", REGISTER, { input: { ...valid, email: valid.email.toUpperCase() } });
  });
});

describe("límite de intentos", () => {
  const api = useApi({}, new RateLimiter(2, 60_000));

  it("bloquea después de varios intentos fallidos", async () => {
    const input = { email: `${randomUUID()}@test.dev`, password: "x" };
    await api.fails("UNAUTHENTICATED", LOGIN, { input });
    await api.fails("UNAUTHENTICATED", LOGIN, { input });
    await api.fails("RATE_LIMITED", LOGIN, { input });
  });
});
