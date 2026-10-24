/**
 * Esquemas de entrada de los reportes (valibot, tarjeta 09).
 *
 * `from` y `to` son epoch en milisegundos y son **obligatorios** por contrato del
 * resumen y del CSV: los filtros de la pantalla viajan siempre completos, y el período
 * de la semana por defecto de las horas (`/api/hours`) no aplica aquí.
 */
import * as v from "valibot";
import { hoursStaffIdSchema } from "./hours";

/** Epoch en milisegundos recibido por query (misma forma que las horas). */
const epochQuerySchema = v.pipe(
  v.string(),
  v.regex(/^\d{1,13}$/, "La fecha debe ser epoch en milisegundos."),
  v.transform(Number),
  v.integer(),
  v.minValue(0),
);

/** Campos comunes de filtro de los reportes. */
const reportFilterSchema = {
  from: epochQuerySchema,
  to: epochQuerySchema,
  staffId: v.optional(hoursStaffIdSchema),
} as const;

/** Query de `GET /api/reports/summary`. */
export const reportSummaryQuerySchema = v.object(reportFilterSchema);

export type ReportSummaryQuery = v.InferOutput<typeof reportSummaryQuerySchema>;

/** Query de `GET /api/reports/export.csv` (agrega el tipo de exportación). */
export const reportExportQuerySchema = v.object({
  ...reportFilterSchema,
  kind: v.picklist(["marks", "hours"]),
});

export type ReportExportQuery = v.InferOutput<typeof reportExportQuerySchema>;
