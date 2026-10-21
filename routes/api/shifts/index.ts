import { defineHandler } from "void";
import * as v from "valibot";
import { apiBoundary, fail } from "../../../shared/auth/http";
import { requirePermission, requireVenue } from "../../../shared/rbac";
import { MAX_SHIFTS_PER_RESPONSE } from "../../../shared/shifts/contracts";
import { isActiveMemberOfVenue, SHIFT_MEMBER_MESSAGE } from "../../../shared/shifts/membership";
import { isValidShiftRange, SHIFT_RANGE_MESSAGE } from "../../../shared/shifts/range";
import { shiftCreateSchema, shiftsQuerySchema } from "../../../shared/validation/shifts";
import { findMembership, insertShift, listShifts, readShiftBody } from "./_shifts";

// GET /api/shifts — turnos visibles para la sesión.
// El trabajador solo ve los suyos; quien tiene `shift:read:venue` ve los de la sede.
// POST /api/shifts — crea un turno en la sede de la sesión (permiso `shift:manage`).

export const GET = defineHandler(
  apiBoundary(async (c) => {
    const context = await requireVenue(c);
    const canReadVenue = context.permissions.includes("shift:read:venue");
    const canReadSelf = context.permissions.includes("shift:read:self");
    if (!canReadVenue && !canReadSelf) {
      fail(403, "FORBIDDEN", "No tienes permiso para consultar turnos.");
    }

    const parsedQuery = v.safeParse(shiftsQuerySchema, c.req.query());
    if (!parsedQuery.success) {
      fail(400, "INVALID_INPUT", "Revisa los filtros de la consulta.");
    }
    const query = parsedQuery.output;

    // Sin permiso de sede, la consulta solo puede ser la propia.
    if (query.staffId && query.staffId !== context.staffId && !canReadVenue) {
      fail(403, "FORBIDDEN", "No tienes permiso para ver los turnos de otro trabajador.");
    }
    if (query.staffId && query.staffId !== context.staffId) {
      const membership = await findMembership(c, context.venueId, query.staffId);
      if (!isActiveMemberOfVenue(membership, context.venueId)) {
        fail(403, "FORBIDDEN", SHIFT_MEMBER_MESSAGE);
      }
    }

    // Sin permiso de sede, la consulta solo puede ser la propia: el filtro por persona
    // sale de la sesión y nunca del cuerpo.
    const staffFilter = canReadVenue ? query.staffId : context.staffId;
    const rows = await listShifts(c, {
      venueId: context.venueId,
      staffId: staffFilter,
      from: query.from,
      to: query.to,
      limit: MAX_SHIFTS_PER_RESPONSE,
    });
    return c.json(rows);
  }),
);

export const POST = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "shift:manage");
    const body = await readShiftBody(c, shiftCreateSchema);

    if (!isValidShiftRange(body.startsAt, body.endsAt)) {
      fail(400, "INVALID_INPUT", SHIFT_RANGE_MESSAGE);
    }

    const membership = await findMembership(c, context.venueId, body.staffId);
    if (!isActiveMemberOfVenue(membership, context.venueId)) {
      fail(403, "FORBIDDEN", SHIFT_MEMBER_MESSAGE);
    }

    const created = await insertShift(c, {
      venueId: context.venueId,
      staffId: body.staffId,
      startsAt: body.startsAt,
      endsAt: body.endsAt,
      label: body.label ? body.label : null,
      note: body.note ? body.note : null,
      createdByStaffId: context.staffId,
    });
    return c.json(created, 201);
  }),
);
