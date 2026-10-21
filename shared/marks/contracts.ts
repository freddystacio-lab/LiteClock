// Contratos de marcado: métodos, garantías, límites y formas de evidencia.
// Este módulo es lógica pura: no toca la base ni el reloj del sistema.

export const MARK_KINDS = ["entry", "exit"] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

export const MARK_METHODS = ["passkey", "qr_biometric", "pin"] as const;
export type MarkMethod = (typeof MARK_METHODS)[number];

export const ASSURANCE_LEVELS = ["high", "medium", "low"] as const;
export type Assurance = (typeof ASSURANCE_LEVELS)[number];

/**
 * Correspondencia exacta entre método y garantía. La base la garantiza con
 * `marks_method_assurance_check`: cambiarla aquí exige cambiar el check.
 */
export const METHOD_ASSURANCE: Record<MarkMethod, Assurance> = {
  passkey: "high",
  qr_biometric: "medium",
  pin: "low",
};

export function assuranceFor(method: MarkMethod): Assurance {
  return METHOD_ASSURANCE[method];
}

/** Ventana de sincronización offline: 72 h desde la marca del cliente. */
export const OFFLINE_WINDOW_HOURS = 72;
export const OFFLINE_WINDOW_MS = OFFLINE_WINDOW_HOURS * 60 * 60 * 1000;

/** Máximo de marcas por llamada de `POST /api/marks/sync`. */
export const MAX_SYNC_MARKS = 50;

/** Desviación de reloj (segundos) a partir de la cual la marca queda anotada. */
export const MAX_SKEW_SECONDS = 300;

/** Intentos de PIN fallidos a partir de los cuales se bloquea la credencial. */
export const PIN_MAX_FAILED_ATTEMPTS = 5;

/** Minutos de bloqueo tras superar los intentos permitidos. */
export const PIN_LOCK_MINUTES = 15;

export type PasskeyEvidence = {
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  userHandle?: string;
};

export type QrEvidence = {
  qrToken: string;
  userVerified: boolean;
  authenticatorAttachment?: string;
};

export type PinEvidence = {
  pin: string;
};

export type MarkEvidence = PasskeyEvidence | QrEvidence | PinEvidence;

/** Motivos de rechazo en la sincronización offline. */
export const SYNC_REJECT_REASONS = ["FUERA_DE_VENTANA", "EVIDENCIA_INVALIDA"] as const;
export type SyncRejectReason = (typeof SYNC_REJECT_REASONS)[number];

/** Vista de una marca tal como la devuelve la API. */
export type MarkView = {
  id: string;
  venueId: string;
  staffId: string;
  kind: MarkKind;
  method: MarkMethod;
  assurance: Assurance;
  markedAt: number;
  clientMarkedAt: number | null;
  clockSkewSeconds: number | null;
  offline: boolean;
  clientEventId: string | null;
  deviceId: string | null;
  note: string | null;
};

/** Respuesta de marca (creada o recuperada por idempotencia). */
export type MarkResponse = {
  id: string;
  kind: MarkKind;
  method: MarkMethod;
  assurance: Assurance;
  markedAt: number;
  offline: boolean;
  clockSkewSeconds: number | null;
};
