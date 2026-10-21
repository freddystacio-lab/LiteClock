// Reglas de la sincronización offline.

import { OFFLINE_WINDOW_MS } from "./contracts";

/** true cuando la marca del cliente es más antigua que la ventana de 72 h. */
export function isOutsideOfflineWindow(now: number, clientMarkedAt: number): boolean {
  return now - clientMarkedAt > OFFLINE_WINDOW_MS;
}

/** Minutos que le quedan a una marca para entrar por la ventana de 72 h. */
export function remainingOfflineMinutes(now: number, clientMarkedAt: number): number {
  const remaining = OFFLINE_WINDOW_MS - (now - clientMarkedAt);
  return remaining <= 0 ? 0 : Math.floor(remaining / 60_000);
}
