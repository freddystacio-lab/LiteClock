// Pruebas de API de passkeys (registro, listado y revocación) contra el servidor de
// desarrollo de este worktree. NO corren dentro de Vitest porque el runtime de
// Workers no se puede cargar en el proceso de pruebas.
//
// Escribe en la base D1 local del worktree (`.void/`): la AGENTS.md exige re-siembra
// antes de cada suite, así que la corrida queda supeditada a autorización:
//
//   vp env exec -- npx void db seed --yes
//   vp dev --port 5111 --strictPort
//   node --test tests/api/passkeys.http.mjs

/* oxlint-disable typescript/no-floating-promises -- node:test registra los casos de forma síncrona y devuelve una promesa que no se espera */
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { before, describe, it } from "node:test";
import Database from "better-sqlite3";
import { hashPassword } from "better-auth/crypto";
import { createRegistrationFixture } from "../support/passkey-registration.ts";

const ORIGIN = "http://localhost:5111";
const BASE = ORIGIN;
const PASSWORD = "Solo-Desarrollo-LiteClock-2026!";

const WORKER = {
  email: "trabajador@ejemplo.invalid",
  staffId: "dev-staff-trabajador",
  userId: "dev-user-trabajador",
};
const NORTE = {
  email: "trabajador.norte@ejemplo.invalid",
  staffId: "dev-staff-norte",
  userId: "dev-user-norte",
};
// Usuario con cuenta pero sin perfil de personal: las passkeys pertenecen al
// personal, así que las ceremonias deben rechazarlo aunque tenga sesión.
const SIN_STAFF = { email: "sin-staff@prueba.invalid", userId: "test-user-sin-staff" };
// Trabajador sin PIN y sin passkeys previas: al revocar su única passkey la
// cuenta queda sin ningún método de marcado (el aviso viene en la respuesta).
const SIN_PIN = {
  email: "sin-pin@prueba.invalid",
  staffId: "test-staff-sin-pin",
  userId: "test-user-sin-pin",
};

/** Mismo binding que usa el servidor para el `userID` de las opciones. */
const userRef = (userId) => Buffer.from(userId, "utf8").toString("base64url");

async function api(path, { method = "GET", body, cookie, origin } = {}) {
  const headers = {};
  if (method !== "GET" && method !== "HEAD") {
    headers.Origin = origin ?? ORIGIN;
    headers["Content-Type"] = "application/json";
  }
  if (cookie) headers.Cookie = cookie;
  const init = { method, headers, redirect: "manual" };
  if (method !== "GET" && method !== "HEAD") init.body = JSON.stringify(body ?? {});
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

const withCookies = (...cookies) => cookies.filter(Boolean).join("; ");

/**
 * Pide las opciones de registro. Devuelve las opciones y la cookie firmada
 * `liteclock.passkey-reg` que ancla la ceremonia a (usuario, sesión).
 */
async function requestOptions(sessionCookie) {
  const response = await fetch(BASE + "/api/passkeys/register/options", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json", Cookie: sessionCookie },
  });
  assert.equal(response.status, 200, `opciones de registro: HTTP ${response.status}`);
  const options = await response.json();
  const registerCookie = response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith("liteclock.passkey-reg="));
  assert.ok(registerCookie, "el servidor no devolvió la cookie del challenge de registro");
  return { options, cookie: registerCookie.split(";")[0] };
}

/** Forja una credencial de registro válida (o viciada a propósito, vía `fixtureInput`).
 *
 * Devuelve la credencial lista para mandar a la API (más `credentialId` para las
 * aserciones), no el envoltorio del fixture: `v.object` descarta la clave extra
 * `credentialId` en el servidor, y el `type: "public-key"` y los `response.*` quedan
 * tal como los espera `verifyRegistrationResponse`.
 */
async function forgeCredential({ ceremony, challenge, fixtureInput, userHandle, origin, rpId }) {
  const fixture = await createRegistrationFixture({
    challenge: challenge ?? ceremony?.options.challenge,
    origin: origin ?? ORIGIN,
    rpId: rpId ?? "localhost",
    userHandle: userHandle ?? userRef(WORKER.userId),
    ...fixtureInput,
  });
  return { ...fixture.response, credentialId: fixture.credentialId };
}

/** POST de verificación con los parámetros de la prueba. */
async function postVerify({ sessionCookie, ceremony, credential, deviceLabel = "llave" }) {
  return api("/api/passkeys/register/verify", {
    method: "POST",
    cookie: withCookies(sessionCookie, ceremony?.cookie),
    body: { credential, deviceLabel },
  });
}

function openDatabase() {
  const directory = new URL("../../.void/v3/d1/miniflare-D1DatabaseObject/", import.meta.url);
  const files = readdirSync(directory).filter((file) => file.endsWith(".sqlite"));
  for (const file of files) {
    const path = fileURLToPath(new URL(file, directory));
    const candidate = new Database(path, { readonly: true });
    try {
      const hasPasskeys = candidate
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='passkeys'")
        .get();
      if (hasPasskeys) {
        candidate.close();
        return new Database(path, { fileMustExist: true });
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
  const password = await hashPassword(PASSWORD);

  const insertUser = db.prepare(
    `INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
     VALUES (?, ?, ?, 0, ?, ?)
     ON CONFLICT(id) DO UPDATE SET email = excluded.email`,
  );
  const insertAccount = db.prepare(
    `INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
     VALUES (?, ?, 'credential', ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET password = excluded.password`,
  );

  // Usuario sin perfil de personal (sin fila en `staff`).
  insertUser.run("test-user-sin-staff", "Persona sin personal", SIN_STAFF.email, now, now);
  insertAccount.run(
    "test-account-sin-staff",
    "test-user-sin-staff",
    "test-user-sin-staff",
    password,
    now,
    now,
  );

  // Trabajador sin PIN: al revocar su única passkey la cuenta queda sin métodos.
  insertUser.run("test-user-sin-pin", "Persona sin PIN", SIN_PIN.email, now, now);
  insertAccount.run(
    "test-account-sin-pin",
    "test-user-sin-pin",
    "test-user-sin-pin",
    password,
    now,
    now,
  );
  db.prepare(
    `INSERT INTO staff (id, user_id, employee_code, full_name, active, created_at, updated_at)
     VALUES ('test-staff-sin-pin', 'test-user-sin-pin', 'EMP-TEST-002', 'Persona sin PIN', 1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET active = 1`,
  ).run(now, now);
  db.prepare(
    `INSERT OR REPLACE INTO venue_members (id, venue_id, staff_id, role, active, created_at, updated_at)
     VALUES ('test-member-sin-pin', 'venue-centro', 'test-staff-sin-pin', 'worker', 1, ?, ?)`,
  ).run(now, now);
  // Por si una corrida anterior dejó PIN para este staff de prueba:
  db.prepare("DELETE FROM pin_credentials WHERE staff_id = 'test-staff-sin-pin'").run();

  db.close();
}

/** Lee la fila directa de la base (la API nunca expone estos campos). */
function readPasskeyRow(id) {
  const db = openDatabase();
  const row = db
    .prepare(
      "SELECT staff_id, credential_id, public_key, counter, device_label, backed_up " +
        "FROM passkeys WHERE id = ?",
    )
    .get(id);
  db.close();
  return row ?? null;
}

/* Cookies de sesión y passkeys ya registradas que comparten las pruebas. */
let workerCookie;
let norteCookie;
let sinStaffCookie;
let sinPinCookie;
let workerPasskey;
let nortePasskey;

before(async () => {
  const probe = await fetch(BASE + "/api/auth/get-session").catch(() => null);
  assert.ok(probe, `El servidor de desarrollo no responde en ${BASE}`);
  await seedFixtures();
  workerCookie = await login(WORKER.email);
  norteCookie = await login(NORTE.email);
  sinStaffCookie = await login(SIN_STAFF.email);
  sinPinCookie = await login(SIN_PIN.email);
});

describe("API de passkeys (HTTP contra el servidor local, efectos en la base)", () => {
  it("POST options sin sesión responde 401", async () => {
    const response = await api("/api/passkeys/register/options", { method: "POST", body: {} });
    assert.equal(response.status, 401);
    assert.equal(response.data.error.code, "UNAUTHENTICATED");
  });

  it("POST verify sin sesión responde 401", async () => {
    const response = await api("/api/passkeys/register/verify", { method: "POST", body: {} });
    assert.equal(response.status, 401);
    assert.equal(response.data.error.code, "UNAUTHENTICATED");
  });

  it("GET sin sesión responde 401", async () => {
    const response = await api("/api/passkeys");
    assert.equal(response.status, 401);
    assert.equal(response.data.error.code, "UNAUTHENTICATED");
  });

  it("DELETE sin sesión responde 401", async () => {
    const response = await api("/api/passkeys/no-existe", { method: "DELETE" });
    assert.equal(response.status, 401);
    assert.equal(response.data.error.code, "UNAUTHENTICATED");
  });

  it("options exige perfil de personal (403 para un usuario sin staff)", async () => {
    const response = await api("/api/passkeys/register/options", {
      method: "POST",
      cookie: sinStaffCookie,
      body: {},
    });
    assert.equal(response.status, 403);
    assert.equal(response.data.error.code, "FORBIDDEN");
  });

  it("GET exige perfil de personal (403 para un usuario sin staff)", async () => {
    const response = await api("/api/passkeys", { cookie: sinStaffCookie });
    assert.equal(response.status, 403);
    assert.equal(response.data.error.code, "FORBIDDEN");
  });

  it("options ata la passkey al usuario de la sesión y exige userVerification", async () => {
    const { options } = await requestOptions(workerCookie);
    assert.equal(options.rp.name, "LiteClock");
    assert.equal(options.rp.id, "localhost");
    assert.equal(options.user.id, userRef(WORKER.userId));
    assert.equal(options.user.name, WORKER.email);
    assert.equal(options.authenticatorSelection.userVerification, "required");
    assert.ok(options.challenge.length > 0);
    assert.equal(typeof options.expiresAt, "number");
    assert.ok(options.expiresAt > Date.now());
    assert.ok(Array.isArray(options.pubKeyCredParams));
  });

  it("201 en el caso feliz y guarda la passkey del contrato", async () => {
    const ceremony = await requestOptions(workerCookie);
    const credential = await forgeCredential({ ceremony });
    const response = await postVerify({ sessionCookie: workerCookie, ceremony, credential });
    assert.equal(response.status, 201);
    const view = response.data;
    assert.equal(typeof view.id, "string");
    assert.equal(view.credentialId, credential.credentialId);
    assert.equal(view.deviceLabel, "llave");
    assert.equal(typeof view.createdAt, "number");

    // Ninguna respuesta al cliente lleva la clave pública ni el contador.
    const exposed = JSON.stringify(response.data);
    assert.ok(!/public[-_]?key/i.test(exposed), "no debe salir la clave pública");
    assert.ok(!("counter" in view), "no debe salir el contador");

    const row = readPasskeyRow(view.id);
    assert.ok(row, "la passkey quedó en la base");
    assert.equal(row.staff_id, WORKER.staffId);
    assert.equal(row.counter, 0);
    assert.equal(row.device_label, "llave");
    assert.ok(row.public_key && row.public_key.length > 0);
    assert.equal(row.backed_up, 0);

    workerPasskey = view;
  });

  it("rechaza un challenge que no es el de la ceremonia (400)", async () => {
    const first = await requestOptions(workerCookie);
    const second = await requestOptions(workerCookie);
    // La credencial se firma con el challenge de la segunda ceremonia, pero viaja
    // con la cookie de la primera: el challenge no coincide con el emitido.
    const credential = await forgeCredential({ ceremony: second });
    const response = await postVerify({ sessionCookie: workerCookie, ceremony: first, credential });
    assert.equal(response.status, 400);
    assert.equal(response.data.error.code, "INVALID_INPUT");
    assert.match(response.data.error.message, /challenge/);
  });

  it("rechaza un origen distinto (400)", async () => {
    const ceremony = await requestOptions(workerCookie);
    const credential = await forgeCredential({ ceremony, origin: "https://atacante.example" });
    const response = await postVerify({ sessionCookie: workerCookie, ceremony, credential });
    assert.equal(response.status, 400);
    assert.match(response.data.error.message, /aplicación/);
  });

  it("rechaza una credencial sin verificación de usuario (400)", async () => {
    const ceremony = await requestOptions(workerCookie);
    const credential = await forgeCredential({ ceremony, fixtureInput: { flags: 0x41 } });
    const response = await postVerify({ sessionCookie: workerCookie, ceremony, credential });
    assert.equal(response.status, 400);
    assert.match(response.data.error.message, /identidad/);
  });

  it("rechaza un userHandle de otro usuario (403)", async () => {
    const ceremony = await requestOptions(workerCookie);
    const credential = await forgeCredential({
      ceremony,
      userHandle: userRef("test-user-sin-pin"),
    });
    const response = await postVerify({ sessionCookie: workerCookie, ceremony, credential });
    assert.equal(response.status, 403);
    assert.equal(response.data.error.code, "FORBIDDEN");
    assert.match(response.data.error.message, /otro usuario/);
  });

  it("rechaza una credencial internamente malformada (400)", async () => {
    const ceremony = await requestOptions(workerCookie);
    const credential = await forgeCredential({ ceremony });
    // "invalido" en base64url: bytes válidos que no forman un attestation CBOR.
    credential.response.attestationObject = "aW52YWxpZG8";
    const response = await postVerify({ sessionCookie: workerCookie, ceremony, credential });
    assert.equal(response.status, 400);
    assert.equal(response.data.error.code, "INVALID_INPUT");
  });

  it("rechaza una etiqueta de dispositivo demasiado larga (400)", async () => {
    const ceremony = await requestOptions(workerCookie);
    const credential = await forgeCredential({ ceremony });
    const response = await postVerify({
      sessionCookie: workerCookie,
      ceremony,
      credential,
      deviceLabel: "x".repeat(101),
    });
    assert.equal(response.status, 400);
    assert.equal(response.data.error.code, "INVALID_INPUT");
  });

  it("rechaza la verificación sin la cookie de la ceremonia (400)", async () => {
    const ceremony = await requestOptions(workerCookie);
    const credential = await forgeCredential({ ceremony });
    const response = await api("/api/passkeys/register/verify", {
      method: "POST",
      cookie: workerCookie,
      body: { credential, deviceLabel: "llave" },
    });
    assert.equal(response.status, 400);
    assert.match(response.data.error.message, /nuevas/);
  });

  it("rechaza la cookie de la ceremonia manipulada (400)", async () => {
    const ceremony = await requestOptions(workerCookie);
    const credential = await forgeCredential({ ceremony });
    const tampered = ceremony.cookie.replace(/=(.)/, "=0$1");
    const response = await api("/api/passkeys/register/verify", {
      method: "POST",
      cookie: withCookies(workerCookie, tampered),
      body: { credential, deviceLabel: "llave" },
    });
    assert.equal(response.status, 400);
    assert.match(response.data.error.message, /nuevas/);
  });

  it("una credencial ya registrada no se vuelve a registrar (409 en repetición)", async () => {
    const ceremony = await requestOptions(workerCookie);
    const credential = await forgeCredential({ ceremony });
    const first = await postVerify({ sessionCookie: workerCookie, ceremony, credential });
    assert.equal(first.status, 201);
    // La repetición manda de nuevo la MISMA ceremonia (un atacante que copió la
    // cookie antes del consumo): la verificación pasa (cookie firmada válida) pero la
    // base exige credential_id único, así que el insert cae en 409 CONFLICT. En un
    // navegador real el 201 borra la cookie y la repetición ya da 400 por falta de
    // ceremonia (cubierta dos pruebas más abajo).
    const repeat = await postVerify({ sessionCookie: workerCookie, ceremony, credential });
    assert.equal(repeat.status, 409);
    assert.equal(repeat.data.error.code, "CONFLICT");
    const total = await api("/api/passkeys", { cookie: workerCookie });
    const sameId = total.data.filter((item) => item.credentialId === credential.credentialId);
    assert.equal(sameId.length, 1, "solo quedó la passkey del primer uso");
  });
});

describe("API de passkeys: listado y revocación (HTTP contra el servidor local)", () => {
  it("listar solo devuelve la passkey propia y sin material de verificación", async () => {
    // Norte registra la suya para comprobar el aislamiento entre trabajadores.
    const ceremony = await requestOptions(norteCookie);
    const credential = await forgeCredential({ ceremony, userHandle: userRef(NORTE.userId) });
    const registered = await postVerify({
      sessionCookie: norteCookie,
      ceremony,
      credential,
    });
    assert.equal(registered.status, 201);
    nortePasskey = registered.data;

    const workerList = await api("/api/passkeys", { cookie: workerCookie });
    assert.equal(workerList.status, 200);
    const ownIds = workerList.data.map((item) => item.id);
    assert.ok(ownIds.includes(workerPasskey.id), "la propia passkey está en la lista");
    assert.ok(!ownIds.includes(nortePasskey.id), "las passkeys ajenas no aparecen");
    for (const item of workerList.data) {
      assert.deepEqual(Object.keys(item).sort(), [
        "createdAt",
        "credentialId",
        "deviceLabel",
        "id",
        "lastUsedAt",
      ]);
    }

    const norteList = await api("/api/passkeys", { cookie: norteCookie });
    const norteIds = norteList.data.map((item) => item.id);
    assert.ok(norteIds.includes(nortePasskey.id));
    assert.ok(!norteIds.includes(workerPasskey.id));
  });

  it("DELETE sobre una passkey ajena responde 404", async () => {
    const response = await api(`/api/passkeys/${workerPasskey.id}`, {
      method: "DELETE",
      cookie: norteCookie,
    });
    assert.equal(response.status, 404);
    assert.equal(response.data.error.code, "NOT_FOUND");
    assert.ok(readPasskeyRow(workerPasskey.id), "la passkey ajena sigue existiendo");
  });

  it("DELETE sobre una passkey inexistente responde 404", async () => {
    const response = await api(`/api/passkeys/${crypto.randomUUID()}`, {
      method: "DELETE",
      cookie: workerCookie,
    });
    assert.equal(response.status, 404);
    assert.equal(response.data.error.code, "NOT_FOUND");
  });

  it("DELETE con Origin ajeno responde 403 (CSRF)", async () => {
    const response = await api(`/api/passkeys/${workerPasskey.id}`, {
      method: "DELETE",
      cookie: workerCookie,
      origin: "https://atacante.example",
    });
    assert.equal(response.status, 403);
    assert.equal(response.data.error.code, "CSRF_REJECTED");
  });

  it("DELETE propia responde 200 y la cuenta aún puede marcar (tiene PIN)", async () => {
    const response = await api(`/api/passkeys/${workerPasskey.id}`, {
      method: "DELETE",
      cookie: workerCookie,
    });
    assert.equal(response.status, 200);
    assert.equal(response.data.id, workerPasskey.id);
    assert.equal(response.data.deleted, true);
    assert.equal(response.data.canMark, true);
    assert.equal(response.data.notice, null);
    assert.equal(readPasskeyRow(workerPasskey.id), null, "la passkey se borró");
    const list = await api("/api/passkeys", { cookie: workerCookie });
    assert.ok(!list.data.map((item) => item.id).includes(workerPasskey.id));
  });

  it("quedarse sin passkeys y sin PIN se avisa en la respuesta, no en silencio", async () => {
    const ceremony = await requestOptions(sinPinCookie);
    const credential = await forgeCredential({
      ceremony,
      userHandle: userRef(SIN_PIN.userId),
    });
    const registered = await postVerify({ sessionCookie: sinPinCookie, ceremony, credential });
    assert.equal(registered.status, 201);

    const response = await api(`/api/passkeys/${registered.data.id}`, {
      method: "DELETE",
      cookie: sinPinCookie,
    });
    assert.equal(response.status, 200);
    assert.equal(response.data.deleted, true);
    assert.equal(response.data.canMark, false, "sin passkey ni PIN la cuenta no puede marcar");
    assert.match(response.data.notice, /PIN|passkey/);
  });
});
