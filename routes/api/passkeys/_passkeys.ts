// Glosario de persistencia de passkeys. Vive junto a las rutas porque toca la base:
// las decisiones puras (verificación del registro) están en `shared/passkeys/`.

import { and, asc, eq } from "void/db";
import type { CloudContext } from "void";
import { passkeys, pinCredentials } from "../../../db/schema";
import type { PasskeyView, RegisteredPasskey } from "../../../shared/passkeys/contracts";
import { authDatabase } from "../../../shared/auth/database";

/** Valores que se guardan de un registro: la clave pública nunca vuelve al cliente. */
export type PasskeyInsert = {
  staffId: string;
  deviceLabel: string | null;
  registered: RegisteredPasskey;
};

type PasskeyRow = {
  id: string;
  credentialId: string;
  deviceLabel: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
};

/** Forma pública de una passkey: sin `public_key` ni contador. */
export function toPasskeyView(row: PasskeyRow): PasskeyView {
  return {
    id: row.id,
    credentialId: row.credentialId,
    deviceLabel: row.deviceLabel,
    createdAt: row.createdAt.getTime(),
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.getTime() : null,
  };
}

export type InsertOutcome = { kind: "ok"; view: PasskeyView } | { kind: "conflict" };

/**
 * Persiste la credencial registrada. `credential_id` es único: la forma fiable de
 * distinguir el conflicto (misma credencial ya registrada, o registro paralelo)
 * es el error de la propia base, no una consulta previa con hueco de carrera.
 */
export async function insertPasskey(
  c: CloudContext,
  values: PasskeyInsert,
): Promise<InsertOutcome> {
  const db = authDatabase(c);
  try {
    const [row] = await db
      .insert(passkeys)
      .values({
        id: crypto.randomUUID(),
        staffId: values.staffId,
        credentialId: values.registered.credentialId,
        publicKey: values.registered.publicKey,
        counter: values.registered.counter,
        deviceType: values.registered.deviceType,
        deviceLabel: values.deviceLabel === "" ? null : values.deviceLabel,
        backedUp: values.registered.backedUp,
        transports:
          values.registered.transports === null
            ? null
            : JSON.stringify(values.registered.transports),
        aaguid: values.registered.aaguid,
      })
      .returning({
        id: passkeys.id,
        credentialId: passkeys.credentialId,
        deviceLabel: passkeys.deviceLabel,
        createdAt: passkeys.createdAt,
      });
    if (!row) throw new Error("La credencial no se pudo guardar.");
    return { kind: "ok", view: toPasskeyView({ ...row, lastUsedAt: null }) };
  } catch (error) {
    if (error instanceof Error && /credential_id|UNIQUE|Constraint/i.test(error.message)) {
      return { kind: "conflict" };
    }
    throw error;
  }
}

/** Passkeys del propio trabajador, en orden de registro. */
export async function listPasskeys(c: CloudContext, staffId: string): Promise<PasskeyView[]> {
  const rows = await authDatabase(c)
    .select({
      id: passkeys.id,
      credentialId: passkeys.credentialId,
      deviceLabel: passkeys.deviceLabel,
      createdAt: passkeys.createdAt,
      lastUsedAt: passkeys.lastUsedAt,
    })
    .from(passkeys)
    .where(eq(passkeys.staffId, staffId))
    .orderBy(asc(passkeys.createdAt));
  return rows.map(toPasskeyView);
}

/**
 * Revoca (borra) una passkey solo si es del trabajador de la sesión: la cláusula de
 * propietario está en el WHERE, así que la passkey ajena "no existe" para él (404).
 */
export async function deletePasskey(
  c: CloudContext,
  staffId: string,
  id: string,
): Promise<boolean> {
  const deleted = await authDatabase(c)
    .delete(passkeys)
    .where(and(eq(passkeys.id, id), eq(passkeys.staffId, staffId)))
    .returning({ id: passkeys.id });
  return deleted.length > 0;
}

/**
 * Puede marcar la cuenta: le queda alguna passkey o tiene PIN configurado. Tras una
 * revocación se lo comunicamos al usuario en la misma respuesta (tarjeta 04 lo muestra).
 */
export async function canStaffMark(c: CloudContext, staffId: string): Promise<boolean> {
  const db = authDatabase(c);
  const [passkeyRow] = await db
    .select({ id: passkeys.id })
    .from(passkeys)
    .where(eq(passkeys.staffId, staffId))
    .limit(1);
  if (passkeyRow) return true;
  const [pinRow] = await db
    .select({ id: pinCredentials.id })
    .from(pinCredentials)
    .where(eq(pinCredentials.staffId, staffId))
    .limit(1);
  return Boolean(pinRow);
}

/** Mensaje visible cuando la cuenta quedó sin ningún método de marcado. */
export const NO_MARKING_NOTICE =
  "Tu cuenta se quedó sin passkey y sin PIN, así que ya no podrás marcar entrada y " +
  "salida. Configura un PIN o registra otra passkey.";
