/**
 * Prueba la migración de la tarjeta 13 contra una base SQLite efímera.
 *
 * Aplica la cadena de migraciones hasta la anterior a la de la tarjeta, escribe
 * filas de ejemplo y aplica la migración nueva. Verifica que conserva las filas,
 * elimina la evidencia PIN antigua, baja a `low` la garantía de las marcas QR
 * históricas y que los checks admiten los valores resultantes.
 *
 * La migración no se ejecuta contra la base de la aplicación: `void db migrate`
 * y `void db seed` quedan para QA/despliegue.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

const migrationsDir = fileURLToPath(new URL("../db/migrations", import.meta.url));

/** Archivos de migración en orden cronológico (el prefijo es la marca local). */
function migrationFiles(): string[] {
  return readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => join(migrationsDir, file));
}

/** Índice de la migración de la tarjeta 13, marcada con un comentario propio. */
function card13Index(files: string[]): number {
  const index = files.findIndex((file) => readFileSync(file, "utf8").includes("-- tarjeta 13"));
  expect(index).toBeGreaterThan(-1);
  return index;
}

/** Ejecuta un archivo de migración respetando los cortes de drizzle. */
function applyMigration(db: DatabaseSync, file: string): void {
  const sql = readFileSync(file, "utf8");
  for (const statement of sql.split("--> statement-breakpoint")) {
    if (statement.trim().length > 0) db.exec(statement);
  }
}

/** Filas de ejemplo sobre el esquema anterior a la tarjeta 13. */
function seedExampleMarks(db: DatabaseSync): void {
  const t = 1_700_000_000_000;
  db.exec(`
    INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
    VALUES ('u-13', 'Persona Prueba', 'persona13@ejemplo.invalid', 0, ${t}, ${t});
  `);
  db.exec(`
    INSERT INTO venues (id, name, timezone, active, created_at, updated_at)
    VALUES ('v-13', 'Local Prueba', 'America/Santiago', 1, ${t}, ${t});
  `);
  db.exec(`
    INSERT INTO staff (id, user_id, employee_code, full_name, active, created_at, updated_at)
    VALUES ('s-13', 'u-13', 'EMP-13', 'Persona Prueba', 1, ${t}, ${t});
  `);
  // Marca QR histórica con garantía `medium` y evidencia, y marca PIN con el PIN
  // en claro: exactamente lo que la migración debe corregir.
  db.exec(`
    INSERT INTO marks
      (id, venue_id, staff_id, kind, method, assurance, marked_at, client_marked_at,
       clock_skew_seconds, offline, client_event_id, device_id, evidence, created_at)
    VALUES
      ('m-qr-13', 'v-13', 's-13', 'entry', 'qr_biometric', 'medium', ${t}, ${t},
       0, 0, NULL, 'dev-qr', '{"qrToken":"tok","userVerified":true}', ${t}),
      ('m-pin-13', 'v-13', 's-13', 'exit', 'pin', 'low', ${t + 3_600_000}, ${t + 3_600_000},
       12, 1, 'evt-pin-13', 'dev-pin', '{"pin":"3456"}', ${t + 3_600_000}),
      ('m-pass-13', 'v-13', 's-13', 'entry', 'passkey', 'high', ${t + 7_200_000}, NULL,
       NULL, 0, NULL, 'dev-pass', '{"credentialId":"c"}', ${t + 7_200_000});
  `);
}

function markRow(db: DatabaseSync, id: string): Record<string, unknown> {
  return db.prepare("SELECT * FROM marks WHERE id = ?").get(id) as Record<string, unknown>;
}

describe("migración de la tarjeta 13 (base efímera)", () => {
  it("conserva las filas, limpia la evidencia PIN y baja a low las marcas QR", () => {
    const files = migrationFiles();
    const index = card13Index(files);
    const db = new DatabaseSync(":memory:");

    for (const file of files.slice(0, index)) applyMigration(db, file);
    seedExampleMarks(db);
    applyMigration(db, files[index]!);

    // Las tres filas siguen existiendo con sus identificadores.
    const ids = db
      .prepare("SELECT id FROM marks ORDER BY id")
      .all()
      .map((row) => (row as { id: string }).id);
    expect(ids).toEqual(["m-pass-13", "m-pin-13", "m-qr-13"]);

    // Marca QR histórica: baja a `low`, conserva método, evidencia y demás datos.
    const qr = markRow(db, "m-qr-13");
    expect(qr.assurance).toBe("low");
    expect(qr.method).toBe("qr_biometric");
    expect(qr.evidence).toBe('{"qrToken":"tok","userVerified":true}');
    expect(qr.marked_at).toBe(1_700_000_000_000);
    expect(qr.kind).toBe("entry");

    // Marca PIN: la evidencia (con el PIN en claro) desaparece; el resto queda.
    const pin = markRow(db, "m-pin-13");
    expect(pin.evidence).toBeNull();
    expect(pin.method).toBe("pin");
    expect(pin.assurance).toBe("low");
    expect(pin.client_event_id).toBe("evt-pin-13");
    expect(pin.clock_skew_seconds).toBe(12);

    // Marca de passkey: intacta.
    const passkey = markRow(db, "m-pass-13");
    expect(passkey).toMatchObject({
      method: "passkey",
      assurance: "high",
      evidence: '{"credentialId":"c"}',
    });

    db.close();
  });

  it("los checks admiten los valores resultantes y siguen excluyendo los inválidos", () => {
    const files = migrationFiles();
    const index = card13Index(files);
    const db = new DatabaseSync(":memory:");

    for (const file of files.slice(0, index + 1)) applyMigration(db, file);

    const t = Date.now();
    db.exec(`
      INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
      VALUES ('u-check', 'Persona Check', 'check@ejemplo.invalid', 0, ${t}, ${t});
      INSERT INTO venues (id, name, timezone, active, created_at, updated_at)
      VALUES ('v-13', 'Local Prueba', 'America/Santiago', 1, ${t}, ${t});
      INSERT INTO staff (id, user_id, employee_code, full_name, active, created_at, updated_at)
      VALUES ('s-13', 'u-check', 'EMP-13', 'Persona Check', 1, ${t}, ${t});
    `);
    const insert = db.prepare(`
      INSERT INTO marks
        (id, venue_id, staff_id, kind, method, assurance, marked_at, offline, device_id, created_at)
      VALUES (?, 'v-13', 's-13', 'entry', ?, ?, ?, 0, 'dev-check', ${t})
    `);

    // El par (qr_biometric, low) de las marcas históricas pasa el check, igual
    // que los pares nominales de los métodos activos.
    insert.run("qr-low-13", "qr_biometric", "low", t);
    insert.run("pin-low-13", "pin", "low", t);
    insert.run("pass-high-13", "passkey", "high", t);

    // Los pares sin sentido siguen prohibidos: el check no se relajó de más.
    expect(() => insert.run("pass-low-13", "passkey", "low", t)).toThrow(/CHECK constraint failed/);
    expect(() => insert.run("qr-high-13", "qr_biometric", "high", t)).toThrow(
      /CHECK constraint failed/,
    );

    db.close();
  });
});
