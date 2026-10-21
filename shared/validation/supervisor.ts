// Esquemas valibot del panel de supervisor (tarjeta 08).
// Reutilizan los generadores de `marks.ts`: la sede nunca se toma del cuerpo ni
// de la consulta, y el motivo siempre es obligatorio y no vacío.
import * as v from "valibot";
// Reutiliza los generadores de `marks.ts`: la sede nunca se toma del cuerpo ni
// de la consulta, y el motivo siempre es obligatorio y no vacío.
import { ignoredVenueIdSchema, markKindSchema } from "./marks";

/** Epoch en milisegundos en la consulta o el cuerpo. */
export const epochMsQuerySchema = v.pipe(
  v.string(),
  v.regex(/^\d{1,13}$/, "La fecha debe ser epoch en milisegundos."),
  v.transform(Number),
  v.integer(),
  v.minValue(0),
);

/** Motivo obligatorio de una marca en behalf. Vacío tras recortar → 400. */
export const behalfNoteSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "El motivo no puede ir vacío."),
  v.maxLength(500),
);

/** Cuerpo de `POST /api/supervisor/marks` (marcar en behalf). */
export const behalfMarkSchema = v.strictObject({
  staffId: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64)),
  kind: markKindSchema,
  note: behalfNoteSchema,
  venueId: ignoredVenueIdSchema,
});

/** Query de `GET /api/supervisor/marks`. */
export const supervisorMarksQuerySchema = v.object({
  from: v.optional(epochMsQuerySchema),
  to: v.optional(epochMsQuerySchema),
  staffId: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64))),
  assurance: v.optional(v.picklist(["high", "medium", "low"])),
  // "Solo llamativas": garantía baja, offline, en behalf o con reloj desviado.
  flagged: v.optional(v.picklist(["1", "0"])),
});

/** Cambios que puede pedir una corrección sobre una marca. */
export const correctionNewValuesSchema = v.strictObject({
  markedAt: v.optional(
    v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(4_102_444_800_000)),
  ),
  kind: v.optional(markKindSchema),
});

/** Cuerpo de `POST /api/supervisor/corrections`. */
export const correctionCreateSchema = v.strictObject({
  markId: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64)),
  reason: behalfNoteSchema,
  newValues: correctionNewValuesSchema,
  venueId: ignoredVenueIdSchema,
});

/** Query de `GET /api/supervisor/corrections`. */
export const correctionsQuerySchema = v.object({
  status: v.optional(v.picklist(["pending", "approved", "rejected"])),
});

/** Cuerpo de `POST /api/supervisor/corrections/:id/review`. */
export const correctionReviewSchema = v.strictObject({
  decision: v.picklist(["approved", "rejected"]),
});
