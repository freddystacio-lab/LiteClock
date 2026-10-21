/**
 * Dibujo del QR del local.
 *
 * `qrcode-generator` no tiene dependencias y con tipo 0 y nivel de corrección M
 * sobra para un token de 32 bytes en base64url. El SVG escala a cualquier tamaño
 * sin perder nitidez, que es lo que necesita una pantalla vista a distancia.
 */
import qrcode from "qrcode-generator";

/** Tipo automático: el token decide el tamaño del QR. */
const QR_TYPE_NUMBER = 0;

/** Nivel de corrección M: tolera el 15 % de daño sin dejar de leerse. */
const QR_ERROR_CORRECTION = "M";

/** Lado de un módulo del QR, en unidades del SVG. */
const CELL_SIZE = 10;

/**
 * Zona silenciosa de 4 módulos, que es la que pide el estándar para que el
 * escáner encuentre el código. El margen va en las mismas unidades que el
 * módulo: por eso se multiplica el lado del módulo por cuatro.
 */
const QUIET_ZONE = CELL_SIZE * 4;

/** Caracteres admisibles en el token: base64url sin relleno. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]+$/;

/**
 * SVG del QR que codifica el token.
 *
 * El token lo genera el servidor y solo puede contener caracteres base64url:
 * se valida antes de convertirlo en SVG para que nada ajeno llegue al marcado.
 */
export function qrSvg(text: string): string {
  if (!TOKEN_PATTERN.test(text)) {
    throw new Error("El token no tiene el formato esperado.");
  }
  const qr = qrcode(QR_TYPE_NUMBER, QR_ERROR_CORRECTION);
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({
    cellSize: CELL_SIZE,
    margin: QUIET_ZONE,
    scalable: true,
  });
}
