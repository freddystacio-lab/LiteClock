/**
 * Serialización CSV de los reportes (tarjeta 09), pura y testeable.
 *
 * Reglas del contrato:
 * - BOM UTF-8 al inicio, para que Excel respete los acentos.
 * - Separador `;` y una sola línea de encabezado.
 * - Campos con caracteres de riesgo quedan entre comillas y las comillas internas se
 *   duplican.
 */
import { venueDayKey } from "../shifts/timezone";

/** BOM UTF-8: es lo que hace que Excel asuma el archivo como UTF-8. */
export const CSV_BOM = "\uFEFF";

/** Separador fijo del CSV de LiteClock. */
export const CSV_SEPARATOR = ";";

/** Separador de línea del CSV: CRLF es lo que espera Excel (RFC 4180). */
const CSV_LINE_END = "\r\n";

/**
 * Caracteres que obligan a entrecomillar el campo: la coma y la comilla doble las
 * exige el contrato; el separador y los saltos de línea también romperían una fila, así
 * que se entrecomillan igual.
 */
const ESCAPE_RE = /[",;\r\n]/;

/**
 * Primer carácter con el que Excel interpretaría el campo como fórmula: `=` enlaces,
 * `+` sumas, `-` restas, `@` funciones dinámicas, y tab/CR que dejan el resto del campo
 * enganchado a la celda. Solo se mira el primer carácter: una columna numérica empieza
 * por dígito y queda intacta.
 */
const FORMULA_RE = /^[=+\-@\t\r]/;

/** Cambia cada comilla doble por dos comillas dobles. */
function duplicateQuotes(field: string): string {
  return field.replace(/"/g, '""');
}

/**
 * Escapa un campo: si trae coma, comilla, separador o salto de línea queda entre
 * comillas con las comillas internas duplicadas. Y si podría leerse como fórmula, lleva
 * una comilla simple delante (`'=SUM(...)`), que es lo que Excel y Google Sheets
 * interpretan como texto. Los demás campos salen a pelo.
 */
export function escapeCsvField(value: string): string {
  const neutralized = FORMULA_RE.test(value) ? `'${value}` : value;
  return ESCAPE_RE.test(neutralized) ? `"${duplicateQuotes(neutralized)}"` : neutralized;
}

/** Serializa una fila: campos entre comillas cuando hace falta, unidos por `;`. */
export function csvRow(fields: readonly string[]): string {
  return fields.map(escapeCsvField).join(CSV_SEPARATOR);
}

/**
 * Documento CSV completo: BOM, encabezado y filas, cada una terminada en CRLF. El
 * encabezado va por delante de todo aunque no haya filas.
 */
export function csvDocument(
  header: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const lines = [csvRow(header), ...rows.map(csvRow)];
  return `${CSV_BOM}${lines.join(CSV_LINE_END)}${CSV_LINE_END}`;
}

/**
 * Nombre del archivo exportado: `liteclock-<kind>-<desde>-<hasta>.csv`. Las fechas van
 * en día calendario de la sede (sin guiones), porque es lo que vería quien planifica:
 * un `from` a medianoche UTC y a las 22:30 del día anterior da fechas distintas.
 */
export function reportCsvFilename(
  kind: "marks" | "hours",
  from: number,
  to: number,
  timezone: string,
): string {
  const fromDay = venueDayKey(from, timezone).replace(/-/g, "");
  const toDay = venueDayKey(to, timezone).replace(/-/g, "");
  return `liteclock-${kind}-${fromDay}-${toDay}.csv`;
}

/** Encabezado del CSV de marcas (carta: una fila por marca). */
export const MARKS_CSV_HEADER: readonly string[] = [
  "sede",
  "trabajador",
  "codigo",
  "tipo",
  "metodo",
  "garantia",
  "hora_local",
  "offline",
  "en_behalf",
  "nota",
];

/** Encabezado del CSV de horas (carta: una fila por trabajador y día). */
export const HOURS_CSV_HEADER: readonly string[] = [
  "sede",
  "trabajador",
  "codigo",
  "dia",
  "minutos_trabajados",
  "minutos_regulares",
  "minutos_extras",
  "anomalias",
];
