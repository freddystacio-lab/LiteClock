import { hashPassword } from "better-auth/crypto";
import type { SeedContext } from "void/seed";
import { VENUE_CENTRO, VENUE_NORTE } from "./venues";

// Usuarios de EJEMPLO, solo para la base local creada por `void db seed`.
// No usar estas credenciales en producción.
export const DEVELOPMENT_USERS = [
  {
    userId: "dev-user-admin",
    staffId: "dev-staff-admin",
    email: "admin@ejemplo.invalid",
    password: "Solo-Desarrollo-LiteClock-2026!",
    name: "Administradora de ejemplo",
    employeeCode: "EMP-001",
    memberships: [
      { venueId: VENUE_CENTRO.id, role: "admin" as const },
      { venueId: VENUE_NORTE.id, role: "admin" as const },
    ],
    pin: "1234",
  },
  {
    userId: "dev-user-supervisor",
    staffId: "dev-staff-supervisor",
    email: "supervisor@ejemplo.invalid",
    password: "Solo-Desarrollo-LiteClock-2026!",
    name: "Supervisor de ejemplo",
    employeeCode: "EMP-002",
    memberships: [{ venueId: VENUE_CENTRO.id, role: "supervisor" as const }],
    pin: "2345",
  },
  {
    userId: "dev-user-trabajador",
    staffId: "dev-staff-trabajador",
    email: "trabajador@ejemplo.invalid",
    password: "Solo-Desarrollo-LiteClock-2026!",
    name: "Trabajadora de ejemplo",
    employeeCode: "EMP-003",
    memberships: [{ venueId: VENUE_CENTRO.id, role: "worker" as const }],
    pin: "3456",
  },
  {
    userId: "dev-user-norte",
    staffId: "dev-staff-norte",
    email: "trabajador.norte@ejemplo.invalid",
    password: "Solo-Desarrollo-LiteClock-2026!",
    name: "Trabajadora de la sede Norte",
    employeeCode: "EMP-004",
    memberships: [{ venueId: VENUE_NORTE.id, role: "worker" as const }],
    pin: "4567",
  },
] as const;

export async function seedAuth({ db, schema }: SeedContext<typeof import("../schema")>) {
  const now = new Date();
  for (const entry of DEVELOPMENT_USERS) {
    await db
      .insert(schema.userTable)
      .values({
        id: entry.userId,
        name: entry.name,
        email: entry.email,
        emailVerified: false,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
    await db
      .insert(schema.accountTable)
      .values({
        id: `dev-account-${entry.userId}`,
        accountId: entry.userId,
        providerId: "credential",
        userId: entry.userId,
        password: await hashPassword(entry.password),
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
    await db
      .insert(schema.staff)
      .values({
        id: entry.staffId,
        userId: entry.userId,
        employeeCode: entry.employeeCode,
        fullName: entry.name,
      })
      .onConflictDoNothing();
    for (const membership of entry.memberships) {
      await db
        .insert(schema.venueMembers)
        .values({
          id: `dev-member-${entry.staffId}-${membership.venueId}`,
          venueId: membership.venueId,
          staffId: entry.staffId,
          role: membership.role,
        })
        .onConflictDoNothing();
    }
    await db
      .insert(schema.pinCredentials)
      .values({
        id: `dev-pin-${entry.staffId}`,
        staffId: entry.staffId,
        pinHash: await hashPassword(entry.pin),
      })
      .onConflictDoNothing();
  }
}
