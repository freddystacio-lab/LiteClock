// Verificación de la evidencia de una marca según su método.
// Lógica pura: recibe las filas ya cargadas y decide; el servidor guarda los
// cambios que la decisión implica.

import * as v from "valibot";
import type { ErrorCode } from "../auth/contracts";
import { passkeyEvidenceSchema, pinEvidenceSchema, qrEvidenceSchema } from "../validation/marks";
import {
  assuranceFor,
  QR_METHOD_DISABLED,
  QR_METHOD_DISABLED_MESSAGE,
  type Assurance,
  type MarkEvidence,
  type MarkMethod,
  type PasskeyEvidence,
  type PinEvidence,
  type QrEvidence,
} from "./contracts";
import { evaluateQrToken, type QrTokenRow } from "./qr";
import { verifyPasskeyAssertion, type PasskeyRow } from "./passkey";
import { verifyPin, type PinCredentialRow } from "./pin";

export type EvidenceEffect =
  | { kind: "none" }
  | { kind: "consume_qr"; tokenId: string }
  | { kind: "advance_counter"; passkeyId: string; newCounter: number }
  | { kind: "reset_pin" }
  | { kind: "register_pin_failure"; failedAttempts: number; lockedUntil: number | null };

export type EvidenceOutcome =
  | { ok: true; assurance: Assurance; effect: EvidenceEffect }
  | {
      ok: false;
      status: 400 | 401 | 403 | 409 | 429;
      code: ErrorCode;
      message: string;
      effect: EvidenceEffect;
    };

export type EvidenceInput = {
  method: MarkMethod;
  evidence: MarkEvidence;
  staffId: string;
  venueId: string;
  now: number;
  expectedOrigin: string;
  expectedRpId: string;
  /** Challenge emitido por el servidor para las aserciones WebAuthn. */
  expectedChallenge: string;
  passkey: PasskeyRow | null;
  qrToken: QrTokenRow | null;
  pinCredential: PinCredentialRow | null;
};

/** Valida la forma de la evidencia según el método. `null` si no corresponde. */
export function parseEvidence(method: MarkMethod, raw: unknown): MarkEvidence | null {
  const schema =
    method === "passkey"
      ? passkeyEvidenceSchema
      : method === "qr_biometric"
        ? qrEvidenceSchema
        : pinEvidenceSchema;
  const parsed = v.safeParse(schema, raw);
  return parsed.success ? (parsed.output as MarkEvidence) : null;
}

/**
 * Decide si la evidencia abre la marca y qué cambio debe persistir el
 * servidor (consumir el token QR, avanzar el contador de la passkey o
 * registrar el fallo del PIN).
 */
export async function verifyEvidence(input: EvidenceInput): Promise<EvidenceOutcome> {
  const { method, evidence, staffId, venueId, now } = input;
  const assurance = assuranceFor(method);

  if (method === "passkey") {
    const decision = await verifyPasskeyAssertion({
      row: input.passkey,
      evidence: evidence as PasskeyEvidence,
      staffId,
      expectedOrigin: input.expectedOrigin,
      expectedRpId: input.expectedRpId,
      expectedChallenge: input.expectedChallenge,
    });
    if (!decision.ok) {
      return { ...decision, effect: decision.effect };
    }
    return { ok: true, assurance, effect: decision.effect };
  }

  if (method === "qr_biometric") {
    // Tarjeta 13: `userVerified` viene del cliente y no constituye prueba, así
    // que el método completo se rechaza sin evaluar el token (tampoco se revela
    // su estado) hasta que exista verificación del lado del servidor.
    if (QR_METHOD_DISABLED) {
      return {
        ok: false,
        status: 409,
        code: "CONFLICT",
        message: QR_METHOD_DISABLED_MESSAGE,
        effect: { kind: "none" },
      };
    }
    const qr = evidence as QrEvidence;
    if (!qr.userVerified) {
      return {
        ok: false,
        status: 409,
        code: "CONFLICT",
        message: "El token QR exige verificación biométrica del usuario.",
        effect: { kind: "none" },
      };
    }
    const decision = evaluateQrToken(input.qrToken, venueId, now);
    if (!decision.ok) {
      return { ...decision, effect: { kind: "none" } };
    }
    return {
      ok: true,
      assurance,
      effect: { kind: "consume_qr", tokenId: input.qrToken!.id },
    };
  }

  const pin = evidence as PinEvidence;
  const decision = await verifyPin(pin.pin, input.pinCredential, now);
  if (!decision.ok) {
    return { ...decision, effect: decision.effect };
  }
  return { ok: true, assurance, effect: decision.effect };
}

/**
 * Evidencia que puede persistir en `marks.evidence`. La verificación ya ocurrió
 * en memoria, así que el PIN —el único dato de su evidencia— nunca se guarda,
 * ni en las marcas online ni en las sincronizadas (tarjeta 13). La aserción de
 * una passkey no guarda secretos y se conserva; el método QR, deshabilitado,
 * no persiste nada.
 */
export function evidenceForStorage(
  method: MarkMethod,
  evidence: MarkEvidence,
): MarkEvidence | null {
  return method === "passkey" ? evidence : null;
}
