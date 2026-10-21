import { defineHandler } from "void";
import * as v from "valibot";
import { apiBoundary, fail } from "../../../shared/auth/http";
import { requireVenue } from "../../../shared/rbac";
import { computeHours } from "../../../shared/hours/calc";
import type { HoursReport } from "../../../shared/hours/contracts";
import { buildDayBreakdown } from "../../../shared/hours/days";
import { resolveHoursPeriod } from "../../../shared/hours/period";
import { hoursQuerySchema } from "../../../shared/validation/hours";
import {
  findVenueStaff,
  listHourMarks,
  listHourShifts,
  loadVenueHoursContext,
  loadVenuePolicy,
} from "./_hours";

// GET /api/hours?from&to&staffId — resumen de horas de una persona.
//
// - Con `report:read:self` solo se puede pedir el resumen propio.
// - Con `report:read:venue` se puede pedir el de otra persona de la misma sede; si no
//   pertenece a la sede, la respuesta es 404.
// - El período, la política y la zona son los de la sede de la sesión.

export const GET = defineHandler(
  apiBoundary(async (c) => {
    const context = await requireVenue(c);
    const canReadVenue = context.permissions.includes("report:read:venue");
    const canReadSelf = context.permissions.includes("report:read:self");
    if (!canReadVenue && !canReadSelf) {
      fail(403, "FORBIDDEN", "No tienes permiso para consultar horas.");
    }

    const parsedQuery = v.safeParse(hoursQuerySchema, c.req.query());
    if (!parsedQuery.success) {
      fail(400, "INVALID_INPUT", "Revisa los filtros de la consulta.");
    }
    const query = parsedQuery.output;

    // Sin permiso de sede, la consulta solo puede ser la propia.
    if (query.staffId && query.staffId !== context.staffId && !canReadVenue) {
      fail(403, "FORBIDDEN", "No tienes permiso para ver las horas de otro trabajador.");
    }

    const venue = await loadVenueHoursContext(c, context.venueId);
    const policy = await loadVenuePolicy(c, context.venueId);
    const period = resolveHoursPeriod(query, venue.timezone, Date.now());
    if (period.to <= period.from) {
      fail(400, "INVALID_INPUT", "El período debe ir de una fecha a otra.");
    }

    const staffId = query.staffId ?? context.staffId;
    let staffName = "";
    if (staffId === context.staffId) {
      const own = await findVenueStaff(c, context.venueId, staffId);
      staffName = own?.fullName ?? "";
    } else {
      const member = await findVenueStaff(c, context.venueId, staffId);
      // Fuera de la sede no hay nada que consultar.
      if (!member) {
        fail(404, "NOT_FOUND", "Ese trabajador no pertenece a este local.");
      }
      staffName = member.fullName;
    }

    const marks = await listHourMarks(c, context.venueId, staffId, period.from, period.to);
    const shifts = await listHourShifts(c, context.venueId, staffId, period.from, period.to);
    const summary = computeHours({
      marks,
      shifts,
      policy,
      timezone: venue.timezone,
      from: period.from,
      to: period.to,
    });

    const report: HoursReport = {
      staffId,
      staffName,
      venueId: context.venueId,
      venueName: venue.name,
      timezone: venue.timezone,
      from: period.from,
      to: period.to,
      workedMinutes: summary.workedMinutes,
      regularMinutes: summary.regularMinutes,
      overtimeMinutes: summary.overtimeMinutes,
      breakMinutes: summary.breakMinutes,
      sessions: summary.sessions,
      anomalies: summary.anomalies,
      days: buildDayBreakdown(summary.sessions, venue.timezone),
    };
    return c.json(report);
  }),
);
