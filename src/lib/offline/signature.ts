/**
 * Firma de la cola con el secreto del dispositivo.
 *
 * El secreto es una `CryptoKey` **no exportable** (Web Crypto) guardada en IndexedDB:
 * nunca sale del dispositivo y no se puede leer desde JavaScript. Cada payload de la
 * cola se firma con HMAC-SHA256 para detectar alteraciones.
 */

import { toBase64 } from "../base64";

export const DEVICE_SECRET_ID = "device-secret";

/** Genera el secreto del dispositivo: HMAC-SHA256, no exportable. */
export async function createDeviceSecret(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/**
 * Serialización canónica: mismas claves, mismo orden y sin espacios. Así la firma no
 * depende de cómo el motor construye el objeto.
 */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalize(item)}`);
  return `{${entries.join(",")}}`;
}

/** Payload firmado de una marca en cola. */
export function markPayload(mark: {
  clientEventId: string;
  kind: string;
  method: string;
  deviceId: string;
  clientMarkedAt: number;
  evidence: unknown;
}): string {
  return canonicalize({
    clientEventId: mark.clientEventId,
    kind: mark.kind,
    method: mark.method,
    deviceId: mark.deviceId,
    clientMarkedAt: mark.clientMarkedAt,
    evidence: mark.evidence,
  });
}

/** Firma un payload con el secreto del dispositivo. */
export async function signPayload(secret: CryptoKey, payload: string): Promise<string> {
  const signature = await crypto.subtle.sign("HMAC", secret, new TextEncoder().encode(payload));
  return toBase64(signature);
}

/** Comprueba la firma de un payload. */
export async function verifyPayload(
  secret: CryptoKey,
  payload: string,
  signature: string,
): Promise<boolean> {
  try {
    const expected = await signPayload(secret, payload);
    return expected.length === signature.length && expected === signature;
  } catch {
    return false;
  }
}
