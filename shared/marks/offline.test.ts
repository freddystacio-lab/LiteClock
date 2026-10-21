import { describe, expect, it } from "vitest";
import { isOutsideOfflineWindow, remainingOfflineMinutes } from "./offline";
import { MAX_SYNC_MARKS, OFFLINE_WINDOW_HOURS } from "./contracts";

const now = 1_700_000_000_000;

describe("ventana offline de 72 h", () => {
  it("acepta una marca reciente", () => {
    expect(isOutsideOfflineWindow(now, now - 60_000)).toBe(false);
  });

  it("acepta una marca justo dentro de la ventana", () => {
    expect(isOutsideOfflineWindow(now, now - OFFLINE_WINDOW_HOURS * 3_600_000)).toBe(false);
  });

  it("rechaza una marca más antigua que la ventana", () => {
    expect(isOutsideOfflineWindow(now, now - OFFLINE_WINDOW_HOURS * 3_600_000 - 1)).toBe(true);
  });

  it("informa los minutos restantes", () => {
    expect(remainingOfflineMinutes(now, now - 60_000)).toBe(72 * 60 - 1);
    expect(remainingOfflineMinutes(now, now - OFFLINE_WINDOW_HOURS * 3_600_000 - 1)).toBe(0);
  });

  it("acepta como máximo 50 marcas por llamada", () => {
    expect(MAX_SYNC_MARKS).toBe(50);
  });
});
