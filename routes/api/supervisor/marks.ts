import { defineHandler } from "void";
import * as v from "valibot";
import { apiBoundary, fail } from "../../../shared/auth/http";
import { requirePermission } from "../../../shared/rbac";
import { BEHALF_DEVICE_ID } from "../../../shared/supervisor/panel";
import {
  behalfMarkSchema,
  supervisorMarksQuerySchema,
} from "../../../shared/validation/supervisor";
import {
  insertAuditEntry,
  insertBehalfMark,
  listVenueMarks,
  MEMBER_MESSAGE,
  readSupervisorBody,
  staffIsActiveMember,
} from "./_supervisor";

// GET /api/supervisor/marks?from&to&staffId&assurance&flagged
//   Marcas de la sede de la sesión (permiso `mark:read:venue`), filtros opcionales,
//   máximo 500 filas.
// POST /api/supervisor/marks
//   Marca en behalf (permiso `mark:create:behalf`): { staffId, kind, note }.
//   Motivo obligatorio, método `pin`, garantía `low`, dispositivo `behalf`.

export const GET = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "mark:read:venue");
    const parsedQuery = v.safeParse(supervisorMarksQuerySchema, c.req.query());
    if (!parsedQuery.success) {
      fail(400, "INVALID_INPUT", "Revisa los filtros de la consulta.");
    }
    const query = parsedQuery.output;

    if (query.staffId) {
      const member = await staffIsActiveMember(c, context.venueId, query.staffId);
      if (!member) {
        fail(403, "FORBIDDEN", MEMBER_MESSAGE);
      }
    }

    const rows = await listVenueMarks(c, {
      venueId: context.venueId,
      staffId: query.staffId,
      from: query.from,
      to: query.to,
      assurance: query.assurance,
      flagged: query.flagged === "1" ? true : query.flagged === "0" ? false : undefined,
    });
    return c.json(rows);
  }),
);

export const POST = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "mark:create:behalf");
    const body = await readSupervisorBody(c, behalfMarkSchema);

    const member = await staffIsActiveMember(c, context.venueId, body.staffId);
    if (!member) {
      fail(403, "FORBIDDEN", MEMBER_MESSAGE);
    }

    // La hora oficial la define el servidor, igual que en toda marca.
    const now = Date.now();
    const created = await insertBehalfMark(c, {
      venueId: context.venueId,
      staffId: body.staffId,
      kind: body.kind,
      note: body.note,
      createdByStaffId: context.staffId,
      markedAt: now,
    });

    // Cada marca en behalf deja fila en audit_log (contrato de la tarjeta).
    await insertAuditEntry(c, {
      venueId: context.venueId,
      actorStaffId: context.staffId,
      action: "mark.create_behalf",
      targetType: "mark",
      targetId: created.id,
      detail: {
        staffId: created.staffId,
        kind: created.kind,
        method: created.method,
        assurance: created.assurance,
        deviceId: BEHALF_DEVICE_ID,
        note: created.note,
      },
    });

    return c.json(created, 201);
  }),
);
