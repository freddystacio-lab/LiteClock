import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import type { VoidAuthConfigContext } from "void/auth";
import { accountTable, sessionTable, userTable, verificationTable } from "../../db/schema.ts";

const schema = {
  user: userTable,
  session: sessionTable,
  account: accountTable,
  verification: verificationTable,
};

// Configura el adapter de LA instancia nativa, antes de que Void consulte getSession.
// Re-validar el personal no basta: una réplica puede conservar un token ya revocado.
export function nativeDatabase({ defaults, env }: Pick<VoidAuthConfigContext, "defaults" | "env">) {
  const binding = env.DB as D1Database | undefined;
  // El generador de esquema no tiene bindings; conserva sus defaults de introspección.
  if (!binding) return defaults.database;
  const db = drizzle(binding.withSession("first-primary") as unknown as D1Database, { schema });
  return drizzleAdapter(db, { provider: "sqlite", schema });
}
