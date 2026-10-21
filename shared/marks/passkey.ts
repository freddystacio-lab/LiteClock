// Verificación de la aserción WebAuthn (passkey).
//
// La firma se valida con `@simplewebauthn/server` (v14) sobre la clave pública
// COSE guardada en `passkeys.public_key` (base64url). El challenge esperado es
// el que emitió el servidor en la cookie firmada `liteclock.assertion`: el
// cliente no puede elegirlo.

import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import {
  decodeClientDataJSON,
  isoBase64URL,
  parseAuthenticatorData,
} from "@simplewebauthn/server/helpers";
import type { PasskeyEvidence } from "./contracts";

export type PasskeyRow = {
  id: string;
  staffId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
};

export type PasskeyEffect =
  | { kind: "advance_counter"; passkeyId: string; newCounter: number }
  | { kind: "none" };

export type PasskeyDecision =
  | { ok: true; effect: PasskeyEffect }
  | {
      ok: false;
      status: 401 | 409;
      code: "UNAUTHENTICATED" | "CONFLICT";
      message: string;
      effect: { kind: "none" };
    };

function reject(
  status: 401 | 409,
  code: "UNAUTHENTICATED" | "CONFLICT",
  message: string,
): PasskeyDecision {
  return { ok: false, status, code, message, effect: { kind: "none" } };
}

/**
 * Forma canónica (base64url) del challenge emitido. WebAuthn copia el challenge
 * dentro de `clientDataJSON` en base64url: canonicalizar el valor de la cookie
 * deja la comparación exacta entre lo emitido y lo firmado.
 */
export function canonicalChallenge(challenge: string): string {
  try {
    return isoBase64URL.fromBuffer(isoBase64URL.toBuffer(challenge));
  } catch {
    return challenge;
  }
}

/** Challenge que trae la aserción, tal como va dentro de `clientDataJSON`. */
export function challengeFromEvidence(evidence: PasskeyEvidence): string | null {
  try {
    const challenge = decodeClientDataJSON(evidence.clientDataJSON).challenge;
    return challenge ? challenge : null;
  } catch {
    return null;
  }
}

/**
 * Verifica la aserción de una passkey contra la credencial registrada.
 *
 * `expectedChallenge` es el challenge que el servidor emitió (el de la base, ya
 * consumido por `consumeChallenge`): la librería comprueba que la aserción lo
 * traiga. El contador solo avanza: si la credencial ya tenía contador y el
 * autenticador devuelve uno menor o igual, la aserción se rechaza. Los
 * autenticadores de plataforma (iPhone, Android) devuelven siempre 0: en ese
 * caso la aserción se acepta y el contador se queda en 0.
 */
export async function verifyPasskeyAssertion(input: {
  row: PasskeyRow | null | undefined;
  evidence: PasskeyEvidence;
  staffId: string;
  expectedOrigin: string;
  expectedRpId: string;
  expectedChallenge: string;
}): Promise<PasskeyDecision> {
  const { row, evidence, staffId, expectedOrigin, expectedRpId, expectedChallenge } = input;
  if (!row) return reject(401, "UNAUTHENTICATED", "La credencial de passkey no está registrada.");
  if (row.staffId !== staffId) {
    return reject(401, "UNAUTHENTICATED", "La credencial de passkey pertenece a otra persona.");
  }

  let parsed: ReturnType<typeof parseAuthenticatorData>;
  try {
    parsed = parseAuthenticatorData(isoBase64URL.toBuffer(evidence.authenticatorData));
  } catch {
    return reject(401, "UNAUTHENTICATED", "La evidencia de la passkey no es válida.");
  }
  if (!parsed.flags.up || !parsed.flags.uv) {
    return reject(401, "UNAUTHENTICATED", "La passkey exige presencia y verificación del usuario.");
  }

  // El challenge de la aserción debe ser el que emitió el servidor.
  const clientChallenge = challengeFromEvidence(evidence);
  if (!clientChallenge || clientChallenge !== expectedChallenge) {
    return reject(
      401,
      "UNAUTHENTICATED",
      "El challenge de la aserción no coincide con el emitido.",
    );
  }

  // Contador: si alguno de los dos lados usa contador, debe avanzar.
  const newCounter = parsed.counter;
  const counterMustAdvance = row.counter > 0 || newCounter > 0;
  if (counterMustAdvance && newCounter <= row.counter) {
    return reject(409, "CONFLICT", "El contador de la passkey no avanzó.");
  }

  try {
    const verification = await verifyAuthenticationResponse({
      response: {
        id: row.credentialId,
        rawId: row.credentialId,
        type: "public-key",
        clientExtensionResults: {},
        response: {
          clientDataJSON: evidence.clientDataJSON,
          authenticatorData: evidence.authenticatorData,
          signature: evidence.signature,
          userHandle: evidence.userHandle,
        },
      },
      expectedChallenge,
      expectedOrigin,
      expectedRPID: expectedRpId,
      credential: {
        id: row.credentialId,
        publicKey: isoBase64URL.toBuffer(row.publicKey),
        counter: row.counter,
      },
    });
    if (!verification.verified) {
      return reject(401, "UNAUTHENTICATED", "La firma de la passkey no es válida.");
    }
    if (!counterMustAdvance) {
      // Autenticador sin contador: la marca es válida y el contador sigue en 0.
      return { ok: true, effect: { kind: "none" } };
    }
    return {
      ok: true,
      effect: {
        kind: "advance_counter",
        passkeyId: row.id,
        newCounter: verification.authenticationInfo.newCounter,
      },
    };
  } catch (error) {
    if (error instanceof Error && /counter/i.test(error.message)) {
      return reject(409, "CONFLICT", "El contador de la passkey no avanzó.");
    }
    return reject(401, "UNAUTHENTICATED", "La evidencia de la passkey no es válida.");
  }
}
