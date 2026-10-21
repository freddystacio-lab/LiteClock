import { describe, expect, it } from "vitest";
import { can, meetsRole, rolePermissions } from "./policy";
import { PERMISSIONS, type Role } from "./contracts";

const ROLES: readonly Role[] = ["worker", "supervisor", "admin"];

describe("matriz de permisos por rol", () => {
  it("el trabajador marca, ve sus turnos y sus reportes; nada más", () => {
    expect(can("worker", "mark:create")).toBe(true);
    expect(can("worker", "mark:read:self")).toBe(true);
    expect(can("worker", "report:read:self")).toBe(true);
    expect(can("worker", "mark:read:venue")).toBe(false);
    expect(can("worker", "correction:review")).toBe(false);
    expect(can("worker", "staff:manage")).toBe(false);
    expect(can("worker", "policy:manage")).toBe(false);
  });

  it("el supervisor ve la sede, revisa correcciones y marca en behalf, pero no gestiona personal", () => {
    expect(can("supervisor", "mark:read:venue")).toBe(true);
    expect(can("supervisor", "mark:create:behalf")).toBe(true);
    expect(can("supervisor", "correction:create")).toBe(true);
    expect(can("supervisor", "correction:review")).toBe(true);
    expect(can("supervisor", "shift:manage")).toBe(true);
    expect(can("supervisor", "staff:read")).toBe(true);
    expect(can("supervisor", "staff:manage")).toBe(false);
    expect(can("supervisor", "policy:manage")).toBe(false);
    expect(can("supervisor", "audit:read")).toBe(false);
  });

  it("el administrador acumula los permisos de los demás", () => {
    for (const permission of PERMISSIONS) {
      expect(can("admin", permission)).toBe(true);
    }
  });

  it("ningún rol tiene permisos fuera de la lista declarada", () => {
    for (const role of ROLES) {
      for (const permission of rolePermissions[role]) {
        expect(PERMISSIONS).toContain(permission);
      }
    }
  });

  it("el orden de roles es worker < supervisor < admin", () => {
    expect(meetsRole("admin", "worker")).toBe(true);
    expect(meetsRole("supervisor", "worker")).toBe(true);
    expect(meetsRole("admin", "supervisor")).toBe(true);
    expect(meetsRole("worker", "supervisor")).toBe(false);
    expect(meetsRole("supervisor", "admin")).toBe(false);
    expect(meetsRole("worker", "worker")).toBe(true);
  });
});
