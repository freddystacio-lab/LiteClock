import { drizzle } from "drizzle-orm/d1";
import { lt } from "void/db";
import { defineScheduled } from "void";
import * as schema from "../db/schema";

// Limpieza de datos que caducan por sí solos.
//
// Los tokens del QR del local se emiten a 2 por minuto por pantalla abierta: sin
// limpieza, la tabla crece sin límite. Los challenges de aserción WebAuthn también
// caducan (5 minutos) y su valor está en que se consuman una sola vez.
//
// Se borra con margen: un token caducado hace una hora todavía sirve para auditoría.
export const cron = "17 * * * *";

const HOUR_MS = 60 * 60 * 1000;

export default defineScheduled(async (_controller, env) => {
  const db = drizzle(env.DB, { schema });
  const now = Date.now();
  await db
    .delete(schema.qrTokens)
    .where(lt(schema.qrTokens.expiresAt, new Date(now - 2 * HOUR_MS)));
  await db
    .delete(schema.assertionChallenges)
    .where(lt(schema.assertionChallenges.expiresAt, new Date(now - HOUR_MS)));
});
