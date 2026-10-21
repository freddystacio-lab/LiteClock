/**
 * Cola offline y estado de conexión de la app.
 *
 * La cola vive en IndexedDB (`liteclock-offline`) y cada marca se firma con el secreto
 * del dispositivo. Cuando vuelve la conexión se sincroniza en lotes de 50.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { syncMarks } from "../lib/api";
import { isOnline, subscribeToConnection } from "../lib/network";
import { createIndexedDbStore, getDeviceSecret } from "../lib/offline/idb";
import { createQueue, type MarkQueue } from "../lib/offline/queue";
import { runSync, type SyncNotice } from "../lib/offline/sync";
import type { MarkStore } from "../lib/offline/store";
import type { QueueInput, QueuedMark } from "../lib/offline/types";

export type OfflineContextValue = {
  /** `true` cuando el dispositivo cree que hay red. */
  online: boolean;
  /** Marcas esperando por enviarse. */
  pending: number;
  /** Avisos que la app debe mostrar (descarte por 72 h, por ejemplo). */
  notices: SyncNotice[];
  /** `true` cuando la cola local ya está lista. */
  ready: boolean;
  enqueue: (input: QueueInput) => Promise<QueuedMark>;
  sync: () => Promise<void>;
  addNotice: (notice: SyncNotice) => void;
  dismissNotice: (index: number) => void;
};

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function OfflineProvider({ children }: { children: ReactNode }) {
  const [online, setOnline] = useState(() => isOnline());
  const [pending, setPending] = useState(0);
  const [notices, setNotices] = useState<SyncNotice[]>([]);
  const [ready, setReady] = useState(false);
  const storeRef = useRef<MarkStore | null>(null);
  const queueRef = useRef<MarkQueue | null>(null);
  const secretRef = useRef<CryptoKey | null>(null);
  const syncingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const store = createIndexedDbStore();
        const secret = await getDeviceSecret();
        if (cancelled) return;
        storeRef.current = store;
        secretRef.current = secret;
        queueRef.current = createQueue(store);
        setPending(await store.count());
      } catch {
        // Sin IndexedDB la app sigue funcionando, pero sin cola offline.
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => subscribeToConnection(setOnline), []);

  const enqueue = useCallback(async (input: QueueInput) => {
    const queue = queueRef.current;
    const secret = secretRef.current;
    if (!queue || !secret) {
      throw new Error("Este dispositivo no tiene almacenamiento local para la cola.");
    }
    const mark = await queue.enqueue(input, secret);
    setPending(await queue.count());
    return mark;
  }, []);

  const sync = useCallback(async () => {
    const store = storeRef.current;
    const secret = secretRef.current;
    if (!store || !secret || syncingRef.current) return;
    syncingRef.current = true;
    try {
      const result = await runSync({ store, secret, send: syncMarks });
      setPending(result.pending);
      if (result.notices.length > 0) setNotices((current) => [...current, ...result.notices]);
      const failure = result.error;
      if (failure) {
        setNotices((current) => [...current, { tone: "error", text: failure }]);
      }
    } finally {
      syncingRef.current = false;
    }
  }, []);

  const addNotice = useCallback((notice: SyncNotice) => {
    setNotices((current) => [...current, notice]);
  }, []);

  const dismissNotice = useCallback((index: number) => {
    setNotices((current) => current.filter((_, position) => position !== index));
  }, []);

  const value = useMemo<OfflineContextValue>(
    () => ({ online, pending, notices, ready, enqueue, sync, addNotice, dismissNotice }),
    [online, pending, notices, ready, enqueue, sync, addNotice, dismissNotice],
  );

  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}

export function useOffline(): OfflineContextValue {
  const value = useContext(OfflineContext);
  if (!value) throw new Error("useOffline debe usarse dentro de OfflineProvider.");
  return value;
}
