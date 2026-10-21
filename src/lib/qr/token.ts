/**
 * Extracción del token del QR del local.
 *
 * La pantalla QR de la tarjeta 05 dibuja el token del servidor. Se aceptan tres formas
 * para no depender de una sola: el token solo, un JSON con `token`/`qrToken` o una URL
 * con ese parámetro.
 */

/** Devuelve el token del QR o `null` si el texto no parece un código de LiteClock. */
export function extractQrToken(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object") {
        const record = parsed as Record<string, unknown>;
        for (const key of ["qrToken", "token"]) {
          const value = record[key];
          if (typeof value === "string" && value.trim()) return value.trim();
        }
      }
    } catch {
      // No es JSON: se sigue con el resto de formatos.
    }
    return null;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      for (const key of ["qrToken", "token"]) {
        const value = url.searchParams.get(key);
        if (value && value.trim()) return value.trim();
      }
    } catch {
      return null;
    }
    return null;
  }

  return trimmed;
}
