import { MAX_SKEW_SECONDS } from "./contracts";

/**
 * Desviación de reloj en segundos: `marked_at - client_marked_at`.
 * Puede ser negativa (el reloj del cliente va adelantado). Sin marca del cliente
 * no hay desviación que informar.
 */
export function clockSkewSeconds(
  markedAt: number,
  clientMarkedAt: number | null | undefined,
): number | null {
  if (clientMarkedAt === null || clientMarkedAt === undefined) return null;
  return Math.round((markedAt - clientMarkedAt) / 1000);
}

/** true cuando la desviación absoluta supera el límite de 300 s. */
export function exceedsSkewLimit(skewSeconds: number | null): boolean {
  return skewSeconds !== null && Math.abs(skewSeconds) > MAX_SKEW_SECONDS;
}

/** Nota que describe la desviación de reloj para que el supervisor la revise. */
export function skewNote(skewSeconds: number): string {
  const direction = skewSeconds > 0 ? "adelantado" : "retrasado";
  return `Desviación de reloj del dispositivo: ${Math.abs(skewSeconds)} s ${direction}. La marca requiere revisión del supervisor.`;
}
