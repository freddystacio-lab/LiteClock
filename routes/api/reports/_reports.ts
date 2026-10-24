// Glosario de persistencia de los reportes (tarjeta 09). Vive junto a las rutas porque
// toca la base: la agregación pura está en `shared/reports/` y el cálculo de cifras en
// el motor de la tarjeta 07 (`shared/hours/calc.ts`, importado tal cual).

import type { CloudContext } from "void";
import { and, asc, eq, gte, lte } from "void/db";
import { marks, shifts, venueMembers, staff } from "../../../db/schema";
import { authDatabase } from "../../../shared/auth/database";
import { fail } from "../../../shared/auth/http";
import type { Assurance, MarkKind, MarkMethod } from "../../../shared/marks/contracts";
import { computeHours } from "../../../shared/hours/calc";
import type { HoursPolicy, MarkLike, ShiftLike } from "../../../shared/hours/calc";
import type { ReportPersonBlock } from "../../../shared/reports/summary";
import { MAX_HOUR_MARKS, MAX_HOUR_SHIFTS } from "../hours/_hours";

export { loadVenueHoursContext, loadVenuePolicy } from "../hours/_hours";
export type { HoursVenueContext } from "../hours/_hours";

/** Máximo de marcas exportadas por período: corte de defensa exportando la sede entera. */
export const MAX_REPORT_MARKS = MAX_HOUR_MARKS * 10;

/** Persona del listado de reportes: lo que necesita el resumen y el CSV. */
export type ReportStaffEntry = {
  id: string;
  fullName: string;
  employeeCode: string;
};

/** Marca plana para el CSV: sin evidencia. `deviceId` sirve al criterio de en_behalf. */
export type ReportMarkRow = {
  id: string;
  staffId: string;
  staffName: string;
  employeeCode: string;
  kind: MarkKind;
  method: MarkMethod;
  assurance: Assurance;
  markedAt: number;
  offline: boolean;
  deviceId: string | null;
  /** Presente cuando un supervisor registró la marca en behalf. */
  createdByStaffId: string | null;
  note: string | null;
};

/**
 * Personal con membresía activa de la sede: `/api/hours` no devuelve el código de
 * empleado, así que reportes tiene su propio listado con este dato.
 */
export async function listReportStaff(
  c: CloudContext,
  venueId: string,
): Promise<ReportStaffEntry[]> {
  const db = authDatabase(c);
  const rows = await db
    .select({ id: staff.id, fullName: staff.fullName, employeeCode: staff.employeeCode })
    .from(venueMembers)
    .innerJoin(staff, eq(venueMembers.staffId, staff.id))
    .where(
      and(eq(venueMembers.venueId, venueId), eq(venueMembers.active, true), eq(staff.active, true)),
    )
    .orderBy(asc(staff.fullName), asc(staff.id));
  return rows;
}

/** Persona de la sede con membresía activa; fuera de la sede no hay nada que consultar. */
export async function findReportStaff(
  c: CloudContext,
  venueId: string,
  staffId: string,
): Promise<ReportStaffEntry | null> {
  const db = authDatabase(c);
  const [row] = await db
    .select({ id: staff.id, fullName: staff.fullName, employeeCode: staff.employeeCode })
    .from(venueMembers)
    .innerJoin(staff, eq(venueMembers.staffId, staff.id))
    .where(
      and(
        eq(venueMembers.venueId, venueId),
        eq(venueMembers.staffId, staffId),
        eq(venueMembers.active, true),
        eq(staff.active, true),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Marcas de la sede (y de la persona indicada, si viene) dentro del período, con el
 * nombre y el código del trabajador en un join. El filtro por sede va en la consulta:
 * es lo primero que se aplica y ninguna fila puede venir de otro local.
 */
export async function listReportMarks(
  c: CloudContext,
  venueId: string,
  from: number,
  to: number,
  staffId: string | null,
): Promise<ReportMarkRow[]> {
  const db = authDatabase(c);
  const rows = await db
    .select({
      id: marks.id,
      staffId: marks.staffId,
      staffName: staff.fullName,
      employeeCode: staff.employeeCode,
      kind: marks.kind,
      method: marks.method,
      assurance: marks.assurance,
      markedAt: marks.markedAt,
      offline: marks.offline,
      deviceId: marks.deviceId,
      createdByStaffId: marks.createdByStaffId,
      note: marks.note,
    })
    .from(marks)
    .innerJoin(staff, eq(marks.staffId, staff.id))
    .where(
      and(
        eq(marks.venueId, venueId),
        gte(marks.markedAt, new Date(from)),
        lte(marks.markedAt, new Date(to)),
        staffId ? eq(marks.staffId, staffId) : undefined,
      ),
    )
    .orderBy(asc(marks.markedAt), asc(marks.id))
    // Un registro más que el cap: si viene, el CSV estaría truncado y la ruta corta con
    // 422 en vez de entregar un archivo parcial.
    .limit(MAX_REPORT_MARKS + 1);
  return rows.map((row) => ({
    ...row,
    // Drizzle entrega `timestamp_ms` como Date: el CSV y los contratos trabajan con
    // epoch en milisegundos.
    markedAt: row.markedAt.getTime(),
  }));
}

/**
 * Bloque de una persona con las marcas y turnos del período, calculado con el motor de
 * la tarjeta 07 (misma función que usa `/api/hours`: mismo dato, mismo cálculo).
 *
 * Los caps del motor (del `listHourMarks` y `listHourShifts` de la tarjeta 07) se
 * detectan de verdad: se pide un registro más que el cap y si viene, el dato está
 * truncado y **no se llama al motor**; la respuesta entera se corta con 409 CONFLICT. Decisión de
 * la tarjeta: nunca devolver reportes parciales a quien planifica.
 */
export async function computePersonBlock(
  c: CloudContext,
  venueId: string,
  person: ReportStaffEntry,
  policy: HoursPolicy,
  timezone: string,
  from: number,
  to: number,
): Promise<ReportPersonBlock> {
  const personMarks = await listPersonMarksCapped(c, venueId, person.id, from, to);
  if (personMarks.length > MAX_HOUR_MARKS) {
    fail(
      409,
      "CONFLICT",
      `El período trae más de ${MAX_HOUR_MARKS} marcas de ${person.fullName} (${person.employeeCode}). Reduce el rango de fechas para ver el reporte completo.`,
    );
  }
  const personShifts = await listPersonShiftsCapped(c, venueId, person.id, from, to);
  if (personShifts.length > MAX_HOUR_SHIFTS) {
    fail(
      409,
      "CONFLICT",
      `El período trae más de ${MAX_HOUR_SHIFTS} turnos de ${person.fullName} (${person.employeeCode}). Reduce el rango de fechas para ver el reporte completo.`,
    );
  }
  const summary = computeHours({
    marks: personMarks,
    shifts: personShifts,
    policy,
    timezone,
    from,
    to,
  });
  return {
    staffId: person.id,
    fullName: person.fullName,
    employeeCode: person.employeeCode,
    summary,
  };
}

/**
 * Marcas de una persona con un registro más que el cap del motor: la presencia de ese
 * registro delata que el historial está truncado sin asumir que `length == cap` siempre
 * significa truncado.
 */
async function listPersonMarksCapped(
  c: CloudContext,
  venueId: string,
  staffId: string,
  from: number,
  to: number,
): Promise<MarkLike[]> {
  const db = authDatabase(c);
  const rows = await db
    .select({
      markedAt: marks.markedAt,
      kind: marks.kind,
      staffId: marks.staffId,
      venueId: marks.venueId,
    })
    .from(marks)
    .where(
      and(
        eq(marks.venueId, venueId),
        eq(marks.staffId, staffId),
        gte(marks.markedAt, new Date(from)),
        lte(marks.markedAt, new Date(to)),
      ),
    )
    .orderBy(asc(marks.markedAt))
    .limit(MAX_HOUR_MARKS + 1);
  return rows.map((row) => ({
    markedAt: row.markedAt.getTime(),
    kind: row.kind,
    staffId: row.staffId,
    venueId: row.venueId,
  }));
}

/** Turnos de una persona, también con el registro que delata el cap+1. */
async function listPersonShiftsCapped(
  c: CloudContext,
  venueId: string,
  staffId: string,
  from: number,
  to: number,
): Promise<ShiftLike[]> {
  const db = authDatabase(c);
  const rows = await db
    .select({
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      staffId: shifts.staffId,
      venueId: shifts.venueId,
    })
    .from(shifts)
    .where(
      and(
        eq(shifts.venueId, venueId),
        eq(shifts.staffId, staffId),
        gte(shifts.endsAt, new Date(from)),
        lte(shifts.startsAt, new Date(to)),
      ),
    )
    .orderBy(asc(shifts.startsAt))
    .limit(MAX_HOUR_SHIFTS + 1);
  return rows.map((row) => ({
    startsAt: row.startsAt.getTime(),
    endsAt: row.endsAt.getTime(),
    staffId: row.staffId,
    venueId: row.venueId,
  }));
}
