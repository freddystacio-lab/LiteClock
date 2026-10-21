import { deleteCookie, getCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import type { CloudContext } from "void";
import type { AuthState } from "void/auth";
import { nativeAuth } from "./native";

export const venueCookieName = "liteclock.venue";

// El usuario y la sesión entran en el material firmado; no aparecen en la cookie.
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
      JSON.stringify(["liteclock-venue-v1", state.user.id, state.session.id]),
    ),
  );
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

export async function readVenueCookie(
  c: CloudContext,
  state: AuthState,
): Promise<string | false | undefined> {
  if (getCookie(c, venueCookieName) === undefined) return undefined;
  return (
    (await getSignedCookie(c, await signingKey(c, state), venueCookieName).catch(() => false)) ??
    false
  );
}

export async function writeVenueCookie(
  c: CloudContext,
  state: AuthState,
  venueId: string,
): Promise<void> {
  const maxAge = Math.max(
    0,
    Math.floor((new Date(state.session.expiresAt).getTime() - Date.now()) / 1000),
  );
  await setSignedCookie(c, venueCookieName, venueId, await signingKey(c, state), {
    httpOnly: true,
    sameSite: "Lax",
    secure: nativeAuth(c).options.advanced?.useSecureCookies ?? true,
    path: "/",
    maxAge,
  });
}

export function clearVenueCookie(c: CloudContext): void {
  deleteCookie(c, venueCookieName, {
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    secure: nativeAuth(c).options.advanced?.useSecureCookies ?? true,
  });
}
