import test from "node:test";
import assert from "node:assert/strict";
import {
  RH_KEYS,
  validGrants,
  isPlatformOwner,
  hasRhPermission,
  canUseRhModule,
} from "../lib/rh-permissions.mjs";
const manager = {
  allowed: true,
  role: "rh_admin",
  workspaceTabs: null,
  departments: { rh: true, commercial: false },
  rhPermissions: ["leaders_read", "weekly_point"],
};
test("only existing platform owner can grant department powers", () => {
  assert.equal(isPlatformOwner({ allowed: true, role: "developer" }), true);
  for (const role of ["admin", "gestor", "rh_admin", "lider", "colaborador"])
    assert.equal(isPlatformOwner({ allowed: true, role }), false);
});
test("manager grants are explicit, not inherited from administrator", () => {
  assert.equal(hasRhPermission(manager, "leaders_read"), true);
  assert.equal(hasRhPermission(manager, "weekly_point"), true);
  for (const key of RH_KEYS.filter((k) => !manager.rhPermissions.includes(k)))
    assert.equal(hasRhPermission(manager, key), false);
});
test("suspension and department revocation deny all permissions", () => {
  for (const key of RH_KEYS) {
    assert.equal(canUseRhModule({ ...manager, allowed: false }, key), false);
    assert.equal(canUseRhModule({ ...manager, departments: { rh: false } }, key), false);
  }
});
test("unknown, duplicate, and malformed grants are rejected", () => {
  for (const value of [null, {}, ["*"], ["leaders_read", "leaders_read"]])
    assert.equal(validGrants(value), false);
  assert.equal(validGrants(RH_KEYS), true);
  assert.equal(
    canUseRhModule({ allowed: true, role: "lider", departments: { rh: true } }, "unknown"),
    false,
  );
});
test("leaders cannot inherit managerial actions", () => {
  const leader = {
    allowed: true,
    role: "lider",
    departments: { rh: true },
    rhPermissions: RH_KEYS,
    leaderTabs: ["ponto"],
  };
  assert.equal(canUseRhModule(leader, "weekly_point"), true);
  assert.equal(hasRhPermission(leader, "leaders_status"), false);
});
