/**
 * Contrato de turnos: qué expone la API y con qué límites.
 *
 * Los tipos son compartidos entre el servidor (`routes/api/shifts/**`) y el navegador
 * (`src/lib/api.ts`). No dependen del runtime de Workers: se pueden importar en el
 * navegador y en Vitest.
 */
import type { Role } from "../auth/contracts";

/** Máximo de turnos por respuesta de `GET /api/shifts`. */
export const MAX_SHIFTS_PER_RESPONSE = 500;

/** Turno tal como lo devuelve la API. Las horas son epoch en milisegundos. */
export type ShiftView = {
  id: string;
  venueId: string;
  staffId: string;
  staffName: string;
  startsAt: number;
  endsAt: number;
  label: string | null;
  note: string | null;
  createdAt: number;
  updatedAt: number;
};

/** Sede activa: incluye su zona horaria para mostrar las horas de la sede. */
export type ShiftVenue = {
  id: string;
  name: string;
  timezone: string;
};

/** Persona con membresía activa en la sede. */
export type VenueRosterEntry = {
  id: string;
  fullName: string;
  role: Role;
};

/** Contexto de la sede que necesitan las pantallas de turnos. */
export type ShiftContext = {
  venue: ShiftVenue;
  staff: VenueRosterEntry[];
  /** Persona de la sesión en esta sede: la que ve "Mis turnos". */
  staffId: string;
};

/** Datos que envía el supervisor al crear un turno. */
export type ShiftDraft = {
  staffId: string;
  startsAt: number;
  endsAt: number;
  label?: string;
  note?: string;
};
