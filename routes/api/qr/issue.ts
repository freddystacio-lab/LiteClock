import { defineHandler } from "void";
import { qrTokens } from "../../../db/schema";
import { apiBoundary, fail } from "../../../shared/auth/http";
import { authDatabase } from "../../../shared/auth/database";
import { hashQrToken } from "../../../shared/marks/qr";
import { QR_METHOD_DISABLED, QR_METHOD_DISABLED_MESSAGE } from "../../../shared/marks/contracts";
import { requirePermission } from "../../../shared/rbac";

/** Vida del token: 60 s. La pantalla del local lo renueva cada 30 s. */
const TOKEN_TTL_MS = 60_000;

/** Bytes de entropía del token en claro (32 bytes en base64url). */
const TOKEN_BYTES = 32;

/**
 * Token aleatorio de 32 bytes en base64url.
 *
 * Solo se guarda su hash: este valor viaja una vez al supervisor que lo pide y
 * no vuelve a existir en el servidor.
 */
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(TOKEN_BYTES));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// POST /api/qr/issue — emite un token QR de un solo uso para la sede de la sesión.
// La sede sale de la sesión: nunca del cuerpo de la petición.
export const POST = defineHandler(
  apiBoundary(async (c) => {
    const context = await requirePermission(c, "qr:manage");

    // Tarjeta 13: sin prueba verificable del lado del servidor no se emiten
    // tokens nuevos. La deshabilitación vive en el contrato compartido, la
    // usan también la API de marcado y la UI.
    if (QR_METHOD_DISABLED) {
      fail(409, "CONFLICT", QR_METHOD_DISABLED_MESSAGE);
    }

    const now = Date.now();
    const expiresAt = now + TOKEN_TTL_MS;
    const token = randomToken();

    await authDatabase(c)
      .insert(qrTokens)
      .values({
        id: crypto.randomUUID(),
        venueId: context.venueId,
        tokenHash: await hashQrToken(token),
        issuedAt: new Date(now),
        expiresAt: new Date(expiresAt),
        usedAt: null,
        usedByStaffId: null,
      });

    return c.json({ token, expiresAt });
  }),
);
