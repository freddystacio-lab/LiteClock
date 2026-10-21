import { describe, expect, it } from "vitest";
import type { SyncResponse } from "../src/lib/api";
import { createDeviceSecret } from "../src/lib/offline/signature";
import { createQueue } from "../src/lib/offline/queue";
import { createMemoryStore } from "../src/lib/offline/store";
import {
  applySyncResult,
  chunkMarks,
  isOutsideWindow,
  OFFLINE_WINDOW_MS,
  planSync,
  runSync,
  SYNC_BATCH_SIZE,
} from "../src/lib/offline/sync";
import type { QueuedMark } from "../src/lib/offline/types";

const HOUR = 60 * 60 * 1000;

function queued(overrides: Partial<QueuedMark> = {}): QueuedMark {
  return {
    clientEventId: "evento-1",
    kind: "entry",
    method: "pin",
    deviceId: "device-1",
    clientMarkedAt: 1_700_000_000_000,
    evidence: { pin: "1234" },
    signature: "firma",
    signedAt: 1_700_000_000_000,
    attempts: 0,
    ...overrides,
  };
}

describe("ventana de 72 horas", () => {
  it("una marca de más de 72 h queda fuera de la ventana", () => {
    const now = 1_700_000_000_000;
    expect(isOutsideWindow(now - OFFLINE_WINDOW_MS - 1000, now)).toBe(true);
  });

  it("una marca dentro de 72 h sigue siendo válida", () => {
    const now = 1_700_000_000_000;
    expect(isOutsideWindow(now - 71 * HOUR, now)).toBe(false);
    expect(isOutsideWindow(now - 72 * HOUR, now)).toBe(false);
  });

  it("el plan descarta lo vencido y avisa, y envía el resto", () => {
    const now = 1_700_000_000_000;
    const vigente = queued({ clientEventId: "vigente", clientMarkedAt: now - 2 * HOUR });
    const vencida = queued({ clientEventId: "vencida", clientMarkedAt: now - 73 * HOUR });

    const plan = planSync([vigente, vencida], now);

    expect(plan.toSend.map((mark) => mark.clientEventId)).toEqual(["vigente"]);
    expect(plan.toDiscard).toHaveLength(1);
    expect(plan.toDiscard[0]?.reason).toBe("FUERA_DE_VENTANA");
    expect(plan.notices[0]?.text).toContain("72 h");
  });
});

describe("lotes de sincronización", () => {
  it("parte la cola en lotes de máximo 50 marcas", () => {
    const marks = Array.from({ length: 120 }, (_, index) =>
      queued({ clientEventId: `e-${index}` }),
    );

    const batches = chunkMarks(marks);

    expect(batches).toHaveLength(3);
    expect(batches[0]).toHaveLength(50);
    expect(batches[1]).toHaveLength(50);
    expect(batches[2]).toHaveLength(20);
    expect(SYNC_BATCH_SIZE).toBe(50);
  });

  it("la cola vacía no genera lotes", () => {
    expect(chunkMarks([])).toEqual([]);
  });
});

describe("resultado de la sincronización", () => {
  it("acepta las marcas aceptadas y las saca de la cola", () => {
    const marks = [queued({ clientEventId: "a" }), queued({ clientEventId: "b" })];
    const response: SyncResponse = {
      accepted: [{ clientEventId: "a", id: "1", markedAt: 10, clockSkewSeconds: null }],
      rejected: [],
    };

    const outcome = applySyncResult(response, marks);

    expect(outcome.accepted).toEqual(["a"]);
    expect(outcome.retry).toEqual([]);
    expect(outcome.discarded).toEqual([]);
  });

  it("descarta con aviso la marca rechazada por ventana de 72 h", () => {
    const marks = [queued({ clientEventId: "a" })];
    const response: SyncResponse = {
      accepted: [],
      rejected: [{ clientEventId: "a", reason: "FUERA_DE_VENTANA" }],
    };

    const outcome = applySyncResult(response, marks);

    expect(outcome.discarded).toEqual([{ clientEventId: "a", reason: "FUERA_DE_VENTANA" }]);
    expect(outcome.notices[0]?.text).toBe("Una marca tenía más de 72 h y se descartó.");
  });

  it("reintenta una vez la evidencia inválida y la descarta al fallar de nuevo", () => {
    const marks = [queued({ clientEventId: "a", attempts: 0 })];
    const response: SyncResponse = {
      accepted: [],
      rejected: [{ clientEventId: "a", reason: "EVIDENCIA_INVALIDA" }],
    };

    const first = applySyncResult(response, marks);
    expect(first.retry).toHaveLength(1);
    expect(first.retry[0]?.attempts).toBe(1);
    expect(first.discarded).toEqual([]);

    const second = applySyncResult(response, first.retry);
    expect(second.retry).toEqual([]);
    expect(second.discarded).toEqual([{ clientEventId: "a", reason: "EVIDENCIA_INVALIDA" }]);
    expect(second.notices[0]?.text).toContain("descartó");
  });
});

describe("sincronización completa", () => {
  it("envía la cola en lotes, borra lo aceptado y deja lo pendiente", async () => {
    const store = createMemoryStore();
    const queue = createQueue(store);
    const secret = await createDeviceSecret();
    const now = 1_700_000_000_000;
    for (let index = 0; index < 60; index += 1) {
      await queue.enqueue(
        {
          kind: "entry",
          method: "pin",
          deviceId: "device-1",
          clientMarkedAt: now - 60_000 + index,
          evidence: { pin: "1234" },
        },
        secret,
      );
    }
    const sentSizes: number[] = [];

    const result = await runSync({
      store,
      secret,
      now: () => now,
      send: async (marks) => {
        sentSizes.push(marks.length);
        return {
          accepted: marks.map((mark) => ({
            clientEventId: mark.clientEventId,
            id: mark.clientEventId,
            markedAt: now,
            clockSkewSeconds: null,
          })),
          rejected: [],
        };
      },
    });

    expect(sentSizes).toEqual([50, 10]);
    expect(result.accepted).toBe(60);
    expect(result.pending).toBe(0);
    expect(await store.count()).toBe(0);
  });

  it("descarta la marca vencida sin enviarla y avisa", async () => {
    const store = createMemoryStore();
    const queue = createQueue(store);
    const secret = await createDeviceSecret();
    const now = 1_700_000_000_000;
    await queue.enqueue(
      {
        kind: "entry",
        method: "pin",
        deviceId: "device-1",
        clientMarkedAt: now - 73 * HOUR,
        evidence: { pin: "1234" },
      },
      secret,
    );
    let sent = 0;

    const result = await runSync({
      store,
      secret,
      now: () => now,
      send: async (marks) => {
        sent += marks.length;
        return { accepted: [], rejected: [] };
      },
    });

    expect(sent).toBe(0);
    expect(result.discarded).toBe(1);
    expect(result.notices[0]?.text).toBe("Una marca tenía más de 72 h y se descartó.");
    expect(await store.count()).toBe(0);
  });

  it("reintenta la evidencia inválida una vez y la descarta si vuelve a fallar", async () => {
    const store = createMemoryStore();
    const queue = createQueue(store);
    const secret = await createDeviceSecret();
    const now = 1_700_000_000_000;
    await queue.enqueue(
      {
        kind: "entry",
        method: "pin",
        deviceId: "device-1",
        clientMarkedAt: now,
        evidence: { pin: "0000" },
      },
      secret,
    );
    const attempts: string[][] = [];

    const result = await runSync({
      store,
      secret,
      now: () => now,
      send: async (marks) => {
        attempts.push(marks.map((mark) => mark.clientEventId));
        return {
          accepted: [],
          rejected: marks.map((mark) => ({
            clientEventId: mark.clientEventId,
            reason: "EVIDENCIA_INVALIDA" as const,
          })),
        };
      },
    });

    expect(attempts).toHaveLength(2);
    expect(result.discarded).toBe(1);
    expect(result.pending).toBe(0);
    expect(await store.count()).toBe(0);
  });

  it("conserva la cola cuando el servidor no responde", async () => {
    const store = createMemoryStore();
    const queue = createQueue(store);
    const secret = await createDeviceSecret();
    const now = 1_700_000_000_000;
    await queue.enqueue(
      {
        kind: "exit",
        method: "pin",
        deviceId: "device-1",
        clientMarkedAt: now,
        evidence: { pin: "1234" },
      },
      secret,
    );

    const result = await runSync({
      store,
      secret,
      now: () => now,
      send: async () => {
        throw new Error("No hay conexión con el servidor.");
      },
    });

    expect(result.error).toBe("No hay conexión con el servidor.");
    expect(result.pending).toBe(1);
    expect(await store.count()).toBe(1);
  });

  it("no envía una marca alterada fuera de la app", async () => {
    const store = createMemoryStore();
    const queue = createQueue(store);
    const secret = await createDeviceSecret();
    const now = 1_700_000_000_000;
    const mark = await queue.enqueue(
      {
        kind: "entry",
        method: "pin",
        deviceId: "device-1",
        clientMarkedAt: now,
        evidence: { pin: "1234" },
      },
      secret,
    );
    await store.put({ ...mark, deviceId: "dispositivo-ajeno" });
    let sent = 0;

    const result = await runSync({
      store,
      secret,
      now: () => now,
      send: async (marks) => {
        sent += marks.length;
        return { accepted: [], rejected: [] };
      },
    });

    expect(sent).toBe(0);
    expect(result.discarded).toBe(1);
    expect(await store.count()).toBe(0);
  });
});
