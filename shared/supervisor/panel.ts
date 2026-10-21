// Lógica pura del panel de supervisor: distintivos de atención, filtro "solo
// llamativas" y aplicación de una corrección a una marca.
// Este módulo no toca la base ni el reloj: la parte de persistencia vive en
// `routes/api/supervisor/_supervisor.ts`.

import { MAX_SKEW_SECONDS, type Assurance, type MarkKind } from "../marks/contracts";

/** Máximo de marcas por respuesta, igual que en el resto de la API. */
export const MAX_SUPERVISOR_MARKS = 500;

/** Máximo de correcciones por respuesta (el mismo tope que las marcas). */
export const MAX_SUPERVISOR_CORRECTIONS = 500;

/** `device_id` fijo de una marca creada en behalf por un supervisor. */
export const BEHALF_DEVICE_ID = "behalf";

/**
 * Garantía de una marca en behalf: nunca supera `low`. La base lo exige con
 * `marks_method_assurance_check` (pin → low); aquí se fija por contrato.
 */
export const BEHALF_ASSURANCE: Assurance = "low";

export const BEHALF_METHOD = "pin" as const;

/** Desviación de reloj (segundos) que marca la marca como llamativa. */
export const SUPERVISOR_SKEW_SECONDS = MAX_SKEW_SECONDS;

/** Qué requiere atención en una marca: garantía baja, offline, reloj desviado o behalf. */
export type MarkFlags = {
  /** Marca hecha sin conexión Guarantee visible: siempre llamativa. */
  offline: boolean;
  /** Marca creada en behalf por un supervisor. */
  behalf: boolean;
  /** Desviación de reloj mayor a 5 min. */
  skew: boolean;
  /** Garantía baja (método PIN). */
  lowAssurance: boolean;
};

type FlaggableMark = {
  offline: boolean;
  clockSkewSeconds: number | null;
  createdByStaffId: string | null;
  deviceId: string | null;
  assurance: Assurance;
};

export function markFlags(mark: FlaggableMark): MarkFlags {
  const skew = Math.abs(mark.clockSkewSeconds ?? 0);
  return {
    offline: mark.offline,
    behalf: mark.createdByStaffId !== null || mark.deviceId === BEHALF_DEVICE_ID,
    skew: skew > SUPERVISOR_SKEW_SECONDS,
    lowAssurance: mark.assurance === "low",
  };
}

/** `true` cuando la marca necesita atención según el objetivo de la tarjeta. */
export function isFlagged(flags: MarkFlags): boolean {
  return flags.offline || flags.behalf || flags.skew || flags.lowAssurance;
}

/** Valores que una corrección puede cambiar de una marca. */
export type NewMarkValues = {
  markedAt?: number;
  kind?: MarkKind;
};

/** Una corrección sin ningún cambio no corrige nada: se rechaza antes de guardar. */
export function hasPendingChange(newValues: NewMarkValues): boolean {
  return newValues.markedAt !== undefined || newValues.kind !== undefined;
}

/** Campos no vacíos de `previous_values` según lo que pide la corrección. */
export function previousValuesFor(
  mark: { markedAt: number; kind: MarkKind },
  newValues: NewMarkValues,
): NewMarkValues {
  const previous: NewMarkValues = {};
  if (newValues.markedAt !== undefined) previous["markedAt"] = mark.markedAt;
  if (newValues.kind !== undefined) previous["kind"] = mark.kind;
  return previous;
}

/**
 * Valores a escribir en la marca al aprobar. Devuelve `null` si el cuerpo del
 * cambio no es aplicable (no cambia nada): la llamada responde 400.
 */
export function valuesToApply(
  mark: { markedAt: number; kind: MarkKind },
  newValues: NewMarkValues,
): { markedAt?: number; kind?: MarkKind } | null {
  if (!hasPendingChange(newValues)) return null;
  const applied: { markedAt?: number; kind?: MarkKind } = {};
  if (newValues.markedAt !== undefined) applied["markedAt"] = newValues.markedAt;
  if (newValues.kind !== undefined) applied["kind"] = newValues.kind;
  return applied;
}
