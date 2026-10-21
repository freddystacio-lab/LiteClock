import type { betterAuth } from "better-auth";
import type { CloudContext } from "void";
import { fail } from "./http";

// Puente acotado al runtime instalado de Void 1.1.12: el middleware nativo de Void
// registra esta instancia. No crea otro autenticador ni lee secretos de archivos.
export function nativeAuth(c: CloudContext): ReturnType<typeof betterAuth> {
  const auth = c.get("__voidAuth") as ReturnType<typeof betterAuth> | undefined;
  if (!auth) fail(500, "INTERNAL_ERROR", "No se pudo validar la sesión.");
  return auth;
}
