// Pruebas de API del QR dinámico del local contra el servidor de desarrollo de este
// worktree.
//
// Se ejecutan a nivel HTTP (no dentro de Vitest) porque el runtime de Workers no se
// puede cargar en el proceso de pruebas:
//
//   vp env exec -- npx void db push
//   vp env exec -- npx void db seed --yes
//   vp dev --port 5105
//   node --test tests/api/qr.http.mjs
//
// Los fixtures se leen en la base D1 local de este worktree (`.void/`), que es la misma
// que usa el servidor de desarrollo.

/* oxlint-disable typescript/no-floating-promises -- node:test registra los casos de forma síncrona y devuelve una promesa que no se espera */
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { before, describe, it } from "node:test";
import Database from "better-sqlite3";

const ORIGIN = "http://localhost:5105";
const BASE = ORIGIN;
const PASSWORD = "Solo-Desarrollo-LiteClock-2026!";

const WORKER = { email: "trabajador@ejemplo.invalid" };
const SUPERVISOR = { email: "supervisor@ejemplo.invalid" };
const ADMIN = { email: "admin@ejemplo.invalid" };
const NORTE = { email: "trabajador.norte@ejemplo.invalid" };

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

/** Une la cookie de sesión con la cookie de sede que devuelve el servidor. */
function withVenueCookie(cookie, headers) {
  const venue = headers.getSetCookie().find((item) => item.startsWith("liteclock.venue="));
  return venue ? `${cookie}; ${venue.split(";")[0]}` : cookie;
}

/* ------------------------------------------------------------------ *
 * Base D1 local
 * ------------------------------------------------------------------ */

function openDatabase() {
  const directory = new URL("../../.void/v3/d1/miniflare-D1DatabaseObject/", import.meta.url);
  const files = readdirSync(directory).filter((file) => file.endsWith(".sqlite"));
  for (const file of files) {
    const path = fileURLToPath(new URL(file, directory));
    const candidate = new Database(path, { readonly: true });
    const hasQrTokens = candidate
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='qr_tokens'")
      .get();
    candidate.close();
    if (hasQrTokens) return new Database(path, { readonly: true });
  }
  assert.fail("No se encontró la base D1 local de este worktree (.void/v3/d1)");
}

/** Fila del token por su hash. */
function readTokenRow(hash) {
  const db = openDatabase();
  const row = db.prepare("SELECT * FROM qr_tokens WHERE token_hash = ?").get(hash);
  db.close();
  return row ?? null;
}

/** Todas las filas de `qr_tokens`, para comprobar que el token en claro no queda. */
function readAllRows() {
  const db = openDatabase();
  const rows = db.prepare("SELECT * FROM qr_tokens").all();
  db.close();
  return rows;
}

/** SHA-256 en hexadecimal: el mismo hash que guarda la base. */
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/* ------------------------------------------------------------------ *
 * Pruebas
 * ------------------------------------------------------------------ */

describe("API del QR del local (HTTP contra el servidor local)", () => {
  let workerCookie;
  let supervisorCookie;
  let adminCookie;
  let norteCookie;

  before(async () => {
    const probe = await fetch(BASE + "/api/auth/get-session").catch(() => null);
    assert.ok(probe, `El servidor de desarrollo no responde en ${BASE}`);
    workerCookie = await login(WORKER.email);
    supervisorCookie = await login(SUPERVISOR.email);
    adminCookie = await login(ADMIN.email);
    norteCookie = await login(NORTE.email);
  });

  describe("sin sesión", () => {
    it("POST /api/qr/issue responde 401", async () => {
      const response = await api("/api/qr/issue", { method: "POST", body: {} });
      assert.equal(response.status, 401);
      assert.equal(response.data.error.code, "UNAUTHENTICATED");
    });
  });

  describe("sin permiso", () => {
    it("POST /api/qr/issue responde 403 sin qr:manage", async () => {
      const response = await api("/api/qr/issue", {
        method: "POST",
        cookie: workerCookie,
        body: {},
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });

    it("POST /api/qr/issue responde 403 para un trabajador de otra sede", async () => {
      const response = await api("/api/qr/issue", {
        method: "POST",
        cookie: norteCookie,
        body: {},
      });
      assert.equal(response.status, 403);
      assert.equal(response.data.error.code, "FORBIDDEN");
    });
  });

  describe("emisión de tokens", () => {
    it("devuelve 200 con el token y su caducidad", async () => {
      const response = await api("/api/qr/issue", {
        method: "POST",
        cookie: supervisorCookie,
        body: {},
      });
      assert.equal(response.status, 200);
      assert.deepEqual(Object.keys(response.data).sort(), ["expiresAt", "token"]);
      assert.equal(typeof response.data.token, "string");
      assert.equal(typeof response.data.expiresAt, "number");
    });

    it("el token son 32 bytes aleatorios en base64url", async () => {
      const response = await api("/api/qr/issue", {
        method: "POST",
        cookie: supervisorCookie,
        body: {},
      });
      assert.equal(response.status, 200);
      assert.match(response.data.token, /^[A-Za-z0-9_-]{43}$/);
    });

    it("cada emisión devuelve un token distinto", async () => {
      const first = await api("/api/qr/issue", {
        method: "POST",
        cookie: supervisorCookie,
        body: {},
      });
      const second = await api("/api/qr/issue", {
        method: "POST",
        cookie: supervisorCookie,
        body: {},
      });
      assert.notEqual(first.data.token, second.data.token);
    });

    it("el token caduca a los 60 s y solo queda su hash", async () => {
      const response = await api("/api/qr/issue", {
        method: "POST",
        cookie: supervisorCookie,
        body: {},
      });
      assert.equal(response.status, 200);
      const hash = await sha256Hex(response.data.token);
      const row = readTokenRow(hash);
      assert.ok(row, "no se guardó el token en la base");
      assert.equal(row.venue_id, "venue-centro");
      assert.equal(row.used_at, null);
      assert.equal(row.used_by_staff_id, null);
      assert.equal(row.expires_at - row.issued_at, 60_000);
      // El token en claro no queda en ninguna columna de la tabla.
      assert.notEqual(row.token_hash, response.data.token);
      for (const candidate of readAllRows()) {
        for (const value of Object.values(candidate)) {
          assert.notEqual(value, response.data.token);
        }
      }
    });

    it("el token se emite para la sede de la sesión, no para la que pida el cliente", async () => {
      const response = await api("/api/qr/issue", {
        method: "POST",
        cookie: supervisorCookie,
        body: { venueId: "venue-norte" },
      });
      assert.equal(response.status, 200);
      const row = readTokenRow(await sha256Hex(response.data.token));
      assert.equal(row.venue_id, "venue-centro");
    });

    it("un supervisor de la sede A no emite tokens de la sede B", async () => {
      // El supervisor de ejemplo solo pertenece a la sede centro.
      const supervisor = await api("/api/session", { cookie: supervisorCookie });
      assert.equal(supervisor.status, 200);
      assert.deepEqual(
        supervisor.data.venues.map((venue) => venue.id),
        ["venue-centro"],
      );
      assert.equal(supervisor.data.activeVenue.id, "venue-centro");

      // El administrador pertenece a las dos sedes: sin sede activa no emite.
      const admin = await api("/api/session", { cookie: adminCookie });
      assert.equal(admin.status, 200);
      assert.deepEqual(
        admin.data.venues.map((venue) => venue.id),
        ["venue-centro", "venue-norte"],
      );
      assert.equal(admin.data.activeVenue, null);
      assert.equal(admin.data.needsVenueSelection, true);

      const refused = await api("/api/qr/issue", { method: "POST", cookie: adminCookie, body: {} });
      assert.equal(refused.status, 403);
      assert.equal(refused.data.error.code, "VENUE_REQUIRED");
    });

    it("el token se guarda en la sede que la sesión tiene activa", async () => {
      const norte = await api("/api/session/venue", {
        method: "POST",
        cookie: adminCookie,
        body: { venueId: "venue-norte" },
      });
      assert.equal(norte.status, 200);
      const cookie = withVenueCookie(adminCookie, norte.headers);
      assert.ok(cookie, "el servidor no devolvió la cookie de sede");

      const response = await api("/api/qr/issue", { method: "POST", cookie, body: {} });
      assert.equal(response.status, 200);
      const row = readTokenRow(await sha256Hex(response.data.token));
      assert.equal(row.venue_id, "venue-norte");

      // Y al volver a la sede centro, el token vuelve a la sede centro.
      const centro = await api("/api/session/venue", {
        method: "POST",
        cookie: adminCookie,
        body: { venueId: "venue-centro" },
      });
      assert.equal(centro.status, 200);
      const back = await api("/api/qr/issue", {
        method: "POST",
        cookie: withVenueCookie(adminCookie, centro.headers),
        body: {},
      });
      assert.equal(back.status, 200);
      const backRow = readTokenRow(await sha256Hex(back.data.token));
      assert.equal(backRow.venue_id, "venue-centro");
    });
  });
});
