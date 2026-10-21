import { defineHandler } from "void";
import { apiBoundary, readBody } from "../../../shared/auth/http";
import { requirePermission } from "../../../shared/rbac";
import { clockSkewSeconds, exceedsSkewLimit, skewNote } from "../../../shared/marks/clock";
import { parseEvidence, verifyEvidence } from "../../../shared/marks/evidence";
import { isIdempotentReplay, isSameOwner } from "../../../shared/marks/idempotency";
import { isOutsideOfflineWindow } from "../../../shared/marks/offline";
import type { SyncRejectReason } from "../../../shared/marks/contracts";
import { markSyncSchema } from "../../../shared/validation/marks";
import {
  applyEvidenceEffect,
  expectedAssertionChallenge,
  findMarkByClientEventId,
  insertMark,
  loadEvidenceRows,
} from "./_marks";

type AcceptedMark = {
  clientEventId: string;
  id: string;
  markedAt: number;
  clockSkewSeconds: number | null;
};

type RejectedMark = {
  clientEventId: string;
  reason: SyncRejectReason;
};

/**
 * Sincroniza marcas creadas sin conexión. Cada marca se resuelve por separado:
 * una inválida no invalida el resto del lote.
 */
export const POST = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "mark:create");
    const body = await readBody(c, markSyncSchema);
    const now = Date.now();
    const requestUrl = new URL(c.req.url);

    const accepted: AcceptedMark[] = [];
    const rejected: RejectedMark[] = [];

    for (const item of body.marks) {
      // Fuera de la ventana de 72 h: no se inserta.
      if (isOutsideOfflineWindow(now, item.clientMarkedAt)) {
        rejected.push({ clientEventId: item.clientEventId, reason: "FUERA_DE_VENTANA" });
        continue;
      }

      // Idempotencia: la marca ya sincronizada se acepta sin duplicar.
      const existing = await findMarkByClientEventId(c, item.clientEventId);
      if (isIdempotentReplay(existing)) {
        if (isSameOwner(existing!, context.staffId, context.venueId)) {
          accepted.push({
            clientEventId: item.clientEventId,
            id: existing!.id,
            markedAt: existing!.markedAt,
            clockSkewSeconds: existing!.clockSkewSeconds,
          });
        } else {
          rejected.push({ clientEventId: item.clientEventId, reason: "EVIDENCIA_INVALIDA" });
        }
        continue;
      }

      const evidence = parseEvidence(item.method, item.evidence);
      if (!evidence) {
        rejected.push({ clientEventId: item.clientEventId, reason: "EVIDENCIA_INVALIDA" });
        continue;
      }

      const rows = await loadEvidenceRows(c, item.method, evidence, context.staffId);
      // Una aserción WebAuthn sin el challenge emitido por el servidor no se
      // puede validar: la marca se rechaza sin tocar el resto del lote.
      let expectedChallenge = "";
      if (item.method === "passkey") {
        const issued = await expectedAssertionChallenge(c);
        if (!issued) {
          rejected.push({ clientEventId: item.clientEventId, reason: "EVIDENCIA_INVALIDA" });
          continue;
        }
        expectedChallenge = issued;
      }
      const outcome = await verifyEvidence({
        method: item.method,
        evidence,
        staffId: context.staffId,
        venueId: context.venueId,
        now,
        expectedOrigin: requestUrl.origin,
        expectedRpId: requestUrl.hostname,
        expectedChallenge,
        passkey: rows.passkey,
        qrToken: rows.qrToken,
        pinCredential: rows.pinCredential,
      });

      if (!outcome.ok) {
        await applyEvidenceEffect(c, outcome.effect, context.staffId, now);
        rejected.push({ clientEventId: item.clientEventId, reason: "EVIDENCIA_INVALIDA" });
        continue;
      }
      const applied = await applyEvidenceEffect(c, outcome.effect, context.staffId, now);
      if (!applied.ok) {
        rejected.push({ clientEventId: item.clientEventId, reason: "EVIDENCIA_INVALIDA" });
        continue;
      }

      // La hora oficial sigue siendo la del servidor; la del cliente se conserva.
      const skew = clockSkewSeconds(now, item.clientMarkedAt);
      const created = await insertMark(c, {
        venueId: context.venueId,
        staffId: context.staffId,
        kind: item.kind,
        method: item.method,
        assurance: outcome.assurance,
        markedAt: now,
        clientMarkedAt: item.clientMarkedAt,
        clockSkewSeconds: skew,
        offline: true,
        clientEventId: item.clientEventId,
        deviceId: item.deviceId,
        evidence,
        note: exceedsSkewLimit(skew) ? skewNote(skew!) : null,
      });
      accepted.push({
        clientEventId: item.clientEventId,
        id: created.id,
        markedAt: created.markedAt,
        clockSkewSeconds: created.clockSkewSeconds,
      });
    }

    return c.json({ accepted, rejected });
  }),
);
