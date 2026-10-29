// Glosario de persistencia del panel de supervisor. Vive junto a las rutas porque
// toca la base: las decisiones puras están en `shared/supervisor/`.

import type { CloudContext } from "void";
import { and, asc, desc, eq, gte, inArray, lte, or, sql } from "void/db";
import * as v from "valibot";
import { auditLog, corrections, marks, staff, venueMembers } from "../../../db/schema";
import { authDatabase } from "../../../shared/auth/database";
import { fail } from "../../../shared/auth/http";
import type { Assurance, MarkKind, MarkMethod } from "../../../shared/marks/contracts";
import type { Correction } from "../../../db/schema";
import type { MarkFlags, NewMarkValues } from "../../../shared/supervisor/panel";

export const OTHER_VENUE_MESSAGE = "El registro no pertenece a esta sede.";
export const MEMBER_MESSAGE = "El trabajador no pertenece a esta sede.";
export const ALREADY_REVIEWED_MESSAGE = "La corrección ya fue revisada.";

/**
 * Lee el cuerpo con los mensajes concretos de cada schema: el contrato pide un
 * 400 con mensaje claro (por ejemplo, "El motivo no puede ir vacío"), no el
 * "Revisa los datos ingresados." genérico de `readBody`.
 * La sede nunca se toma del cuerpo: si viene, se rechaza con mensaje claro.
 */
export async function readSupervisorBody<S extends v.GenericSchema>(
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
      fail(400, "INVALID_INPUT", "La sede la fija tu sesión: no se puede elegir otra.");
    }
  }
  const result = v.safeParse(schema, body);
  if (!result.success) {
    const message = result.issues[0]?.message;
    fail(
      400,
      "INVALID_INPUT",
      message && message.trim() ? message : "Revisa los datos ingresados.",
    );
  }
  return result.output;
}

/** Marca como la ve el panel: incluye el nombre de la persona y sus distintivos. */
export type SupervisorMarkView = {
  id: string;
  venueId: string;
  staffId: string;
  staffName: string;
  kind: MarkKind;
  method: MarkMethod;
  assurance: Assurance;
  markedAt: number;
  clientMarkedAt: number | null;
  clockSkewSeconds: number | null;
  offline: boolean;
  deviceId: string | null;
  note: string | null;
  createdByStaffId: string | null;
  flags: MarkFlags;
};

/** Corrección como la ve el panel. Los cambios van como objetos JSON. */
export type SupervisorCorrectionView = {
  id: string;
  venueId: string;
  markId: string;
  requestedByStaffId: string;
  requestedByName: string;
  reason: string;
  previousValues: NewMarkValues | null;
  newValues: NewMarkValues | null;
  status: Correction["status"];
  reviewedByStaffId: string | null;
  reviewedByName: string | null;
  reviewedAt: number | null;
  createdAt: number;
};

/** Lee `previous_values` / `new_values` guardados en texto JSON. */
export function parseMarkValues(text: string | null): NewMarkValues | null {
  if (text === null || text === "") return null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const values = parsed as Record<string, unknown>;
    const result: NewMarkValues = {};
    if (typeof values["markedAt"] === "number") result["markedAt"] = values["markedAt"];
    if (values["kind"] === "entry" || values["kind"] === "exit") result["kind"] = values["kind"];
    return Object.keys(result).length > 0 ? result : null;
  } catch {
    return null;
  }
}

/** Distintivos de una fila de marca: offline, behalf, reloj desviado, garantía baja. */
export function flagsFromRow(row: {
  offline: boolean;
  clockSkewSeconds: number | null;
  createdByStaffId: string | null;
  deviceId: string | null;
  assurance: Assurance;
}): MarkFlags {
  const skew = Math.abs(row.clockSkewSeconds ?? 0);
  return {
    offline: row.offline,
    behalf: row.createdByStaffId !== null || row.deviceId === "behalf",
    skew: skew > 300,
    lowAssurance: row.assurance === "low",
  };
}

export type ListMarksOptions = {
  venueId: string;
  staffId?: string | undefined;
  from?: number | undefined;
  to?: number | undefined;
  assurance?: Assurance | undefined;
  flagged?: boolean | undefined;
};

/**
 * Marcas de una sede, del más reciente al más antiguo. El filtro por sede nunca
 * se omite: es lo que impide que una sesión vea marcas de otro local.
 */
export async function listVenueMarks(
  c: CloudContext,
  options: ListMarksOptions,
): Promise<SupervisorMarkView[]> {
  const db = authDatabase(c);
  const conditions = [eq(marks.venueId, options.venueId)];
  if (options.staffId !== undefined) conditions.push(eq(marks.staffId, options.staffId));
  if (options.from !== undefined) conditions.push(gte(marks.markedAt, new Date(options.from)));
  if (options.to !== undefined) conditions.push(lte(marks.markedAt, new Date(options.to)));
  if (options.assurance !== undefined) {
    conditions.push(sql`${marks.assurance} = ${options.assurance}`);
  }
  if (options.flagged === true) {
    conditions.push(
      or(
        eq(marks.offline, true),
        eq(marks.assurance, "low"),
        sql`abs(coalesce(${marks.clockSkewSeconds}, 0)) > 300`,
        sql`${marks.createdByStaffId} IS NOT NULL`,
        sql`${marks.deviceId} = 'behalf'`,
      )!,
    );
  }

  const rows = await db
    .select({
      id: marks.id,
      venueId: marks.venueId,
      staffId: marks.staffId,
      kind: marks.kind,
      method: marks.method,
      assurance: marks.assurance,
      markedAt: marks.markedAt,
      clientMarkedAt: marks.clientMarkedAt,
      clockSkewSeconds: marks.clockSkewSeconds,
      offline: marks.offline,
      deviceId: marks.deviceId,
      note: marks.note,
      createdByStaffId: marks.createdByStaffId,
      staffName: staff.fullName,
    })
    .from(marks)
    .innerJoin(staff, eq(marks.staffId, staff.id))
    .where(and(...conditions))
    .orderBy(desc(marks.markedAt), asc(marks.createdAt))
    .limit(MAX_MARKS_PER_RESPONSE);

  return rows.map((row) => ({
    id: row.id,
    venueId: row.venueId,
    staffId: row.staffId,
    staffName: row.staffName,
    kind: row.kind,
    method: row.method,
    assurance: row.assurance,
    markedAt: row.markedAt.getTime(),
    clientMarkedAt: row.clientMarkedAt ? row.clientMarkedAt.getTime() : null,
    clockSkewSeconds: row.clockSkewSeconds,
    offline: row.offline,
    deviceId: row.deviceId,
    note: row.note,
    createdByStaffId: row.createdByStaffId,
    flags: flagsFromRow(row),
  }));
}

/** Máximo de marcas por respuesta (contrato de la tarjeta: 500). */
export const MAX_MARKS_PER_RESPONSE = 500;

/** Máximo de correcciones por respuesta (el mismo tope que las marcas). */
export const MAX_CORRECTIONS_PER_RESPONSE = 500;

/** Membresía activa del trabajador dentro de la sede (persona y cargo activos). */
export async function staffIsActiveMember(
  c: CloudContext,
  venueId: string,
  staffId: string,
): Promise<boolean> {
  const [row] = await authDatabase(c)
    .select({ id: venueMembers.id })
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
  return row !== undefined;
}

export type BehalfInsert = {
  venueId: string;
  staffId: string;
  kind: MarkKind;
  note: string;
  createdByStaffId: string;
  markedAt: number;
};

/**
 * Crea la marca en behalf: método `pin`, garantía `low` (lo garantiza el check
 * `marks_method_assurance_check` de la base), dispositivo `behalf` y hora del
 * servidor. Nunca supera la garantía baja y queda visible para todos.
 */
export async function insertBehalfMark(
  c: CloudContext,
  values: BehalfInsert,
): Promise<SupervisorMarkView> {
  const db = authDatabase(c);
  const [row] = await db
    .insert(marks)
    .values({
      id: crypto.randomUUID(),
      venueId: values.venueId,
      staffId: values.staffId,
      kind: values.kind,
      method: "pin",
      assurance: "low",
      markedAt: new Date(values.markedAt),
      offline: false,
      deviceId: "behalf",
      // Tarjeta 13: las marcas de método PIN no guardan evidencia en la base.
      evidence: null,
      createdByStaffId: values.createdByStaffId,
      note: values.note,
    })
    .returning();
  const [person] = await db
    .select({ fullName: staff.fullName })
    .from(staff)
    .where(eq(staff.id, row.staffId))
    .limit(1);
  return {
    id: row.id,
    venueId: row.venueId,
    staffId: row.staffId,
    staffName: person?.fullName ?? "",
    kind: row.kind,
    method: row.method,
    assurance: row.assurance,
    markedAt: row.markedAt.getTime(),
    clientMarkedAt: null,
    clockSkewSeconds: row.clockSkewSeconds,
    offline: row.offline,
    deviceId: row.deviceId,
    note: row.note,
    createdByStaffId: row.createdByStaffId,
    flags: flagsFromRow(row),
  };
}

/** Escribe la fila de auditoría con los campos obligatorios del contrato. */
export async function insertAuditEntry(
  c: CloudContext,
  entry: {
    venueId: string;
    actorStaffId: string;
    action: string;
    targetType: "mark" | "correction";
    targetId: string;
    detail: unknown;
  },
): Promise<void> {
  await authDatabase(c)
    .insert(auditLog)
    .values({
      id: crypto.randomUUID(),
      venueId: entry.venueId,
      actorStaffId: entry.actorStaffId,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      detail: JSON.stringify(entry.detail),
    });
}

/** Marca de la sede por id. Una marca de otra sede no existe: 404. */
export async function findMarkById(
  c: CloudContext,
  venueId: string,
  id: string,
): Promise<{ id: string; venueId: string; markedAt: number; kind: MarkKind } | null> {
  const [row] = await authDatabase(c)
    .select({ id: marks.id, venueId: marks.venueId, markedAt: marks.markedAt, kind: marks.kind })
    .from(marks)
    .where(and(eq(marks.id, id), eq(marks.venueId, venueId)))
    .limit(1);
  return row ? { ...row, markedAt: row.markedAt.getTime() } : null;
}

/** Corrección de la sede de la sesión. La de otra sede no existe: 404. */
export async function findCorrectionById(
  c: CloudContext,
  venueId: string,
  id: string,
): Promise<Correction | null> {
  const [row] = await authDatabase(c)
    .select()
    .from(corrections)
    .where(and(eq(corrections.id, id), eq(corrections.venueId, venueId)))
    .limit(1);
  return row ?? null;
}

export type ListCorrectionsOptions = {
  venueId: string;
  status?: Correction["status"] | undefined;
};

/** Nombres de quien pidió y quien revisó, en una sola consulta por los ids presentes. */
async function staffNames(c: CloudContext, staffIds: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(staffIds)].filter((id) => id !== "");
  const names = new Map<string, string>();
  if (unique.length === 0) return names;
  const people = await authDatabase(c)
    .select({ id: staff.id, fullName: staff.fullName })
    .from(staff)
    .where(inArray(staff.id, unique));
  for (const person of people) names.set(person.id, person.fullName);
  return names;
}

export function toCorrectionView(
  row: Correction,
  names: Map<string, string>,
): SupervisorCorrectionView {
  return {
    id: row.id,
    venueId: row.venueId,
    markId: row.markId,
    requestedByStaffId: row.requestedByStaffId,
    requestedByName: names.get(row.requestedByStaffId) ?? "",
    reason: row.reason,
    previousValues: parseMarkValues(row.previousValues),
    newValues: parseMarkValues(row.newValues),
    status: row.status,
    reviewedByStaffId: row.reviewedByStaffId,
    reviewedByName: row.reviewedByStaffId ? (names.get(row.reviewedByStaffId) ?? null) : null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.getTime() : null,
    createdAt: row.createdAt.getTime(),
  };
}

/** Vista de una corrección concreta (create y review la devuelven). */
export async function requireCorrectionView(
  c: CloudContext,
  row: Correction,
): Promise<SupervisorCorrectionView> {
  const names = await staffNames(c, [row.requestedByStaffId, row.reviewedByStaffId ?? ""]);
  return toCorrectionView(row, names);
}

/** Correcciones de la sede, la más reciente primero. */
export async function listVenueCorrections(
  c: CloudContext,
  options: ListCorrectionsOptions,
): Promise<SupervisorCorrectionView[]> {
  const conditions = [eq(corrections.venueId, options.venueId)];
  if (options.status !== undefined) conditions.push(eq(corrections.status, options.status));

  const rows = await authDatabase(c)
    .select()
    .from(corrections)
    .where(and(...conditions))
    .orderBy(desc(corrections.createdAt))
    .limit(MAX_CORRECTIONS_PER_RESPONSE);

  const names = await staffNames(
    c,
    rows.flatMap((row) => [row.requestedByStaffId, row.reviewedByStaffId ?? ""]),
  );
  return rows.map((row) => toCorrectionView(row, names));
}

export type CorrectionCreate = {
  venueId: string;
  markId: string;
  requestedByStaffId: string;
  reason: string;
  previousValues: NewMarkValues;
  newValues: NewMarkValues;
};

/** Crea la corrección en estado `pending`. No toca la marca. */
export async function insertCorrection(
  c: CloudContext,
  values: CorrectionCreate,
): Promise<Correction> {
  const [row] = await authDatabase(c)
    .insert(corrections)
    .values({
      id: crypto.randomUUID(),
      venueId: values.venueId,
      markId: values.markId,
      requestedByStaffId: values.requestedByStaffId,
      reason: values.reason,
      previousValues: JSON.stringify(values.previousValues),
      newValues: JSON.stringify(values.newValues),
      status: "pending",
    })
    .returning();
  return row;
}

/**
 * Aprueba la corrección: aplica `new_values` a la marca una sola vez (la corrección
 * solo cambia si sigue `pending`; si otro revisor llegó antes, devuelve `null`).
 */
export async function approveCorrection(
  c: CloudContext,
  correction: Correction,
  reviewedByStaffId: string,
  newValues: NewMarkValues,
): Promise<{ mark: { id: string; markedAt: number; kind: MarkKind }; reviewedAt: number } | null> {
  const db = authDatabase(c);
  const now = new Date();
  const applied = await db
    .update(corrections)
    .set({ status: "approved", reviewedByStaffId, reviewedAt: now })
    .where(and(eq(corrections.id, correction.id), eq(corrections.status, "pending")))
    .returning({ id: corrections.id });
  if (applied.length === 0) return null;

  const [markRow] = await db
    .update(marks)
    .set({
      ...(newValues.markedAt !== undefined ? { markedAt: new Date(newValues.markedAt) } : {}),
      ...(newValues.kind !== undefined ? { kind: newValues.kind } : {}),
    })
    .where(eq(marks.id, correction.markId))
    .returning({ id: marks.id, markedAt: marks.markedAt, kind: marks.kind });
  if (!markRow) fail(404, "NOT_FOUND", OTHER_VENUE_MESSAGE);

  return {
    mark: { id: markRow.id, markedAt: markRow.markedAt.getTime(), kind: markRow.kind },
    reviewedAt: now.getTime(),
  };
}

/** Rechaza la corrección. No toca la marca. */
export async function rejectCorrection(
  c: CloudContext,
  correction: Correction,
  reviewedByStaffId: string,
): Promise<{ reviewedAt: number } | null> {
  const now = new Date();
  const applied = await authDatabase(c)
    .update(corrections)
    .set({ status: "rejected", reviewedByStaffId, reviewedAt: now })
    .where(and(eq(corrections.id, correction.id), eq(corrections.status, "pending")))
    .returning({ id: corrections.id });
  return applied.length > 0 ? { reviewedAt: now.getTime() } : null;
}
