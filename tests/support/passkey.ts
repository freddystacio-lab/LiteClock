// Credencial WebAuthn sintética para las pruebas: genera una clave ES256 real,
// la clave pública COSE que se guarda en `passkeys.public_key` y una aserción
// firmada. No usa datos reales ni claves de producción.

import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";

type Bytes = Uint8Array<ArrayBuffer>;

export type PasskeyAssertion = {
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  userHandle: string;
};

export type PasskeyFixture = {
  credentialId: string;
  /** Clave pública COSE en base64url: es lo que se guarda en la tabla `passkeys`. */
  publicKey: string;
  userHandle: string;
  assertion: (options: {
    challenge: string;
    origin: string;
    rpId: string;
    counter: number;
  }) => Promise<PasskeyAssertion>;
};

function copy(bytes: Uint8Array): Bytes {
  return new Uint8Array(bytes);
}

function concat(...parts: Uint8Array[]): Bytes {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

/** Convierte la firma cruda (r||s) de WebCrypto al formato ASN.1 DER de WebAuthn. */
function toDerSignature(raw: Bytes): Bytes {
  const encodeInteger = (bytes: Uint8Array): Bytes => {
    let start = 0;
    while (start < bytes.length - 1 && bytes[start] === 0) start += 1;
    let value = copy(bytes.slice(start));
    if ((value[0] & 0x80) !== 0) {
      value = concat(new Uint8Array([0]), value);
    }
    return concat(new Uint8Array([0x02, value.length]), value);
  };
  const half = raw.length / 2;
  const body = concat(encodeInteger(raw.slice(0, half)), encodeInteger(raw.slice(half)));
  return concat(new Uint8Array([0x30, body.length]), body);
}

async function sha256(data: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data));
}

/** Crea una credencial de passkey sintética y firmante. */
export async function createPasskeyFixture(): Promise<PasskeyFixture> {
  const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const spki = copy(new Uint8Array(await crypto.subtle.exportKey("spki", keyPair.publicKey)));
  // La clave pública DER termina en el punto sin comprimir: 0x04 || x || y.
  const point = copy(spki.slice(spki.length - 65));
  const cose = new Map<number, number | Bytes>([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, copy(point.slice(1, 33))],
    [-3, copy(point.slice(33, 65))],
  ]);
  const credentialId = isoBase64URL.fromBuffer(crypto.getRandomValues(new Uint8Array(32)));
  const userHandle = isoBase64URL.fromBuffer(crypto.getRandomValues(new Uint8Array(16)));

  return {
    credentialId,
    publicKey: isoBase64URL.fromBuffer(isoCBOR.encode(cose)),
    userHandle,
    assertion: async ({ challenge, origin, rpId, counter }) => {
      const clientData = {
        type: "webauthn.get",
        challenge,
        origin,
        crossOrigin: false,
      };
      const clientDataJSON = copy(new TextEncoder().encode(JSON.stringify(clientData)));
      const authenticatorData = concat(
        await sha256(copy(new TextEncoder().encode(rpId))),
        new Uint8Array([0x05]),
        new Uint8Array([
          (counter >>> 24) & 0xff,
          (counter >>> 16) & 0xff,
          (counter >>> 8) & 0xff,
          counter & 0xff,
        ]),
      );
      const raw = copy(
        new Uint8Array(
          await crypto.subtle.sign(
            { name: "ECDSA", hash: "SHA-256" },
            keyPair.privateKey,
            concat(authenticatorData, await sha256(clientDataJSON)),
          ),
        ),
      );
      return {
        clientDataJSON: isoBase64URL.fromBuffer(clientDataJSON),
        authenticatorData: isoBase64URL.fromBuffer(authenticatorData),
        signature: isoBase64URL.fromBuffer(toDerSignature(raw)),
        userHandle,
      };
    },
  };
}
