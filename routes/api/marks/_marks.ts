// Glosario de persistencia de las marcas. Vive junto a las rutas porque toca la
// base: las decisiones puras están en `shared/marks/`.

import type { CloudContext } from "void";
import { and, eq, isNull, lt } from "void/db";
import { marks, passkeys, pinCredentials, qrTokens } from "../../../db/schema";
import { authDatabase } from "../../../shared/auth/database";
import { consumeChallenge, type ChallengeOutcome } from "../../../shared/auth/assertion-store";
import type {
  Assurance,
  MarkEvidence,
  MarkKind,
  MarkMethod,
  MarkView,
  PasskeyEvidence,
  PinEvidence,
  QrEvidence,
} from "../../../shared/marks/contracts";
import { hashQrToken } from "../../../shared/marks/qr";
import { challengeFromEvidence, type PasskeyRow } from "../../../shared/marks/passkey";
import type { PinCredentialRow } from "../../../shared/marks/pin";
import { evidenceForStorage, type EvidenceEffect } from "../../../shared/marks/evidence";

export type EvidenceRows = {
  passkey: PasskeyRow | null;
  qrToken: { id: string; venueId: string; expiresAt: number; usedAt: number | null } | null;
  pinCredential: PinCredentialRow | null;
};

/**
 * Consume el challenge de la aserción: es de un solo uso, expira en 5 minutos y
 * solo lo puede gastar su propio titular. `null` si el challenge no sirve.
 */
export async function consumeAssertionChallenge(
  c: CloudContext,
  staffId: string,
  evidence: PasskeyEvidence,
): Promise<{ ok: true; challenge: string } | { ok: false; outcome: ChallengeOutcome }> {
  const challenge = challengeFromEvidence(evidence);
  if (!challenge) return { ok: false, outcome: "unknown" };
  const outcome = await consumeChallenge(c, staffId, challenge);
  return outcome === "ok" ? { ok: true, challenge } : { ok: false, outcome };
}

/** Mensaje del 401 según el motivo por el que el challenge no se pudo gastar. */
export function challengeErrorMessage(outcome: ChallengeOutcome): string {
  if (outcome === "used") return "El challenge de la aserción ya se usó.";
  if (outcome === "expired") return "El challenge de la aserción expiró.";
  return "El challenge de la aserción no es válido.";
}

/** Carga las filas que el método de la marca necesita para verificarse. */
export async function loadEvidenceRows(
  c: CloudContext,
  method: MarkMethod,
  evidence: PasskeyEvidence | QrEvidence | PinEvidence,
  staffId: string,
): Promise<EvidenceRows> {
  const db = authDatabase(c);
  if (method === "passkey") {
    const [row] = await db
      .select({
        id: passkeys.id,
        staffId: passkeys.staffId,
        credentialId: passkeys.credentialId,
        publicKey: passkeys.publicKey,
        counter: passkeys.counter,
      })
      .from(passkeys)
      .where(eq(passkeys.credentialId, (evidence as PasskeyEvidence).credentialId))
      .limit(1);
    return { passkey: row ?? null, qrToken: null, pinCredential: null };
  }
  if (method === "qr_biometric") {
    const tokenHash = await hashQrToken((evidence as QrEvidence).qrToken);
    const [row] = await db
      .select({
        id: qrTokens.id,
        venueId: qrTokens.venueId,
        expiresAt: qrTokens.expiresAt,
        usedAt: qrTokens.usedAt,
      })
      .from(qrTokens)
      .where(eq(qrTokens.tokenHash, tokenHash))
      .limit(1);
    return {
      passkey: null,
      qrToken: row
        ? {
            id: row.id,
            venueId: row.venueId,
            expiresAt: row.expiresAt.getTime(),
            usedAt: row.usedAt ? row.usedAt.getTime() : null,
          }
        : null,
      pinCredential: null,
    };
  }
  const [row] = await db
    .select({
      pinHash: pinCredentials.pinHash,
      failedAttempts: pinCredentials.failedAttempts,
      lockedUntil: pinCredentials.lockedUntil,
    })
    .from(pinCredentials)
    .where(eq(pinCredentials.staffId, staffId))
    .limit(1);
  return {
    passkey: null,
    qrToken: null,
    pinCredential: row
      ? {
          pinHash: row.pinHash,
          failedAttempts: row.failedAttempts,
          lockedUntil: row.lockedUntil ? row.lockedUntil.getTime() : null,
        }
      : null,
  };
}

/**
 * Persiste el cambio que implica la evidencia. Devuelve `ok: false` cuando la
 * credencial ya se usó en paralelo (carrera): el llamador rechaza la marca.
 */
export async function applyEvidenceEffect(
  c: CloudContext,
  effect: EvidenceEffect,
  staffId: string,
  now: number,
): Promise<{ ok: boolean }> {
  if (effect.kind === "none") return { ok: true };
  const db = authDatabase(c);
  if (effect.kind === "consume_qr") {
    const updated = await db
      .update(qrTokens)
      .set({ usedAt: new Date(now), usedByStaffId: staffId })
      .where(and(eq(qrTokens.id, effect.tokenId), isNull(qrTokens.usedAt)))
      .returning({ id: qrTokens.id });
    return { ok: updated.length > 0 };
  }
  if (effect.kind === "advance_counter") {
    const updated = await db
      .update(passkeys)
      .set({ counter: effect.newCounter, lastUsedAt: new Date(now) })
      .where(and(eq(passkeys.id, effect.passkeyId), lt(passkeys.counter, effect.newCounter)))
      .returning({ id: passkeys.id });
    return { ok: updated.length > 0 };
  }
  if (effect.kind === "reset_pin") {
    await db
      .update(pinCredentials)
      .set({ failedAttempts: 0, lockedUntil: null, updatedAt: new Date(now) })
      .where(eq(pinCredentials.staffId, staffId));
    return { ok: true };
  }
  await db
    .update(pinCredentials)
    .set({
      failedAttempts: effect.failedAttempts,
      lockedUntil: effect.lockedUntil === null ? null : new Date(effect.lockedUntil),
      updatedAt: new Date(now),
    })
    .where(eq(pinCredentials.staffId, staffId));
  return { ok: true };
}

export type MarkInsert = {
  venueId: string;
  staffId: string;
  kind: MarkKind;
  method: MarkMethod;
  assurance: Assurance;
  markedAt: number;
  clientMarkedAt: number | null;
  clockSkewSeconds: number | null;
  offline: boolean;
  clientEventId: string | null;
  deviceId: string;
  evidence: unknown;
  note: string | null;
};

/** Inserta la marca. `marked_at` es siempre la hora del servidor. */
export async function insertMark(c: CloudContext, values: MarkInsert): Promise<MarkView> {
  const db = authDatabase(c);
  // Tarjeta 13: la evidencia sensible no se persiste. El PIN nunca llega a la
  // base ni en las marcas online ni en las sincronizadas: ambas pasan por aquí.
  const storedEvidence = evidenceForStorage(values.method, values.evidence as MarkEvidence);
  const [row] = await db
    .insert(marks)
    .values({
      id: crypto.randomUUID(),
      venueId: values.venueId,
      staffId: values.staffId,
      kind: values.kind,
      method: values.method,
      assurance: values.assurance,
      markedAt: new Date(values.markedAt),
      clientMarkedAt: values.clientMarkedAt === null ? null : new Date(values.clientMarkedAt),
      clockSkewSeconds: values.clockSkewSeconds,
      offline: values.offline,
      clientEventId: values.clientEventId,
      deviceId: values.deviceId,
      evidence: storedEvidence === null ? null : JSON.stringify(storedEvidence),
      note: values.note,
    })
    .returning();
  return toMarkView(row);
}

/** Marca existente por `clientEventId`, para la idempotencia. */
export async function findMarkByClientEventId(
  c: CloudContext,
  clientEventId: string,
): Promise<MarkView | null> {
  const db = authDatabase(c);
  const [row] = await db
    .select()
    .from(marks)
    .where(eq(marks.clientEventId, clientEventId))
    .limit(1);
  return row ? toMarkView(row) : null;
}

export function toMarkView(row: {
  id: string;
  venueId: string;
  staffId: string;
  kind: MarkKind;
  method: MarkMethod;
  assurance: Assurance;
  markedAt: Date;
  clientMarkedAt: Date | null;
  clockSkewSeconds: number | null;
  offline: boolean;
  clientEventId: string | null;
  deviceId: string | null;
  note: string | null;
}): MarkView {
  return {
    id: row.id,
    venueId: row.venueId,
    staffId: row.staffId,
    kind: row.kind,
    method: row.method,
    assurance: row.assurance,
    markedAt: row.markedAt.getTime(),
    clientMarkedAt: row.clientMarkedAt ? row.clientMarkedAt.getTime() : null,
    clockSkewSeconds: row.clockSkewSeconds,
    offline: row.offline,
    clientEventId: row.clientEventId,
    deviceId: row.deviceId,
    note: row.note,
  };
}
