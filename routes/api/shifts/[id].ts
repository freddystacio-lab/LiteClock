import { defineHandler } from "void";
import { apiBoundary, fail } from "../../../shared/auth/http";
import { requirePermission } from "../../../shared/rbac";
import { isActiveMemberOfVenue, SHIFT_MEMBER_MESSAGE } from "../../../shared/shifts/membership";
import { isValidShiftRange, SHIFT_RANGE_MESSAGE } from "../../../shared/shifts/range";
import { shiftPatchSchema } from "../../../shared/validation/shifts";
import { deleteShift, findMembership, findShiftById, readShiftBody, updateShift } from "./_shifts";

// PATCH /api/shifts/:id — edita un turno de la sede de la sesión.
// DELETE /api/shifts/:id — borra un turno de la sede de la sesión.
// Un turno de otra sede responde 404: no se revela que exista.

export const PATCH = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "shift:manage");
    const id = c.req.param("id");
    if (!id) fail(404, "NOT_FOUND", "El turno no existe en este local.");
    const existing = await findShiftById(c, context.venueId, id);
    if (!existing) fail(404, "NOT_FOUND", "El turno no existe en este local.");

    const body = await readShiftBody(c, shiftPatchSchema);

    // El rango resultante debe ser válido, mezclando lo que viene con lo que ya estaba.
    const startsAt = body.startsAt ?? existing.startsAt.getTime();
    const endsAt = body.endsAt ?? existing.endsAt.getTime();
    if (!isValidShiftRange(startsAt, endsAt)) {
      fail(400, "INVALID_INPUT", SHIFT_RANGE_MESSAGE);
    }

    if (body.staffId && body.staffId !== existing.staffId) {
      const membership = await findMembership(c, context.venueId, body.staffId);
      if (!isActiveMemberOfVenue(membership, context.venueId)) {
        fail(403, "FORBIDDEN", SHIFT_MEMBER_MESSAGE);
      }
    }

    const updated = await updateShift(c, context.venueId, id, {
      staffId: body.staffId,
      startsAt: body.startsAt,
      endsAt: body.endsAt,
      // Sin campo no se toca; con texto vacío se limpia.
      label: body.label === undefined ? undefined : body.label.length > 0 ? body.label : null,
      note: body.note === undefined ? undefined : body.note.length > 0 ? body.note : null,
    });
    if (!updated) fail(404, "NOT_FOUND", "El turno no existe en este local.");
    return c.json(updated);
  }),
);

export const DELETE = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "shift:manage");
    const id = c.req.param("id");
    if (!id) fail(404, "NOT_FOUND", "El turno no existe en este local.");
    const existing = await findShiftById(c, context.venueId, id);
    if (!existing) fail(404, "NOT_FOUND", "El turno no existe en este local.");

    // Se borra solo el turno: las marcas del trabajador no se tocan.
    const deleted = await deleteShift(c, context.venueId, id);
    if (!deleted) fail(404, "NOT_FOUND", "El turno no existe en este local.");
    return c.json({ id, deleted: true });
  }),
);
