import type { Permission, Role } from "./contracts";

const worker: readonly Permission[] = [
  "mark:create",
  "mark:read:self",
  "shift:read:self",
  "report:read:self",
];

const supervisor: readonly Permission[] = [
  ...worker,
  "mark:read:venue",
  "mark:create:behalf",
  "shift:read:venue",
  "shift:manage",
  "correction:create",
  "correction:review",
  "report:read:venue",
  "staff:read",
  "qr:manage",
];

const admin: readonly Permission[] = [
  ...supervisor,
  "staff:manage",
  "venue:manage",
  "policy:manage",
  "audit:read",
];

export const rolePermissions: Record<Role, readonly Permission[]> = {
  worker,
  supervisor,
  admin,
};

export function can(role: Role, permission: Permission): boolean {
  return rolePermissions[role].includes(permission);
}

const rank: Record<Role, number> = { worker: 0, supervisor: 1, admin: 2 };

export function meetsRole(role: Role, minimum: Role): boolean {
  return rank[role] >= rank[minimum];
}
