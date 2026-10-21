/** Tipos de la cola offline. */
import type { MarkEvidence, MarkKind, MarkMethod } from "../api";

/**
 * Marca guardada en el dispositivo mientras no hay red.
 *
 * `signature` es el HMAC-SHA256 del payload con el secreto del dispositivo: permite
 * detectar que la cola fue alterada fuera de la app.
 */
export type QueuedMark = {
  clientEventId: string;
  kind: MarkKind;
  method: MarkMethod;
  deviceId: string;
  clientMarkedAt: number;
  evidence: MarkEvidence;
  signature: string;
  signedAt: number;
  /** Intentos fallidos por evidencia inválida. Una marca se reintenta solo una vez. */
  attempts: number;
};

/** Datos que se encolan; el resto de campos los calcula la app. */
export type QueueInput = {
  kind: MarkKind;
  method: MarkMethod;
  deviceId: string;
  clientMarkedAt: number;
  evidence: MarkEvidence;
};
