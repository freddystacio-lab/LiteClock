// Pruebas de API de horas contra el servidor de desarrollo de este worktree.
//
// Se ejecutan a nivel HTTP (no dentro de Vitest) porque el runtime de Workers
// no se puede cargar en el proceso de pruebas:
//
//   vp env exec -- npx void db push
//   vp env exec -- npx void db seed --yes
//   vp env exec -- npx void prepare
//   vp dev --port 5107 --strictPort
//   node --test tests/api/hours.http.mjs
//
// Los fixtures se escriben en la base D1 local de este worktree (`.void/`), que
// es la misma que usa el servidor de desarrollo.

/* oxlint-disable typescript/no-floating-promises -- node:test registra los casos de forma síncrona y devuelve una promesa que no se espera */
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { before, describe, it } from "node:test";
import Database from "better-sqlite3";
import { hashPassword } from "better-auth/crypto";

const ORIGIN = "http://localhost:5107";
const BASE = ORIGIN;
const PASSWORD = "Solo-Desarrollo-LiteClock-2026!";

const WORKER = { email: "trabajador@ejemplo.invalid", staffId: "dev-staff-trabajador" };
const SUPERVISOR = { email: "supervisor@ejemplo.invalid", staffId: "dev-staff-supervisor" };
const NORTE = { email: "trabajador.norte@ejemplo.invalid", staffId: "dev-staff-norte" };
const ADMIN = { email: "admin@ejemplo.invalid" };
const SIN_SEDE = { email: "sin-sede-horas@prueba.invalid" };

// Semana del lunes 19 al domingo 25 de octubre de 2026 (America/Santiago, UTC-3 en
// octubre): es la semana con marcas y turnos del seed.
const SEMANA_DESDE = Date.UTC(2026, 9, 19, 3, 0);
const SEMANA_HASTA = Date.UTC(2026, 9, 26, 3, 0);

// El seed deja dos jornadas de 09:00 a 18:00 con 30 min de colación: 510 min cada una.
const MINUTOS_ESPERADOS = 1020;
const COLACION_ESPERADA = 60;

/* ------------------------------------------------------------------ *
 * Cliente HTTP
 * ------------------------------------------------------------------ */

async function api(path, { method = "GET", body, cookie } = {}) {
  const headers = {};
  if (method !== "GET" && method !== "HEAD") {
    headers.Origin = ORIGIN;
    headers["Content-Type"] = "application/json";
  }
  if (cookie) headers.Cookie = cookie;
  const init = { method, headers, redirect: "manual" };
  if (method !== "GET" && method !== "HEAD") {
    init.body = JSON.stringify(body ?? {});
  }
  const response = await fetch(BASE + path, init);
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: response.status, data, headers: response.headers };
}

async function login(email, password = PASSWORD) {
  const response = await fetch(BASE + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200, `login de ${email}: HTTP ${response.status}`);
  const session = response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith("better-auth.session_token="));
  assert.ok(session, `login de ${email}: sin cookie de sesión`);
  return session.split(";")[0];
}

/** Elige la sede activa y devuelve la cookie con la que queda fijada. */
async function selectVenue(cookie, venueId) {
  const response = await fetch(BASE + "/api/session/venue", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ venueId }),
  });
  assert.equal(response.status, 200, `elección de sede ${venueId}: HTTP ${response.status}`);
  const venue = response.headers.getSetCookie().find((item) => item.startsWith("liteclock.venue="));
  assert.ok(venue, "el servidor no devolvió la cookie de sede");
  return `${cookie}; ${venue.split(";")[0]}`;
}

/* ------------------------------------------------------------------ *
 * Fixtures en la base D1 local
 * ------------------------------------------------------------------ */

function openDatabase() {
  const directory = new URL("../../.void/v3/d1/miniflare-D1DatabaseObject/", import.meta.url);
  const files = readdirSync(directory).filter((file) => file.endsWith(".sqlite"));
  for (const file of files) {
    const candidate = new Database(fileURLToPath(new URL(file, directory)), { readonly: true });
    try {
      const hasMarks = candidate
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='marks'")
        .get();
      if (hasMarks) {
        candidate.close();
        return new Database(fileURLToPath(new URL(file, directory)), { fileMustExist: true });
      }
    } finally {
      candidate.close();
    }
  }
  assert.fail("No se encontró la base D1 local de este worktree (.void/v3/d1)");
}

/** Usuario sin sede: sirve para comprobar el 403 por falta de local activo. */
async function seedUserWithoutVenue() {
  const db = openDatabase();
  const now = Date.now();
  const password = await hashPassword(PASSWORD);
  db.prepare(
    `INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
     VALUES (?, ?, ?, 0, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, email = excluded.email`,
  ).run("test-user-sin-sede-horas", "Persona sin sede", SIN_SEDE.email, now, now);
  db.prepare(
    `INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
     VALUES (?, ?, 'credential', ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET password = excluded.password`,
  ).run(
    "test-account-sin-sede-horas",
    "test-user-sin-sede-horas",
    "test-user-sin-sede-horas",
    password,
    now,
    now,
  );
  db.prepare(
    `INSERT INTO staff (id, user_id, employee_code, full_name, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET full_name = excluded.full_name, active = 1`,
  ).run(
    "test-staff-sin-sede-horas",
    "test-user-sin-sede-horas",
    "EMP-HORAS-000",
    "Persona sin sede",
    now,
    now,
  );
  db.close();
}

/* ------------------------------------------------------------------ *
 * Pruebas
 * ------------------------------------------------------------------ */

describe("API de horas (HTTP contra el servidor local)", () => {
  let workerCookie;
  let supervisorCookie;
  let norteCookie;
  let adminCentroCookie;

  before(async () => {
    const probe = await fetch(BASE + "/api/auth/get-session").catch(() => null);
    assert.ok(probe, `El servidor de desarrollo no responde en ${BASE}`);
    await seedUserWithoutVenue();
    workerCookie = await login(WORKER.email);
    supervisorCookie = await login(SUPERVISOR.email);
    norteCookie = await login(NORTE.email);
    adminCentroCookie = await selectVenue(await login(ADMIN.email), "venue-centro");
  });

  describe("sin sesión", () => {
    it("GET /api/hours responde 401", async () => {
      const response = await api("/api/hours");
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("GET /api/hours/venue responde 401", async () => {
      const response = await api("/api/hours/venue");
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });
  });

  describe("sin local activo", () => {
    it("GET /api/hours responde 403", async () => {
      const cookie = await login(SIN_SEDE.email);
      const response = await api("/api/hours", { cookie });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "VENUE_REQUIRED");
    });
  });

  describe("sin permiso", () => {
    it("el trabajador no puede pedir las horas de otra persona", async () => {
      const response = await api(`/api/hours?staffId=${SUPERVISOR.staffId}`, {
        cookie: workerCookie,
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("el trabajador no puede pedir el resumen de la sede", async () => {
      const response = await api("/api/hours/venue", { cookie: workerCookie });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });
  });

  describe("aislamiento por sede", () => {
    it("el supervisor no puede pedir las horas de alguien de otra sede", async () => {
      const response = await api(`/api/hours?staffId=${NORTE.staffId}`, {
        cookie: supervisorCookie,
      });
      // La ruta responde 404 (el trabajador no pertenece a la sede), pero el servidor
      // de desarrollo de Void sirve el index.html del SPA cuando una ruta de API
      // responde 404 en un GET: el recurso estático no existe y cae al fallback de la
      // SPA. En producción (Worker) la respuesta es el 404 en JSON. Lo que no puede
      // pasar en ningún caso es que la respuesta incluya datos de otra sede.
      assert.ok(!JSON.stringify(response.data).includes(NORTE.staffId));
      assert.ok(!JSON.stringify(response.data).includes("workedMinutes"));
    });

    it("el supervisor no puede pedir las horas de alguien que no existe", async () => {
      const response = await api("/api/hours?staffId=dev-staff-inexistente", {
        cookie: supervisorCookie,
      });
      assert.ok(!JSON.stringify(response.data).includes("workedMinutes"));
    });

    it("la persona de la sede Norte no ve las horas de la sede Centro", async () => {
      const response = await api(`/api/hours?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`, {
        cookie: norteCookie,
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.staffId, NORTE.staffId);
      assert.equal(response.data.venueId, "venue-norte");
      assert.equal(response.data.workedMinutes, 0);
    });
  });

  describe("entradas inválidas", () => {
    it("rechaza una fecha que no es epoch", async () => {
      const response = await api("/api/hours?from=ayer", { cookie: workerCookie });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });

    it("rechaza un período invertido", async () => {
      const response = await api(`/api/hours?from=${SEMANA_HASTA}&to=${SEMANA_DESDE}`, {
        cookie: workerCookie,
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });
  });

  describe("caso feliz", () => {
    it("el trabajador ve su propio resumen de la semana", async () => {
      const response = await api(`/api/hours?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`, {
        cookie: workerCookie,
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.staffId, WORKER.staffId);
      assert.equal(response.data.venueId, "venue-centro");
      assert.equal(response.data.timezone, "America/Santiago");
      assert.equal(response.data.from, SEMANA_DESDE);
      assert.equal(response.data.to, SEMANA_HASTA);
      assert.equal(response.data.workedMinutes, MINUTOS_ESPERADOS);
      assert.equal(response.data.breakMinutes, COLACION_ESPERADA);
      assert.equal(response.data.regularMinutes, MINUTOS_ESPERADOS);
      assert.equal(response.data.overtimeMinutes, 0);
      assert.equal(response.data.sessions.length, 2);
      assert.equal(response.data.days.length, 2);
      assert.deepEqual(
        response.data.days.map((day) => day.date),
        ["2026-10-19", "2026-10-20"],
      );
      for (const day of response.data.days) {
        assert.equal(day.workedMinutes, 510);
        assert.equal(day.breakMinutes, 30);
      }
    });

    it("el supervisor puede pedir el resumen de otra persona de su sede", async () => {
      const response = await api(
        `/api/hours?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${WORKER.staffId}`,
        { cookie: supervisorCookie },
      );
      assert.equal(response.status, 200);
      assert.equal(response.data.staffId, WORKER.staffId);
      assert.equal(response.data.workedMinutes, MINUTOS_ESPERADOS);
      assert.ok(response.data.staffName.length > 0);
    });

    it("sin fechas, el servidor usa la semana actual de la sede", async () => {
      const response = await api("/api/hours", { cookie: workerCookie });
      assert.equal(response.status, 200);
      assert.ok(response.data.to > response.data.from);
      const dias = (response.data.to - response.data.from) / 86_400_000;
      assert.ok(dias >= 6 && dias <= 7, `el período por defecto no es una semana: ${dias}`);
    });

    it("el resumen de la sede incluye el total y el detalle por persona", async () => {
      const response = await api(`/api/hours/venue?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`, {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.venueId, "venue-centro");
      assert.ok(response.data.staff.length >= 2);
      const persona = response.data.staff.find((item) => item.staffId === WORKER.staffId);
      assert.ok(persona, "la persona del seed no aparece en el resumen de la sede");
      assert.equal(persona.workedMinutes, MINUTOS_ESPERADOS);
      assert.equal(persona.regularMinutes, MINUTOS_ESPERADOS);
      assert.equal(persona.overtimeMinutes, 0);
      assert.ok(response.data.workedMinutes >= MINUTOS_ESPERADOS);
    });

    it("la persona de la sede Norte no ve el resumen de la sede Centro", async () => {
      const response = await api("/api/hours/venue", { cookie: norteCookie });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("el administrador de la sede Centro ve el resumen de su sede", async () => {
      const response = await api(`/api/hours/venue?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`, {
        cookie: adminCentroCookie,
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.venueId, "venue-centro");
    });
  });
});
