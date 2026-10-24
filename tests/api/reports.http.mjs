// Pruebas de API de reportes y CSV (tarjeta 09) contra el servidor de desarrollo de
// este worktree, siguiendo el patrón de las suites de horas y supervisor: a nivel HTTP
// porque el runtime de Workers no carga en Vitest.
//
//   vp env exec -- npx void db push
//   vp env exec -- npx void db seed --yes     <- re-sembrar ANTES de cada suite:
//        las suites comparten la base local y dejan datos (regla del AGENTS.md)
//   vp env exec -- npx void prepare
//   vp dev --port 5109 --strictPort
//   node --test tests/api/reports.http.mjs   (bajo el candado: flock ~/.cache/herdr/pesado.lock)
//
// Los fixtures se escriben en la base D1 local de este worktree (`.void/`), que es la
// misma que usa el servidor de desarrollo. Credenciales y datos son de ejemplo; ninguno
// corresponde a una persona real.

/* oxlint-disable typescript/no-floating-promises -- node:test registra los casos de forma síncrona y devuelve una promesa que no se espera */
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { before, describe, it } from "node:test";
import Database from "better-sqlite3";
import { hashPassword } from "better-auth/crypto";

const ORIGIN = "http://localhost:5109";
const BASE = ORIGIN;
const PASSWORD = "Solo-Desarrollo-LiteClock-2026!";

const WORKER = { email: "trabajador@ejemplo.invalid", staffId: "dev-staff-trabajador" };
const SUPERVISOR = { email: "supervisor@ejemplo.invalid", staffId: "dev-staff-supervisor" };
const NORTE = { email: "trabajador.norte@ejemplo.invalid", staffId: "dev-staff-norte" };
const ADMIN = { email: "admin@ejemplo.invalid", staffId: "dev-staff-admin" };
const SIN_SEDE = { email: "sin-sede-reportes@prueba.invalid" };

// Personal de la sede Norte con dato por sobre los caps del resumen y del CSV. Sin
// usuario de sesión: las pruebas solo lo consultan con la administración de Norte.
const OVL_MARKS = {
  staffId: "test-staff-ovl-marks-reportes",
  fullName: "Trabajadora con muchas marcas",
  code: "EMP-REPORTES-001",
};
const OVL_SHIFTS = {
  staffId: "test-staff-ovl-shifts-reportes",
  fullName: "Persona con muchos turnos",
  code: "EMP-REPORTES-002",
};

// Semana del lunes 19 al domingo 25 de octubre de 2026 (America/Santiago, UTC-3 en
// octubre): es la semana con marcas y turnos del seed.
const SEMANA_DESDE = Date.UTC(2026, 9, 19, 3, 0);
const SEMANA_HASTA = Date.UTC(2026, 9, 26, 3, 0);

// Con el re-seed, el trabajador tiene dos jornadas de 09:00 a 18:00 con 30 min de
// colación: 510 min cada una (1020 en total), como fija la suite de horas.
const MINUTOS_JORNADA = 510;
const MINUTOS_ESPERADOS = 1020;

const MARKS_HEADER = [
  "sede",
  "trabajador",
  "codigo",
  "tipo",
  "metodo",
  "garantia",
  "hora_local",
  "offline",
  "en_behalf",
  "nota",
].join(";");

const HOURS_HEADER = [
  "sede",
  "trabajador",
  "codigo",
  "dia",
  "minutos_trabajados",
  "minutos_regulares",
  "minutos_extras",
  "anomalias",
].join(";");

/* ------------------------------------------------------------------ *
 * Cliente HTTP
 * ------------------------------------------------------------------ */

const UTF8_BOM_BYTES = [0xef, 0xbb, 0xbf];

/**
 * El CSV del servidor empieza con el BOM UTF-8 (EF BB BF). La spec de fetch lo
 * descarta silenciosamente con `response.text()` (el decode estándar quita el BOM), así
 * que este cliente lee el `arrayBuffer`: el campo `raw` entrega los bytes crudos para
 * verificar el BOM byte a byte, y el texto resultante (decodificado con el decodificador
 * estándar) sirve para comparar contenido.
 */
async function api(path, { cookie } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(BASE + path, {
    method: "GET",
    headers,
    redirect: "manual",
  });
  const raw = new Uint8Array(await response.arrayBuffer());
  const text = new TextDecoder("utf-8").decode(raw);
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: response.status, data, headers: response.headers, raw };
}

/** Los tres bytes del BOM UTF-8, verificados byte a byte sobre la respuesta cruda. */
function assertUtf8Bom(raw) {
  assert.equal(raw[0], UTF8_BOM_BYTES[0], "BOM UTF-8: el primer byte debe ser EF");
  assert.equal(raw[1], UTF8_BOM_BYTES[1], "BOM UTF-8: el segundo byte debe ser BB");
  assert.equal(raw[2], UTF8_BOM_BYTES[2], "BOM UTF-8: el tercer byte debe ser BF");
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

/** Filas del CSV sin la última entrada vacía por el CRLF final. El texto llega ya sin BOM. */
function csvLines(body) {
  return body.split("\r\n").slice(0, -1);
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
  ).run("test-user-sin-sede-reportes", "Persona sin sede", SIN_SEDE.email, now, now);
  db.prepare(
    `INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
     VALUES (?, ?, 'credential', ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET password = excluded.password`,
  ).run(
    "test-account-sin-sede-reportes",
    "test-user-sin-sede-reportes",
    "test-user-sin-sede-reportes",
    password,
    now,
    now,
  );
  db.prepare(
    `INSERT INTO staff (id, user_id, employee_code, full_name, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET full_name = excluded.full_name, active = 1`,
  ).run(
    "test-staff-sin-sede-reportes",
    "test-user-sin-sede-reportes",
    "EMP-REPORTES-000",
    "Persona sin sede",
    now,
    now,
  );
  db.close();
}

/** Marca de la sede Norte: sirve para comprobar el aislamiento del CSV. */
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
 * Personal de prueba en la Norte con historial por sobre los caps de la tarjeta 09:
 * 10_001 marcas pares entrada/salida de un segundo (sesión de 0 minutos: ni anomalías
 * ni minutos que alteren otras pruebas) y 501 turnos. Los ids fijos con
 * `ON CONFLICT DO NOTHING` hacen el fixture idempotente.
 */
function seedOverflowStaff() {
  const db = openDatabase();
  const now = Date.now();
  const insertUser = db.prepare(
    `INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
     VALUES (?, ?, ?, 0, ?, ?)
     ON CONFLICT(id) DO NOTHING`,
  );
  const insertAccount = db.prepare(
    `INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
     VALUES (?, ?, 'credential', ?, ?, ?, ?)
     ON CONFLICT(id) DO NOTHING`,
  );
  const insertStaff = db.prepare(
    `INSERT INTO staff (id, user_id, employee_code, full_name, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET full_name = excluded.full_name, active = 1`,
  );
  const insertMember = db.prepare(
    `INSERT INTO venue_members (id, venue_id, staff_id, role, active, created_at, updated_at)
     VALUES (?, 'venue-norte', ?, 'worker', 1, ?, ?)
     ON CONFLICT(venue_id, staff_id) DO UPDATE SET active = 1`,
  );
  const insertMark = db.prepare(
    `INSERT INTO marks (id, venue_id, staff_id, kind, method, assurance, marked_at,
        offline, device_id, evidence, note, created_at)
     VALUES (?, 'venue-norte', ?, ?, 'pin', 'low', ?, 0, 'dev-device-norte', 'null', NULL, ?)
     ON CONFLICT(id) DO NOTHING`,
  );
  const insertShift = db.prepare(
    `INSERT INTO shifts (id, venue_id, staff_id, starts_at, ends_at, created_at, updated_at)
     VALUES (?, 'venue-norte', ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO NOTHING`,
  );

  const seedPerson = (suffix, staffId, code, fullName) => {
    const userId = `test-user-ovl-${suffix}-reportes`;
    insertUser.run(userId, fullName, `ovl-${suffix}@prueba.invalid`, now, now);
    // Personas de prueba sin sesión: la contraseña nunca se usa para entrar.
    insertAccount.run(`test-account-${userId}`, userId, userId, "sin-acceso-de-prueba", now, now);
    insertStaff.run(staffId, userId, code, fullName, now, now);
    insertMember.run(`test-member-${staffId}`, staffId, now, now);
  };

  db.transaction(() => {
    seedPerson("marks", OVL_MARKS.staffId, OVL_MARKS.code, OVL_MARKS.fullName);
    seedPerson("shifts", OVL_SHIFTS.staffId, OVL_SHIFTS.code, OVL_SHIFTS.fullName);

    // 5_000 pares entrada/salida de 1 s + la marca 10_001 (la delatora del cap 10_000
    // del CSV): el periodo de la semana de prueba, sin anomalías ni minutos.
    for (let index = 0; index < 5_000; index += 1) {
      const at = SEMANA_DESDE + index * 60_000;
      insertMark.run(`test-mark-ovl-${index}-e`, OVL_MARKS.staffId, "entry", at, now);
      insertMark.run(`test-mark-ovl-${index}-s`, OVL_MARKS.staffId, "exit", at + 1_000, now);
    }
    insertMark.run(
      "test-mark-ovl-extra",
      OVL_MARKS.staffId,
      "entry",
      SEMANA_DESDE + 5_000 * 60_000 + 60_000,
      now,
    );

    // 501 turnos: uno más que el cap del resumen (500).
    for (let index = 0; index < 501; index += 1) {
      const startsAt = SEMANA_DESDE + index * 60_000;
      insertShift.run(
        `test-shift-ovl-${index}`,
        OVL_SHIFTS.staffId,
        startsAt,
        startsAt + 60_000,
        now,
        now,
      );
    }
  })();
  db.close();
}

/**
 * Marca del supervisor con nota que trae coma y comillas: fija el escapado del CSV de
 * marcas contra el servicio real. Queda sin salida (anomalía SIN_SALIDA) y así no
 * cambia las horas del trabajador (1020 min del seed).
 * @returns {{markedAt: number}}
 */
function seedNotaConComas() {
  const db = openDatabase();
  const markedAt = Date.UTC(2026, 9, 21, 15, 0); // 12:00 Chile del 21 oct.
  const note = 'Se corrigió por teléfono, dijo "llegué tarde, me quedó la hora"';
  db.prepare(
    `INSERT INTO marks (id, venue_id, staff_id, kind, method, assurance, marked_at,
        offline, device_id, evidence, note, created_at)
     VALUES ('test-mark-nota', 'venue-centro', ?, 'entry', 'pin', 'low', ?, 1,
        'dev-device-norte', 'null', ?, ?)
     ON CONFLICT(id) DO UPDATE SET marked_at = excluded.marked_at, note = excluded.note,
        offline = excluded.offline`,
  ).run(SUPERVISOR.staffId, markedAt, note, Date.now());
  db.close();
  return { markedAt, note };
}

/* ------------------------------------------------------------------ *
 * Pruebas
 * ------------------------------------------------------------------ */

describe("API de reportes (HTTP contra el servidor local)", () => {
  let workerCookie;
  let supervisorCookie;
  let norteCookie;
  let adminNorteCookie;
  let sinSedeCookie;

  before(async () => {
    const probe = await fetch(BASE + "/api/auth/get-session").catch(() => null);
    assert.ok(probe, `El servidor de desarrollo no responde en ${BASE}`);
    await seedUserWithoutVenue();
    seedNorteMark();
    seedNotaConComas();
    seedOverflowStaff();
    workerCookie = await login(WORKER.email);
    supervisorCookie = await login(SUPERVISOR.email);
    norteCookie = await login(NORTE.email);
    const adminCookie = await login(ADMIN.email);
    await selectVenue(adminCookie, "venue-centro");
    adminNorteCookie = await selectVenue(adminCookie, "venue-norte");
    sinSedeCookie = await login(SIN_SEDE.email);
  });

  describe("sin sesión", () => {
    it("GET /api/reports/summary responde 401", async () => {
      const response = await api("/api/reports/summary");
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("GET /api/reports/export.csv responde 401", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=hours&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`,
      );
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });
  });

  describe("sin local activo", () => {
    it("GET /api/reports/summary responde 403 VENUE_REQUIRED", async () => {
      const response = await api(`/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`, {
        cookie: sinSedeCookie,
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "VENUE_REQUIRED");
    });
  });

  describe("sin permiso", () => {
    it("el trabajador no puede pedir el resumen de otra persona", async () => {
      const response = await api(
        `/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${SUPERVISOR.staffId}`,
        { cookie: workerCookie },
      );
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("el trabajador con report:read:self no puede exportar CSV", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=hours&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`,
        { cookie: workerCookie },
      );
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });
  });

  describe("entradas inválidas", () => {
    it("rechaza una fecha que no es epoch", async () => {
      const response = await api(`/api/reports/summary?from=ayer&to=manana`, {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });

    it("exige from y to (contrato de la tarjeta 09)", async () => {
      const sinFechas = await api("/api/reports/summary", { cookie: supervisorCookie });
      assert.equal(sinFechas.status, 400);
      assert.equal(sinFechas.data.error.code, "INVALID_INPUT");
    });

    it("rechaza un período invertido", async () => {
      const response = await api(`/api/reports/summary?from=${SEMANA_HASTA}&to=${SEMANA_DESDE}`, {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });

    it("rechaza un kind desconocido en la exportación", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=notas&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`,
        { cookie: supervisorCookie },
      );
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });
  });

  describe("aislamiento por sede", () => {
    it("el supervisor no puede pedir el resumen de alguien de otra sede", async () => {
      const response = await api(
        `/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${NORTE.staffId}`,
        { cookie: supervisorCookie },
      );
      // La ruta responde 404 en producción; el servidor de desarrollo de Void sirve el
      // index.html del SPA para un 404 de API en GET. Lo que no puede pasar en ningún
      // caso es que la respuesta incluya datos de otra sede.
      const text = JSON.stringify(response.data);
      assert.ok(!text.includes(NORTE.staffId));
      assert.ok(!text.includes("workedMinutes"));
      assert.ok(!text.includes("byStaff"));
    });

    it("el supervisor no puede pedir el resumen de alguien que no existe", async () => {
      const response = await api(
        `/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=dev-staff-inexistente`,
        { cookie: supervisorCookie },
      );
      const text = JSON.stringify(response.data);
      assert.ok(!text.includes("workedMinutes"));
      assert.ok(!text.includes("byStaff"));
    });

    it("el CSV de la sede Centro no trae filas de otra sede", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=marks&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`,
        { cookie: supervisorCookie },
      );
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "text/csv; charset=utf-8");
      const lines = csvLines(response.data);
      // Todas las filas son de la sede de la sesión: no aparece la marca de Norte ni
      // el nombre de su trabajadora.
      for (const line of lines.slice(1)) {
        assert.ok(line.includes("Sucursal Centro (ejemplo)"), `fila ajena: ${line}`);
        assert.ok(!line.includes("Trabajadora de la sede Norte"), `fila ajena: ${line}`);
      }
      assert.ok(!response.data.includes("Trabajadora de la sede Norte"));
    });

    // El caso del resumen propio de otra sede (report:read:self) lo prueba el test
    // «la trabajadora de Norte ve su propio resumen, sin datos de Centro».
  });

  describe("resumen del caso feliz", () => {
    it("el supervisor ve el resumen de la sede con los totales del motor", async () => {
      const response = await api(`/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`, {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.from, SEMANA_DESDE);
      assert.equal(response.data.to, SEMANA_HASTA);
      assert.equal(response.data.totals.workedMinutes, MINUTOS_ESPERADOS);
      assert.equal(response.data.totals.overtimeMinutes, 0);
      assert.equal(response.data.totals.regularMinutes, MINUTOS_ESPERADOS);
      // La única anomalía del período es la marca sin salida del fixture de la nota.
      assert.equal(response.data.totals.anomalies, 1);

      const persona = response.data.byStaff.find((row) => row.staffId === WORKER.staffId);
      assert.ok(persona, "la persona del seed no aparece en byStaff");
      assert.equal(persona.fullName, "Trabajadora de ejemplo");
      assert.equal(persona.employeeCode, "EMP-003");
      assert.equal(persona.workedMinutes, MINUTOS_ESPERADOS);
      assert.equal(persona.overtimeMinutes, 0);
      assert.equal(persona.anomalies, 0);
      assert.equal(persona.days, 2);

      const supervisor = response.data.byStaff.find((row) => row.staffId === SUPERVISOR.staffId);
      assert.ok(supervisor, "el supervisor con marca sin salida debe aparecer");
      assert.equal(supervisor.anomalies, 1);
      assert.equal(supervisor.workedMinutes, 0);
      assert.equal(supervisor.days, 0);

      assert.deepEqual(
        response.data.byDay.map((row) => row.day),
        ["2026-10-19", "2026-10-20"],
      );
      assert.deepEqual(
        response.data.byDay.map((row) => row.workedMinutes),
        [MINUTOS_JORNADA, MINUTOS_JORNADA],
      );
      // Conservación: los días suman lo mismo que los totales.
      const sumDays = response.data.byDay.reduce((total, row) => total + row.workedMinutes, 0);
      assert.equal(sumDays, response.data.totals.workedMinutes);
    });

    it("el trabajador con report:read:self ve solo su propio resumen", async () => {
      const response = await api(`/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`, {
        cookie: workerCookie,
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.totals.workedMinutes, MINUTOS_ESPERADOS);
      assert.equal(response.data.byStaff.length, 1);
      assert.equal(response.data.byStaff[0].staffId, WORKER.staffId);
    });

    it("el trabajador puede pedir su propia persona con staffId", async () => {
      const response = await api(
        `/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${WORKER.staffId}`,
        { cookie: workerCookie },
      );
      assert.equal(response.status, 200);
      assert.equal(response.data.byStaff.length, 1);
      assert.equal(response.data.byStaff[0].staffId, WORKER.staffId);
    });

    it("el supervisor puede pedir el resumen de una persona de su sede", async () => {
      const response = await api(
        `/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${WORKER.staffId}`,
        { cookie: supervisorCookie },
      );
      assert.equal(response.status, 200);
      assert.equal(response.data.byStaff.length, 1);
      assert.equal(response.data.byStaff[0].workedMinutes, MINUTOS_ESPERADOS);
      // Con filtro de persona, el desglose por día es solo el de esa persona.
      assert.deepEqual(
        response.data.byDay.map((row) => row.day),
        ["2026-10-19", "2026-10-20"],
      );
    });

    it("el supervisor se acota a sí mismo con su propio staffId (una fila, no el roster)", async () => {
      const response = await api(
        `/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${SUPERVISOR.staffId}`,
        { cookie: supervisorCookie },
      );
      assert.equal(response.status, 200);
      assert.equal(response.data.byStaff.length, 1);
      assert.equal(response.data.byStaff[0].staffId, SUPERVISOR.staffId);
      assert.equal(response.data.byStaff[0].employeeCode, "EMP-002");
      // Su único dato del período es la marca sin salida del fixture de la nota.
      assert.equal(response.data.byStaff[0].workedMinutes, 0);
      assert.equal(response.data.byStaff[0].anomalies, 1);
      assert.equal(response.data.totals.workedMinutes, 0);
      assert.equal(response.data.totals.anomalies, 1);
      // Nadie más del roster aparece y el desglose por día queda acotado.
      assert.ok(!response.data.byStaff.some((row) => row.staffId === WORKER.staffId));
      assert.deepEqual(response.data.byDay, []);
    });

    it("la administración de Norte también se acota a sí misma (una fila, no el roster)", async () => {
      const response = await api(
        `/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${ADMIN.staffId}`,
        { cookie: adminNorteCookie },
      );
      assert.equal(response.status, 200);
      assert.equal(response.data.byStaff.length, 1);
      assert.equal(response.data.byStaff[0].staffId, ADMIN.staffId);
      assert.equal(response.data.byStaff[0].employeeCode, "EMP-001");
      // Sin marcas propias: totales en cero y sin filas de nadie más de la sede,
      // ni de la lista de límites (cortes 409) ni de la trabajadora de Norte.
      assert.equal(response.data.totals.workedMinutes, 0);
      assert.equal(response.data.totals.anomalies, 0);
      assert.ok(!response.data.byStaff.some((row) => row.staffId === NORTE.staffId));
      assert.ok(!response.data.byStaff.some((row) => row.staffId === OVL_MARKS.staffId));
      assert.ok(!response.data.byStaff.some((row) => row.staffId === OVL_SHIFTS.staffId));
      assert.deepEqual(response.data.byDay, []);
    });

    it("el filtro de sí mismo no rompe el filtro por otra persona de la sede", async () => {
      const response = await api(`/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`, {
        cookie: supervisorCookie,
      });
      // Caso sin filtro → todo el roster de la sede (el admin de Centro también figura).
      assert.equal(response.status, 200);
      assert.ok(response.data.byStaff.length > 1);

      const acotada = await api(
        `/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${WORKER.staffId}`,
        { cookie: supervisorCookie },
      );
      assert.equal(acotada.status, 200);
      assert.equal(acotada.data.byStaff.length, 1);
      assert.equal(acotada.data.byStaff[0].staffId, WORKER.staffId);
      assert.equal(acotada.data.totals.workedMinutes, MINUTOS_ESPERADOS);
      assert.equal(acotada.data.totals.anomalies, 0);
    });

    it("la trabajadora de Norte ve su propio resumen, sin datos de Centro", async () => {
      const response = await api(`/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`, {
        cookie: norteCookie,
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.byStaff.length, 1);
      assert.equal(response.data.byStaff[0].staffId, NORTE.staffId);
      // Su única marca es una entrada sin salida: 0 min y 1 anomalía.
      assert.equal(response.data.totals.workedMinutes, 0);
      assert.equal(response.data.totals.anomalies, 1);
      assert.ok(!response.data.byStaff.some((row) => row.staffId === WORKER.staffId));
    });
  });

  describe("exportación CSV kind=hours", () => {
    it("200 con cabeceras, BOM y encabezado del contrato", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=hours&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`,
        { cookie: supervisorCookie },
      );
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "text/csv; charset=utf-8");
      assert.match(
        response.headers.get("content-disposition") ?? "",
        /attachment; filename="liteclock-hours-20261019-20261026\.csv"/u,
      );
      assertUtf8Bom(response.raw);
      const lines = csvLines(response.data);
      assert.equal(lines[0], HOURS_HEADER);
      assert.ok(lines.length >= 1);
    });

    it("una fila por trabajador y día, con la anomalía del día sin salida", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=hours&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`,
        { cookie: supervisorCookie },
      );
      assert.equal(response.status, 200);
      const lines = csvLines(response.data);
      // Encabezado + dos días del trabajador + el día sin salida del supervisor
      // (0 min trabajados, 1 anomalía).
      assert.equal(lines.length, 4);
      const [supervisor, ...trabajadora] = lines.slice(1);
      assert.equal(
        supervisor,
        "Sucursal Centro (ejemplo);Supervisor de ejemplo;EMP-002;2026-10-21;0;0;0;1",
      );
      assert.equal(
        trabajadora[0],
        `Sucursal Centro (ejemplo);Trabajadora de ejemplo;EMP-003;2026-10-19;${MINUTOS_JORNADA};${MINUTOS_JORNADA};0;0`,
      );
      assert.equal(
        trabajadora[1],
        `Sucursal Centro (ejemplo);Trabajadora de ejemplo;EMP-003;2026-10-20;${MINUTOS_JORNADA};${MINUTOS_JORNADA};0;0`,
      );
    });

    it("la exportación respeta el filtro de persona", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=hours&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${SUPERVISOR.staffId}`,
        { cookie: supervisorCookie },
      );
      assert.equal(response.status, 200);
      const lines = csvLines(response.data);
      assert.equal(lines.length, 2);
      const [encabezado, fila] = lines;
      assert.equal(encabezado, HOURS_HEADER);
      assert.equal(
        fila,
        "Sucursal Centro (ejemplo);Supervisor de ejemplo;EMP-002;2026-10-21;0;0;0;1",
      );
    });
  });

  describe("límites del reporte (nunca un reporte parcial)", () => {
    it("el resumen con más de 1000 marcas de una persona corta con 409", async () => {
      const response = await api(
        `/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${OVL_MARKS.staffId}`,
        { cookie: adminNorteCookie },
      );
      assert.equal(response.status, 409);
      assert.equal(response.data.error.code, "CONFLICT");
      assert.match(response.data.error.message, /reduce el rango/i);
      // La respuesta entera se corta: ni contadores parciales de esa persona.
      const text = JSON.stringify(response.data);
      assert.ok(!text.includes("workedMinutes"));
      assert.ok(!text.includes("byStaff"));
      assert.ok(!text.includes("totals"));
    });

    it("el resumen con más de 500 turnos de una persona también corta con 409", async () => {
      const response = await api(
        `/api/reports/summary?from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${OVL_SHIFTS.staffId}`,
        { cookie: adminNorteCookie },
      );
      assert.equal(response.status, 409);
      assert.equal(response.data.error.code, "CONFLICT");
      assert.match(response.data.error.message, /turnos|reduce/u);
    });

    it("una persona bajo el cap sigue respondiendo 200 con sus filas", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=marks&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${NORTE.staffId}`,
        { cookie: adminNorteCookie },
      );
      assert.equal(response.status, 200);
      assertUtf8Bom(response.raw);
      const lines = csvLines(response.data);
      // Encabezado + la marca sin salida de la trabajadora de Norte.
      assert.equal(lines.length, 2);
      assert.ok(lines[1].includes("Sucursal Norte (ejemplo)"));
    });

    it("el CSV de la sede que excede el cap de marcas corta con 409", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=marks&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`,
        { cookie: adminNorteCookie },
      );
      // La sede Norte contiene la fixture de 10.001 marcas contra el cap de 10.000:
      // no se entrega un archivo parcial, se corta con 409 CONFLICT.
      assert.equal(response.status, 409);
      assert.equal(response.data.error.code, "CONFLICT");
      assert.match(response.data.error.message, /marca|reduce/u);
    });

    it("la exportación completa de horas corta con 409 si una persona excede el cap", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=hours&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`,
        { cookie: adminNorteCookie },
      );
      assert.equal(response.status, 409);
      assert.equal(response.data.error.code, "CONFLICT");
      // Una respuesta cortada no trae filas ni contadores parciales de ninguna sede.
      const text = JSON.stringify(response.data);
      assert.ok(!text.includes("Sucursal Centro"));
      assert.ok(!text.includes("Trabajadora de ejemplo"));
      assert.ok(!text.includes("workedMinutes"));
      assert.ok(!text.includes("minutos_trabajados"));
    });
  });

  describe("exportación CSV kind=marks", () => {
    it("una fila por marca con la nota entre comillas y las comillas duplicadas", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=marks&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}`,
        { cookie: supervisorCookie },
      );
      assert.equal(response.status, 200);
      assert.match(
        response.headers.get("content-disposition") ?? "",
        /attachment; filename="liteclock-marks-20261019-20261026\.csv"/u,
      );
      assertUtf8Bom(response.raw);
      const lines = csvLines(response.data);
      assert.equal(lines[0], MARKS_HEADER);
      const rows = lines.slice(1);
      // 4 marcas del seed + la marca con nota comillada del fixture.
      assert.equal(rows.length, 5);
      const notaEscapada =
        "Sucursal Centro (ejemplo);Supervisor de ejemplo;EMP-002;Entrada;pin;Baja;" +
        "2026-10-21 12:00;sí;no;" +
        '"Se corrigió por teléfono, dijo ""llegué tarde, me quedó la hora"""';
      assert.ok(
        rows.some((row) => row === notaEscapada),
        `la fila con comillas no está:\n${rows.join("\n")}`,
      );
      // La marca en behalf del seed sale con sí en en_behalf y su nota completa.
      assert.ok(
        rows.some((row) =>
          row.includes(
            "Trabajadora de ejemplo;EMP-003;Salida;pin;Baja;2026-10-20 18:30;no;sí;Marcado por el supervisor: forgeté de marcar la salida.",
          ),
        ),
        "la fila en behalf del seed no está",
      );
      // La marca offline del fixture sale con sí en offline.
      assert.ok(
        rows.some((row) => row.includes("2026-10-21 12:00;sí;no;")),
        "fila offline",
      );
    });

    it("el filtro de persona acota las filas de marcas", async () => {
      const response = await api(
        `/api/reports/export.csv?kind=marks&from=${SEMANA_DESDE}&to=${SEMANA_HASTA}&staffId=${WORKER.staffId}`,
        { cookie: supervisorCookie },
      );
      assert.equal(response.status, 200);
      const lines = csvLines(response.data);
      assert.equal(lines.length, 5); // encabezado + 4 marcas del trabajador del seed
      for (const row of lines.slice(1)) {
        assert.ok(row.includes(";Trabajadora de ejemplo;EMP-003;"), `fila ajena: ${row}`);
      }
    });
  });
});
