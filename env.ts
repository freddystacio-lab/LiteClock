import { defineEnv, number } from "void/env";

// Declara aquí cada variable de entorno que use la app.
// Valores locales: .env (no se versiona). Producción: void secret put <NOMBRE>.
// Solo las claves VITE_* llegan al navegador; nunca uses ese prefijo para un secreto.
export default defineEnv({
  // Duración de la sesión del trabajador en horas.
  SESSION_HOURS: number().default(12),
});
