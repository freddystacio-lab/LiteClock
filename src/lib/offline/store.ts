/**
 * Almacén de la cola de marcas.
 *
 * La cola se define sobre esta interfaz para que la lógica sea comprobable sin
 * navegador: `idb.ts` implementa el almacén real en IndexedDB y `memoryStore` sirve
 * para los tests unitarios.
 */
import type { QueuedMark } from "./types";

export interface MarkStore {
  /** Inserta o reemplaza una marca (la clave es `clientEventId`). */
  put(mark: QueuedMark): Promise<void>;
  /** Borra una marca por su `clientEventId`. */
  remove(clientEventId: string): Promise<void>;
  /** Lista todas las marcas, de la más antigua a la más reciente. */
  list(): Promise<QueuedMark[]>;
  /** Número de marcas en cola. */
  count(): Promise<number>;
}

/** Almacén en memoria. Solo para tests y para environments sin IndexedDB. */
export function createMemoryStore(): MarkStore {
  const marks = new Map<string, QueuedMark>();
  return {
    async put(mark) {
      marks.set(mark.clientEventId, mark);
    },
    async remove(clientEventId) {
      marks.delete(clientEventId);
    },
    async list() {
      return [...marks.values()].sort((a, b) => a.clientMarkedAt - b.clientMarkedAt);
    },
    async count() {
      return marks.size;
    },
  };
}
