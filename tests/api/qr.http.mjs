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
//
// Tarjeta 13: el método QR + biometría está deshabilitado de extremo a extremo, así
// que la emisión responde 409 con un mensaje claro y no se crean tokens.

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

/** Total de tokens QR en la base: debe seguir en cero tras cada intento de emisión. */
function countQrTokens() {
  const db = openDatabase();
  const row = db.prepare("SELECT COUNT(*) AS total FROM qr_tokens").get();
  db.close();
  return row?.total ?? 0;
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

    it("POST /api/qr/issue responde 403 a un admin sin sede activa", async () => {
      const refused = await api("/api/qr/issue", { method: "POST", cookie: adminCookie, body: {} });
      assert.equal(refused.status, 403);
      assert.equal(refused.data.error.code, "VENUE_REQUIRED");
    });
  });

  describe("emisión deshabilitada (tarjeta 13)", () => {
    it("el supervisor con sede recibe 409 con el mensaje de fuera de servicio", async () => {
      const response = await api("/api/qr/issue", {
        method: "POST",
        cookie: supervisorCookie,
        body: {},
      });
      assert.equal(response.status, 409);
      assert.equal(response.data.error.code, "CONFLICT");
      assert.match(response.data.error.message, /fuera de servicio/);
    });

    it("el rechazo no crea ningún token en la base", async () => {
      const before = countQrTokens();
      const response = await api("/api/qr/issue", {
        method: "POST",
        cookie: supervisorCookie,
        body: {},
      });
      assert.equal(response.status, 409);
      assert.equal(countQrTokens(), before);
    });

    it("un admin con sede activa también recibe 409, sin importar la sede", async () => {
      const norte = await api("/api/session/venue", {
        method: "POST",
        cookie: adminCookie,
        body: { venueId: "venue-norte" },
      });
      assert.equal(norte.status, 200);
      const cookie = withVenueCookie(adminCookie, norte.headers);
      assert.ok(cookie, "el servidor no devolvió la cookie de sede");

      const response = await api("/api/qr/issue", { method: "POST", cookie, body: {} });
      assert.equal(response.status, 409);
      assert.equal(response.data.error.code, "CONFLICT");

      // De vuelta en la sede centro, el rechazo es el mismo.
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
      assert.equal(back.status, 409);
      assert.equal(back.data.error.code, "CONFLICT");
    });
  });
});
