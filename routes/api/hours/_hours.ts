// Glosario de persistencia de las horas. Vive junto a las rutas porque toca la base:
// las decisiones puras están en `shared/hours/`.

import type { CloudContext } from "void";
import { and, asc, eq, gte, lte } from "void/db";
import { marks, shifts, staff, venueMembers, venuePolicies, venues } from "../../../db/schema";
import { authDatabase } from "../../../shared/auth/database";
import {
  DEFAULT_HOURS_POLICY,
  type HoursPolicy,
  type MarkLike,
  type ShiftLike,
} from "../../../shared/hours/calc";

/** Máximo de marcas leídas por trabajador y período. */
export const MAX_HOUR_MARKS = 1000;

/** Máximo de turnos leídos por trabajador y período. */
export const MAX_HOUR_SHIFTS = 500;

/** Sede con su zona horaria: las horas se muestran en la hora del local. */
export type HoursVenueContext = {
  id: string;
  name: string;
  timezone: string;
};

/** Persona con membresía activa en la sede. */
export type HoursStaffEntry = {
  id: string;
  fullName: string;
};

/** Datos de la sede activa: nombre y zona horaria. */
export async function loadVenueHoursContext(
  c: CloudContext,
  venueId: string,
): Promise<HoursVenueContext> {
  const db = authDatabase(c);
  const [venue] = await db
    .select({ id: venues.id, name: venues.name, timezone: venues.timezone })
    .from(venues)
    .where(eq(venues.id, venueId))
    .limit(1);
  return venue ?? { id: venueId, name: "", timezone: "America/Santiago" };
}

/**
 * Política de cálculo de la sede. Si la fila no existe, se usan los valores por
 * defecto de la tarjeta: nunca se inventan reglas nuevas.
 */
export async function loadVenuePolicy(c: CloudContext, venueId: string): Promise<HoursPolicy> {
  const db = authDatabase(c);
  const [row] = await db
    .select({
      toleranceMinutes: venuePolicies.toleranceMinutes,
      breakMinutes: venuePolicies.breakMinutes,
      breakAfterMinutes: venuePolicies.breakAfterMinutes,
      weeklyOvertimeMinutes: venuePolicies.weeklyOvertimeMinutes,
      overtimePercent: venuePolicies.overtimePercent,
      roundToMinutes: venuePolicies.roundToMinutes,
    })
    .from(venuePolicies)
    .where(eq(venuePolicies.venueId, venueId))
    .limit(1);
  if (!row) return { ...DEFAULT_HOURS_POLICY };
  return {
    toleranceMinutes: row.toleranceMinutes,
    breakMinutes: row.breakMinutes,
    breakAfterMinutes: row.breakAfterMinutes,
    weeklyOvertimeMinutes: row.weeklyOvertimeMinutes,
    overtimePercent: row.overtimePercent,
    roundToMinutes: row.roundToMinutes,
  };
}

/**
 * Marcas de un trabajador en la sede y dentro del período. El filtro por sede nunca se
 * omite: es lo que impide que una sesión vea las marcas de otro local.
 */
export async function listHourMarks(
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
    .limit(MAX_HOUR_MARKS);
  return rows.map((row) => ({
    markedAt: row.markedAt.getTime(),
    kind: row.kind,
    staffId: row.staffId,
    venueId: row.venueId,
  }));
}

/**
 * Turnos de un trabajador en la sede que tocan el período. Se leen los turnos que
 * empiezan antes o terminan después del período: un turno que cruza el borde sigue
 * anclando la jornada.
 */
export async function listHourShifts(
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
    .limit(MAX_HOUR_SHIFTS);
  return rows.map((row) => ({
    startsAt: row.startsAt.getTime(),
    endsAt: row.endsAt.getTime(),
    staffId: row.staffId,
    venueId: row.venueId,
  }));
}

/**
 * Persona de la sede con membresía activa. Si no está, la API responde 404: fuera de
 * la sede no hay nada que consultar.
 */
export async function findVenueStaff(
  c: CloudContext,
  venueId: string,
  staffId: string,
): Promise<HoursStaffEntry | null> {
  const db = authDatabase(c);
  const [row] = await db
    .select({ id: staff.id, fullName: staff.fullName })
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

/** Personal con membresía activa en la sede, para el resumen de la sede. */
export async function listVenueStaff(c: CloudContext, venueId: string): Promise<HoursStaffEntry[]> {
  const db = authDatabase(c);
  const rows = await db
    .select({ id: staff.id, fullName: staff.fullName })
    .from(venueMembers)
    .innerJoin(staff, eq(venueMembers.staffId, staff.id))
    .where(
      and(eq(venueMembers.venueId, venueId), eq(venueMembers.active, true), eq(staff.active, true)),
    )
    .orderBy(asc(staff.fullName))
    .limit(MAX_HOUR_MARKS);
  return rows;
}
