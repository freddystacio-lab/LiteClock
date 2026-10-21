/**
 * Implementación de la cola en IndexedDB.
 *
 * Base: `liteclock-offline`. Almacén `marks` con clave `clientEventId` (UUID v4).
 * Además se guardan el perfil del dispositivo (ajustes) y el secreto HMAC no exportable,
 * porque una `CryptoKey` sí se puede guardar con structured clone pero no se puede
 * exportar.
 */
import type { MarkStore } from "./store";
import type { QueuedMark } from "./types";
import { createDeviceSecret, DEVICE_SECRET_ID } from "./signature";

export const DB_NAME = "liteclock-offline";
export const DB_VERSION = 1;
export const MARKS_STORE = "marks";
export const SETTINGS_STORE = "settings";
export const KEYS_STORE = "keys";

function indexedDbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

let dbPromise: Promise<IDBDatabase> | null = null;

/** Abre (o crea) la base de la cola offline. */
export function openOfflineDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MARKS_STORE)) {
        db.createObjectStore(MARKS_STORE, { keyPath: "clientEventId" });
      }
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) {
        db.createObjectStore(SETTINGS_STORE, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(KEYS_STORE)) {
        db.createObjectStore(KEYS_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("No se pudo abrir la base local."));
    request.onblocked = () => reject(new Error("La base local está bloqueada por otra pestaña."));
  });
  return dbPromise;
}

function requestAsPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Error de IndexedDB."));
  });
}

/** Almacén de marcas en IndexedDB. */
export function createIndexedDbStore(): MarkStore {
  return {
    async put(mark: QueuedMark) {
      const db = await openOfflineDb();
      const transaction = db.transaction(MARKS_STORE, "readwrite");
      transaction.objectStore(MARKS_STORE).put(mark);
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error("Error de IndexedDB."));
        transaction.onabort = () => reject(transaction.error ?? new Error("Error de IndexedDB."));
      });
    },
    async remove(clientEventId: string) {
      const db = await openOfflineDb();
      const transaction = db.transaction(MARKS_STORE, "readwrite");
      transaction.objectStore(MARKS_STORE).delete(clientEventId);
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error("Error de IndexedDB."));
        transaction.onabort = () => reject(transaction.error ?? new Error("Error de IndexedDB."));
      });
    },
    async list() {
      const db = await openOfflineDb();
      const transaction = db.transaction(MARKS_STORE, "readonly");
      const marks = await requestAsPromise(
        transaction.objectStore(MARKS_STORE).getAll() as IDBRequest<QueuedMark[]>,
      );
      return marks.sort((a, b) => a.clientMarkedAt - b.clientMarkedAt);
    },
    async count() {
      const db = await openOfflineDb();
      const transaction = db.transaction(MARKS_STORE, "readonly");
      return requestAsPromise(transaction.objectStore(MARKS_STORE).count());
    },
  };
}

/** Lee un ajuste local del dispositivo. */
export async function readDeviceSetting<T>(key: string): Promise<T | undefined> {
  if (!indexedDbAvailable()) return undefined;
  const db = await openOfflineDb();
  const transaction = db.transaction(SETTINGS_STORE, "readonly");
  const row = await requestAsPromise(
    transaction.objectStore(SETTINGS_STORE).get(key) as IDBRequest<
      { key: string; value: T } | undefined
    >,
  );
  return row?.value;
}

/** Guarda un ajuste local del dispositivo. */
export async function writeDeviceSetting<T>(key: string, value: T): Promise<void> {
  if (!indexedDbAvailable()) return;
  const db = await openOfflineDb();
  const transaction = db.transaction(SETTINGS_STORE, "readwrite");
  transaction.objectStore(SETTINGS_STORE).put({ key, value });
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Error de IndexedDB."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Error de IndexedDB."));
  });
}

/** Devuelve el secreto del dispositivo, creándolo la primera vez. */
export async function getDeviceSecret(): Promise<CryptoKey> {
  const db = await openOfflineDb();
  const readTransaction = db.transaction(KEYS_STORE, "readonly");
  const row = await requestAsPromise(
    readTransaction.objectStore(KEYS_STORE).get(DEVICE_SECRET_ID) as IDBRequest<
      { id: string; key: CryptoKey } | undefined
    >,
  );
  if (row?.key) return row.key;
  const secret = await createDeviceSecret();
  const writeTransaction = db.transaction(KEYS_STORE, "readwrite");
  writeTransaction.objectStore(KEYS_STORE).put({ id: DEVICE_SECRET_ID, key: secret });
  await new Promise<void>((resolve, reject) => {
    writeTransaction.oncomplete = () => resolve();
    writeTransaction.onerror = () =>
      reject(writeTransaction.error ?? new Error("Error de IndexedDB."));
    writeTransaction.onabort = () =>
      reject(writeTransaction.error ?? new Error("Error de IndexedDB."));
  });
  return secret;
}
