// Pruebas de API del panel de supervisor (tarjeta 08) contra el servidor de
// desarrollo de este worktree, siguiendo el patrón de las suites de marcas,
// QR y turnos: a nivel HTTP porque el runtime de Workers no carga en Vitest.
//
//   vp env exec -- npx void db push
//   vp env exec -- npx void db seed --yes
//   vp env exec -- npx void prepare
//   vp dev --port 5108 --strictPort
//   node --test tests/api/supervisor.http.mjs
//
// Los fixtures se escriben en la base D1 local de este worktree (`.void/`), que
// es la misma que usa el servidor de desarrollo. Credenciales y datos son de
// ejemplo; ninguno corresponde a una persona real.

/* oxlint-disable typescript/no-floating-promises -- node:test registra los casos de forma síncrona y devuelve una promesa que no se espera */
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { before, describe, it } from "node:test";
import Database from "better-sqlite3";
import { hashPassword } from "better-auth/crypto";

const ORIGIN = "http://localhost:5108";
const BASE = ORIGIN;
const PASSWORD = "Solo-Desarrollo-LiteClock-2026!";

const WORKER = { email: "trabajador@ejemplo.invalid", staffId: "dev-staff-trabajador" };
const SUPERVISOR = { email: "supervisor@ejemplo.invalid", staffId: "dev-staff-supervisor" };
const NORTE = { email: "trabajador.norte@ejemplo.invalid", staffId: "dev-staff-norte" };
const ADMIN = { email: "admin@ejemplo.invalid" };
const SIN_SEDE = { email: "sin-sede-supervisor@prueba.invalid" };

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

/** Usuario sin sede activa: sirve para el 403 por falta de local. */
async function seedUserWithoutVenue() {
  const db = openDatabase();
  const now = Date.now();
  const password = await hashPassword(PASSWORD);
  db.prepare(
    `INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
     VALUES (?, ?, ?, 0, ?, ?)
     ON CONFLICT(id) DO UPDATE SET email = excluded.email`,
  ).run("test-user-sin-sede-panel", "Persona sin sede", SIN_SEDE.email, now, now);
  db.prepare(
    `INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
     VALUES (?, ?, 'credential', ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET password = excluded.password`,
  ).run(
    "test-account-sin-sede-panel",
    "test-user-sin-sede-panel",
    "test-user-sin-sede-panel",
    password,
    now,
    now,
  );
  db.prepare(
    `INSERT INTO staff (id, user_id, employee_code, full_name, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET full_name = excluded.full_name, active = 1`,
  ).run(
    "test-staff-sin-sede-panel",
    "test-user-sin-sede-panel",
    "EMP-PANEL-000",
    "Persona sin sede",
    now,
    now,
  );
  db.close();
}

/** Marca de la sede Norte: sirve para comprobar el aislamiento total. */
function seedNorteMark() {
  const db = openDatabase();
  const markedAt = Date.UTC(2026, 9, 20, 12, 0); // 09:00 de Chile.
  db.prepare(
    `INSERT INTO marks (id, venue_id, staff_id, kind, method, assurance, marked_at,
        offline, device_id, evidence, note, created_at)
     VALUES ('test-mark-norte', 'venue-norte', ?, 'entry', 'pin', 'low', ?, 0,
        'dev-device-norte', 'null', NULL, ?)
     ON CONFLICT(id) DO UPDATE SET marked_at = excluded.marked_at`,
  ).run(NORTE.staffId, markedAt, Date.now());
  db.close();
  return markedAt;
}

/**
 * Corrección que la sede de la sesión "ve" pero cuya marca está en otra sede:
 * el estado hostil que la regla «no se puede aprobar una corrección pedida
 * sobre una marca de otra sede» bloquea en la revisión.
 */
function seedTrapCorrection(norteMarkedAt) {
  const db = openDatabase();
  db.prepare(
    `INSERT INTO corrections (id, venue_id, mark_id, requested_by_staff_id, reason,
        previous_values, new_values, status, created_at)
     VALUES ('test-correction-trampa', 'venue-centro', 'test-mark-norte', ?,
        'Intento de corrección sobre una marca de otra sede',
        ?, ?, 'pending', ?)
     ON CONFLICT(id) DO UPDATE SET status = 'pending', new_values = excluded.new_values`,
  ).run(
    SUPERVISOR.staffId,
    JSON.stringify({ markedAt: norteMarkedAt }),
    JSON.stringify({ markedAt: norteMarkedAt + 3_600_000 }),
    Date.now(),
  );
  db.close();
}

/** Corrección pendiente sobre una marca de la seed de la propia sede. */
function seedPendingCorrection() {
  const db = openDatabase();
  const marca = db.prepare("SELECT marked_at FROM marks WHERE id = 'dev-mark-3'").get();
  const markedAt = marca.marked_at;
  db.prepare(
    `INSERT INTO corrections (id, venue_id, mark_id, requested_by_staff_id, reason,
        previous_values, new_values, status, created_at)
     VALUES ('test-correction-pendiente', 'venue-centro', 'dev-mark-3', ?,
        'La marca quedó una hora tarde; se ajusta a la hora del turno',
        ?, ?, 'pending', ?)
     ON CONFLICT(id) DO UPDATE SET status = 'pending',
        previous_values = excluded.previous_values, new_values = excluded.new_values`,
  ).run(
    SUPERVISOR.staffId,
    JSON.stringify({ markedAt }),
    JSON.stringify({ markedAt: markedAt - 3_600_000 }),
    Date.now(),
  );
  db.close();
  return markedAt;
}

/** Otra corrección pendiente para probar el rechazo. */
function seedRejectCorrection() {
  const db = openDatabase();
  const marca = db.prepare("SELECT marked_at FROM marks WHERE id = 'dev-mark-2'").get();
  const markedAt = marca.marked_at;
  db.prepare(
    `INSERT INTO corrections (id, venue_id, mark_id, requested_by_staff_id, reason,
        previous_values, new_values, status, created_at)
     VALUES ('test-correction-rechazar', 'venue-centro', 'dev-mark-2', ?,
        'Motivo de rechazo de ejemplo', ?, ?, 'pending', ?)
     ON CONFLICT(id) DO UPDATE SET status = 'pending',
        previous_values = excluded.previous_values, new_values = excluded.new_values`,
  ).run(
    SUPERVISOR.staffId,
    JSON.stringify({ markedAt }),
    JSON.stringify({ markedAt: markedAt + 60_000 }),
    Date.now(),
  );
  db.close();
}

/** Corrección aprobada por la seed: sirve para el 409 al re-revisar. */
function seedApprovedReviewState() {
  const db = openDatabase();
  db.prepare("UPDATE corrections SET status = 'approved' WHERE id = 'dev-correction-1'").run();
  db.close();
}

/** 501 marcas futuras con patrón identificable; se borran al terminar. */
function seedOverload() {
  const db = openDatabase();
  db.prepare("DELETE FROM marks WHERE note = 'carga-limite-panel'").run();
  const insert = db.prepare(
    `INSERT INTO marks (id, venue_id, staff_id, kind, method, assurance, marked_at,
        offline, device_id, evidence, note, created_at)
     VALUES (?, 'venue-centro', ?, 'entry', 'pin', 'low', ?, 0, 'dev-carga', 'null',
        'carga-limite-panel', ?)`,
  );
  const base = Date.UTC(2099, 0, 4, 12, 0);
  for (let index = 0; index < 501; index += 1) {
    insert.run(`carga-limite-panel-${index}`, WORKER.staffId, base + index * 60_000, 1);
  }
  db.close();
}

function cleanOverload() {
  const db = openDatabase();
  db.prepare("DELETE FROM marks WHERE note = 'carga-limite-panel'").run();
  db.close();
}

function auditRows(action) {
  const db = openDatabase();
  const rows = db
    .prepare(
      `SELECT venue_id, actor_staff_id, action, target_type, target_id, detail
       FROM audit_log WHERE action = ? ORDER BY created_at DESC`,
    )
    .all(action);
  db.close();
  return rows;
}

/* ------------------------------------------------------------------ *
 * Pruebas
 * ------------------------------------------------------------------ */

describe("API del panel de supervisor (HTTP contra el servidor local)", () => {
  let workerCookie;
  let supervisorCookie;
  let adminNorteCookie;
  let norteMarkedAt;
  let pendienteMarkedAt;

  before(async () => {
    const probe = await fetch(BASE + "/api/auth/get-session").catch(() => null);
    assert.ok(probe, `El servidor de desarrollo no responde en ${BASE}`);
    await seedUserWithoutVenue();
    norteMarkedAt = seedNorteMark();
    pendienteMarkedAt = seedPendingCorrection();
    seedRejectCorrection();
    seedTrapCorrection(norteMarkedAt);
    seedApprovedReviewState();

    workerCookie = await login(WORKER.email);
    supervisorCookie = await login(SUPERVISOR.email);
    adminNorteCookie = await selectVenue(await login(ADMIN.email), "venue-norte");
  });

  describe("sin sesión", () => {
    it("GET /api/supervisor/marks responde 401", async () => {
      const response = await api("/api/supervisor/marks");
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("POST /api/supervisor/marks responde 401", async () => {
      const response = await api("/api/supervisor/marks", {
        method: "POST",
        body: { staffId: WORKER.staffId, kind: "entry", note: "Sin sesión" },
      });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("GET /api/supervisor/corrections responde 401", async () => {
      const response = await api("/api/supervisor/corrections");
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("POST /api/supervisor/corrections responde 401", async () => {
      const response = await api("/api/supervisor/corrections", {
        method: "POST",
        body: {
          markId: "dev-mark-1",
          reason: "Sin sesión",
          newValues: { kind: "exit" },
        },
      });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("POST review responde 401", async () => {
      const response = await api("/api/supervisor/corrections/test-correction-pendiente/review", {
        method: "POST",
        body: { decision: "approved" },
      });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });
  });

  describe("sin local activo", () => {
    it("GET /api/supervisor/marks responde 403 VENUE_REQUIRED", async () => {
      const cookie = await login(SIN_SEDE.email);
      const response = await api("/api/supervisor/marks", { cookie });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "VENUE_REQUIRED");
    });

    it("POST /api/supervisor/marks responde 403 VENUE_REQUIRED", async () => {
      const cookie = await login(SIN_SEDE.email);
      const response = await api("/api/supervisor/marks", {
        method: "POST",
        cookie,
        body: { staffId: WORKER.staffId, kind: "entry", note: "Sin local" },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "VENUE_REQUIRED");
    });
  });

  describe("un trabajador no ve datos del panel (403)", () => {
    it("GET /api/supervisor/marks responde 403", async () => {
      const response = await api("/api/supervisor/marks", { cookie: workerCookie });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
      assert.ok(!Array.isArray(response.data));
    });

    it("POST /api/supervisor/marks (behalf) responde 403", async () => {
      const response = await api("/api/supervisor/marks", {
        method: "POST",
        cookie: workerCookie,
        body: { staffId: WORKER.staffId, kind: "entry", note: "Intento de trabajador" },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("GET /api/supervisor/corrections responde 403", async () => {
      const response = await api("/api/supervisor/corrections", { cookie: workerCookie });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("POST /api/supervisor/corrections responde 403", async () => {
      const response = await api("/api/supervisor/corrections", {
        method: "POST",
        cookie: workerCookie,
        body: {
          markId: "dev-mark-1",
          reason: "Intento de trabajador",
          newValues: { kind: "exit" },
        },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("POST review responde 403", async () => {
      const response = await api("/api/supervisor/corrections/test-correction-pendiente/review", {
        method: "POST",
        cookie: workerCookie,
        body: { decision: "approved" },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });
  });

  describe("GET /api/supervisor/marks: solo la sede de la sesión", () => {
    it("la lista solo trae marcas de la sede del supervisor y no la de Norte", async () => {
      const response = await api("/api/supervisor/marks?from=0", { cookie: supervisorCookie });
      assert.equal(response.status, 200);
      assert.ok(Array.isArray(response.data));
      assert.ok(response.data.some((mark) => mark.id === "dev-mark-1"));
      assert.ok(!response.data.some((mark) => mark.id === "test-mark-norte"));
      for (const mark of response.data) {
        assert.equal(mark.venueId, "venue-centro");
      }
    });

    it("cada marca trae su garantía legible y sus distintivos", async () => {
      const response = await api("/api/supervisor/marks", { cookie: supervisorCookie });
      assert.equal(response.status, 200);
      const [mark] = response.data;
      assert.ok(["high", "medium", "low"].includes(mark.assurance));
      for (const mark2 of response.data) {
        assert.equal(typeof mark2.flags.lowAssurance, "boolean");
        assert.equal(typeof mark2.flags.offline, "boolean");
        assert.equal(typeof mark2.flags.behalf, "boolean");
        assert.equal(typeof mark2.flags.skew, "boolean");
      }
    });

    it("filtra por persona", async () => {
      const response = await api(`/api/supervisor/marks?staffId=${WORKER.staffId}`, {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 200);
      for (const mark of response.data) {
        assert.equal(mark.staffId, WORKER.staffId);
      }
    });

    it("rechaza una persona de otra sede (403) y una inexistente (403)", async () => {
      const norte = await api(`/api/supervisor/marks?staffId=${NORTE.staffId}`, {
        cookie: supervisorCookie,
      });
      assert.equal(norte.status, 403);
      assert.equal(norte.data.error.code, "FORBIDDEN");
      assert.match(norte.data.error.message, /no pertenece/);

      const fantasma = await api("/api/supervisor/marks?staffId=staff-inexistente", {
        cookie: supervisorCookie,
      });
      assert.equal(fantasma.status, 403);
    });

    it("filtra por garantía", async () => {
      const response = await api("/api/supervisor/marks?assurance=low", {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 200);
      assert.ok(response.data.length > 0);
      for (const mark of response.data) {
        assert.equal(mark.assurance, "low");
      }
      const altas = await api("/api/supervisor/marks?assurance=high", {
        cookie: supervisorCookie,
      });
      for (const mark of altas.data) {
        assert.equal(mark.assurance, "high");
      }
    });

    it("el filtro «solo llamativas» devuelve garantía baja, offline, behalf o reloj desviado", async () => {
      const response = await api("/api/supervisor/marks?flagged=1", {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 200);
      assert.ok(response.data.length > 0);
      for (const mark of response.data) {
        const llamativa =
          mark.flags.lowAssurance || mark.flags.offline || mark.flags.behalf || mark.flags.skew;
        assert.ok(llamativa, `la marca ${mark.id} no es llamativa y apareció con flagged=1`);
      }
    });

    it("rechaza filtros inválidos con 400", async () => {
      const garantia = await api("/api/supervisor/marks?assurance=garantia-fantasma", {
        cookie: supervisorCookie,
      });
      assert.equal(garantia.status, 400);
      assert.equal(garantia.data.error.code, "INVALID_INPUT");

      const llamativas = await api("/api/supervisor/marks?flagged=sin-filtro", {
        cookie: supervisorCookie,
      });
      assert.equal(llamativas.status, 400);

      const fecha = await api("/api/supervisor/marks?from=ayer", {
        cookie: supervisorCookie,
      });
      assert.equal(fecha.status, 400);
    });
  });

  describe("POST /api/supervisor/marks: marcar en behalf", () => {
    it("crea la marca con motivo, garantía baja y hora del servidor", async () => {
      const before = Date.now();
      const response = await api("/api/supervisor/marks", {
        method: "POST",
        cookie: supervisorCookie,
        body: {
          staffId: WORKER.staffId,
          kind: "exit",
          note: "Olvidó marcar la salida y avisó por teléfono.",
        },
      });
      const after = Date.now();
      assert.equal(response.status, 201);
      assert.equal(response.data.staffId, WORKER.staffId);
      assert.equal(response.data.venueId, "venue-centro");
      assert.equal(response.data.kind, "exit");
      assert.equal(response.data.method, "pin", "la garantía nunca supera low: método pin");
      assert.equal(response.data.assurance, "low");
      assert.equal(response.data.deviceId, "behalf");
      assert.equal(response.data.createdByStaffId, SUPERVISOR.staffId);
      assert.equal(response.data.note, "Olvidó marcar la salida y avisó por teléfono.");
      assert.ok(
        response.data.markedAt >= before && response.data.markedAt <= after,
        "la hora la eligió el servidor",
      );

      const audit = auditRows("mark.create_behalf");
      const entry = audit.find((row) => row.target_id === response.data.id);
      assert.ok(entry, "la marca en behalf no dejó fila en audit_log");
      assert.equal(entry.venue_id, "venue-centro");
      assert.equal(entry.actor_staff_id, SUPERVISOR.staffId);
      assert.equal(entry.target_type, "mark");
      const detail = JSON.parse(entry.detail);
      assert.equal(detail.staffId, WORKER.staffId);
      assert.equal(detail.assurance, "low");

      // La marca queda visible para todos: el trabajador la ve en su propia lista.
      const workerList = await api("/api/marks?from=0", { cookie: workerCookie });
      assert.ok(workerList.data.some((mark) => mark.id === response.data.id));
    });

    it("rechaza el motivo vacío y el motivo de solo espacios (400 con mensaje claro)", async () => {
      const vacio = await api("/api/supervisor/marks", {
        method: "POST",
        cookie: supervisorCookie,
        body: { staffId: WORKER.staffId, kind: "entry", note: "" },
      });
      assert.equal(vacio.status, 400);
      assert.equal(vacio.data.error.code, "INVALID_INPUT");
      assert.match(vacio.data.error.message, /no puede ir vacío/);

      const espacios = await api("/api/supervisor/marks", {
        method: "POST",
        cookie: supervisorCookie,
        body: { staffId: WORKER.staffId, kind: "entry", note: "    " },
      });
      assert.equal(espacios.status, 400);
      assert.match(espacios.data.error.message, /no puede ir vacío/);
    });

    it("rechaza sin motivo, con tipo inválido y con cuerpo elegible de sede", async () => {
      const sinNota = await api("/api/supervisor/marks", {
        method: "POST",
        cookie: supervisorCookie,
        body: { staffId: WORKER.staffId, kind: "entry" },
      });
      assert.equal(sinNota.status, 400);

      const tipo = await api("/api/supervisor/marks", {
        method: "POST",
        cookie: supervisorCookie,
        body: { staffId: WORKER.staffId, kind: "almuerzo", note: "Motivo" },
      });
      assert.equal(tipo.status, 400);

      const sede = await api("/api/supervisor/marks", {
        method: "POST",
        cookie: supervisorCookie,
        body: {
          staffId: WORKER.staffId,
          kind: "entry",
          note: "Motivo",
          venueId: "venue-norte",
        },
      });
      assert.equal(sede.status, 400);
    });

    it("rechaza marcar para una persona de otra sede (403)", async () => {
      const response = await api("/api/supervisor/marks", {
        method: "POST",
        cookie: supervisorCookie,
        body: { staffId: NORTE.staffId, kind: "entry", note: "Persona de otro local" },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
      assert.match(response.data.error.message, /no pertenece/);
    });
  });

  describe("POST /api/supervisor/corrections: pedir una corrección", () => {
    it("queda pendiente, guarda previos y no altera la marca", async () => {
      const list = await api("/api/supervisor/marks?staffId=dev-staff-trabajador", {
        cookie: supervisorCookie,
      });
      const original = list.data.find((mark) => mark.id === "dev-mark-1");
      assert.ok(original, "la marca de la seed no apareció");

      const response = await api("/api/supervisor/corrections", {
        method: "POST",
        cookie: supervisorCookie,
        body: {
          markId: "dev-mark-1",
          reason: "Entró a las 09:05 según el encargado del local.",
          newValues: { markedAt: original.markedAt - 300_000, kind: "entry" },
        },
      });
      assert.equal(response.status, 201);
      assert.equal(response.data.status, "pending");
      assert.equal(response.data.markId, "dev-mark-1");
      assert.equal(response.data.requestedByStaffId, SUPERVISOR.staffId);
      assert.deepEqual(response.data.newValues, {
        markedAt: original.markedAt - 300_000,
        kind: "entry",
      });
      assert.deepEqual(response.data.previousValues, {
        markedAt: original.markedAt,
        kind: "entry",
      });

      const after = await api("/api/supervisor/marks?staffId=dev-staff-trabajador", {
        cookie: supervisorCookie,
      });
      const unchanged = after.data.find((mark) => mark.id === "dev-mark-1");
      assert.equal(
        unchanged.markedAt,
        original.markedAt,
        "la corrección pendiente alteró la marca",
      );
    });

    it("rechaza el motivo vacío, la corrección sin cambios y la marca de otra sede", async () => {
      const vacio = await api("/api/supervisor/corrections", {
        method: "POST",
        cookie: supervisorCookie,
        body: { markId: "dev-mark-1", reason: "", newValues: { kind: "exit" } },
      });
      assert.equal(vacio.status, 400);
      assert.match(vacio.data.error.message, /no puede ir vacío/);

      const espacios = await api("/api/supervisor/corrections", {
        method: "POST",
        cookie: supervisorCookie,
        body: { markId: "dev-mark-1", reason: "   ", newValues: { kind: "exit" } },
      });
      assert.equal(espacios.status, 400);

      const sinCambios = await api("/api/supervisor/corrections", {
        method: "POST",
        cookie: supervisorCookie,
        body: { markId: "dev-mark-1", reason: "Motivo", newValues: {} },
      });
      assert.equal(sinCambios.status, 400);
      assert.match(sinCambios.data.error.message, /nueva hora o el nuevo tipo/);

      const otraSede = await api("/api/supervisor/corrections", {
        method: "POST",
        cookie: supervisorCookie,
        body: { markId: "test-mark-norte", reason: "Marca ajena", newValues: { kind: "exit" } },
      });
      assert.equal(otraSede.status, 404);
      assert.equal(otraSede.data.error.code, "NOT_FOUND");
    });
  });

  describe("GET /api/supervisor/corrections", () => {
    it("lista las correcciones de la sede con filtro de estado", async () => {
      const pendientes = await api("/api/supervisor/corrections?status=pending", {
        cookie: supervisorCookie,
      });
      assert.equal(pendientes.status, 200);
      assert.ok(pendientes.data.some((row) => row.id === "test-correction-pendiente"));
      for (const row of pendientes.data) {
        assert.equal(row.status, "pending");
        assert.equal(row.venueId, "venue-centro");
      }

      const aprobadas = await api("/api/supervisor/corrections?status=approved", {
        cookie: supervisorCookie,
      });
      assert.ok(aprobadas.data.some((row) => row.id === "dev-correction-1"));
    });

    it("rechaza un estado inválido (400)", async () => {
      const response = await api("/api/supervisor/corrections?status=pasada", {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 400);
    });
  });

  describe("POST review: aprobar aplica la marca una sola vez", () => {
    it("aprobar cambia la marca, borra la pendiente y deja auditoría", async () => {
      const response = await api("/api/supervisor/corrections/test-correction-pendiente/review", {
        method: "POST",
        cookie: supervisorCookie,
        body: { decision: "approved" },
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.status, "approved");
      assert.equal(response.data.reviewedByStaffId, SUPERVISOR.staffId);
      assert.ok(response.data.reviewedAt);

      const marks = await api("/api/supervisor/marks?staffId=dev-staff-trabajador", {
        cookie: supervisorCookie,
      });
      const amostrada = marks.data.find((mark) => mark.id === "dev-mark-3");
      assert.equal(
        amostrada.markedAt,
        pendienteMarkedAt - 3_600_000,
        "la marca no cambió al aprobar",
      );

      const audit = auditRows("correction.approved");
      const entry = audit.find((row) => row.target_id === "test-correction-pendiente");
      assert.ok(entry, "la aprobación no dejó fila en audit_log");
      assert.equal(entry.venue_id, "venue-centro");
      assert.equal(entry.actor_staff_id, SUPERVISOR.staffId);
      assert.equal(entry.target_type, "correction");
      const detail = JSON.parse(entry.detail);
      assert.equal(detail.markId, "dev-mark-3");
      assert.ok(detail.previousValues.markedAt, "el detalle no trae los valores previos");

      // Una sola vez: revisar de nuevo responde 409 y la marca no cambia otra vez.
      const again = await api("/api/supervisor/corrections/test-correction-pendiente/review", {
        method: "POST",
        cookie: supervisorCookie,
        body: { decision: "approved" },
      });
      assert.equal(again.status, 409);
      assert.equal(again.data.error.code, "CONFLICT");

      const tendero = await api("/api/supervisor/corrections/test-correction-pendiente/review", {
        method: "POST",
        cookie: supervisorCookie,
        body: { decision: "rejected" },
      });
      assert.equal(tendero.status, 409);
    });
  });

  describe("POST review: corrrección sobre una marca de otra sede", () => {
    it("un supervisor no puede aprobar su propia corrección sobre una marca en la otra sede", async () => {
      const response = await api("/api/supervisor/corrections/test-correction-trampa/review", {
        method: "POST",
        cookie: supervisorCookie,
        body: { decision: "approved" },
      });
      assert.equal(response.status, 404);
      assert.equal(response.data.error.code, "NOT_FOUND");

      // La marca de Norte quedó intacta y la corrección sigue pendiente.
      const db = openDatabase();
      const marca = db.prepare("SELECT marked_at FROM marks WHERE id = 'test-mark-norte'").get();
      assert.equal(marca.marked_at, norteMarkedAt);
      const correccion = db
        .prepare("SELECT status FROM corrections WHERE id = 'test-correction-trampa'")
        .get();
      assert.equal(correccion.status, "pending");
      db.close();

      const aprobadas = auditRows("correction.approved").filter(
        (row) => row.target_id === "test-correction-trampa",
      );
      assert.equal(aprobadas.length, 0, "la corrección trampa dejó auditoría de aprobación");
    });
  });

  describe("POST review: rechazar deja la marca igual", () => {
    it("rechazar no aplica cambios, deja auditoría y el re-review da 409", async () => {
      const list = await api("/api/supervisor/marks?staffId=dev-staff-trabajador", {
        cookie: supervisorCookie,
      });
      const original = list.data.find((mark) => mark.id === "dev-mark-2");

      const response = await api("/api/supervisor/corrections/test-correction-rechazar/review", {
        method: "POST",
        cookie: supervisorCookie,
        body: { decision: "rejected" },
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.status, "rejected");

      const after = await api("/api/supervisor/marks?staffId=dev-staff-trabajador", {
        cookie: supervisorCookie,
      });
      const unchanged = after.data.find((mark) => mark.id === "dev-mark-2");
      assert.equal(unchanged.markedAt, original.markedAt);

      const audit = auditRows("correction.rejected");
      assert.ok(audit.some((row) => row.target_id === "test-correction-rechazar"));

      const again = await api("/api/supervisor/corrections/test-correction-rechazar/review", {
        method: "POST",
        cookie: supervisorCookie,
        body: { decision: "rejected" },
      });
      assert.equal(again.status, 409);
    });
  });

  describe("POST review: casos límite", () => {
    it("una corrección de otra sede es 404 y una inexistente también", async () => {
      const db = openDatabase();
      db.prepare(
        `INSERT INTO corrections (id, venue_id, mark_id, requested_by_staff_id, reason,
            previous_values, new_values, status, created_at)
         VALUES ('test-correction-norte', 'venue-norte', 'test-mark-norte', ?,
            'Corrección de la otra sede', 'null', 'null', 'pending', ?)
         ON CONFLICT(id) DO UPDATE SET status = 'pending'`,
      ).run(NORTE.staffId, Date.now());
      db.close();

      const ajena = await api("/api/supervisor/corrections/test-correction-norte/review", {
        method: "POST",
        cookie: supervisorCookie,
        body: { decision: "approved" },
      });
      assert.equal(ajena.status, 404);
      assert.equal(ajena.data.error.code, "NOT_FOUND");

      const inexistente = await api("/api/supervisor/corrections/no-existe/review", {
        method: "POST",
        cookie: supervisorCookie,
        body: { decision: "approved" },
      });
      assert.equal(inexistente.status, 404);
    });

    it("rechaza un cuerpo sin decisión o con decisión inválida (400)", async () => {
      const vacio = await api("/api/supervisor/corrections/test-correction-trampa/review", {
        method: "POST",
        cookie: supervisorCookie,
        body: {},
      });
      assert.equal(vacio.status, 400);

      const rara = await api("/api/supervisor/corrections/test-correction-trampa/review", {
        method: "POST",
        cookie: supervisorCookie,
        body: { decision: "aceptada" },
      });
      assert.equal(rara.status, 400);
    });

    it("un revisor de la otra sede tampoco alcanza la corrección (404)", async () => {
      const response = await api("/api/supervisor/corrections/test-correction-rechazar/review", {
        method: "POST",
        cookie: adminNorteCookie,
        body: { decision: "rejected" },
      });
      assert.equal(response.status, 404);
      assert.equal(response.data.error.code, "NOT_FOUND");
    });
  });

  describe("límite de filas", () => {
    it("GET /api/supervisor/marks no devuelve más de 500 filas", async () => {
      seedOverload();
      try {
        const response = await api(
          `/api/supervisor/marks?from=${Date.UTC(2098, 11, 1)}&to=${Date.UTC(2099, 1, 1)}`,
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
