import { defineHandler } from "void";
import { and, asc, eq, gte, lte } from "void/db";
import * as v from "valibot";
import { marks, venueMembers } from "../../../db/schema";
import { apiBoundary, fail, readBody } from "../../../shared/auth/http";
import { clearAssertionCookie } from "../../../shared/auth/assertion-cookie";
import { authDatabase } from "../../../shared/auth/database";
import { requirePermission, requireVenue } from "../../../shared/rbac";
import type { PasskeyEvidence } from "../../../shared/marks/contracts";
import { clockSkewSeconds, exceedsSkewLimit, skewNote } from "../../../shared/marks/clock";
import { parseEvidence, verifyEvidence } from "../../../shared/marks/evidence";
import {
  isIdempotentReplay,
  isSameOwner,
  MARK_CREATED_STATUS,
  MARK_IDEMPOTENT_STATUS,
  markResponse,
} from "../../../shared/marks/idempotency";
import { markCreateSchema, marksQuerySchema } from "../../../shared/validation/marks";
import {
  applyEvidenceEffect,
  challengeErrorMessage,
  consumeAssertionChallenge,
  findMarkByClientEventId,
  insertMark,
  loadEvidenceRows,
  toMarkView,
} from "./_marks";

/** Máximo de marcas por respuesta. */
const MAX_MARKS_PER_RESPONSE = 500;

export const POST = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "mark:create");
    const body = await readBody(c, markCreateSchema);
    const now = Date.now();

    // Idempotencia: el mismo `clientEventId` devuelve la marca ya creada.
    if (body.clientEventId) {
      const existing = await findMarkByClientEventId(c, body.clientEventId);
      if (isIdempotentReplay(existing)) {
        if (!isSameOwner(existing!, context.staffId, context.venueId)) {
          fail(409, "CONFLICT", "El identificador de evento ya existe.");
        }
        return c.json(markResponse(existing!), MARK_IDEMPOTENT_STATUS);
      }
    }

    const evidence = parseEvidence(body.method, body.evidence);
    if (!evidence) {
      fail(400, "INVALID_INPUT", "La evidencia no tiene el formato esperado para el método.");
    }

    const requestUrl = new URL(c.req.url);
    // El challenge de la aserción es de un solo uso: se consume antes de validar
    // la firma. Si no existe, venció, ya se usó o es de otra persona, no hay marca.
    let expectedChallenge = "";
    if (body.method === "passkey") {
      const consumed = await consumeAssertionChallenge(
        c,
        context.staffId,
        evidence as PasskeyEvidence,
      );
      if (!consumed.ok) {
        fail(401, "UNAUTHENTICATED", challengeErrorMessage(consumed.outcome));
      }
      expectedChallenge = consumed.challenge;
    }
    const rows = await loadEvidenceRows(c, body.method, evidence, context.staffId);
    const outcome = await verifyEvidence({
      method: body.method,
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
      fail(outcome.status, outcome.code, outcome.message);
    }
    const applied = await applyEvidenceEffect(c, outcome.effect, context.staffId, now);
    if (!applied.ok) {
      fail(409, "CONFLICT", "La evidencia ya fue usada por otra marca.");
    }

    // La hora oficial la define el servidor; la del cliente solo informa.
    const clientMarkedAt = body.clientMarkedAt ?? null;
    const skew = clockSkewSeconds(now, clientMarkedAt);
    const created = await insertMark(c, {
      venueId: context.venueId,
      staffId: context.staffId,
      kind: body.kind,
      method: body.method,
      assurance: outcome.assurance,
      markedAt: now,
      clientMarkedAt,
      clockSkewSeconds: skew,
      offline: false,
      clientEventId: body.clientEventId ?? null,
      deviceId: body.deviceId,
      evidence,
      note: exceedsSkewLimit(skew) ? skewNote(skew!) : null,
    });
    if (body.method === "passkey") {
      // El challenge emitido es de un solo uso: se invalida al crear la marca.
      clearAssertionCookie(c);
    }
    return c.json(markResponse(created), MARK_CREATED_STATUS);
  }),
);

export const GET = defineHandler(
  apiBoundary(async (c) => {
    const context = await requireVenue(c);
    const parsedQuery = v.safeParse(marksQuerySchema, c.req.query());
    if (!parsedQuery.success) {
      fail(400, "INVALID_INPUT", "Revisa los filtros de la consulta.");
    }
    const query = parsedQuery.output;
    const canReadVenue = context.permissions.includes("mark:read:venue");
    const canReadSelf = context.permissions.includes("mark:read:self");
    if (!canReadVenue && !canReadSelf) {
      fail(403, "FORBIDDEN", "No tienes permiso para consultar marcas.");
    }

    // Sin permiso de sede, la consulta solo puede ser la propia.
    if (query.staffId && query.staffId !== context.staffId && !canReadVenue) {
      fail(403, "FORBIDDEN", "No tienes permiso para ver las marcas de otro trabajador.");
    }

    const db = authDatabase(c);
    if (query.staffId && query.staffId !== context.staffId) {
      const [member] = await db
        .select({ id: venueMembers.id })
        .from(venueMembers)
        .where(
          and(eq(venueMembers.venueId, context.venueId), eq(venueMembers.staffId, query.staffId)),
        )
        .limit(1);
      if (!member) {
        fail(403, "FORBIDDEN", "El trabajador no pertenece a esta sede.");
      }
    }

    const conditions = [eq(marks.venueId, context.venueId)];
    if (!canReadVenue) {
      conditions.push(eq(marks.staffId, context.staffId));
    } else if (query.staffId) {
      conditions.push(eq(marks.staffId, query.staffId));
    }
    if (query.from !== undefined) conditions.push(gte(marks.markedAt, new Date(query.from)));
    if (query.to !== undefined) conditions.push(lte(marks.markedAt, new Date(query.to)));

    const rows = await db
      .select()
      .from(marks)
      .where(and(...conditions))
      .orderBy(asc(marks.markedAt))
      .limit(MAX_MARKS_PER_RESPONSE);
    return c.json(rows.map(toMarkView));
  }),
);
