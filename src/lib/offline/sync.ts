/**
 * Sincronización de la cola offline.
 *
 * Reglas de la tarjeta 04:
 * - `POST /api/marks/sync` con lotes de máximo 50 marcas.
 * - Las marcas aceptadas se borran de la cola.
 * - Las marcas rechazadas por `FUERA_DE_VENTANA` se borran y se avisa al usuario.
 * - Las marcas rechazadas por `EVIDENCIA_INVALIDA` se reintentan una sola vez; si vuelven
 *   a fallar se descartan con aviso.
 */
import type { SyncMark, SyncResponse } from "../api";
import type { MarkStore } from "./store";
import { markPayload, verifyPayload } from "./signature";
import type { QueuedMark } from "./types";

/** Ventana de 72 h para aceptar marcas creadas sin conexión. */
export const OFFLINE_WINDOW_HOURS = 72;
export const OFFLINE_WINDOW_MS = OFFLINE_WINDOW_HOURS * 60 * 60 * 1000;
/** Tamaño máximo de un lote de sincronización. */
export const SYNC_BATCH_SIZE = 50;
/** Una marca con evidencia inválida se reintenta una única vez. */
export const MAX_EVIDENCE_ATTEMPTS = 1;

export type DiscardReason = "FUERA_DE_VENTANA" | "EVIDENCIA_INVALIDA" | "FIRMA_INVALIDA";

export type SyncNotice = { tone: "aviso" | "error" | "info"; text: string };

/** `true` cuando la marca es más antigua que la ventana de 72 h. */
export function isOutsideWindow(clientMarkedAt: number, nowMs: number): boolean {
  return nowMs - clientMarkedAt > OFFLINE_WINDOW_MS;
}

/** Parte una lista en lotes de tamaño máximo `size`. */
export function chunkMarks<T>(marks: T[], size: number = SYNC_BATCH_SIZE): T[][] {
  if (size <= 0) throw new Error("El tamaño del lote debe ser mayor que cero.");
  const batches: T[][] = [];
  for (let index = 0; index < marks.length; index += size) {
    batches.push(marks.slice(index, index + size));
  }
  return batches;
}

export type SyncPlan = {
  /** Marcas que se van a enviar al servidor. */
  toSend: QueuedMark[];
  /** Marcas que se descartan antes de enviar, con su motivo. */
  toDiscard: { mark: QueuedMark; reason: DiscardReason }[];
  notices: SyncNotice[];
};

/**
 * Decide qué marcas se envían y cuáles se descartan por antigüedad.
 * La comprobación de la firma se hace aparte porque necesita el secreto del dispositivo.
 */
export function planSync(marks: QueuedMark[], nowMs: number): SyncPlan {
  const toSend: QueuedMark[] = [];
  const toDiscard: { mark: QueuedMark; reason: DiscardReason }[] = [];
  for (const mark of marks) {
    if (isOutsideWindow(mark.clientMarkedAt, nowMs)) {
      toDiscard.push({ mark, reason: "FUERA_DE_VENTANA" });
    } else {
      toSend.push(mark);
    }
  }
  const notices: SyncNotice[] = [];
  if (toDiscard.length > 0) {
    notices.push({
      tone: "aviso",
      text: "Una marca tenía más de 72 h y se descartó.",
    });
  }
  return { toSend, toDiscard, notices };
}

export type SyncOutcome = {
  /** Marcas aceptadas: se borran de la cola. */
  accepted: string[];
  /** Marcas con evidencia inválida que se reintentan una vez. */
  retry: QueuedMark[];
  /** Marcas descartadas con su motivo. */
  discarded: { clientEventId: string; reason: DiscardReason }[];
  notices: SyncNotice[];
};

/** Traduce la respuesta del servidor a las acciones sobre la cola. */
export function applySyncResult(response: SyncResponse, queued: QueuedMark[]): SyncOutcome {
  const byId = new Map(queued.map((mark) => [mark.clientEventId, mark]));
  const accepted: string[] = [];
  const retry: QueuedMark[] = [];
  const discarded: { clientEventId: string; reason: DiscardReason }[] = [];
  const notices: SyncNotice[] = [];

  for (const item of response.accepted ?? []) {
    if (byId.has(item.clientEventId)) accepted.push(item.clientEventId);
  }

  for (const item of response.rejected ?? []) {
    const mark = byId.get(item.clientEventId);
    if (!mark) continue;
    if (item.reason === "FUERA_DE_VENTANA") {
      discarded.push({ clientEventId: item.clientEventId, reason: "FUERA_DE_VENTANA" });
      notices.push({ tone: "aviso", text: "Una marca tenía más de 72 h y se descartó." });
      continue;
    }
    if ((mark.attempts ?? 0) < MAX_EVIDENCE_ATTEMPTS) {
      retry.push({ ...mark, attempts: (mark.attempts ?? 0) + 1 });
      continue;
    }
    discarded.push({ clientEventId: item.clientEventId, reason: "EVIDENCIA_INVALIDA" });
    notices.push({
      tone: "error",
      text: "Una marca no pudo validarse dos veces y se descartó.",
    });
  }

  return { accepted, retry, discarded, notices };
}

/** Convierte una marca de la cola en el cuerpo que espera `POST /api/marks/sync`. */
export function toSyncMark(mark: QueuedMark): SyncMark {
  return {
    clientEventId: mark.clientEventId,
    kind: mark.kind,
    method: mark.method,
    deviceId: mark.deviceId,
    clientMarkedAt: mark.clientMarkedAt,
    evidence: mark.evidence,
  };
}

export type SyncRunOptions = {
  store: MarkStore;
  secret: CryptoKey;
  /** Envía un lote al servidor. */
  send: (marks: SyncMark[]) => Promise<SyncResponse>;
  /** Reloj, inyectable para los tests. */
  now?: () => number;
};

export type SyncRunResult = {
  /** Marcas enviadas al servidor. */
  sent: number;
  /** Marcas aceptadas por el servidor. */
  accepted: number;
  /** Marcas descartadas. */
  discarded: number;
  /** Marcas que quedan en la cola. */
  pending: number;
  notices: SyncNotice[];
  /** Mensaje de error si la sincronización no pudo terminar. */
  error: string | null;
};

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "No se pudo sincronizar la cola.";
}

/**
 * Envía la cola al servidor: descarta lo vencido, manda lotes de 50, borra lo aceptado,
 * reintenta una vez la evidencia inválida y descarta lo que vuelve a fallar.
 */
export async function runSync(options: SyncRunOptions): Promise<SyncRunResult> {
  const now = options.now ?? (() => Date.now());
  const notices: SyncNotice[] = [];
  let sent = 0;
  let accepted = 0;
  let discarded = 0;

  const queued = await options.store.list();
  const plan = planSync(queued, now());
  for (const item of plan.toDiscard) {
    await options.store.remove(item.mark.clientEventId);
    discarded += 1;
  }
  notices.push(...plan.notices);

  // Una marca alterada fuera de la app no se envía: se descarta con aviso.
  const sendable: QueuedMark[] = [];
  for (const mark of plan.toSend) {
    const valid = await verifyPayload(options.secret, markPayload(mark), mark.signature);
    if (valid) {
      sendable.push(mark);
    } else {
      await options.store.remove(mark.clientEventId);
      discarded += 1;
      notices.push({ tone: "error", text: "Una marca alterada en el dispositivo se descartó." });
    }
  }

  const fail = async (message: string): Promise<SyncRunResult> => ({
    sent,
    accepted,
    discarded,
    pending: await options.store.count(),
    notices,
    error: message,
  });

  for (const batch of chunkMarks(sendable)) {
    let response: SyncResponse;
    try {
      response = await options.send(batch.map(toSyncMark));
      sent += batch.length;
    } catch (error) {
      return fail(errorMessage(error));
    }

    const outcome = applySyncResult(response, batch);
    for (const clientEventId of outcome.accepted) {
      await options.store.remove(clientEventId);
      accepted += 1;
    }
    for (const item of outcome.discarded) {
      await options.store.remove(item.clientEventId);
      discarded += 1;
    }
    notices.push(...outcome.notices);

    if (outcome.retry.length === 0) continue;

    // Reintento único de la evidencia inválida.
    for (const mark of outcome.retry) await options.store.put(mark);
    let retryResponse: SyncResponse;
    try {
      retryResponse = await options.send(outcome.retry.map(toSyncMark));
      sent += outcome.retry.length;
    } catch (error) {
      return fail(errorMessage(error));
    }
    const retryOutcome = applySyncResult(retryResponse, outcome.retry);
    for (const clientEventId of retryOutcome.accepted) {
      await options.store.remove(clientEventId);
      accepted += 1;
    }
    for (const item of retryOutcome.discarded) {
      await options.store.remove(item.clientEventId);
      discarded += 1;
    }
    notices.push(...retryOutcome.notices);
    for (const mark of retryOutcome.retry) await options.store.put(mark);
  }

  return {
    sent,
    accepted,
    discarded,
    pending: await options.store.count(),
    notices,
    error: null,
  };
}
