import test from "node:test";
import assert from "node:assert/strict";
import {
  WORKSPACE_KEYS,
  RH_TAB_PERMISSION,
  validWorkspaceTabs,
  eligibleWorkspaceTabs,
  grantedWorkspaceTabs,
  hasWorkspaceTab,
  memberWorkspaceAccess,
} from "../lib/workspace-tabs.mjs";
import {
  RH_KEYS,
  canUseRhModule,
  hasRhPermission,
  isPlatformOwner,
} from "../lib/rh-permissions.mjs";
import { utilityRole, filterUtilityUnits } from "../lib/regional-permissions.mjs";
import { grantedLeaderTabs } from "../lib/leader-tabs.mjs";
const rh = {
  allowed: true,
  role: "rh_admin",
  departments: { rh: true, commercial: false, regional: false },
  rhPermissions: RH_KEYS,
  workspaceTabs: null,
};
const commercial = {
  allowed: true,
  role: "admin",
  departments: { commercial: true, rh: false },
  workspaceTabs: null,
};
const regional = {
  allowed: true,
  role: "regional",
  departments: { regional: true, commercial: false, rh: false },
  workspaceTabs: null,
};
test("legacy grants preserve existing roles; empty or malformed lists deny optional tabs", () => {
  assert.equal(grantedWorkspaceTabs(rh).length, 9);
  assert.equal(grantedWorkspaceTabs(commercial).length, 8);
  assert.deepEqual(grantedWorkspaceTabs(regional), ["regional_medidores"]);
  for (const invalid of [undefined, {}, ["*"], ["rh_ponto", "rh_ponto"], [null]]) {
    assert.equal(validWorkspaceTabs(invalid), false);
    assert.deepEqual(grantedWorkspaceTabs({ ...rh, workspaceTabs: invalid }), []);
  }
  assert.deepEqual(grantedWorkspaceTabs({ ...rh, workspaceTabs: [] }), []);
  assert.ok(validWorkspaceTabs(WORKSPACE_KEYS));
});
test("each RH tab gates all its actions, never grants powers not already assigned", () => {
  for (const key of WORKSPACE_KEYS.filter((k) => k.startsWith("rh_"))) {
    const access = { ...rh, workspaceTabs: [key] };
    for (const permission of RH_KEYS)
      assert.equal(
        canUseRhModule(access, permission),
        RH_TAB_PERMISSION[permission] === key,
        key + "/" + permission,
      );
  }
  const limited = { ...rh, workspaceTabs: ["rh_lideres"], rhPermissions: ["leaders_read"] };
  assert.equal(hasRhPermission(limited, "leaders_read"), true);
  assert.equal(hasRhPermission(limited, "leaders_register"), false);
  assert.equal(hasRhPermission({ ...limited, workspaceTabs: [] }, "leaders_read"), false);
  assert.equal(hasRhPermission({ ...rh, allowed: false }, "weekly_point"), false);
  assert.equal(hasRhPermission({ ...rh, departments: { rh: false } }, "weekly_point"), false);
});
test("RH, commercial and regional access never cross departments", () => {
  for (const access of [rh, commercial, regional])
    for (const key of WORKSPACE_KEYS) {
      const permitted = eligibleWorkspaceTabs(access).includes(key);
      assert.equal(hasWorkspaceTab({ ...access, workspaceTabs: [key] }, key), permitted);
    }
  assert.equal(utilityRole({ ...regional, workspaceTabs: [] }), null);
  assert.equal(utilityRole({ ...rh, workspaceTabs: ["regional_medidores"] }), null);
  assert.deepEqual(
    filterUtilityUnits(
      { ...regional, workspaceTabs: ["regional_medidores"] },
      [{ id: "a" }, { id: "b" }],
      ["a"],
    ),
    [{ id: "a" }],
  );
});
test("role changes never grant unavailable commercial tools; owner not restricted", () => {
  const staff = { ...commercial, role: "colaborador", workspaceTabs: WORKSPACE_KEYS };
  assert.deepEqual(grantedWorkspaceTabs(staff), ["com_planejamento", "com_unidades"]);
  const manager = { ...commercial, role: "gestor", workspaceTabs: WORKSPACE_KEYS };
  assert.equal(hasWorkspaceTab(manager, "com_levantamento"), false);
  assert.equal(hasWorkspaceTab(manager, "com_equipe"), true);
  assert.equal(isPlatformOwner(manager), false);
  assert.deepEqual(
    grantedWorkspaceTabs({ allowed: true, role: "developer", workspaceTabs: [] }),
    WORKSPACE_KEYS,
  );
  assert.equal(isPlatformOwner(rh), false);
});
test("admin RH alternate leader view respects module grants", () => {
  const access = { ...commercial, departments: { rh: true }, workspaceTabs: ["rh_aulas"] };
  assert.deepEqual(grantedLeaderTabs(access), ["aulas"]);
});
test("admin table derives effective roles without changing real permissions", () => {
  const access = memberWorkspaceAccess({
    role: "colaborador",
    rh_manager: true,
    rh: true,
    commercial: false,
    workspace_tabs: ["rh_ferias", "com_equipe"],
  });
  assert.equal(access.role, "rh_admin");
  assert.deepEqual(grantedWorkspaceTabs(access), ["rh_ferias"]);
});
