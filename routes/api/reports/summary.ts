import { defineHandler } from "void";
import * as v from "valibot";
import { apiBoundary, fail } from "../../../shared/auth/http";
import { requireVenue } from "../../../shared/rbac";
import type { ReportSummary } from "../../../shared/reports/contracts";
import { buildReportBlock } from "../../../shared/reports/summary";
import { reportSummaryQuerySchema } from "../../../shared/validation/reports";
import {
  computePersonBlock,
  findReportStaff,
  listReportStaff,
  loadVenueHoursContext,
  loadVenuePolicy,
} from "./_reports";

// GET /api/reports/summary?from&to&staffId — resumen del período para la pantalla de
// reportes (tarjeta 09).
//
// - `report:read:venue` ve toda la sede y puede pedir el `staffId` de alguien de la
//   sede — incluido el propio, que acota el resumen a una fila en vez de todo el
//   roster —; si la persona no pertenece a ella, 404.
// - Sin ese permiso, `report:read:self` devuelve solo el resumen del trabajador de la
//   sesión, sin desglose de otras personas: pedir otro `staffId` es 403.
// - `from` y `to` son obligatorios (contrato de la tarjeta 09). La zona, la política y
//   el aislamiento los fija la sede de la sesión, nunca el cliente.

export const GET = defineHandler(
  apiBoundary(async (c) => {
    const context = await requireVenue(c);
    const canReadVenue = context.permissions.includes("report:read:venue");
    const canReadSelf = context.permissions.includes("report:read:self");
    if (!canReadVenue && !canReadSelf) {
      fail(403, "FORBIDDEN", "No tienes permiso para consultar reportes.");
    }

    const parsedQuery = v.safeParse(reportSummaryQuerySchema, c.req.query());
    if (!parsedQuery.success) {
      fail(400, "INVALID_INPUT", "Revisa los filtros de la consulta.");
    }
    const query = parsedQuery.output;
    if (query.to <= query.from) {
      fail(400, "INVALID_INPUT", "El período debe ir de una fecha a otra.");
    }

    // Filtro por persona: primero el permiso y el aislamiento, después el filtro. Pedir
    // la propia persona de la sesión también filtra: el supervisor/admin que se elige
    // a sí mismo acota a una fila del roster, no el roster completo.
    let filteredStaffId: string | null = null;
    if (query.staffId) {
      if (query.staffId === context.staffId) {
        // La sede de la sesión ya garantiza que esta persona es miembro activo propio,
        // así que el filtro del roster cae en una fila sin consulta extra.
        filteredStaffId = context.staffId;
      } else {
        if (!canReadVenue) {
          fail(403, "FORBIDDEN", "No tienes permiso para ver el resumen de otro trabajador.");
        }
        const member = await findReportStaff(c, context.venueId, query.staffId);
        if (!member) {
          fail(404, "NOT_FOUND", "Ese trabajador no pertenece a este local.");
        }
        filteredStaffId = member.id;
      }
    }
    // Sin permiso de sede, el resumen puede ser solo el propio.
    const selfOnly = !canReadVenue;
    const targetStaffId = filteredStaffId ?? (selfOnly ? context.staffId : null);

    const venue = await loadVenueHoursContext(c, context.venueId);
    const policy = await loadVenuePolicy(c, context.venueId);

    const roster = await listReportStaff(c, context.venueId);
    const target = targetStaffId ? roster.filter((person) => person.id === targetStaffId) : roster;

    const people = [];
    for (const person of target) {
      people.push(
        await computePersonBlock(
          c,
          context.venueId,
          person,
          policy,
          venue.timezone,
          query.from,
          query.to,
        ),
      );
    }

    const block = buildReportBlock(venue.timezone, policy.weeklyOvertimeMinutes, people);
    const summary: ReportSummary = {
      from: query.from,
      to: query.to,
      totals: block.totals,
      byStaff: block.byStaff,
      byDay: block.byDay,
    };
    return c.json(summary);
  }),
);
