// Respuesta de REGISTRO WebAuthn sintética para las pruebas.
//
// Forja una credencial válida de attestation "none" con una clave ES256 nueva:
// attestationObject CBOR (fmt/attStmt/authData), authData con datos de credencial
// atestiguados (aaguid 16 bytes + id + clave COSE) y clientDataJSON con el
// challenge, el origen y `userHandle`. No usa datos reales ni claves de producción.

import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";

type Bytes = Uint8Array<ArrayBuffer>;

export type RegistrationFixtureInput = {
  challenge: string;
  origin: string;
  rpId: string;
  /** base64url del `userID` emitido (en producción: `webAuthnUserRef(user.id)`). */
  userHandle: string;
  /** Byte de flags del authData. Por defecto UP|UV|AT = 0x45. */
  flags?: number;
  /** Contador del authData (BE, 4 bytes). Por defecto 0. */
  counter?: number;
};

function copy(bytes: Bytes): Bytes {
  return new Uint8Array(bytes);
}

function concat(...parts: Bytes[]): Bytes {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

async function sha256(data: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data));
}

function bufferOf(bytes: ArrayBuffer): Bytes {
  return new Uint8Array(bytes);
}

/**
 * Crea una respuesta `webauthn.create` válida y sus datos a la vez: la clave COSE
 * que la verificación devolverá es la que va dentro del authData, como en un
 * autenticador real.
 */
export async function createRegistrationFixture(
  input: RegistrationFixtureInput,
): Promise<{ response: RegistrationResponseJSON; credentialId: string }> {
  const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const spki = copy(bufferOf(await crypto.subtle.exportKey("spki", keyPair.publicKey)));
  const point = copy(spki.slice(spki.length - 65));
  const cose = new Map<number, number | Bytes>([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, copy(point.slice(1, 33))],
    [-3, copy(point.slice(33, 65))],
  ]);
  const credentialId = copy(crypto.getRandomValues(new Uint8Array(32)));

  const clientData = { type: "webauthn.create", challenge: input.challenge, origin: input.origin };
  const clientDataJSON = copy(new TextEncoder().encode(JSON.stringify(clientData)));

  const flags = input.flags ?? 0x45;
  const counter = input.counter ?? 0;
  const idLength = new Uint8Array([(credentialId.length >>> 8) & 0xff, credentialId.length & 0xff]);
  const counterBytes = new Uint8Array([
    (counter >>> 24) & 0xff,
    (counter >>> 16) & 0xff,
    (counter >>> 8) & 0xff,
    counter & 0xff,
  ]);
  const authData = concat(
    await sha256(copy(new TextEncoder().encode(input.rpId))),
    new Uint8Array([flags]),
    counterBytes,
    // AAGUID "desconocido" de plataforma (16 bytes a cero).
    new Uint8Array(16),
    idLength,
    credentialId,
    copy(isoCBOR.encode(cose)),
  );
  // Attestation de formato "none": mapa con fmt, attStmt vacío y authData.
  const attestationEntries: [string, string | Bytes | Map<string, string>][] = [
    ["fmt", "none"],
    ["attStmt", new Map()],
    ["authData", authData],
  ];
  const attestationObject = isoCBOR.encode(new Map(attestationEntries)) as unknown as Bytes;

  return {
    credentialId: isoBase64URL.fromBuffer(credentialId),
    response: {
      id: isoBase64URL.fromBuffer(credentialId),
      rawId: isoBase64URL.fromBuffer(credentialId),
      type: "public-key",
      authenticatorAttachment: "platform",
      clientExtensionResults: {},
      response: {
        clientDataJSON: isoBase64URL.fromBuffer(clientDataJSON),
        attestationObject: isoBase64URL.fromBuffer(attestationObject),
        transports: ["internal", "hybrid"],
        // `userHandle` no está en el JSON de registro de la librería v14, pero el
        // navegador real lo expone igual. Va a propósito: la verificación del
        // servidor lo usa para el binding al usuario de la sesión.
        userHandle: input.userHandle,
      },
    },
    // Cast consciente: los campos extra que la plataforma real manda (véase
    // `AuthenticatorAttestationResponseJSON`) no están en el tipo de la librería.
  } as { response: RegistrationResponseJSON; credentialId: string };
}
