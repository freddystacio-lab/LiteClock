// Challenge de REGISTRO de passkey en una cookie firmada.
//
// El challenge es un dato temporal: máximo 5 minutos y nunca toca la base (el de la
// aserción de marcado sí, ver `shared/auth/assertion-store.ts`). Su cookie lleva un
// namespace propio ("liteclock-passkey-register-v1") para que una firma de una
// ceremonia no sirva en la otra: aunque la clave HMAC segrega la clave material del
// (usuario, sesión) como la de la cookie de sede, cada namespace ancla su propósito.

import { deleteCookie, getCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import type { CloudContext } from "void";
import type { AuthState } from "void/auth";
import { nativeAuth } from "../auth/native";
import { REGISTRATION_TTL_MS } from "./registration";

export const registrationCookieName = "liteclock.passkey-reg";

export type RegistrationChallenge = { challenge: string; expiresAt: number };

function cookieOptions(c: CloudContext) {
  return {
    httpOnly: true,
    sameSite: "Lax",
    secure: nativeAuth(c).options.advanced?.useSecureCookies ?? true,
    path: "/",
  } as const;
}

/** Clave HMAC segregada por (namespace, usuario, sesión): la ceremonia es de este usuario. */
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
      JSON.stringify(["liteclock-passkey-register-v1", state.user.id, state.session.id]),
    ),
  );
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

/** Guarda el challenge y su expiración; devuelve ambos para la respuesta. */
export async function writeRegistrationCookie(
  c: CloudContext,
  state: AuthState,
  challenge: string,
): Promise<RegistrationChallenge> {
  const payload: RegistrationChallenge = {
    challenge,
    expiresAt: Date.now() + REGISTRATION_TTL_MS,
  };
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(payload))));
  await setSignedCookie(c, registrationCookieName, encoded, await signingKey(c, state), {
    ...cookieOptions(c),
    maxAge: Math.floor(REGISTRATION_TTL_MS / 1000),
  });
  return payload;
}

/** Lee y valida la cookie: viene firmada por esta sesión y no está vencida. */
export async function readRegistrationCookie(
  c: CloudContext,
  state: AuthState,
): Promise<RegistrationChallenge | null> {
  if (getCookie(c, registrationCookieName) === undefined) return null;
  const raw = await getSignedCookie(c, await signingKey(c, state), registrationCookieName).catch(
    () => false,
  );
  if (!raw || typeof raw !== "string") return null;
  try {
    const bytes = Uint8Array.from(atob(raw), (char) => char.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as RegistrationChallenge;
    if (typeof parsed.challenge !== "string" || typeof parsed.expiresAt !== "number") return null;
    if (parsed.expiresAt < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearRegistrationCookie(c: CloudContext): void {
  deleteCookie(c, registrationCookieName, cookieOptions(c));
}
