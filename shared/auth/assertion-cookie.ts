import { deleteCookie, getCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import type { CloudContext } from "void";
import type { AuthState } from "void/auth";
import { nativeAuth } from "./native";

export const assertionCookieName = "liteclock.assertion";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

export type AssertionChallenge = { challenge: string; expiresAt: number };

// El challenge firmado liga la aserción WebAuthn a esta sesión y a este intento de marcado.
// Namespace propio: no se puede reutilizar la firma de la cookie de sede.
async function signingKey(c: CloudContext, state: AuthState): Promise<string> {
  const { secret } = await nativeAuth(c).$context;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(
      JSON.stringify(["liteclock-assertion-v1", state.user.id, state.session.id]),
    ),
  );
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

export function newChallenge(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function writeAssertionCookie(
  c: CloudContext,
  state: AuthState,
  challenge: string,
): Promise<AssertionChallenge> {
  const payload: AssertionChallenge = { challenge, expiresAt: Date.now() + CHALLENGE_TTL_MS };
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(payload))));
  await setSignedCookie(c, assertionCookieName, encoded, await signingKey(c, state), {
    httpOnly: true,
    sameSite: "Lax",
    secure: nativeAuth(c).options.advanced?.useSecureCookies ?? true,
    path: "/",
    maxAge: Math.floor(CHALLENGE_TTL_MS / 1000),
  });
  return payload;
}

export async function readAssertionCookie(
  c: CloudContext,
  state: AuthState,
): Promise<AssertionChallenge | null> {
  if (getCookie(c, assertionCookieName) === undefined) return null;
  const raw = await getSignedCookie(c, await signingKey(c, state), assertionCookieName).catch(
    () => false,
  );
  if (!raw || typeof raw !== "string") return null;
  try {
    const bytes = Uint8Array.from(atob(raw), (char) => char.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as AssertionChallenge;
    if (typeof parsed.challenge !== "string" || typeof parsed.expiresAt !== "number") return null;
    if (parsed.expiresAt < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearAssertionCookie(c: CloudContext): void {
  deleteCookie(c, assertionCookieName, {
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    secure: nativeAuth(c).options.advanced?.useSecureCookies ?? true,
  });
}
