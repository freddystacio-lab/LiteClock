// Pruebas de API de marcado contra el servidor de desarrollo de este worktree.
//
// Se ejecutan a nivel HTTP (no dentro de Vitest) porque el runtime de Workers
// no se puede cargar en el proceso de pruebas:
//
//   vp env exec -- npx void db push
//   vp env exec -- npx void db seed --yes
//   vp dev --port 5103
//   node --test tests/api/marks.http.mjs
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
import { createPasskeyFixture } from "../support/passkey.ts";
import { hashQrToken } from "../../shared/marks/qr.ts";

const ORIGIN = "http://localhost:5103";
const BASE = ORIGIN;
const PASSWORD = "Solo-Desarrollo-LiteClock-2026!";

const WORKER = { email: "trabajador@ejemplo.invalid", staffId: "dev-staff-trabajador" };
const SUPERVISOR = { email: "supervisor@ejemplo.invalid", staffId: "dev-staff-supervisor" };
const NORTE = { email: "trabajador.norte@ejemplo.invalid", staffId: "dev-staff-norte" };
const SIN_SEDE = { email: "sin-sede@prueba.invalid" };
const PIN_BLOQUEADO = { email: "pin-bloqueado@prueba.invalid" };

const QR_VIGENTE = "qr-vigente-de-prueba";
const QR_EXPIRADO = "qr-expirado-de-prueba";
const QR_USADO = "qr-usado-de-prueba";
const QR_OTRA_SEDE = "qr-de-otra-sede-de-prueba";

const uuid = () => crypto.randomUUID();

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

/**
 * Pide un challenge de aserción al servidor. Devuelve el challenge y la cookie
 * firmada que lo acompaña. El challenge se guarda en la base por su hash y es de
 * un solo uso: al marcar, el servidor lo consume.
 */
async function requestAssertionChallenge(sessionCookie) {
  const response = await fetch(BASE + "/api/passkeys/assertion/options", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json", Cookie: sessionCookie },
  });
  assert.equal(response.status, 200, `challenge de aserción: HTTP ${response.status}`);
  const data = await response.json();
  assert.equal(typeof data.challenge, "string");
  const assertionCookie = response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith("liteclock.assertion="));
  assert.ok(assertionCookie, "el servidor no devolvió la cookie del challenge");
  return { challenge: data.challenge, cookie: assertionCookie.split(";")[0] };
}

/** Une la cookie de sesión con la cookie del challenge. */
function withCookies(...cookies) {
  return cookies.filter(Boolean).join("; ");
}

/** Contador guardado en la credencial de passkey de prueba. */
function readPasskeyCounter() {
  const db = openDatabase();
  const row = db.prepare("SELECT counter FROM passkeys WHERE id = 'test-passkey-1'").get();
  db.close();
  return row?.counter ?? null;
}

/** Total de marcas en la base, para comprobar que un rechazo no inserta nada. */
function countMarks() {
  const db = openDatabase();
  const row = db.prepare("SELECT COUNT(*) AS total FROM marks").get();
  db.close();
  return row?.total ?? 0;
}

/**
 * Valor de `marks.evidence` de una fila. Tarjeta 13: las marcas de método PIN
 * (online y sincronizadas) no deben persistir evidencia.
 */
function readMarkEvidence(id) {
  const db = openDatabase();
  const row = db.prepare("SELECT evidence FROM marks WHERE id = ?").get(id);
  db.close();
  return row?.evidence ?? undefined;
}

/**
 * Inserta un challenge vencido para probar que el servidor lo rechaza. El hash
 * es el mismo que usa la base (`hashChallenge`): SHA-256 en hexadecimal.
 */
async function insertExpiredChallenge(challenge, staffId) {
  const db = openDatabase();
  const now = Date.now();
  db.prepare(
    `INSERT INTO assertion_challenges
       (id, staff_id, challenge_hash, issued_at, expires_at, used_at)
     VALUES (?, ?, ?, ?, ?, NULL)`,
  ).run(`expired-${uuid()}`, staffId, await hashChallenge(challenge), now - 600_000, now - 60_000);
  db.close();
}

/** Mismo hash con el que la base guarda el challenge: SHA-256 en hexadecimal. */
async function hashChallenge(challenge) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(challenge));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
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

async function seedFixtures() {
  const db = openDatabase();
  const now = Date.now();
  const passkey = await createPasskeyFixture();

  // `INSERT OR REPLACE` borra la fila anterior y `staff.user_id` usa ON DELETE
  // restrict: los fixtures se escriben con upsert para poder repetirlos.
  const insertQr = db.prepare(
    `INSERT INTO qr_tokens
       (id, venue_id, token_hash, issued_at, expires_at, used_at, used_by_staff_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       venue_id = excluded.venue_id, token_hash = excluded.token_hash,
       issued_at = excluded.issued_at, expires_at = excluded.expires_at,
       used_at = excluded.used_at, used_by_staff_id = excluded.used_by_staff_id`,
  );
  insertQr.run(
    "qr-1",
    "venue-centro",
    await hashQrToken(QR_VIGENTE),
    now - 10_000,
    now + 60_000,
    null,
    null,
    now,
  );
  insertQr.run(
    "qr-2",
    "venue-centro",
    await hashQrToken(QR_EXPIRADO),
    now - 120_000,
    now - 60_000,
    null,
    null,
    now,
  );
  insertQr.run(
    "qr-3",
    "venue-centro",
    await hashQrToken(QR_USADO),
    now - 10_000,
    now + 60_000,
    now - 5_000,
    null,
    now,
  );
  insertQr.run(
    "qr-4",
    "venue-norte",
    await hashQrToken(QR_OTRA_SEDE),
    now - 10_000,
    now + 60_000,
    null,
    null,
    now,
  );

  db.prepare(
    `INSERT INTO passkeys
       (id, staff_id, credential_id, public_key, counter, device_type, backed_up, created_at)
     VALUES (?, ?, ?, ?, 0, 'singleDevice', 0, ?)
     ON CONFLICT(id) DO UPDATE SET
       staff_id = excluded.staff_id, credential_id = excluded.credential_id,
       public_key = excluded.public_key, counter = 0`,
  ).run("test-passkey-1", WORKER.staffId, passkey.credentialId, passkey.publicKey, now);

  // Usuario sin sede: sirve para comprobar el 403 por falta de local activo.
  const password = await hashPassword(PASSWORD);
  db.prepare(
    `INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
     VALUES (?, ?, ?, 0, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, email = excluded.email`,
  ).run("test-user-sin-sede", "Persona sin sede", SIN_SEDE.email, now, now);
  db.prepare(
    `INSERT INTO account
       (id, accountId, providerId, userId, password, createdAt, updatedAt)
     VALUES (?, ?, 'credential', ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET password = excluded.password`,
  ).run("test-account-sin-sede", "test-user-sin-sede", "test-user-sin-sede", password, now, now);
  db.prepare(
    `INSERT INTO staff (id, user_id, employee_code, full_name, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET full_name = excluded.full_name, active = 1`,
  ).run("test-staff-sin-sede", "test-user-sin-sede", "EMP-TEST-000", "Persona sin sede", now, now);

  // Usuario con PIN propio para probar el bloqueo por intentos fallidos.
  db.prepare(
    `INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
     VALUES (?, ?, ?, 0, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, email = excluded.email`,
  ).run("test-user-pin", "Persona con PIN", PIN_BLOQUEADO.email, now, now);
  db.prepare(
    `INSERT INTO account
       (id, accountId, providerId, userId, password, createdAt, updatedAt)
     VALUES (?, ?, 'credential', ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET password = excluded.password`,
  ).run("test-account-pin", "test-user-pin", "test-user-pin", password, now, now);
  db.prepare(
    `INSERT INTO staff (id, user_id, employee_code, full_name, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET full_name = excluded.full_name, active = 1`,
  ).run("test-staff-pin", "test-user-pin", "EMP-TEST-001", "Persona con PIN", now, now);
  db.prepare(
    `INSERT OR REPLACE INTO venue_members (id, venue_id, staff_id, role, active, created_at, updated_at)
     VALUES (?, 'venue-centro', 'test-staff-pin', 'worker', 1, ?, ?)`,
  ).run("test-member-pin", now, now);
  db.prepare(
    `INSERT OR REPLACE INTO pin_credentials
       (id, staff_id, pin_hash, failed_attempts, locked_until, created_at, updated_at)
     VALUES (?, ?, ?, 0, NULL, ?, ?)`,
  ).run("test-pin-credentials", "test-staff-pin", await hashPassword("9876"), now, now);

  db.close();
  return passkey;
}

/* ------------------------------------------------------------------ *
 * Pruebas
 * ------------------------------------------------------------------ */

describe("API de marcado (HTTP contra el servidor local)", () => {
  let passkey;
  let workerCookie;
  let supervisorCookie;
  let norteCookie;

  before(async () => {
    const probe = await fetch(BASE + "/api/auth/get-session").catch(() => null);
    assert.ok(probe, `El servidor de desarrollo no responde en ${BASE}`);
    passkey = await seedFixtures();
    workerCookie = await login(WORKER.email);
    supervisorCookie = await login(SUPERVISOR.email);
    norteCookie = await login(NORTE.email);
  });

  describe("sin sesión", () => {
    it("POST /api/marks responde 401", async () => {
      const response = await api("/api/marks", {
        method: "POST",
        body: {
          kind: "entry",
          method: "pin",
          deviceId: "device-sin-sesion",
          evidence: { pin: "3456" },
        },
      });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("POST /api/marks/sync responde 401", async () => {
      const response = await api("/api/marks/sync", { method: "POST", body: { marks: [] } });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("GET /api/marks responde 401", async () => {
      const response = await api("/api/marks");
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });
  });

  describe("sin permiso", () => {
    it("POST /api/marks responde 403 sin local activo", async () => {
      const cookie = await login(SIN_SEDE.email);
      const response = await api("/api/marks", {
        method: "POST",
        cookie,
        body: {
          kind: "entry",
          method: "pin",
          deviceId: "device-sin-sede",
          evidence: { pin: "3456" },
        },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "VENUE_REQUIRED");
    });

    it("POST /api/marks/sync responde 403 sin local activo", async () => {
      const cookie = await login(SIN_SEDE.email);
      const response = await api("/api/marks/sync", {
        method: "POST",
        cookie,
        body: {
          marks: [
            {
              clientEventId: uuid(),
              kind: "entry",
              method: "pin",
              deviceId: "device-sin-sede",
              clientMarkedAt: Date.now(),
              evidence: { pin: "3456" },
            },
          ],
        },
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "VENUE_REQUIRED");
    });

    it("GET /api/marks responde 403 sin local activo", async () => {
      const cookie = await login(SIN_SEDE.email);
      const response = await api("/api/marks", { cookie });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "VENUE_REQUIRED");
    });
  });

  describe("entradas inválidas", () => {
    it("rechaza un cuerpo sin campos obligatorios", async () => {
      const response = await api("/api/marks", { method: "POST", cookie: workerCookie, body: {} });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });

    it("rechaza un método desconocido", async () => {
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: { kind: "entry", method: "teclado", deviceId: "device-0001", evidence: {} },
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });

    it("rechaza la evidencia que no corresponde al método", async () => {
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: {
          kind: "entry",
          method: "qr_biometric",
          deviceId: "device-0001",
          evidence: { pin: "3456" },
        },
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });

    it("rechaza un clientEventId que no es UUID", async () => {
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: {
          kind: "entry",
          method: "pin",
          deviceId: "device-0001",
          clientEventId: "no-es-uuid",
          evidence: { pin: "3456" },
        },
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });

    it("rechaza un deviceId demasiado corto", async () => {
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: { kind: "entry", method: "pin", deviceId: "corto", evidence: { pin: "3456" } },
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });

    it("rechaza un lote de sincronización con más de 50 marcas", async () => {
      const marks = Array.from({ length: 51 }, () => ({
        clientEventId: uuid(),
        kind: "entry",
        method: "pin",
        deviceId: "device-lote",
        clientMarkedAt: Date.now(),
        evidence: { pin: "3456" },
      }));
      const response = await api("/api/marks/sync", {
        method: "POST",
        cookie: workerCookie,
        body: { marks },
      });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });

    it("rechaza una consulta con fecha inválida", async () => {
      const response = await api("/api/marks?from=ayer", { cookie: workerCookie });
      assert.equal(response.status, 400);
      assert.equal(response.data.error.code, "INVALID_INPUT");
    });
  });

  describe("creación de marcas", () => {
    it("crea una marca con PIN y devuelve la garantía baja", async () => {
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: {
          kind: "entry",
          method: "pin",
          deviceId: "device-pin-01",
          evidence: { pin: "3456" },
        },
      });
      assert.equal(response.status, 201);
      assert.deepEqual(Object.keys(response.data).sort(), [
        "assurance",
        "clockSkewSeconds",
        "id",
        "kind",
        "markedAt",
        "method",
        "offline",
      ]);
      assert.equal(response.data.assurance, "low");
      assert.equal(response.data.offline, false);
      assert.equal(response.data.kind, "entry");
      assert.equal(response.data.method, "pin");
      assert.ok(Number.isInteger(response.data.markedAt));
    });

    it("la marca PIN online no persiste el PIN en la evidencia", async () => {
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: {
          kind: "entry",
          method: "pin",
          deviceId: "device-pin-evid",
          clientEventId: uuid(),
          evidence: { pin: "3456" },
        },
      });
      assert.equal(response.status, 201);
      assert.equal(readMarkEvidence(response.data.id), null);
    });

    it("rechaza la marca QR con token vigente y userVerified=true (tarjeta 13)", async () => {
      const before = countMarks();
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: {
          kind: "exit",
          method: "qr_biometric",
          deviceId: "device-qr-01",
          evidence: { qrToken: QR_VIGENTE, userVerified: true },
        },
      });
      assert.equal(response.status, 409);
      assert.equal(response.data.error.code, "CONFLICT");
      assert.match(response.data.error.message, /fuera de servicio/);
      // Sin prueba verificada por el servidor no hay marca ni garantía media.
      assert.equal(countMarks(), before);
    });

    it("rechaza cualquier evidencia QR con el mismo mensaje, sin revelar el token", async () => {
      // El rechazo ocurre antes de evaluar el token: usado, expirado, de otra
      // sede o sin biometría declarada, la respuesta es idéntica.
      const cases = [
        { qrToken: QR_USADO, userVerified: true },
        { qrToken: QR_EXPIRADO, userVerified: true },
        { qrToken: QR_OTRA_SEDE, userVerified: true },
        { qrToken: QR_VIGENTE, userVerified: false },
      ];
      for (const evidence of cases) {
        const response = await api("/api/marks", {
          method: "POST",
          cookie: workerCookie,
          body: {
            kind: "exit",
            method: "qr_biometric",
            deviceId: "device-qr-01",
            evidence,
          },
        });
        assert.equal(response.status, 409);
        assert.equal(response.data.error.code, "CONFLICT");
        assert.match(response.data.error.message, /fuera de servicio/);
      }
    });

    it("crea una marca con passkey y devuelve la garantía alta", async () => {
      const issued = await requestAssertionChallenge(workerCookie);
      const assertion = await passkey.assertion({
        challenge: issued.challenge,
        origin: ORIGIN,
        rpId: "localhost",
        counter: 0,
      });
      const response = await api("/api/marks", {
        method: "POST",
        cookie: withCookies(workerCookie, issued.cookie),
        body: {
          kind: "entry",
          method: "passkey",
          deviceId: "device-passkey-01",
          evidence: { credentialId: passkey.credentialId, ...assertion },
        },
      });
      assert.equal(response.status, 201);
      assert.equal(response.data.assurance, "high");
    });

    it("rechaza la passkey con un challenge que el servidor nunca emitió con 401", async () => {
      const assertion = await passkey.assertion({
        challenge: uuid(),
        origin: ORIGIN,
        rpId: "localhost",
        counter: 0,
      });
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: {
          kind: "entry",
          method: "passkey",
          deviceId: "device-passkey-01",
          evidence: { credentialId: passkey.credentialId, ...assertion },
        },
      });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("rechaza la passkey con un challenge de otro trabajador con 401", async () => {
      const issued = await requestAssertionChallenge(norteCookie);
      const assertion = await passkey.assertion({
        challenge: issued.challenge,
        origin: ORIGIN,
        rpId: "localhost",
        counter: 0,
      });
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: {
          kind: "entry",
          method: "passkey",
          deviceId: "device-passkey-01",
          evidence: { credentialId: passkey.credentialId, ...assertion },
        },
      });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("rechaza la passkey con un challenge vencido con 401", async () => {
      const challenge = uuid();
      await insertExpiredChallenge(challenge, WORKER.staffId);
      const assertion = await passkey.assertion({
        challenge,
        origin: ORIGIN,
        rpId: "localhost",
        counter: 0,
      });
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: {
          kind: "entry",
          method: "passkey",
          deviceId: "device-passkey-01",
          evidence: { credentialId: passkey.credentialId, ...assertion },
        },
      });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("el challenge de la aserción se gasta una sola vez", async () => {
      const issued = await requestAssertionChallenge(workerCookie);
      const assertion = await passkey.assertion({
        challenge: issued.challenge,
        origin: ORIGIN,
        rpId: "localhost",
        counter: 0,
      });
      const body = {
        kind: "entry",
        method: "passkey",
        deviceId: "device-passkey-04",
        evidence: { credentialId: passkey.credentialId, ...assertion },
      };
      const first = await api("/api/marks", {
        method: "POST",
        cookie: withCookies(workerCookie, issued.cookie),
        body,
      });
      assert.equal(first.status, 201);
      const second = await api("/api/marks", {
        method: "POST",
        cookie: withCookies(workerCookie, issued.cookie),
        body: { ...body, deviceId: "device-passkey-05" },
      });
      assert.equal(second.status, 401);
      assert.equal(second.data.error.code, "UNAUTHENTICATED");
    });

    it("rechaza la passkey con un challenge distinto del emitido con 401", async () => {
      const issued = await requestAssertionChallenge(workerCookie);
      const assertion = await passkey.assertion({
        challenge: "challenge-que-no-emitio-el-servidor",
        origin: ORIGIN,
        rpId: "localhost",
        counter: 0,
      });
      const response = await api("/api/marks", {
        method: "POST",
        cookie: withCookies(workerCookie, issued.cookie),
        body: {
          kind: "entry",
          method: "passkey",
          deviceId: "device-passkey-01",
          evidence: { credentialId: passkey.credentialId, ...assertion },
        },
      });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("rechaza la passkey con firma inválida con 401", async () => {
      const issued = await requestAssertionChallenge(workerCookie);
      const assertion = await passkey.assertion({
        challenge: issued.challenge,
        origin: ORIGIN,
        rpId: "localhost",
        counter: 0,
      });
      const response = await api("/api/marks", {
        method: "POST",
        cookie: withCookies(workerCookie, issued.cookie),
        body: {
          kind: "entry",
          method: "passkey",
          deviceId: "device-passkey-01",
          evidence: {
            credentialId: passkey.credentialId,
            ...assertion,
            signature: `${assertion.signature.slice(0, -6)}AAAAAA`,
          },
        },
      });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });

    it("acepta la passkey con contador 0 en la credencial y en la aserción", async () => {
      const issued = await requestAssertionChallenge(workerCookie);
      const assertion = await passkey.assertion({
        challenge: issued.challenge,
        origin: ORIGIN,
        rpId: "localhost",
        counter: 0,
      });
      const response = await api("/api/marks", {
        method: "POST",
        cookie: withCookies(workerCookie, issued.cookie),
        body: {
          kind: "entry",
          method: "passkey",
          deviceId: "device-passkey-02",
          evidence: { credentialId: passkey.credentialId, ...assertion },
        },
      });
      assert.equal(response.status, 201);
      assert.equal(response.data.assurance, "high");
      assert.equal(await readPasskeyCounter(), 0);
    });

    it("avanza el contador de la passkey cuando el autenticador lo usa", async () => {
      const issued = await requestAssertionChallenge(workerCookie);
      const assertion = await passkey.assertion({
        challenge: issued.challenge,
        origin: ORIGIN,
        rpId: "localhost",
        counter: 1,
      });
      const response = await api("/api/marks", {
        method: "POST",
        cookie: withCookies(workerCookie, issued.cookie),
        body: {
          kind: "entry",
          method: "passkey",
          deviceId: "device-passkey-03",
          evidence: { credentialId: passkey.credentialId, ...assertion },
        },
      });
      assert.equal(response.status, 201);
      assert.equal(await readPasskeyCounter(), 1);
    });

    it("rechaza la passkey con contador que no avanza con 409", async () => {
      const issued = await requestAssertionChallenge(workerCookie);
      const assertion = await passkey.assertion({
        challenge: issued.challenge,
        origin: ORIGIN,
        rpId: "localhost",
        counter: 1,
      });
      const response = await api("/api/marks", {
        method: "POST",
        cookie: withCookies(workerCookie, issued.cookie),
        body: {
          kind: "entry",
          method: "passkey",
          deviceId: "device-passkey-03",
          evidence: { credentialId: passkey.credentialId, ...assertion },
        },
      });
      assert.equal(response.status, 409);
      assert.equal(response.data.error.code, "CONFLICT");
    });

    it("el challenge emitido se invalida en la base después de marcar con passkey", async () => {
      const issued = await requestAssertionChallenge(workerCookie);
      const assertion = await passkey.assertion({
        challenge: issued.challenge,
        origin: ORIGIN,
        rpId: "localhost",
        counter: 2,
      });
      const body = {
        kind: "entry",
        method: "passkey",
        deviceId: "device-passkey-04",
        evidence: { credentialId: passkey.credentialId, ...assertion },
      };
      const first = await api("/api/marks", {
        method: "POST",
        cookie: withCookies(workerCookie, issued.cookie),
        body,
      });
      assert.equal(first.status, 201);
      // El servidor borra la cookie del challenge: el cliente debe pedir otro.
      const cleared = first.headers
        .getSetCookie()
        .find((cookie) => cookie.startsWith("liteclock.assertion="));
      assert.ok(cleared, "el servidor no invalidó la cookie del challenge");
      assert.match(cleared, /Max-Age=0/i);
      // Y el challenge queda gastado en la base: no se puede reutilizar.
      const db = openDatabase();
      const row = db
        .prepare("SELECT used_at FROM assertion_challenges WHERE challenge_hash = ?")
        .get(await hashChallenge(issued.challenge));
      db.close();
      assert.ok(row?.used_at, "el challenge no quedó marcado como usado");
    });

    it("devuelve 200 y la misma marca cuando repite el clientEventId", async () => {
      const clientEventId = uuid();
      const body = {
        kind: "exit",
        method: "pin",
        deviceId: "device-pin-idem",
        clientEventId,
        evidence: { pin: "3456" },
      };
      const first = await api("/api/marks", { method: "POST", cookie: workerCookie, body });
      assert.equal(first.status, 201);
      const second = await api("/api/marks", { method: "POST", cookie: workerCookie, body });
      assert.equal(second.status, 200);
      assert.equal(second.data.id, first.data.id);
    });

    it("ignora el venueId enviado por el cliente", async () => {
      const clientEventId = uuid();
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: {
          kind: "exit",
          method: "pin",
          deviceId: "device-pin-venue",
          clientEventId,
          venueId: "venue-norte",
          evidence: { pin: "3456" },
        },
      });
      assert.equal(response.status, 201);
      const listed = await api(`/api/marks?staffId=${WORKER.staffId}`, {
        cookie: supervisorCookie,
      });
      const found = listed.data.find((mark) => mark.id === response.data.id);
      assert.equal(found.venueId, "venue-centro");
    });

    it("anota la desviación de reloj cuando supera 300 s", async () => {
      const clientEventId = uuid();
      const response = await api("/api/marks", {
        method: "POST",
        cookie: workerCookie,
        body: {
          kind: "entry",
          method: "pin",
          deviceId: "device-pin-skew",
          clientEventId,
          clientMarkedAt: Date.now() - 600_000,
          evidence: { pin: "3456" },
        },
      });
      assert.equal(response.status, 201);
      assert.ok(response.data.clockSkewSeconds >= 600);
      const listed = await api(`/api/marks?staffId=${WORKER.staffId}`, {
        cookie: supervisorCookie,
      });
      const found = listed.data.find((mark) => mark.id === response.data.id);
      assert.match(found.note, /Desviación de reloj/);
    });
  });

  describe("bloqueo por intentos de PIN", () => {
    it("bloquea el PIN tras cinco intentos fallidos", async () => {
      const cookie = await login(PIN_BLOQUEADO.email);
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const response = await api("/api/marks", {
          method: "POST",
          cookie,
          body: {
            kind: "entry",
            method: "pin",
            deviceId: "device-pin-bloqueo",
            evidence: { pin: "0000" },
          },
        });
        assert.equal(response.status, 409, `intento ${attempt}`);
        assert.equal(response.data.error.code, "CONFLICT");
      }
      const blocked = await api("/api/marks", {
        method: "POST",
        cookie,
        body: {
          kind: "entry",
          method: "pin",
          deviceId: "device-pin-bloqueo",
          evidence: { pin: "9876" },
        },
      });
      assert.equal(blocked.status, 429);
      assert.equal(blocked.data.error.code, "RATE_LIMITED");
    });
  });

  describe("consulta de marcas", () => {
    it("el trabajador solo ve sus propias marcas", async () => {
      const response = await api("/api/marks", { cookie: workerCookie });
      assert.equal(response.status, 200);
      assert.ok(response.data.length > 0);
      for (const mark of response.data) {
        assert.equal(mark.staffId, WORKER.staffId);
        assert.equal(mark.venueId, "venue-centro");
      }
    });

    it("el trabajador no puede pedir las marcas de otro trabajador", async () => {
      const response = await api(`/api/marks?staffId=${SUPERVISOR.staffId}`, {
        cookie: workerCookie,
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("el supervisor ve las marcas de la sede y filtra por trabajador", async () => {
      const response = await api("/api/marks", { cookie: supervisorCookie });
      assert.equal(response.status, 200);
      for (const mark of response.data) {
        assert.equal(mark.venueId, "venue-centro");
      }
      const filtered = await api(`/api/marks?staffId=${WORKER.staffId}`, {
        cookie: supervisorCookie,
      });
      assert.equal(filtered.status, 200);
      for (const mark of filtered.data) {
        assert.equal(mark.staffId, WORKER.staffId);
      }
    });

    it("el supervisor no puede pedir marcas de un trabajador de otra sede", async () => {
      const response = await api(`/api/marks?staffId=${NORTE.staffId}`, {
        cookie: supervisorCookie,
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("la marca de otra sede no aparece en la consulta del supervisor", async () => {
      const created = await api("/api/marks", {
        method: "POST",
        cookie: norteCookie,
        body: {
          kind: "entry",
          method: "pin",
          deviceId: "device-norte-01",
          clientEventId: uuid(),
          evidence: { pin: "4567" },
        },
      });
      assert.equal(created.status, 201);
      const listed = await api("/api/marks", { cookie: supervisorCookie });
      assert.equal(listed.status, 200);
      assert.ok(!listed.data.some((mark) => mark.staffId === NORTE.staffId));
      const own = await api("/api/marks", { cookie: norteCookie });
      assert.ok(own.data.some((mark) => mark.id === created.data.id));
    });

    it("ordena las marcas de forma ascendente y filtra por fecha", async () => {
      const response = await api("/api/marks", { cookie: workerCookie });
      const times = response.data.map((mark) => mark.markedAt);
      assert.deepEqual(
        times,
        [...times].sort((a, b) => a - b),
      );
      const from = Date.now() - 60_000;
      const filtered = await api(`/api/marks?from=${from}`, { cookie: workerCookie });
      assert.equal(filtered.status, 200);
      for (const mark of filtered.data) {
        assert.ok(mark.markedAt >= from);
      }
    });
  });

  describe("sincronización offline", () => {
    it("acepta, rechaza y deduplica un lote mixto", async () => {
      const valida = uuid();
      const vencida = uuid();
      const duplicada = uuid();
      const body = {
        marks: [
          {
            clientEventId: valida,
            kind: "entry",
            method: "pin",
            deviceId: "device-offline",
            clientMarkedAt: Date.now() - 3_600_000,
            evidence: { pin: "3456" },
          },
          {
            clientEventId: vencida,
            kind: "exit",
            method: "pin",
            deviceId: "device-offline",
            clientMarkedAt: Date.now() - 73 * 3_600_000,
            evidence: { pin: "3456" },
          },
          {
            clientEventId: duplicada,
            kind: "exit",
            method: "pin",
            deviceId: "device-offline",
            clientMarkedAt: Date.now() - 60_000,
            evidence: { pin: "3456" },
          },
        ],
      };
      const first = await api("/api/marks/sync", { method: "POST", cookie: workerCookie, body });
      assert.equal(first.status, 200);
      assert.equal(first.data.accepted.length, 2);
      assert.equal(first.data.rejected.length, 1);
      assert.deepEqual(first.data.rejected[0], {
        clientEventId: vencida,
        reason: "FUERA_DE_VENTANA",
      });
      assert.ok(first.data.accepted.find((mark) => mark.clientEventId === valida));
      assert.ok(first.data.accepted.find((mark) => mark.clientEventId === duplicada));

      const second = await api("/api/marks/sync", { method: "POST", cookie: workerCookie, body });
      assert.equal(second.status, 200);
      assert.equal(second.data.accepted.length, 2);
      assert.equal(second.data.rejected.length, 1);
      const before = first.data.accepted.find((mark) => mark.clientEventId === duplicada);
      const after = second.data.accepted.find((mark) => mark.clientEventId === duplicada);
      assert.equal(after.id, before.id);

      const listed = await api("/api/marks", { cookie: workerCookie });
      const created = listed.data.filter((mark) => mark.offline === true);
      const duplicated = created.filter((mark) => mark.clientEventId === duplicada);
      assert.equal(duplicated.length, 1);
    });

    it("la marca PIN sincronizada tampoco persiste evidencia en la base", async () => {
      const clientEventId = uuid();
      const response = await api("/api/marks/sync", {
        method: "POST",
        cookie: workerCookie,
        body: {
          marks: [
            {
              clientEventId,
              kind: "entry",
              method: "pin",
              deviceId: "device-offline-evid",
              clientMarkedAt: Date.now() - 60_000,
              evidence: { pin: "3456" },
            },
          ],
        },
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.accepted.length, 1);
      assert.equal(readMarkEvidence(response.data.accepted[0].id), null);
    });

    it("rechaza una evidencia inválida sin invalidar el resto del lote", async () => {
      const buena = uuid();
      const mala = uuid();
      const response = await api("/api/marks/sync", {
        method: "POST",
        cookie: workerCookie,
        body: {
          marks: [
            {
              clientEventId: buena,
              kind: "entry",
              method: "pin",
              deviceId: "device-offline",
              clientMarkedAt: Date.now() - 120_000,
              evidence: { pin: "3456" },
            },
            {
              clientEventId: mala,
              kind: "entry",
              method: "pin",
              deviceId: "device-offline",
              clientMarkedAt: Date.now() - 120_000,
              evidence: { pin: "9999" },
            },
          ],
        },
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.accepted.length, 1);
      assert.equal(response.data.rejected.length, 1);
      assert.deepEqual(response.data.rejected[0], {
        clientEventId: mala,
        reason: "EVIDENCIA_INVALIDA",
      });
    });

    it("rechaza offline las marcas que no son de PIN", async () => {
      const assertion = await passkey.assertion({
        challenge: uuid(),
        origin: ORIGIN,
        rpId: "localhost",
        counter: 0,
      });
      const conPasskey = uuid();
      const conQr = uuid();
      const response = await api("/api/marks/sync", {
        method: "POST",
        cookie: workerCookie,
        body: {
          marks: [
            {
              clientEventId: conPasskey,
              kind: "entry",
              method: "passkey",
              deviceId: "device-offline",
              clientMarkedAt: Date.now() - 120_000,
              evidence: { credentialId: passkey.credentialId, ...assertion },
            },
            {
              clientEventId: conQr,
              kind: "entry",
              method: "qr_biometric",
              deviceId: "device-offline",
              clientMarkedAt: Date.now() - 120_000,
              evidence: { qrToken: QR_VIGENTE, userVerified: true },
            },
          ],
        },
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.accepted.length, 0);
      assert.deepEqual(
        response.data.rejected.map((item) => item.reason),
        ["EVIDENCIA_INVALIDA", "EVIDENCIA_INVALIDA"],
      );
      assert.deepEqual(
        response.data.rejected.map((item) => item.clientEventId).sort(),
        [conPasskey, conQr].sort(),
      );
    });
  });
});
