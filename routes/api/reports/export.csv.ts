import { defineHandler } from "void";
import * as v from "valibot";
import { apiBoundary, fail } from "../../../shared/auth/http";
import { requirePermission } from "../../../shared/rbac";
import { BEHALF_DEVICE_ID } from "../../../shared/supervisor/panel";
import { formatVenueClock, venueDayKey } from "../../../shared/shifts/timezone";
import {
  HOURS_CSV_HEADER,
  MARKS_CSV_HEADER,
  csvDocument,
  reportCsvFilename,
} from "../../../shared/reports/csv";
import { buildPersonDayRows } from "../../../shared/reports/summary";
import { reportExportQuerySchema } from "../../../shared/validation/reports";
import {
  MAX_REPORT_MARKS,
  computePersonBlock,
  findReportStaff,
  listReportMarks,
  listReportStaff,
  loadVenueHoursContext,
  loadVenuePolicy,
} from "./_reports";

// GET /api/reports/export.csv?from&to&staffId&kind — exportación CSV (tarjeta 09).
//
// - Solo `report:read:venue`: un trabajador sin ese permiso no descarga datos de la
//   sede, ni siquiera los suyos.
// - `kind=marks` → una fila por marca; `kind=hours` → una fila por trabajador y día.
// - El filtro por sede lo aplica la consulta a la base: ninguna fila de otro local es
//   alcanzable, el `staffId` solo acota dentro de la sede (404 si no pertenece).
// - El archivo lleva BOM UTF-8, separador `;` y `Content-Disposition: attachment`.

const ASSURANCE_LABELS: Record<string, string> = {
  high: "Alta",
  medium: "Media",
  low: "Baja",
};

export const GET = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "report:read:venue");

    const parsedQuery = v.safeParse(reportExportQuerySchema, c.req.query());
    if (!parsedQuery.success) {
      fail(400, "INVALID_INPUT", "Revisa los filtros de la consulta.");
    }
    const query = parsedQuery.output;
    if (query.to <= query.from) {
      fail(400, "INVALID_INPUT", "El período debe ir de una fecha a otra.");
    }

    // Filtro por persona: primero la sede, después la persona.
    let filteredStaffId: string | null = null;
    if (query.staffId) {
      const member = await findReportStaff(c, context.venueId, query.staffId);
      if (!member) {
        fail(404, "NOT_FOUND", "Ese trabajador no pertenece a este local.");
      }
      filteredStaffId = member.id;
    }

    const venue = await loadVenueHoursContext(c, context.venueId);
    const policy = await loadVenuePolicy(c, context.venueId);

    let csv: string;
    if (query.kind === "marks") {
      const rows = await listReportMarks(c, context.venueId, query.from, query.to, filteredStaffId);
      // Nunca un archivo parcial: si hay un registro más que el cap, el contenido venía
      // truncado y se aborta todo con 409 CONFLICT.
      if (rows.length > MAX_REPORT_MARKS) {
        fail(
          409,
          "CONFLICT",
          `El período trae más de ${MAX_REPORT_MARKS} marcas en la sede. Reduce el rango de fechas o filtra por persona para descargar el archivo completo.`,
        );
      }
      csv = csvDocument(
        MARKS_CSV_HEADER,
        rows.map((row) => [
          venue.name,
          row.staffName,
          row.employeeCode,
          row.kind === "entry" ? "Entrada" : "Salida",
          row.method,
          ASSURANCE_LABELS[row.assurance] ?? row.assurance,
          `${venueDayKey(row.markedAt, venue.timezone)} ${formatVenueClock(row.markedAt, venue.timezone)}`,
          row.offline ? "sí" : "no",
          row.createdByStaffId !== null || row.deviceId === BEHALF_DEVICE_ID ? "sí" : "no",
          row.note ?? "",
        ]),
      );
    } else {
      const roster = await listReportStaff(c, context.venueId);
      const target = filteredStaffId
        ? roster.filter((person) => person.id === filteredStaffId)
        : roster;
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
      const dayRows = buildPersonDayRows(venue.timezone, policy.weeklyOvertimeMinutes, people);
      csv = csvDocument(
        HOURS_CSV_HEADER,
        dayRows.map((row) => [
          venue.name,
          row.fullName,
          row.employeeCode,
          row.day,
          String(row.workedMinutes),
          String(row.regularMinutes),
          String(row.overtimeMinutes),
          String(row.anomalies),
        ]),
      );
    }

    const filename = reportCsvFilename(query.kind, query.from, query.to, venue.timezone);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        Pragma: "no-cache",
      },
    });
  }),
);
