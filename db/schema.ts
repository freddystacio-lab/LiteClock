// Esquema de LiteClock (D1 / SQLite).
// Auth: generado con Void 1.1.12; mantener nombres físicos y modos de fecha.
// Convenciones: id de texto (UUID), fechas en timestamp_ms, `venue_id` en toda tabla
// con datos de una sede, claves foráneas `restrict` y `check` explícitos en cada columna
// sensible. Cambiar esto exige regenerar migraciones y revisar las tarjetas abiertas.
import { sql } from "void/db";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  unique,
  type AnySQLiteColumn,
} from "void/schema-d1";

/* ------------------------------------------------------------------ *
 * Tablas de autenticación (Better Auth, gestionadas por Void)
 * ------------------------------------------------------------------ */

export const userTable = sqliteTable("user", {
  id: text("id").primaryKey().notNull(),
  name: text("name").notNull(),
  email: text("email").notNull().unique("user_email_unique"),
  emailVerified: integer("emailVerified", { mode: "boolean" }).notNull(),
  image: text("image"),
  createdAt: integer("createdAt", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" }).notNull(),
});

export const sessionTable = sqliteTable(
  "session",
  {
    id: text("id").primaryKey().notNull(),
    expiresAt: integer("expiresAt", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique("session_token_unique"),
    createdAt: integer("createdAt", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updatedAt", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ipAddress"),
    userAgent: text("userAgent"),
    userId: text("userId")
      .notNull()
      .references(() => userTable["id"], { onDelete: "cascade" }),
  },
  (table) => [index("session_userId_idx").on(table["userId"])],
);

export const accountTable = sqliteTable(
  "account",
  {
    id: text("id").primaryKey().notNull(),
    accountId: text("accountId").notNull(),
    providerId: text("providerId").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => userTable["id"], { onDelete: "cascade" }),
    accessToken: text("accessToken"),
    refreshToken: text("refreshToken"),
    idToken: text("idToken"),
    accessTokenExpiresAt: integer("accessTokenExpiresAt", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refreshTokenExpiresAt", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("createdAt", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updatedAt", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("account_userId_idx").on(table["userId"])],
);

export const verificationTable = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey().notNull(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expiresAt", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("createdAt", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updatedAt", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table["identifier"])],
);

/* ------------------------------------------------------------------ *
 * Utilidades de columnas
 * ------------------------------------------------------------------ */

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);
const bool = (name: string, fallback = true) =>
  integer(name, { mode: "boolean" }).notNull().default(fallback);
const safeInteger = (column: AnySQLiteColumn, minimum = 0) =>
  sql`typeof(${column}) = 'integer' AND ${column} BETWEEN ${sql.raw(String(minimum))} AND 9007199254740991`;
const nonEmptyText = (column: AnySQLiteColumn, max = 120) =>
  sql`length(trim(${column})) BETWEEN 1 AND ${sql.raw(String(max))}`;

/* ------------------------------------------------------------------ *
 * Sedes y políticas
 * ------------------------------------------------------------------ */

export const venues = sqliteTable(
  "venues",
  {
    id: text("id").primaryKey().notNull(),
    name: text("name").notNull(),
    timezone: text("timezone").notNull().default("America/Santiago"),
    active: bool("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("venues_name_check", nonEmptyText(t.name, 80)),
    check("venues_timezone_check", nonEmptyText(t.timezone, 64)),
    check("venues_active_check", sql`${t.active} IN (0, 1)`),
  ],
);

/** Reglas de cálculo de horas y extras, configurables por sede. */
export const venuePolicies = sqliteTable(
  "venue_policies",
  {
    venueId: text("venue_id")
      .primaryKey()
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    toleranceMinutes: integer("tolerance_minutes").notNull().default(5),
    breakMinutes: integer("break_minutes").notNull().default(30),
    breakAfterMinutes: integer("break_after_minutes").notNull().default(300),
    weeklyOvertimeMinutes: integer("weekly_overtime_minutes").notNull().default(2700),
    overtimePercent: integer("overtime_percent").notNull().default(50),
    roundToMinutes: integer("round_to_minutes").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("venue_policies_tolerance_check", safeInteger(t.toleranceMinutes, 0)),
    check("venue_policies_break_check", safeInteger(t.breakMinutes, 0)),
    check("venue_policies_break_after_check", safeInteger(t.breakAfterMinutes, 0)),
    check("venue_policies_overtime_check", safeInteger(t.weeklyOvertimeMinutes, 0)),
    check("venue_policies_overtime_percent_check", safeInteger(t.overtimePercent, 0)),
    check("venue_policies_round_check", safeInteger(t.roundToMinutes, 1)),
  ],
);

/* ------------------------------------------------------------------ *
 * Personal, membresías por sede y dispositivos
 * ------------------------------------------------------------------ */

export const staff = sqliteTable(
  "staff",
  {
    id: text("id").primaryKey().notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "restrict" }),
    employeeCode: text("employee_code").notNull(),
    fullName: text("full_name").notNull(),
    phone: text("phone"),
    active: bool("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("staff_user_id_unique").on(t.userId),
    unique("staff_employee_code_unique").on(t.employeeCode),
    check("staff_full_name_check", nonEmptyText(t.fullName, 120)),
    check("staff_employee_code_check", nonEmptyText(t.employeeCode, 32)),
    check("staff_active_check", sql`${t.active} IN (0, 1)`),
  ],
);

/** Rol del trabajador dentro de una sede. Define permisos y aislamiento. */
export const venueMembers = sqliteTable(
  "venue_members",
  {
    id: text("id").primaryKey().notNull(),
    venueId: text("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "restrict" }),
    staffId: text("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "restrict" }),
    role: text("role", { enum: ["worker", "supervisor", "admin"] })
      .notNull()
      .default("worker"),
    active: bool("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("venue_members_venue_staff_unique").on(t.venueId, t.staffId),
    index("venue_members_staff_idx").on(t.staffId),
    index("venue_members_venue_idx").on(t.venueId),
    check("venue_members_role_check", sql`${t.role} IN ('worker', 'supervisor', 'admin')`),
    check("venue_members_active_check", sql`${t.active} IN (0, 1)`),
  ],
);

/** Dispositivos declarados por el trabajador (teléfono propio o terminal del local). */
export const staffDevices = sqliteTable(
  "staff_devices",
  {
    id: text("id").primaryKey().notNull(),
    staffId: text("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    deviceId: text("device_id").notNull(),
    label: text("label").notNull(),
    kind: text("kind", { enum: ["personal", "shared"] })
      .notNull()
      .default("personal"),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("staff_devices_staff_device_unique").on(t.staffId, t.deviceId),
    index("staff_devices_staff_idx").on(t.staffId),
    check("staff_devices_kind_check", sql`${t.kind} IN ('personal', 'shared')`),
    check("staff_devices_label_check", nonEmptyText(t.label, 80)),
  ],
);

/* ------------------------------------------------------------------ *
 * Credenciales de validación de identidad
 * ------------------------------------------------------------------ */

/** PIN personal para terminales compartidos. Se guarda solo el hash. */
export const pinCredentials = sqliteTable(
  "pin_credentials",
  {
    id: text("id").primaryKey().notNull(),
    staffId: text("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    pinHash: text("pin_hash").notNull(),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
    rotatedAt: integer("rotated_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("pin_credentials_staff_unique").on(t.staffId),
    check("pin_credentials_failed_attempts_check", safeInteger(t.failedAttempts, 0)),
  ],
);

/** Credenciales WebAuthn (passkeys) del teléfono propio del trabajador. */
export const passkeys = sqliteTable(
  "passkeys",
  {
    id: text("id").primaryKey().notNull(),
    staffId: text("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    credentialId: text("credential_id").notNull(),
    publicKey: text("public_key").notNull(),
    counter: integer("counter").notNull().default(0),
    deviceType: text("device_type"),
    deviceLabel: text("device_label"),
    backedUp: integer("backed_up", { mode: "boolean" }).notNull().default(false),
    transports: text("transports"),
    aaguid: text("aaguid"),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("passkeys_credential_id_unique").on(t.credentialId),
    index("passkeys_staff_idx").on(t.staffId),
    check("passkeys_counter_check", safeInteger(t.counter, 0)),
  ],
);

/* ------------------------------------------------------------------ *
 * Marcas de entrada y salida
 * ------------------------------------------------------------------ */

/**
 * Una marca siempre dice: quién, en qué sede, con qué método y con qué nivel de garantía.
 * `marked_at` es la hora del servidor: el reloj del cliente nunca define la hora oficial.
 */
export const marks = sqliteTable(
  "marks",
  {
    id: text("id").primaryKey().notNull(),
    venueId: text("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "restrict" }),
    staffId: text("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "restrict" }),
    kind: text("kind", { enum: ["entry", "exit"] }).notNull(),
    method: text("method", { enum: ["passkey", "qr_biometric", "pin"] }).notNull(),
    assurance: text("assurance", { enum: ["high", "medium", "low"] }).notNull(),
    markedAt: integer("marked_at", { mode: "timestamp_ms" }).notNull(),
    clientMarkedAt: integer("client_marked_at", { mode: "timestamp_ms" }),
    clockSkewSeconds: integer("clock_skew_seconds"),
    offline: bool("offline", false),
    clientEventId: text("client_event_id"),
    deviceId: text("device_id"),
    evidence: text("evidence"),
    createdByStaffId: text("created_by_staff_id").references(() => staff.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("marks_client_event_id_unique").on(t.clientEventId),
    index("marks_venue_marked_at_idx").on(t.venueId, t.markedAt),
    index("marks_staff_marked_at_idx").on(t.staffId, t.markedAt),
    index("marks_venue_staff_idx").on(t.venueId, t.staffId),
    check("marks_kind_check", sql`${t.kind} IN ('entry', 'exit')`),
    check("marks_method_check", sql`${t.method} IN ('passkey', 'qr_biometric', 'pin')`),
    check("marks_assurance_check", sql`${t.assurance} IN ('high', 'medium', 'low')`),
    check("marks_offline_check", sql`${t.offline} IN (0, 1)`),
    // Tarjeta 13: las marcas QR históricas bajan a `low` (su `userVerified` no
    // era prueba verificable), así que el check admite ambos valores para ese
    // método mientras exista verificación del lado del servidor.
    check(
      "marks_method_assurance_check",
      sql`
      (${t.method} = 'passkey' AND ${t.assurance} = 'high')
      OR (${t.method} = 'qr_biometric' AND ${t.assurance} IN ('medium', 'low'))
      OR (${t.method} = 'pin' AND ${t.assurance} = 'low')
    `,
    ),
    check("marks_marked_at_check", safeInteger(t.markedAt, 0)),
  ],
);

/** Correcciones pedidas por un supervisor sobre una marca existente. */
export const corrections = sqliteTable(
  "corrections",
  {
    id: text("id").primaryKey().notNull(),
    venueId: text("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "restrict" }),
    markId: text("mark_id")
      .notNull()
      .references(() => marks.id, { onDelete: "cascade" }),
    requestedByStaffId: text("requested_by_staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "restrict" }),
    reason: text("reason").notNull(),
    previousValues: text("previous_values"),
    newValues: text("new_values"),
    status: text("status", { enum: ["pending", "approved", "rejected"] })
      .notNull()
      .default("pending"),
    reviewedByStaffId: text("reviewed_by_staff_id").references(() => staff.id, {
      onDelete: "set null",
    }),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("corrections_venue_status_idx").on(t.venueId, t.status),
    index("corrections_mark_idx").on(t.markId),
    check("corrections_status_check", sql`${t.status} IN ('pending', 'approved', 'rejected')`),
    check("corrections_reason_check", nonEmptyText(t.reason, 500)),
  ],
);

/* ------------------------------------------------------------------ *
 * Turnos
 * ------------------------------------------------------------------ */

export const shifts = sqliteTable(
  "shifts",
  {
    id: text("id").primaryKey().notNull(),
    venueId: text("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "restrict" }),
    staffId: text("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "restrict" }),
    startsAt: integer("starts_at", { mode: "timestamp_ms" }).notNull(),
    endsAt: integer("ends_at", { mode: "timestamp_ms" }).notNull(),
    label: text("label"),
    note: text("note"),
    createdByStaffId: text("created_by_staff_id").references(() => staff.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("shifts_venue_starts_at_idx").on(t.venueId, t.startsAt),
    index("shifts_staff_starts_at_idx").on(t.staffId, t.startsAt),
    check("shifts_range_check", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

/* ------------------------------------------------------------------ *
 * QR dinámico del local
 * ------------------------------------------------------------------ */

/** Token de un solo uso que se muestra en pantalla en el local. Solo se guarda el hash. */
export const qrTokens = sqliteTable(
  "qr_tokens",
  {
    id: text("id").primaryKey().notNull(),
    venueId: text("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "restrict" }),
    tokenHash: text("token_hash").notNull(),
    issuedAt: integer("issued_at", { mode: "timestamp_ms" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    usedByStaffId: text("used_by_staff_id").references(() => staff.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("qr_tokens_token_hash_unique").on(t.tokenHash),
    index("qr_tokens_venue_expires_idx").on(t.venueId, t.expiresAt),
    // La limpieza periódica borra por antigüedad: sin este índice sería un escaneo.
    index("qr_tokens_expires_idx").on(t.expiresAt),
    check("qr_tokens_expiry_check", sql`${t.expiresAt} > ${t.issuedAt}`),
  ],
);

/**
 * Challenges de aserción WebAuthn de un solo uso.
 * El hash es lo único que se guarda: el challenge en claro viaja al cliente en la
 * respuesta y en la cookie firmada. `used_at` impide reutilizar una aserción.
 */
export const assertionChallenges = sqliteTable(
  "assertion_challenges",
  {
    id: text("id").primaryKey().notNull(),
    staffId: text("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    challengeHash: text("challenge_hash").notNull(),
    issuedAt: integer("issued_at", { mode: "timestamp_ms" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    unique("assertion_challenges_hash_unique").on(t.challengeHash),
    index("assertion_challenges_staff_idx").on(t.staffId),
    check("assertion_challenges_expiry_check", sql`${t.expiresAt} > ${t.issuedAt}`),
  ],
);

export type AssertionChallenge = typeof assertionChallenges.$inferSelect;

/* ------------------------------------------------------------------ *
 * Auditoría
 * ------------------------------------------------------------------ */

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey().notNull(),
    venueId: text("venue_id").references(() => venues.id, { onDelete: "set null" }),
    actorStaffId: text("actor_staff_id").references(() => staff.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    detail: text("detail"),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_log_venue_created_at_idx").on(t.venueId, t.createdAt),
    check("audit_log_action_check", nonEmptyText(t.action, 64)),
    check("audit_log_target_type_check", nonEmptyText(t.targetType, 64)),
  ],
);

export type Venue = typeof venues.$inferSelect;
export type VenuePolicy = typeof venuePolicies.$inferSelect;
export type Staff = typeof staff.$inferSelect;
export type VenueMember = typeof venueMembers.$inferSelect;
export type StaffDevice = typeof staffDevices.$inferSelect;
export type PinCredential = typeof pinCredentials.$inferSelect;
export type Passkey = typeof passkeys.$inferSelect;
export type Mark = typeof marks.$inferSelect;
export type Correction = typeof corrections.$inferSelect;
export type Shift = typeof shifts.$inferSelect;
export type QrToken = typeof qrTokens.$inferSelect;
export type AuditEntry = typeof auditLog.$inferSelect;
