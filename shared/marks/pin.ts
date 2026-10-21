// Verificación del PIN de un terminal compartido: scrypt contra
// `pin_credentials.pin_hash` (mismo `hashPassword` de better-auth/crypto).

import { verifyPassword } from "better-auth/crypto";
import { PIN_LOCK_MINUTES, PIN_MAX_FAILED_ATTEMPTS } from "./contracts";

export type PinCredentialRow = {
  pinHash: string;
  failedAttempts: number;
  lockedUntil: number | null;
};

export type PinEffect =
  | { kind: "reset_pin" }
  | { kind: "register_pin_failure"; failedAttempts: number; lockedUntil: number | null };

export type PinDecision =
  | { ok: true; effect: PinEffect }
  | {
      ok: false;
      status: 409 | 429;
      code: "CONFLICT" | "RATE_LIMITED";
      message: string;
      effect: PinEffect;
    };

/** El bloqueo sigue vigente mientras `locked_until` sea futuro. */
export function isPinLocked(row: PinCredentialRow, now: number): boolean {
  return row.lockedUntil !== null && row.lockedUntil > now;
}

/**
 * Decide si el PIN abre la marca. En éxito reinicia el contador de fallos; en
 * fallo lo suma y bloquea 15 minutos a partir del quinto intento fallido.
 */
export async function verifyPin(
  pin: string,
  row: PinCredentialRow | null | undefined,
  now: number,
): Promise<PinDecision> {
  if (!row) {
    return {
      ok: false,
      status: 409,
      code: "CONFLICT",
      message: "El trabajador no tiene un PIN configurado.",
      effect: { kind: "register_pin_failure", failedAttempts: 0, lockedUntil: null },
    };
  }
  if (isPinLocked(row, now)) {
    return {
      ok: false,
      status: 429,
      code: "RATE_LIMITED",
      message: "El PIN está bloqueado temporalmente por intentos fallidos.",
      effect: {
        kind: "register_pin_failure",
        failedAttempts: row.failedAttempts,
        lockedUntil: row.lockedUntil,
      },
    };
  }
  let valid = false;
  try {
    valid = await verifyPassword({ hash: row.pinHash, password: pin });
  } catch {
    valid = false;
  }
  if (valid) {
    return { ok: true, effect: { kind: "reset_pin" } };
  }
  const failedAttempts = row.failedAttempts + 1;
  const lockedUntil =
    failedAttempts >= PIN_MAX_FAILED_ATTEMPTS
      ? now + PIN_LOCK_MINUTES * 60 * 1000
      : row.lockedUntil;
  return {
    ok: false,
    status: 409,
    code: "CONFLICT",
    message: "El PIN no coincide.",
    effect: { kind: "register_pin_failure", failedAttempts, lockedUntil },
  };
}
