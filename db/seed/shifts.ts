import type { SeedContext } from "void/seed";
import { VENUE_CENTRO } from "./venues";

// Turnos y marcas de EJEMPLO para probar cálculos y reportes.
// Drizzle convierte los Date a epoch ms en columnas `timestamp_ms`.
const at = (iso: string) => new Date(iso);

export async function seedShiftsAndMarks({ db, schema }: SeedContext<typeof import("../schema")>) {
  const worker = "dev-staff-trabajador";
  const supervisor = "dev-staff-supervisor";

  const shifts = [
    {
      id: "dev-shift-1",
      venueId: VENUE_CENTRO.id,
      staffId: worker,
      startsAt: at("2026-10-19T09:00:00-03:00"),
      endsAt: at("2026-10-19T18:00:00-03:00"),
      label: "Mañana",
    },
    {
      id: "dev-shift-2",
      venueId: VENUE_CENTRO.id,
      staffId: worker,
      startsAt: at("2026-10-20T09:00:00-03:00"),
      endsAt: at("2026-10-20T18:00:00-03:00"),
      label: "Mañana",
    },
  ];
  for (const shift of shifts) {
    await db.insert(schema.shifts).values(shift).onConflictDoNothing();
  }

  const marks = [
    {
      id: "dev-mark-1",
      venueId: VENUE_CENTRO.id,
      staffId: worker,
      kind: "entry" as const,
      method: "passkey" as const,
      assurance: "high" as const,
      markedAt: at("2026-10-19T09:02:00-03:00"),
      clientMarkedAt: at("2026-10-19T09:01:58-03:00"),
      clockSkewSeconds: 2,
      deviceId: "dev-device-1",
    },
    {
      id: "dev-mark-2",
      venueId: VENUE_CENTRO.id,
      staffId: worker,
      kind: "exit" as const,
      method: "qr_biometric" as const,
      // Tarjeta 13: las marcas QR históricas quedan en garantía baja mientras
      // el método esté deshabilitado; el seed se genera tras la migración.
      assurance: "low" as const,
      markedAt: at("2026-10-19T18:01:00-03:00"),
      clientMarkedAt: at("2026-10-19T18:00:59-03:00"),
      clockSkewSeconds: 1,
      deviceId: "dev-device-1",
    },
    {
      id: "dev-mark-3",
      venueId: VENUE_CENTRO.id,
      staffId: worker,
      kind: "entry" as const,
      method: "pin" as const,
      assurance: "low" as const,
      markedAt: at("2026-10-20T09:00:00-03:00"),
      clientMarkedAt: at("2026-10-20T09:00:00-03:00"),
      clockSkewSeconds: 0,
      deviceId: "dev-device-compartido",
    },
    {
      id: "dev-mark-4",
      venueId: VENUE_CENTRO.id,
      staffId: worker,
      kind: "exit" as const,
      method: "pin" as const,
      assurance: "low" as const,
      markedAt: at("2026-10-20T18:30:00-03:00"),
      clientMarkedAt: at("2026-10-20T18:30:00-03:00"),
      clockSkewSeconds: 0,
      deviceId: "dev-device-compartido",
      createdByStaffId: supervisor,
      note: "Marcado por el supervisor: forgeté de marcar la salida.",
    },
  ];
  for (const mark of marks) {
    await db.insert(schema.marks).values(mark).onConflictDoNothing();
  }

  await db
    .insert(schema.corrections)
    .values({
      id: "dev-correction-1",
      venueId: VENUE_CENTRO.id,
      markId: "dev-mark-4",
      requestedByStaffId: supervisor,
      reason: "El trabajador olvidó marcar la salida; corrección autorizada por el turno.",
      status: "approved",
      reviewedByStaffId: supervisor,
      reviewedAt: at("2026-10-20T19:00:00-03:00"),
      previousValues: JSON.stringify({ markedAt: at("2026-10-20T18:30:00-03:00").getTime() }),
      newValues: JSON.stringify({ markedAt: at("2026-10-20T18:00:00-03:00").getTime() }),
    })
    .onConflictDoNothing();
}
