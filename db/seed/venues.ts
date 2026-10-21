import type { SeedContext } from "void/seed";

// Datos de EJEMPLO para la base local. No usar en producción.
export const VENUE_CENTRO = {
  id: "venue-centro",
  name: "Sucursal Centro (ejemplo)",
  timezone: "America/Santiago",
} as const;

export const VENUE_NORTE = {
  id: "venue-norte",
  name: "Sucursal Norte (ejemplo)",
  timezone: "America/Santiago",
} as const;

export async function seedVenues({ db, schema }: SeedContext<typeof import("../schema")>) {
  for (const venue of [VENUE_CENTRO, VENUE_NORTE]) {
    await db
      .insert(schema.venues)
      .values({ id: venue.id, name: venue.name, timezone: venue.timezone })
      .onConflictDoNothing();
    await db.insert(schema.venuePolicies).values({ venueId: venue.id }).onConflictDoNothing();
  }
}
