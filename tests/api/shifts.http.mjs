// Pruebas de API de turnos contra el servidor de desarrollo de este worktree.
//
// Se ejecutan a nivel HTTP (no dentro de Vitest) porque el runtime de Workers
// no se puede cargar en el proceso de pruebas:
//
//   vp env exec -- npx void db push
//   vp env exec -- npx void db seed --yes
//   vp env exec -- npx void prepare
//   vp dev --port 5106 --strictPort
//   node --test tests/api/shifts.http.mjs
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

const ORIGIN = "http://localhost:5106";
const BASE = ORIGIN;
const PASSWORD = "Solo-Desarrollo-LiteClock-2026!";

const WORKER = { email: "trabajador@ejemplo.invalid", staffId: "dev-staff-trabajador" };
const SUPERVISOR = { email: "supervisor@ejemplo.invalid", staffId: "dev-staff-supervisor" };
const NORTE = { email: "trabajador.norte@ejemplo.invalid", staffId: "dev-staff-norte" };
const ADMIN = { email: "admin@ejemplo.invalid" };
const SIN_SEDE = { email: "sin-sede-turnos@prueba.invalid" };

// 09:00 y 18:00 en America/Santiago (UTC-3 en noviembre): lunes 2 de noviembre de 2026.
const HORA_9 = Date.UTC(2026, 10, 2, 12, 0);
const HORA_13 = Date.UTC(2026, 10, 2, 16, 0);
const HORA_18 = Date.UTC(2026, 10, 2, 21, 0);
const OTRO_DIA_9 = Date.UTC(2026, 10, 3, 12, 0);
const OTRO_DIA_13 = Date.UTC(2026, 10, 3, 16, 0);

/* ------------------------------------------------------------------ *
 * Cliente HTTP
 * ------------------------------------------------------------------ */

async function api(path, { method = "GET", body, cookie, raw } = {}) {
  const headers = {};
  if (method !== "GET" && method !== "HEAD") {
    headers.Origin = ORIGIN;
    headers["Content-Type"] = "application/json";
  }
  if (cookie) headers.Cookie = cookie;
  const init = { method, headers, redirect: "manual" };
  if (method !== "GET" && method !== "HEAD") {
    init.body = raw ?? JSON.stringify(body ?? {});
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
      const hasShifts = candidate
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='shifts'")
        .get();
      if (hasShifts) {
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
  ).run("test-user-sin-sede-turnos", "Persona sin sede", SIN_SEDE.email, now, now);
  db.prepare(
    `INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
     VALUES (?, ?, 'credential', ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET password = excluded.password`,
  ).run(
    "test-account-sin-sede-turnos",
    "test-user-sin-sede-turnos",
    "test-user-sin-sede-turnos",
    password,
    now,
    now,
  );
  db.prepare(
    `INSERT INTO staff (id, user_id, employee_code, full_name, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET full_name = excluded.full_name, active = 1`,
  ).run(
    "test-staff-sin-sede-turnos",
    "test-user-sin-sede-turnos",
    "EMP-TURNOS-000",
    "Persona sin sede",
    now,
    now,
  );
  db.close();
}

/**
 * Inserta 501 turnos en el futuro para comprobar el límite de 500 filas por respuesta.
 * Se borran al terminar la suite.
 */
function seedOverload() {
  const db = openDatabase();
  const insert = db.prepare(
    `INSERT INTO shifts (id, venue_id, staff_id, starts_at, ends_at, label, created_at, updated_at)
     VALUES (?, 'venue-centro', ?, ?, ?, 'carga-limite', ?, ?)`,
  );
  const start = Date.UTC(2099, 0, 4, 12, 0);
  db.prepare("DELETE FROM shifts WHERE label = 'carga-limite'").run();
  for (let index = 0; index < 501; index += 1) {
    const startsAt = start + index * 60_000;
    insert.run(`carga-limite-${index}`, WORKER.staffId, startsAt, startsAt + 1_800_000, 1, 1);
  }
  db.close();
}

function cleanOverload() {
  const db = openDatabase();
  db.prepare("DELETE FROM shifts WHERE label = 'carga-limite'").run();
  db.close();
}

/* ------------------------------------------------------------------ *
 * Pruebas
 * ------------------------------------------------------------------ */

describe("API de turnos (HTTP contra el servidor local)", () => {
  let workerCookie;
  let supervisorCookie;
  let norteCookie;
  let adminCentroCookie;
  let adminNorteCookie;
  let shiftNorteId;
  let shiftCentroId;
  let shiftSupervisorId;

  before(async () => {
    const probe = await fetch(BASE + "/api/auth/get-session").catch(() => null);
    assert.ok(probe, `El servidor de desarrollo no responde en ${BASE}`);
    await seedUserWithoutVenue();
    workerCookie = await login(WORKER.email);
    supervisorCookie = await login(SUPERVISOR.email);
    norteCookie = await login(NORTE.email);
    adminCentroCookie = await selectVenue(await login(ADMIN.email), "venue-centro");
    adminNorteCookie = await selectVenue(await login(ADMIN.email), "venue-norte");

    // Turno en la sede Norte: sirve para comprobar el aislamiento.
    const norte = await api("/api/shifts", {
      method: "POST",
      cookie: adminNorteCookie,
      body: { staffId: NORTE.staffId, startsAt: HORA_9, endsAt: HORA_18, label: "Norte" },
    });
    assert.equal(norte.status, 201, `crear turno en Norte: HTTP ${norte.status}`);
    shiftNorteId = norte.data.id;

    // Turno en la sede Centro, asignado a la persona que trabaja.
    const centro = await api("/api/shifts", {
      method: "POST",
      cookie: adminCentroCookie,
      body: { staffId: WORKER.staffId, startsAt: HORA_9, endsAt: HORA_18, label: "Centro" },
    });
    assert.equal(centro.status, 201, `crear turno en Centro: HTTP ${centro.status}`);
    shiftCentroId = centro.data.id;

    // Turno de otra persona de la misma sede: el trabajador no lo debe ver.
    const supervisor = await api("/api/shifts", {
      method: "POST",
      cookie: adminCentroCookie,
      body: {
        staffId: SUPERVISOR.staffId,
        startsAt: OTRO_DIA_9,
        endsAt: OTRO_DIA_13,
        label: "Del supervisor",
      },
    });
    assert.equal(supervisor.status, 201, `crear turno del supervisor: HTTP ${supervisor.status}`);
    shiftSupervisorId = supervisor.data.id;
  });

  describe("sin sesión", () => {
    it("GET /api/shifts responde 401", async () => {
      const response = await api("/api/shifts");
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("GET /api/shifts/venue responde 401", async () => {
      const response = await api("/api/shifts/venue");
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("POST /api/shifts responde 401", async () => {
      const response = await api("/api/shifts", {
        method: "POST",
        body: { staffId: WORKER.staffId, startsAt: HORA_9, endsAt: HORA_18 },
      });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("PATCH /api/shifts/:id responde 401", async () => {
      const response = await api(`/api/shifts/${shiftCentroId}`, {
        method: "PATCH",
        body: { label: "Sin permiso" },
      });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("DELETE /api/shifts/:id responde 401", async () => {
      const response = await api(`/api/shifts/${shiftCentroId}`, { method: "DELETE" });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });
  });

  describe("sin local activo", () => {
    it("GET /api/shifts responde 403", async () => {
      const cookie = await login(SIN_SEDE.email);
      const response = await api("/api/shifts", { cookie });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "VENUE_REQUIRED");
    });

    it("POST /api/shifts responde 403", async () => {
      const cookie = await login(SIN_SEDE.email);
      const response = await api("/api/shifts", {
        method: "POST",
        cookie,
        body: { staffId: WORKER.staffId, startsAt: HORA_9, endsAt: HORA_18 },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "VENUE_REQUIRED");
    });
  });

  describe("sin permiso", () => {
    it("POST /api/shifts responde 403 sin shift:manage", async () => {
      const response = await api("/api/shifts", {
        method: "POST",
        cookie: workerCookie,
        body: { staffId: WORKER.staffId, startsAt: HORA_9, endsAt: HORA_18 },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("PATCH /api/shifts/:id responde 403 sin shift:manage", async () => {
      const response = await api(`/api/shifts/${shiftCentroId}`, {
        method: "PATCH",
        cookie: workerCookie,
        body: { label: "No permitido" },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("DELETE /api/shifts/:id responde 403 sin shift:manage", async () => {
      const response = await api(`/api/shifts/${shiftCentroId}`, {
        method: "DELETE",
        cookie: workerCookie,
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("el trabajador no puede pedir los turnos de otra persona", async () => {
      const response = await api(`/api/shifts?staffId=${SUPERVISOR.staffId}`, {
        cookie: workerCookie,
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("el supervisor no puede pedir los turnos de alguien de otra sede", async () => {
      const response = await api(`/api/shifts?staffId=${NORTE.staffId}`, {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });
  });

  describe("entradas inválidas", () => {
    it("rechaza un turno que termina cuando empieza", async () => {
      const response = await api("/api/shifts", {
        method: "POST",
        cookie: supervisorCookie,
        body: { staffId: WORKER.staffId, startsAt: HORA_9, endsAt: HORA_9 },
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
      assert.match(response.data.error.message, /terminar después de empezar/);
    });

    it("rechaza un turno que termina antes de empezar", async () => {
      const response = await api("/api/shifts", {
        method: "POST",
        cookie: supervisorCookie,
        body: { staffId: WORKER.staffId, startsAt: HORA_18, endsAt: HORA_9 },
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
      assert.match(response.data.error.message, /terminar después de empezar/);
    });

    it("rechaza un cuerpo sin campos obligatorios", async () => {
      const response = await api("/api/shifts", {
        method: "POST",
        cookie: supervisorCookie,
        body: { staffId: WORKER.staffId },
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });

    it("rechaza una consulta con fecha inválida", async () => {
      const response = await api("/api/shifts?from=ayer", { cookie: supervisorCookie });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });

    it("rechaza que se elija la sede del turno", async () => {
      const response = await api("/api/shifts", {
        method: "POST",
        cookie: supervisorCookie,
        body: {
          staffId: WORKER.staffId,
          startsAt: HORA_9,
          endsAt: HORA_18,
          venueId: "venue-norte",
        },
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
      assert.match(response.data.error.message, /no se puede elegir otro/);
    });

    it("rechaza mover un turno a otra sede", async () => {
      const response = await api(`/api/shifts/${shiftCentroId}`, {
        method: "PATCH",
        cookie: supervisorCookie,
        body: { venueId: "venue-norte" },
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });
  });

  describe("asignación a alguien de otra sede", () => {
    it("rechaza asignar a un trabajador que no pertenece a la sede", async () => {
      const response = await api("/api/shifts", {
        method: "POST",
        cookie: supervisorCookie,
        body: { staffId: NORTE.staffId, startsAt: HORA_9, endsAt: HORA_18 },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
      assert.match(response.data.error.message, /no pertenece/);
    });

    it("rechaza mover un turno a un trabajador de otra sede", async () => {
      const response = await api(`/api/shifts/${shiftCentroId}`, {
        method: "PATCH",
        cookie: supervisorCookie,
        body: { staffId: NORTE.staffId },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });
  });

  describe("creación de turnos", () => {
    it("crea un turno en la sede de la sesión", async () => {
      const response = await api("/api/shifts", {
        method: "POST",
        cookie: supervisorCookie,
        body: {
          staffId: WORKER.staffId,
          startsAt: HORA_13,
          endsAt: HORA_18,
          label: "Tarde",
          note: "Turno de tarde",
        },
      });
      assert.equal(response.status, 201);
      assert.equal(response.data.venueId, "venue-centro");
      assert.equal(response.data.staffId, WORKER.staffId);
      assert.equal(response.data.startsAt, HORA_13);
      assert.equal(response.data.endsAt, HORA_18);
      assert.equal(response.data.label, "Tarde");
      assert.equal(response.data.note, "Turno de tarde");
      assert.ok(typeof response.data.id === "string" && response.data.id.length > 0);

      const listed = await api(`/api/shifts?staffId=${WORKER.staffId}`, {
        cookie: supervisorCookie,
      });
      assert.ok(listed.data.some((shift) => shift.id === response.data.id));
    });

    it("el trabajador ve sus propios turnos", async () => {
      const response = await api("/api/shifts", { cookie: workerCookie });
      assert.equal(response.status, 200);
      assert.ok(response.data.length > 0);
      for (const shift of response.data) {
        assert.equal(shift.staffId, WORKER.staffId);
        assert.equal(shift.venueId, "venue-centro");
      }
      // El turno de otra persona de la misma sede no aparece en su lista.
      assert.ok(!response.data.some((shift) => shift.id === shiftSupervisorId));
    });
  });

  describe("aislamiento por sede", () => {
    it("el supervisor de Centro no ve los turnos de la sede Norte", async () => {
      const response = await api("/api/shifts", { cookie: supervisorCookie });
      assert.equal(response.status, 200);
      assert.ok(!response.data.some((shift) => shift.id === shiftNorteId));
      for (const shift of response.data) {
        assert.equal(shift.venueId, "venue-centro");
      }
    });

    it("la persona de la sede Norte no ve los turnos de Centro", async () => {
      const response = await api("/api/shifts", { cookie: norteCookie });
      assert.equal(response.status, 200);
      assert.ok(!response.data.some((shift) => shift.id === shiftCentroId));
      assert.ok(response.data.some((shift) => shift.id === shiftNorteId));
    });

    it("PATCH de un turno de otra sede responde 404", async () => {
      const response = await api(`/api/shifts/${shiftNorteId}`, {
        method: "PATCH",
        cookie: supervisorCookie,
        body: { label: "Secuestro" },
      });
      assert.equal(response.status, 404);
      assert.equal(response.data.error.code, "NOT_FOUND");
    });

    it("DELETE de un turno de otra sede responde 404", async () => {
      const response = await api(`/api/shifts/${shiftNorteId}`, {
        method: "DELETE",
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 404);
      assert.equal(response.data.error.code, "NOT_FOUND");
    });

    it("el turno de la otra sede sigue ahí después del intento", async () => {
      const response = await api("/api/shifts", { cookie: norteCookie });
      assert.ok(response.data.some((shift) => shift.id === shiftNorteId));
    });
  });

  describe("edición y borrado", () => {
    it("edita los campos del turno", async () => {
      const response = await api(`/api/shifts/${shiftCentroId}`, {
        method: "PATCH",
        cookie: supervisorCookie,
        body: { label: "Editado", endsAt: HORA_18 },
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.label, "Editado");
      assert.equal(response.data.endsAt, HORA_18);
      assert.equal(response.data.startsAt, HORA_9);
    });

    it("rechaza una edición que deja el rango inválido", async () => {
      const response = await api(`/api/shifts/${shiftCentroId}`, {
        method: "PATCH",
        cookie: supervisorCookie,
        body: { startsAt: HORA_18 },
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
      assert.match(response.data.error.message, /terminar después de empezar/);
    });

    it("borra el turno y deja las marcas intactas", async () => {
      const before = await api("/api/marks", { cookie: workerCookie });
      const created = await api("/api/shifts", {
        method: "POST",
        cookie: supervisorCookie,
        body: { staffId: WORKER.staffId, startsAt: OTRO_DIA_9, endsAt: OTRO_DIA_13 },
      });
      assert.equal(created.status, 201);

      const deleted = await api(`/api/shifts/${created.data.id}`, {
        method: "DELETE",
        cookie: supervisorCookie,
      });
      assert.equal(deleted.status, 200);
      assert.equal(deleted.data.deleted, true);

      const gone = await api(`/api/shifts/${created.data.id}`, {
        method: "PATCH",
        cookie: supervisorCookie,
        body: { label: "No existe" },
      });
      assert.equal(gone.status, 404);

      const after = await api("/api/marks", { cookie: workerCookie });
      assert.equal(after.data.length, before.data.length);
    });
  });

  describe("consulta de turnos", () => {
    it("ordena los turnos de forma ascendente por inicio", async () => {
      const response = await api("/api/shifts", { cookie: supervisorCookie });
      const times = response.data.map((shift) => shift.startsAt);
      assert.deepEqual(
        times,
        [...times].sort((a, b) => a - b),
      );
    });

    it("filtra por fecha y por persona", async () => {
      const response = await api(`/api/shifts?from=${HORA_9}&to=${HORA_9}`, {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 200);
      for (const shift of response.data) {
        assert.equal(shift.startsAt, HORA_9);
      }
      const byStaff = await api(`/api/shifts?staffId=${WORKER.staffId}`, {
        cookie: supervisorCookie,
      });
      for (const shift of byStaff.data) {
        assert.equal(shift.staffId, WORKER.staffId);
      }
    });

    it("devuelve los datos de la sede con su zona horaria", async () => {
      const response = await api("/api/shifts/venue", { cookie: workerCookie });
      assert.equal(response.status, 200);
      assert.equal(response.data.venue.id, "venue-centro");
      assert.equal(response.data.venue.timezone, "America/Santiago");
      assert.equal(response.data.staffId, WORKER.staffId);
    });

    it("el supervisor puede pedir sus propios turnos por filtro", async () => {
      const response = await api(`/api/shifts?staffId=${SUPERVISOR.staffId}`, {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 200);
      for (const shift of response.data) {
        assert.equal(shift.staffId, SUPERVISOR.staffId);
      }
    });

    it("el supervisor recibe el personal de la sede y el trabajador no", async () => {
      const supervisor = await api("/api/shifts/venue", { cookie: supervisorCookie });
      assert.equal(supervisor.status, 200);
      assert.ok(supervisor.data.staff.length > 0);
      assert.ok(supervisor.data.staff.some((person) => person.id === WORKER.staffId));

      const worker = await api("/api/shifts/venue", { cookie: workerCookie });
      assert.equal(worker.status, 200);
      assert.deepEqual(worker.data.staff, []);
    });

    it("no devuelve más de 500 turnos por respuesta", async () => {
      seedOverload();
      try {
        const response = await api(
          `/api/shifts?from=${Date.UTC(2099, 0, 1)}&to=${Date.UTC(2100, 0, 1)}`,
          { cookie: supervisorCookie },
        );
        assert.equal(response.status, 200);
        assert.equal(response.data.length, 500);
      } finally {
        cleanOverload();
      }
    });
  });
});
