// Idempotencia: una marca con el mismo `clientEventId` no se crea dos veces.

import type { MarkResponse, MarkView } from "./contracts";

export const MARK_CREATED_STATUS = 201;
export const MARK_IDEMPOTENT_STATUS = 200;

/** Forma pública de una marca en la respuesta de la API. */
export function markResponse(mark: MarkView): MarkResponse {
  return {
    id: mark.id,
    kind: mark.kind,
    method: mark.method,
    assurance: mark.assurance,
    markedAt: mark.markedAt,
    offline: mark.offline,
    clockSkewSeconds: mark.clockSkewSeconds,
  };
}

/** true cuando ya existe una marca con ese `clientEventId`: se devuelve la misma. */
export function isIdempotentReplay(existing: MarkView | null | undefined): boolean {
  return existing !== null && existing !== undefined;
}

/**
 * Una marca existente solo se devuelve a quien la creó: otro trabajador que
 * reutilice el identificador recibe un conflicto, nunca la marca ajena.
 */
export function isSameOwner(existing: MarkView, staffId: string, venueId: string): boolean {
  return existing.staffId === staffId && existing.venueId === venueId;
}
