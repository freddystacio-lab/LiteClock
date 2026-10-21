/**
 * Cola de marcas sin conexión.
 *
 * La cola se define sobre `MarkStore` para que la lógica sea comprobable sin
 * navegador: `idb.ts` guarda en IndexedDB y `createMemoryStore` sirve para los tests.
 */
import { uuidV4 } from "../id";
import type { MarkStore } from "./store";
import { markPayload, signPayload } from "./signature";
import type { QueueInput, QueuedMark } from "./types";

export type MarkQueue = {
  /** Encola una marca: le asigna `clientEventId`, la firma y la guarda. */
  enqueue(input: QueueInput, secret: CryptoKey): Promise<QueuedMark>;
  /** Inserta o reemplaza una marca ya construida. */
  save(mark: QueuedMark): Promise<void>;
  /** Lista la cola, de la más antigua a la más reciente. */
  list(): Promise<QueuedMark[]>;
  /** Borra una marca de la cola. */
  remove(clientEventId: string): Promise<void>;
  /** Número de marcas en cola. */
  count(): Promise<number>;
};

export function createQueue(store: MarkStore): MarkQueue {
  return {
    async enqueue(input: QueueInput, secret: CryptoKey) {
      const mark: QueuedMark = {
        clientEventId: uuidV4(),
        kind: input.kind,
        method: input.method,
        deviceId: input.deviceId,
        clientMarkedAt: input.clientMarkedAt,
        evidence: input.evidence,
        signature: "",
        signedAt: Date.now(),
        attempts: 0,
      };
      mark.signature = await signPayload(secret, markPayload(mark));
      await store.put(mark);
      return mark;
    },
    async save(mark: QueuedMark) {
      await store.put(mark);
    },
    async list() {
      return store.list();
    },
    async remove(clientEventId: string) {
      await store.remove(clientEventId);
    },
    async count() {
      return store.count();
    },
  };
}
