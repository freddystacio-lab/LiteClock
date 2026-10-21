import { defineHandler } from "void";
import { apiBoundary, fail } from "../../../../../shared/auth/http";
import { requirePermission } from "../../../../../shared/rbac";
import { correctionReviewSchema } from "../../../../../shared/validation/supervisor";
import {
  ALREADY_REVIEWED_MESSAGE,
  approveCorrection,
  findCorrectionById,
  findMarkById,
  insertAuditEntry,
  OTHER_VENUE_MESSAGE,
  parseMarkValues,
  readSupervisorBody,
  rejectCorrection,
  requireCorrectionView,
} from "../../_supervisor";

// POST /api/supervisor/corrections/:id/review
//   Decide una corrección pendiente de la sede (permiso `correction:review`):
//   { decision: "approved" | "rejected" }.
//   Al aprobar aplica `new_values` a la marca una sola vez y escribe auditoría;
//   al rechazar deja la marca intacta. Una corrección de otra sede es 404, y una
//   cuyo `mark_id` refiere una marca de otro local también: no se puede aprobar.

export const POST = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "correction:review");
    const correctionId = c.req.param("id");
    if (!correctionId) {
      fail(404, "NOT_FOUND", OTHER_VENUE_MESSAGE);
    }
    const body = await readSupervisorBody(c, correctionReviewSchema);

    // La corrección debe ser de la sede de la sesión.
    const correction = await findCorrectionById(c, context.venueId, correctionId!);
    if (!correction) {
      fail(404, "NOT_FOUND", OTHER_VENUE_MESSAGE);
    }

    // Solo se decide una vez: la fila ya revisada no vuelve a `pending`.
    if (correction.status !== "pending") {
      fail(409, "CONFLICT", ALREADY_REVIEWED_MESSAGE);
    }

    // La marca de la corrección debe estar en la sede de la sesión: una corrección
    // pedida sobre una marca de otra sede no se puede aprobar (ni revisar).
    const mark = await findMarkById(c, context.venueId, correction.markId);
    if (!mark) {
      fail(404, "NOT_FOUND", OTHER_VENUE_MESSAGE);
    }

    if (body.decision === "rejected") {
      const outcome = await rejectCorrection(c, correction, context.staffId);
      if (!outcome) {
        fail(409, "CONFLICT", ALREADY_REVIEWED_MESSAGE);
      }
      await insertAuditEntry(c, {
        venueId: context.venueId,
        actorStaffId: context.staffId,
        action: "correction.rejected",
        targetType: "correction",
        targetId: correction.id,
        detail: {
          markId: correction.markId,
          reason: correction.reason,
          requestedByStaffId: correction.requestedByStaffId,
        },
      });
      const view = await requireCorrectionView(
        c,
        (await findCorrectionById(c, context.venueId, correction.id))!,
      );
      return c.json(view);
    }

    // Los cambios guardados al pedir la corrección son los que se aplican.
    const newValues = parseMarkValues(correction.newValues);
    if (!newValues) {
      fail(400, "INVALID_INPUT", "La corrección no tiene cambios válidos para aplicar.");
    }

    const outcome = await approveCorrection(c, correction, context.staffId, newValues!);
    if (!outcome) {
      fail(409, "CONFLICT", ALREADY_REVIEWED_MESSAGE);
    }

    // Cada corrección aprobada deja fila en audit_log (contrato de la tarjeta),
    // con los valores previos y los nuevos aplicados.
    await insertAuditEntry(c, {
      venueId: context.venueId,
      actorStaffId: context.staffId,
      action: "correction.approved",
      targetType: "correction",
      targetId: correction.id,
      detail: {
        markId: correction.markId,
        reason: correction.reason,
        requestedByStaffId: correction.requestedByStaffId,
        previousValues: parseMarkValues(correction.previousValues),
        newValues: newValues!,
        reviewedAt: outcome.reviewedAt,
      },
    });

    const view = await requireCorrectionView(
      c,
      (await findCorrectionById(c, context.venueId, correction.id))!,
    );
    return c.json(view);
  }),
);
