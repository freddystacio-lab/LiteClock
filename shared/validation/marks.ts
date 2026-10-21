import * as v from "valibot";
import { MAX_SYNC_MARKS } from "../marks/contracts";

/** Marca de entrada o salida. */
export const markKindSchema = v.picklist(["entry", "exit"]);

/** Método de validación de identidad. */
export const markMethodSchema = v.picklist(["passkey", "qr_biometric", "pin"]);

/** Identificador del dispositivo, generado por el cliente (8 a 64 caracteres). */
export const deviceIdSchema = v.pipe(v.string(), v.trim(), v.minLength(8), v.maxLength(64));

/** Identificador único del cliente: base de la idempotencia. */
export const clientEventIdSchema = v.pipe(v.string(), v.trim(), v.uuid());

/** Epoch en milisegundos (hasta el 2100). */
export const epochMsSchema = v.pipe(
  v.number(),
  v.integer(),
  v.minValue(0),
  v.maxValue(4_102_444_800_000),
);

/** Evidencia de una passkey: aserción WebAuthn en base64url. */
export const passkeyEvidenceSchema = v.strictObject({
  credentialId: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(512)),
  clientDataJSON: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(8_192)),
  authenticatorData: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(2_048)),
  signature: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(2_048)),
  userHandle: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(512))),
});

/** Evidencia de un QR dinámico con biometría. */
export const qrEvidenceSchema = v.strictObject({
  qrToken: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(512)),
  userVerified: v.boolean(),
  authenticatorAttachment: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(64))),
});

/** Evidencia de un PIN personal en terminal compartido. */
export const pinEvidenceSchema = v.strictObject({
  pin: v.pipe(v.string(), v.regex(/^\d{4,8}$/, "El PIN debe tener entre 4 y 8 dígitos.")),
});

/**
 * La evidencia llega sin forma fija en el contrato: se valida según el método
 * (ver `shared/marks/evidence.ts`). Solo se exige que venga presente.
 */
export const evidenceSchema = v.custom<unknown>(
  (value) => value !== undefined && value !== null,
  "La evidencia es obligatoria.",
);

/**
 * La sede nunca se toma del cuerpo: se acepta el campo para que un cliente que
 * lo envíe no rompa, y se ignora. La sede real sale de la sesión.
 */
export const ignoredVenueIdSchema = v.optional(v.pipe(v.string(), v.trim(), v.maxLength(64)));

/** Cuerpo de `POST /api/marks`. */
export const markCreateSchema = v.strictObject({
  kind: markKindSchema,
  method: markMethodSchema,
  deviceId: deviceIdSchema,
  clientMarkedAt: v.optional(epochMsSchema),
  clientEventId: v.optional(clientEventIdSchema),
  evidence: evidenceSchema,
  venueId: ignoredVenueIdSchema,
});

/** Marca individual de `POST /api/marks/sync`. */
export const syncMarkSchema = v.strictObject({
  clientEventId: clientEventIdSchema,
  kind: markKindSchema,
  method: markMethodSchema,
  deviceId: deviceIdSchema,
  clientMarkedAt: epochMsSchema,
  evidence: evidenceSchema,
  venueId: ignoredVenueIdSchema,
});

/** Cuerpo de `POST /api/marks/sync`: como máximo 50 marcas por llamada. */
export const markSyncSchema = v.strictObject({
  marks: v.pipe(v.array(syncMarkSchema), v.maxLength(MAX_SYNC_MARKS)),
});

/** Query de `GET /api/marks`. */
export const marksQuerySchema = v.object({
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
