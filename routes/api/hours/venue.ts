import { defineHandler } from "void";
import * as v from "valibot";
import { apiBoundary, fail } from "../../../shared/auth/http";
import { requirePermission } from "../../../shared/rbac";
import { computeHours } from "../../../shared/hours/calc";
import type { VenueHoursReport, VenueHoursStaffEntry } from "../../../shared/hours/contracts";
import { resolveHoursPeriod } from "../../../shared/hours/period";
import { venueHoursQuerySchema } from "../../../shared/validation/hours";
import {
  listHourMarks,
  listHourShifts,
  listVenueStaff,
  loadVenueHoursContext,
  loadVenuePolicy,
} from "./_hours";

// GET /api/hours/venue?from&to — resumen de horas de toda la sede.
//
// Cada persona se calcula por separado: el corte de extras es semanal y por persona.
// Quien no tiene `report:read:venue` no puede ver el resumen de la sede.

export const GET = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "report:read:venue");

    const parsedQuery = v.safeParse(venueHoursQuerySchema, c.req.query());
    if (!parsedQuery.success) {
      fail(400, "INVALID_INPUT", "Revisa los filtros de la consulta.");
    }
    const query = parsedQuery.output;

    const venue = await loadVenueHoursContext(c, context.venueId);
    const policy = await loadVenuePolicy(c, context.venueId);
    const period = resolveHoursPeriod(query, venue.timezone, Date.now());
    if (period.to <= period.from) {
      fail(400, "INVALID_INPUT", "El período debe ir de una fecha a otra.");
    }

    const roster = await listVenueStaff(c, context.venueId);
    const staff: VenueHoursStaffEntry[] = [];
    const anomalies: VenueHoursReport["anomalies"] = [];
    let workedMinutes = 0;
    let overtimeMinutes = 0;
    let breakMinutes = 0;

    for (const person of roster) {
      const marks = await listHourMarks(c, context.venueId, person.id, period.from, period.to);
      const shifts = await listHourShifts(c, context.venueId, person.id, period.from, period.to);
      const summary = computeHours({
        marks,
        shifts,
        policy,
        timezone: venue.timezone,
        from: period.from,
        to: period.to,
      });

      workedMinutes += summary.workedMinutes;
      overtimeMinutes += summary.overtimeMinutes;
      breakMinutes += summary.breakMinutes;
      anomalies.push(...summary.anomalies);
      staff.push({
        staffId: person.id,
        staffName: person.fullName,
        workedMinutes: summary.workedMinutes,
        regularMinutes: summary.regularMinutes,
        overtimeMinutes: summary.overtimeMinutes,
        breakMinutes: summary.breakMinutes,
        anomalyCount: summary.anomalies.length,
      });
    }

    const report: VenueHoursReport = {
      venueId: context.venueId,
      venueName: venue.name,
      timezone: venue.timezone,
      from: period.from,
      to: period.to,
      workedMinutes,
      regularMinutes: workedMinutes - overtimeMinutes,
      overtimeMinutes,
      breakMinutes,
      anomalies,
      staff,
    };
    return c.json(report);
  }),
);
