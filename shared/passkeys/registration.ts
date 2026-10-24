// Verificación del REGISTRO de una passkey (WebAuthn).
//
// Difiere de la aserción (tarjeta 03): el challenge no vive en la base, sino en una
// cookie firmada propia de cada sesión (máximo 5 minutos; ver `registration-challenge.ts`).
// La cookie está firmada con la clave de (usuario, sesión): una ceremonia pedida por
// otra sesión falla la firma y obliga a pedir opciones nuevas. Ese vínculo es el que
// demuestra que la credencial se creó para el usuario de la sesión.
//
// `@simplewebauthn/server` v14 valida challenge, origen, rpID, bits UP/UV y el formato
// de attestación; este módulo agrega el binding explícito con `userID` y canoniza
// base64url para que la comparación no dependa del padding.

import type {
  CredentialDeviceType,
  PublicKeyCredentialCreationOptionsJSON,
} from "@simplewebauthn/server";
import { generateRegistrationOptions, verifyRegistrationResponse } from "@simplewebauthn/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import type { RegistrationDecision, RegisteredPasskey } from "./contracts";

/** Nombre visible del sitio para la promesa de `navigator.credentials.create`. */
export const PASSKEYS_RP_NAME = "LiteClock";

/** TTL del challenge de registro en la cookie firmada. */
export const REGISTRATION_TTL_MS = 5 * 60 * 1000;

/** Límite defensivo de la etiqueta de dispositivo: es un texto libre del usuario. */
export const MAX_DEVICE_LABEL = 100;

/**
 * La selección exige `userVerification: required`: se pide en las opciones y en
 * `verifyRegistrationResponse` se rechaza la credencial que no verificó al usuario.
 * `residentKey: preferred` permite passkeys de plataforma (iCloud, Google) y de
 * llave física sin llegar a exigirlas.
 */
export const AUTHENTICATOR_SELECTION = {
  residentKey: "preferred",
  userVerification: "required",
} as const;

/**
 * Binding del id de usuario de la sesión: base64url canónico de su UTF-8. Es el
 * `userID` de las opciones y el valor con el que se compararía el `userHandle`
 * si la plataforma lo devuelve; queda grabado dentro de la credencial.
 */
export function webAuthnUserRef(userId: string): string {
  return isoBase64URL.fromBuffer(new TextEncoder().encode(userId));
}

/** Challenge de registro en base64url canónico: así no cambia al pasar por el navegador. */
export function newRegistrationChallenge(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return isoBase64URL.fromBuffer(bytes);
}

/** Forma canónica (sin padding) de un valor base64url; `null` si no es decodificable. */
export function canonicalBase64Url(value: string): string | null {
  try {
    return isoBase64URL.fromBuffer(isoBase64URL.toBuffer(value));
  } catch {
    return null;
  }
}

export type RegistrationOptionsInput = {
  /** Dominio actual de la petición: sirve en `https` y en `localhost`. */
  rpId: string;
  /** Id, email y nombre del usuario de la sesión: la credencial nace para él. */
  userId: string;
  userName: string;
  userDisplayName: string;
  challenge: string;
  /** Credenciales ya registradas del mismo trabajador: el navegador no las repite. */
  excludeCredentials: { id: string }[];
};

/** Opciones de registro tal como las devuelve la librería (v14). */
export function buildRegistrationOptions(
  input: RegistrationOptionsInput,
): Promise<PublicKeyCredentialCreationOptionsJSON> {
  return generateRegistrationOptions({
    rpName: PASSKEYS_RP_NAME,
    rpID: input.rpId,
    userName: input.userName,
    userDisplayName: input.userDisplayName,
    userID: new TextEncoder().encode(input.userId),
    challenge: input.challenge,
    authenticatorSelection: { ...AUTHENTICATOR_SELECTION },
    excludeCredentials: input.excludeCredentials,
  });
}

export type PasskeyRegistrationInput = {
  credential: unknown;
  /** Challenge canónico que emitió esta sesión (de la cookie firmada). */
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
  /** `webAuthnUserRef` del usuario de la sesión. */
  sessionUserRef: string;
};

function reject(
  status: 400 | 403,
  code: "INVALID_INPUT" | "FORBIDDEN",
  message: string,
): RegistrationDecision {
  return { ok: false, status, code, message };
}

/**
 * Mensaje del rechazo según lo que la librería no aceptó. El detalle interno
 * (aulas exactas de la librería) no sale al cliente: solo la causa del rechazo.
 */
function messageForLibraryError(error: unknown): string {
  const text = error instanceof Error ? error.message : "";
  if (/challenge/i.test(text)) {
    return "El challenge de la credencial no coincide con el emitido. Pide opciones nuevas.";
  }
  if (/origin/i.test(text)) {
    return "La credencial no proviene de esta aplicación.";
  }
  if (/RP ID|rpID|rpIdHash/i.test(text)) {
    return "El dominio de la credencial no coincide con esta aplicación.";
  }
  if (/user verification/i.test(text)) {
    return "La credencial debe verificar la identidad del usuario (huella, rostro o PIN del dispositivo).";
  }
  if (/presence/i.test(text)) {
    return "La credencial no acredita la presencia del usuario.";
  }
  if (/alg/i.test(text)) {
    return "El algoritmo de la credencial no está permitido.";
  }
  return "La credencial de registro no es válida.";
}

/**
 * Verifica la respuesta de `navigator.credentials.create()`:
 *
 * 1. forma de la credencial (400 si llegó algo que no es una respuesta de registro);
 * 2. binding al usuario de la sesión cuando la plataforma declara `userHandle`;
 *    la garantía principal es la cookie firmada por (usuario, sesión) — si la
 *    ceremonia se pidió en otra sesión, su challenge no pasa la verificación;
 * 3. `verifyRegistrationResponse` con challenge, origen y rpID de esta aplicación
 *    y `requireUserVerification: true` (contracto: se rechaza si no hubo UV).
 */
export async function verifyPasskeyRegistration(
  input: PasskeyRegistrationInput,
): Promise<RegistrationDecision> {
  const { credential, expectedChallenge, expectedOrigin, expectedRpId, sessionUserRef } = input;

  const response = (
    credential as { response?: { userHandle?: unknown; transports?: unknown } } | null | undefined
  )?.response;
  if (!credential || typeof credential !== "object" || !response || typeof response !== "object") {
    return reject(400, "INVALID_INPUT", "La credencial no tiene el formato esperado.");
  }

  // Binding declarado por el autenticador: en el registro solo algunas plataformas
  // devuelven `userHandle`. Al llegar, DEBE ser el del usuario de la sesión: una
  // credencial nacida para otra persona no se acepta (tarjeta 04 la vera así también).
  if (typeof response.userHandle === "string" && response.userHandle.length > 0) {
    const userHandle = canonicalBase64Url(response.userHandle);
    if (!userHandle || userHandle !== sessionUserRef) {
      return reject(403, "FORBIDDEN", "La credencial pertenece a otro usuario.");
    }
  }

  try {
    const verification = await verifyRegistrationResponse({
      response: credential as RegistrationResponseJSON,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: expectedRpId,
      requireUserPresence: true,
      requireUserVerification: true,
    });
    if (!verification.verified || !verification.registrationInfo) {
      return reject(400, "INVALID_INPUT", "La credencial de registro no es válida.");
    }
    const info = verification.registrationInfo;
    const transports = info.credential.transports;
    const passkey: RegisteredPasskey = {
      credentialId: info.credential.id,
      publicKey: isoBase64URL.fromBuffer(Uint8Array.from(info.credential.publicKey)),
      counter: info.credential.counter,
      deviceType: info.credentialDeviceType as CredentialDeviceType,
      backedUp: info.credentialBackedUp,
      transports: Array.isArray(transports) && transports.length > 0 ? [...transports] : null,
      aaguid: info.aaguid,
    };
    return { ok: true, passkey };
  } catch (error) {
    return reject(400, "INVALID_INPUT", messageForLibraryError(error));
  }
}
