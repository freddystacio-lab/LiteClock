/**
 * Reglas de la pantalla QR del local (tarjeta 05).
 *
 * El contrato fija la vida del token en 60 s y la renovación en la mitad. Aquí
 * viven las constantes y las cuentas puras para que la pantalla, sus pruebas y
 * el mensaje de cuenta regresiva usen los mismos números.
 */

/** Ruta de la pantalla QR del local. */
export const VENUE_QR_PATH = "/venue/qr";

/** Vida del token QR: 60 s, según el contrato de `POST /api/qr/issue`. */
export const QR_TOKEN_TTL_MS = 60_000;

/** La pantalla renueva el token a la mitad de su vida. */
export const QR_TOKEN_REFRESH_MS = 30_000;

/**
 * Momento en que caduca el token según el reloj del navegador.
 *
 * La cuenta regresiva se mide con el reloj local porque el del teléfono puede
 * estar desfasado: el token caduca igual en el servidor, que es quien decide.
 */
export function localDeadline(receivedAt: number): number {
  return receivedAt + QR_TOKEN_TTL_MS;
}

/** Segundos que faltan para que caduque el token, redondeados hacia arriba. */
export function remainingSeconds(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** Agrupa el token en bloques legibles a distancia. */
export function groupToken(token: string, size = 8): string {
  const blocks: string[] = [];
  for (let index = 0; index < token.length; index += size) {
    blocks.push(token.slice(index, index + size));
  }
  return blocks.join(" ");
}
