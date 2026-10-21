/**
 * Passkeys (WebAuthn) en el teléfono del trabajador.
 *
 * El registro de passkeys es del backend y todavía no existe (queda fuera del alcance
 * de la tarjeta 04). Por eso el cliente solo hace la **aserción**: pide al
 * autenticador una firma con `userVerification: "required"` y la manda como evidencia
 * en `POST /api/marks`.
 */
import {
  browserSupportsWebAuthn,
  getBrowserCapabilities,
  startAuthentication,
} from "@simplewebauthn/browser";
import type { PasskeyEvidence } from "../api";
import { fromBase64Url, toBase64Url } from "../base64";

/** Error de passkey con mensaje apto para mostrar en pantalla. */
export class PasskeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PasskeyError";
  }
}

/** `true` si el navegador admite WebAuthn. */
export function isPasskeySupported(): boolean {
  try {
    return browserSupportsWebAuthn();
  } catch {
    return false;
  }
}

/**
 * `true` si el dispositivo tiene un autenticador de plataforma que puede verificar al
 * usuario (huella, rostro, PIN del dispositivo).
 */
export async function deviceSupportsUserVerification(): Promise<boolean> {
  try {
    const capabilities = await getBrowserCapabilities();
    return capabilities.userVerifyingPlatformAuthenticator === "supported";
  } catch {
    return false;
  }
}

/** Lee el bit de verificación de usuario de los flags del authenticator data. */
export function readUserVerified(authenticatorDataBase64Url: string): boolean {
  try {
    const bytes = fromBase64Url(authenticatorDataBase64Url);
    if (bytes.length < 33) return false;
    const flags = bytes[32] ?? 0;
    return (flags & 0x04) !== 0;
  } catch {
    return false;
  }
}

/**
 * Challenge local para la ceremonia de biometría sin red.
 *
 * Solo se usa en el método QR: el servidor no compara ese challenge (compara
 * `userVerified` y el token del QR). Para el método passkey el challenge siempre lo
 * emite el servidor.
 */
export function createLocalChallenge(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

function messageForWebAuthnError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  switch (name) {
    case "NotAllowedError":
      return (
        "No se pudo verificar la identidad: se canceló la verificación o este dispositivo " +
        "todavía no tiene una passkey registrada."
      );
    case "InvalidStateError":
      return "Ya hay una verificación de identidad en curso.";
    case "NotSupportedError":
      return "Este dispositivo no admite passkeys.";
    case "SecurityError":
      return "La passkey necesita una conexión segura (HTTPS) o localhost.";
    case "AbortError":
      return "Se canceló la verificación de identidad.";
    default:
      return "No se pudo verificar la identidad con passkey.";
  }
}

/**
 * Pide una aserción WebAuthn con verificación de usuario obligatoria y devuelve la
 * evidencia con el formato que espera `POST /api/marks`.
 *
 * El `challenge` lo emite el servidor (`POST /api/passkeys/assertion/options`) y se usa
 * tal cual: el servidor compara el challenge de la aserción con el que dejó en la cookie
 * firmada `liteclock.assertion`. El cliente no puede elegirlo.
 */
export async function assertPasskey(challenge: string): Promise<PasskeyEvidence> {
  if (!isPasskeySupported()) {
    throw new PasskeyError("Este dispositivo no admite passkeys.");
  }
  if (typeof window !== "undefined" && !window.isSecureContext) {
    throw new PasskeyError("La passkey necesita una conexión segura (HTTPS) o localhost.");
  }
  const rpId = typeof window === "undefined" ? undefined : window.location.hostname;
  try {
    const response = await startAuthentication({
      optionsJSON: {
        challenge,
        rpId,
        timeout: 60_000,
        userVerification: "required",
        allowCredentials: [],
      },
    });
    return {
      credentialId: response.id,
      clientDataJSON: response.response.clientDataJSON,
      authenticatorData: response.response.authenticatorData,
      signature: response.response.signature,
      userHandle: response.response.userHandle,
    };
  } catch (error) {
    throw new PasskeyError(messageForWebAuthnError(error));
  }
}
