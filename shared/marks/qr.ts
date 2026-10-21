// Token QR dinámico: solo se guarda su hash. El emisor del token (tarjeta 05)
// debe usar `hashQrToken` para que el consumo sea verificable.

export type QrTokenRow = {
  id: string;
  venueId: string;
  expiresAt: number;
  usedAt: number | null;
};

export type QrTokenDecision =
  | { ok: true }
  | {
      ok: false;
      status: 403 | 409;
      code: "FORBIDDEN" | "CONFLICT";
      message: string;
    };

/** SHA-256 en hexadecimal del token crudo. */
export async function hashQrToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * El token debe existir, no estar usado, no estar expirado y ser de la misma
 * sede que la sesión. El orden importa: primero la sede, para no revelar el
 * estado de tokens de otros locales.
 */
export function evaluateQrToken(
  row: QrTokenRow | null | undefined,
  sessionVenueId: string,
  now: number,
): QrTokenDecision {
  if (!row) {
    return { ok: false, status: 409, code: "CONFLICT", message: "El token QR no es válido." };
  }
  if (row.venueId !== sessionVenueId) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "El token QR pertenece a otro local.",
    };
  }
  if (row.usedAt !== null) {
    return { ok: false, status: 409, code: "CONFLICT", message: "El token QR ya fue usado." };
  }
  if (row.expiresAt <= now) {
    return { ok: false, status: 409, code: "CONFLICT", message: "El token QR expiró." };
  }
  return { ok: true };
}
