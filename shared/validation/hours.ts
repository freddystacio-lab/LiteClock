/**
 * Esquemas de entrada de las horas (valibot).
 *
 * `from` y `to` son epoch en milisegundos y delimitan el período de cálculo. Si no
 * vienen, la API usa la semana actual de la sede (lunes a domingo, en su zona).
 */
import * as v from "valibot";

/** Epoch en milisegundos (hasta el 2100). */
const epochMsSchema = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(4_102_444_800_000));

/** Epoch en milisegundos recibido por query. */
const epochQuerySchema = v.pipe(
  v.string(),
  v.regex(/^\d{1,13}$/, "La fecha debe ser epoch en milisegundos."),
  v.transform(Number),
  v.integer(),
  v.minValue(0),
);

/** Identificador del trabajador cuyo resumen se pide. */
export const hoursStaffIdSchema = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64));

/** Query de `GET /api/hours`. */
export const hoursQuerySchema = v.object({
  from: v.optional(epochQuerySchema),
  to: v.optional(epochQuerySchema),
  staffId: v.optional(hoursStaffIdSchema),
});

/** Query de `GET /api/hours/venue`. */
export const venueHoursQuerySchema = v.object({
  from: v.optional(epochQuerySchema),
  to: v.optional(epochQuerySchema),
});

export type HoursQuery = v.InferOutput<typeof hoursQuerySchema>;
export type VenueHoursQuery = v.InferOutput<typeof venueHoursQuerySchema>;
export { epochMsSchema };
