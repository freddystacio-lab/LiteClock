// Contratos de passkeys: forma pública que ve el cliente y datos que el servidor
// guarda tras el registro. Lógica pura: no toca la base ni el runtime de Workers.

import type { CredentialDeviceType } from "@simplewebauthn/server";

/**
 * Forma pública de una passkey del propio trabajador. Nunca expone `public_key`
 * ni el contador: el cliente no los necesita y son material de verificación.
 */
export type PasskeyView = {
  id: string;
  credentialId: string;
  deviceLabel: string | null;
  /** Epoch en milisegundos. */
  createdAt: number;
  lastUsedAt: number | null;
};

/**
 * Datos que la verificación del registro entrega y el servidor debe persistir en
 * la tabla `passkeys`. `publicKey` viaja en base64url (COSE), como `shared/marks`
 * la lee de vuelta.
 */
export type RegisteredPasskey = {
  credentialId: string;
  publicKey: string;
  counter: number;
  deviceType: CredentialDeviceType;
  backedUp: boolean;
  transports: string[] | null;
  aaguid: string;
};

/**
 * Resultado de la verificación del registro. Un rechazo es 400 (evidencia o
 * ceremony inválidas) o 403 (la credencial no acredita al usuario de la sesión).
 */
export type RegistrationDecision =
  | { ok: true; passkey: RegisteredPasskey }
  | {
      ok: false;
      status: 400 | 403;
      code: "INVALID_INPUT" | "FORBIDDEN";
      message: string;
    };
