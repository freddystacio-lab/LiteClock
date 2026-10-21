/**
 * Esquemas de entrada de los turnos (valibot).
 *
 * La sede nunca se toma del cuerpo: se acepta el campo para poder responder con un
 * mensaje claro cuando alguien intenta mover un turno a otra sede, y se rechaza.
 */
import * as v from "valibot";

/** Epoch en milisegundos (hasta el 2100). */
const epochMsSchema = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(4_102_444_800_000));

/** Identificador del trabajador al que se asigna el turno. */
export const shiftStaffIdSchema = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64));

/** Texto opcional: etiqueta corta del turno. */
export const shiftLabelSchema = v.optional(v.pipe(v.string(), v.trim(), v.maxLength(120)));

/** Texto opcional: nota interna del turno. */
export const shiftNoteSchema = v.optional(v.pipe(v.string(), v.trim(), v.maxLength(500)));

/**
 * La sede se ignora en la sesión: el turno siempre queda en la sede activa. Se acepta el
 * campo para poder explicar el rechazo en vez de devolver un error genérico.
 */
export const shiftVenueIdSchema = v.optional(v.pipe(v.string(), v.trim(), v.maxLength(64)));

/** Cuerpo de `POST /api/shifts`. */
export const shiftCreateSchema = v.strictObject({
  staffId: shiftStaffIdSchema,
  startsAt: epochMsSchema,
  endsAt: epochMsSchema,
  label: shiftLabelSchema,
  note: shiftNoteSchema,
  venueId: shiftVenueIdSchema,
});

/** Cuerpo de `PATCH /api/shifts/:id`: los mismos campos, todos opcionales. */
export const shiftPatchSchema = v.strictObject({
  staffId: v.optional(shiftStaffIdSchema),
  startsAt: v.optional(epochMsSchema),
  endsAt: v.optional(epochMsSchema),
  label: shiftLabelSchema,
  note: shiftNoteSchema,
  venueId: shiftVenueIdSchema,
});

/** Query de `GET /api/shifts`. */
export const shiftsQuerySchema = v.object({
  from: v.optional(
    v.pipe(
      v.string(),
      v.regex(/^\d{1,13}$/, "La fecha inicial debe ser epoch en milisegundos."),
      v.transform(Number),
      v.integer(),
      v.minValue(0),
    ),
  ),
  to: v.optional(
    v.pipe(
      v.string(),
      v.regex(/^\d{1,13}$/, "La fecha final debe ser epoch en milisegundos."),
      v.transform(Number),
      v.integer(),
      v.minValue(0),
    ),
  ),
  staffId: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64))),
});
