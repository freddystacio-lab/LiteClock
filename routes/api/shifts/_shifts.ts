// Glosario de persistencia de los turnos. Vive junto a las rutas porque toca la base:
// las decisiones puras están en `shared/shifts/`.

import type { CloudContext } from "void";
import { and, asc, eq, gte, lte } from "void/db";
import * as v from "valibot";
import { shifts, staff, venueMembers, venues } from "../../../db/schema";
import { authDatabase } from "../../../shared/auth/database";
import { fail } from "../../../shared/auth/http";
import type { ShiftContext, ShiftView, VenueRosterEntry } from "../../../shared/shifts/contracts";
import type { VenueMembershipCheck } from "../../../shared/shifts/membership";

type ShiftRow = typeof shifts.$inferSelect;

/** Mensaje para cuando alguien intenta elegir la sede del turno. */
export const SHIFT_VENUE_MESSAGE =
  "El turno se guarda en el local de tu sesión: no se puede elegir otro.";

/**
 * Lee el cuerpo de un turno. La sede nunca se toma del cuerpo: si viene, se rechaza con
 * un mensaje claro en vez de ignorarla en silencio.
 */
export async function readShiftBody<S extends v.GenericSchema>(
  c: CloudContext,
  schema: S,
): Promise<v.InferOutput<S>> {
  if (c.req.header("content-type")?.split(";")[0] !== "application/json") {
    fail(400, "INVALID_INPUT", "Envía un objeto JSON válido.");
  }
  const body: unknown = await c.req.json().catch(() => null);
  if (body !== null && typeof body === "object" && !Array.isArray(body)) {
    const venue = (body as { venueId?: unknown }).venueId;
    if (venue !== undefined && venue !== null) {
      fail(400, "INVALID_INPUT", SHIFT_VENUE_MESSAGE);
    }
  }
  const result = v.safeParse(schema, body);
  if (!result.success) fail(400, "INVALID_INPUT", "Revisa los datos ingresados.");
  return result.output;
}

/** Fila del turno con el nombre de la persona a la que está asignado. */
type ShiftRowWithName = ShiftRow & { staffName: string };

export function toShiftView(row: ShiftRowWithName): ShiftView {
  return {
    id: row.id,
    venueId: row.venueId,
    staffId: row.staffId,
    staffName: row.staffName,
    startsAt: row.startsAt.getTime(),
    endsAt: row.endsAt.getTime(),
    label: row.label,
    note: row.note,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  };
}

export type ListShiftsOptions = {
  venueId: string;
  staffId?: string | undefined;
  from?: number | undefined;
  to?: number | undefined;
  limit: number;
};

/**
 * Turnos de una sede, ordenados por inicio. El filtro por sede nunca se omite: es lo
 * que impide que una sesión vea turnos de otro local.
 */
export async function listShifts(
  c: CloudContext,
  options: ListShiftsOptions,
): Promise<ShiftView[]> {
  const db = authDatabase(c);
  const conditions = [eq(shifts.venueId, options.venueId)];
  if (options.staffId !== undefined) conditions.push(eq(shifts.staffId, options.staffId));
  if (options.from !== undefined) conditions.push(gte(shifts.startsAt, new Date(options.from)));
  if (options.to !== undefined) conditions.push(lte(shifts.startsAt, new Date(options.to)));

  const rows = await db
    .select({ shift: shifts, staffName: staff.fullName })
    .from(shifts)
    .innerJoin(staff, eq(shifts.staffId, staff.id))
    .where(and(...conditions))
    .orderBy(asc(shifts.startsAt))
    .limit(options.limit);

  return rows.map((row) => toShiftView({ ...row.shift, staffName: row.staffName }));
}

/** Turno por id dentro de la sede. Si el turno es de otra sede, no existe: 404. */
export async function findShiftById(
  c: CloudContext,
  venueId: string,
  id: string,
): Promise<ShiftRow | null> {
  const db = authDatabase(c);
  const [row] = await db
    .select()
    .from(shifts)
    .where(and(eq(shifts.id, id), eq(shifts.venueId, venueId)))
    .limit(1);
  return row ?? null;
}

export type ShiftInsert = {
  venueId: string;
  staffId: string;
  startsAt: number;
  endsAt: number;
  label: string | null;
  note: string | null;
  createdByStaffId: string | null;
};

/** Inserta un turno y devuelve cómo lo ve el cliente. */
export async function insertShift(c: CloudContext, values: ShiftInsert): Promise<ShiftView> {
  const db = authDatabase(c);
  const [row] = await db
    .insert(shifts)
    .values({
      id: crypto.randomUUID(),
      venueId: values.venueId,
      staffId: values.staffId,
      startsAt: new Date(values.startsAt),
      endsAt: new Date(values.endsAt),
      label: values.label,
      note: values.note,
      createdByStaffId: values.createdByStaffId,
    })
    .returning();
  const [person] = await db
    .select({ fullName: staff.fullName })
    .from(staff)
    .where(eq(staff.id, values.staffId))
    .limit(1);
  return toShiftView({ ...row, staffName: person?.fullName ?? "" });
}

/** Campos que se pueden cambiar de un turno. La sede nunca se toca. */
export type ShiftUpdate = {
  staffId?: string | undefined;
  startsAt?: number | undefined;
  endsAt?: number | undefined;
  label?: string | null | undefined;
  note?: string | null | undefined;
};

/** Actualiza un turno de la sede. Devuelve `null` si el turno no está en la sede. */
export async function updateShift(
  c: CloudContext,
  venueId: string,
  id: string,
  values: ShiftUpdate,
): Promise<ShiftView | null> {
  const db = authDatabase(c);
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (values.staffId !== undefined) patch["staffId"] = values.staffId;
  if (values.startsAt !== undefined) patch["startsAt"] = new Date(values.startsAt);
  if (values.endsAt !== undefined) patch["endsAt"] = new Date(values.endsAt);
  if (values.label !== undefined) patch["label"] = values.label;
  if (values.note !== undefined) patch["note"] = values.note;

  const [row] = await db
    .update(shifts)
    .set(patch)
    .where(and(eq(shifts.id, id), eq(shifts.venueId, venueId)))
    .returning();
  if (!row) return null;
  const [person] = await db
    .select({ fullName: staff.fullName })
    .from(staff)
    .where(eq(staff.id, row.staffId))
    .limit(1);
  return toShiftView({ ...row, staffName: person?.fullName ?? "" });
}

/** Borra un turno de la sede. Las marcas del trabajador no se tocan. */
export async function deleteShift(c: CloudContext, venueId: string, id: string): Promise<boolean> {
  const db = authDatabase(c);
  const deleted = await db
    .delete(shifts)
    .where(and(eq(shifts.id, id), eq(shifts.venueId, venueId)))
    .returning({ id: shifts.id });
  return deleted.length > 0;
}

/** Membresía de un trabajador en la sede, con los estados activos. */
export async function findMembership(
  c: CloudContext,
  venueId: string,
  staffId: string,
): Promise<VenueMembershipCheck | null> {
  const db = authDatabase(c);
  const [row] = await db
    .select({
      venueId: venueMembers.venueId,
      memberActive: venueMembers.active,
      staffActive: staff.active,
    })
    .from(venueMembers)
    .innerJoin(staff, eq(venueMembers.staffId, staff.id))
    .where(and(eq(venueMembers.venueId, venueId), eq(venueMembers.staffId, staffId)))
    .limit(1);
  return row ?? null;
}

/**
 * Datos de la sede activa: nombre, zona horaria y (si el permiso alcanza) el personal
 * con membresía activa. La zona horaria es la de la sede: las horas se muestran en esa
 * hora, no en la del dispositivo.
 */
export async function loadShiftContext(
  c: CloudContext,
  venueId: string,
  includeStaff: boolean,
  staffId: string,
): Promise<ShiftContext> {
  const db = authDatabase(c);
  const [venue] = await db
    .select({ id: venues.id, name: venues.name, timezone: venues.timezone })
    .from(venues)
    .where(eq(venues.id, venueId))
    .limit(1);

  let roster: VenueRosterEntry[] = [];
  if (includeStaff) {
    const rows = await db
      .select({
        id: staff.id,
        fullName: staff.fullName,
        role: venueMembers.role,
      })
      .from(venueMembers)
      .innerJoin(staff, eq(venueMembers.staffId, staff.id))
      .where(
        and(
          eq(venueMembers.venueId, venueId),
          eq(venueMembers.active, true),
          eq(staff.active, true),
        ),
      )
      .orderBy(asc(staff.fullName));
    roster = rows;
  }

  return {
    venue: venue ?? { id: venueId, name: "", timezone: "America/Santiago" },
    staff: roster,
    staffId,
  };
}
