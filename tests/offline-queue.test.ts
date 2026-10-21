import { describe, expect, it } from "vitest";
import { createQueue } from "../src/lib/offline/queue";
import { createMemoryStore } from "../src/lib/offline/store";
import { createDeviceSecret, markPayload, verifyPayload } from "../src/lib/offline/signature";
import { isUuidV4 } from "../src/lib/id";
import type { QueueInput } from "../src/lib/offline/types";

function input(overrides: Partial<QueueInput> = {}): QueueInput {
  return {
    kind: "entry",
    method: "pin",
    deviceId: "device-1",
    clientMarkedAt: 1_700_000_000_000,
    evidence: { pin: "1234" },
    ...overrides,
  };
}

describe("cola offline", () => {
  it("encola una marca con identificador de cliente, firma y contador en cero", async () => {
    const store = createMemoryStore();
    const queue = createQueue(store);
    const secret = await createDeviceSecret();

    const mark = await queue.enqueue(input(), secret);

    expect(isUuidV4(mark.clientEventId)).toBe(true);
    expect(mark.kind).toBe("entry");
    expect(mark.method).toBe("pin");
    expect(mark.deviceId).toBe("device-1");
    expect(mark.clientMarkedAt).toBe(1_700_000_000_000);
    expect(mark.attempts).toBe(0);
    expect(mark.signature.length).toBeGreaterThan(0);
    expect(await queue.count()).toBe(1);
  });

  it("descolla una marca por su identificador de cliente", async () => {
    const store = createMemoryStore();
    const queue = createQueue(store);
    const secret = await createDeviceSecret();

    const mark = await queue.enqueue(input(), secret);
    await queue.remove(mark.clientEventId);

    expect(await queue.count()).toBe(0);
    expect(await queue.list()).toEqual([]);
  });

  it("conserva las marcas en orden de más antigua a más reciente", async () => {
    const store = createMemoryStore();
    const queue = createQueue(store);
    const secret = await createDeviceSecret();

    await queue.enqueue(input({ clientMarkedAt: 300 }), secret);
    await queue.enqueue(input({ clientMarkedAt: 100 }), secret);
    await queue.enqueue(input({ clientMarkedAt: 200 }), secret);

    const marks = await queue.list();
    expect(marks.map((mark) => mark.clientMarkedAt)).toEqual([100, 200, 300]);
  });

  it("la firma de la cola se puede verificar con el secreto del dispositivo", async () => {
    const store = createMemoryStore();
    const queue = createQueue(store);
    const secret = await createDeviceSecret();

    const mark = await queue.enqueue(input(), secret);

    expect(await verifyPayload(secret, markPayload(mark), mark.signature)).toBe(true);
  });

  it("una marca alterada no valida la firma", async () => {
    const store = createMemoryStore();
    const queue = createQueue(store);
    const secret = await createDeviceSecret();

    const mark = await queue.enqueue(input(), secret);
    const altered = { ...mark, deviceId: "otro-dispositivo" };

    expect(await verifyPayload(secret, markPayload(altered), mark.signature)).toBe(false);
  });
});
