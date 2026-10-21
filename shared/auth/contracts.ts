export const ROLES = ["worker", "supervisor", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  // Marcas
  "mark:create",
  "mark:read:self",
  "mark:read:venue",
  "mark:create:behalf",
  // Turnos
  "shift:read:self",
  "shift:read:venue",
  "shift:manage",
  // Correcciones
  "correction:create",
  "correction:review",
  // Reportes
  "report:read:self",
  "report:read:venue",
  // Personal, sedes y configuración
  "staff:read",
  "staff:manage",
  "venue:manage",
  "policy:manage",
  "qr:manage",
  "audit:read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "VENUE_REQUIRED"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "CONFLICT"
  | "CSRF_REJECTED"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export type ApiErrorBody = { error: { code: ErrorCode; message: string } };

export type PublicUser = { id: string; name: string; email: string };

export type VenueMembership = { id: string; name: string; role: Role };

/** Contexto de una sesión con sede activa. Toda consulta se filtra por `venueId`. */
export type VenueContext = {
  user: PublicUser;
  staffId: string;
  venueId: string;
  venueName: string;
  role: Role;
  permissions: readonly Permission[];
};
