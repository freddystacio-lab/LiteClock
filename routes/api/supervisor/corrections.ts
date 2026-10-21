import { defineHandler } from "void";
import * as v from "valibot";
import { apiBoundary, fail } from "../../../shared/auth/http";
import { requirePermission } from "../../../shared/rbac";
import { hasPendingChange, previousValuesFor } from "../../../shared/supervisor/panel";
import {
  correctionsQuerySchema,
  correctionCreateSchema,
} from "../../../shared/validation/supervisor";
import {
  findMarkById,
  insertCorrection,
  listVenueCorrections,
  OTHER_VENUE_MESSAGE,
  readSupervisorBody,
  requireCorrectionView,
} from "./_supervisor";

// GET /api/supervisor/corrections?status
//   Correcciones de la sede de la sesión (permiso `correction:review`).
// POST /api/supervisor/corrections
//   Pide una corrección sobre una marca de la sede (permiso `correction:create`):
//   { markId, reason, newValues }. Motivo obligatorio y al menos un cambio.
//   La marca no se altera todavía: queda `pending` hasta que se revise.

export const GET = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "correction:review");
    const parsedQuery = v.safeParse(correctionsQuerySchema, c.req.query());
    if (!parsedQuery.success) {
      fail(400, "INVALID_INPUT", "Revisa el filtro de estado.");
    }
    const query = parsedQuery.output;
    const rows = await listVenueCorrections(c, {
      venueId: context.venueId,
      status: query.status,
    });
    return c.json(rows);
  }),
);

export const POST = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "correction:create");
    const body = await readSupervisorBody(c, correctionCreateSchema);

    if (!hasPendingChange(body.newValues)) {
      fail(400, "INVALID_INPUT", "Indica la nueva hora o el nuevo tipo de marca.");
    }

    // La marca debe existir en la sede de la sesión: la de otro local es 404.
    const mark = await findMarkById(c, context.venueId, body.markId);
    if (!mark) {
      fail(404, "NOT_FOUND", OTHER_VENUE_MESSAGE);
    }

    const created = await insertCorrection(c, {
      venueId: context.venueId,
      markId: body.markId,
      requestedByStaffId: context.staffId,
      reason: body.reason,
      previousValues: previousValuesFor(mark, body.newValues),
      newValues: body.newValues,
    });
    const view = await requireCorrectionView(c, created);
    return c.json(view, 201);
  }),
);
