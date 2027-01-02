import test from "node:test";
import assert from "node:assert/strict";
import {
  utilityRole,
  managesUtilities,
  filterUtilityUnits,
  validRegionalUnits,
} from "../lib/regional-permissions.mjs";
import { canUseRhModule, RH_KEYS, validGrants, isPlatformOwner } from "../lib/rh-permissions.mjs";
const regional = {
  allowed: true,
  role: "regional",
  workspaceTabs: null,
  departments: { regional: true, rh: false, commercial: false },
};
const leader = {
  allowed: true,
  role: "lider",
  departments: { rh: true },
  leaderTabs: ["medidores"],
};
const owner = {
  allowed: true,
  role: "developer",
  departments: { rh: true, commercial: true, regional: true },
};
const manager = {
  allowed: true,
  role: "rh_admin",
  departments: { rh: true, regional: false },
  leaderSupervisor: true,
  rhPermissions: ["utilities", ...RH_KEYS],
};
const units = [{ id: "unidade-a" }, { id: "unidade-b" }];
test("controle regional é independente do RH, Comercial e supervisão legada", () => {
  assert.equal(utilityRole(regional), "regional");
  assert.equal(managesUtilities(regional), true);
  for (const access of [
    manager,
    { ...manager, role: "admin" },
    { ...manager, role: "gestor" },
    { ...manager, role: "colaborador" },
  ]) {
    assert.equal(utilityRole(access), null);
    assert.equal(managesUtilities(access), false);
  }
  assert.equal(canUseRhModule(manager, "utilities"), false);
  assert.equal(RH_KEYS.includes("utilities"), false);
  assert.equal(validGrants(["utilities"]), false);
  assert.equal(
    RH_KEYS.every((key) => !canUseRhModule(regional, key)),
    true,
  );
  assert.equal(isPlatformOwner(regional), false);
});
test("coordenador e líder só possuem acesso às unidades atribuídas; owner tem controle geral", () => {
  assert.deepEqual(filterUtilityUnits(regional, units, ["unidade-a"]), [units[0]]);
  assert.deepEqual(filterUtilityUnits(leader, units, ["unidade-b"]), [units[1]]);
  assert.deepEqual(filterUtilityUnits(regional, units, ["unidade-inexistente"]), []);
  assert.deepEqual(filterUtilityUnits(regional, units, null), []);
  assert.deepEqual(filterUtilityUnits(owner, units, []), units);
  assert.equal(managesUtilities(leader), false);
  assert.equal(managesUtilities(owner), true);
});
test("bloqueios e acesso inconsistente não passam na autorização", () => {
  assert.equal(utilityRole({ ...regional, allowed: false }), null);
  assert.deepEqual(filterUtilityUnits({ ...regional, allowed: false }, units, ["unidade-a"]), []);
  assert.equal(utilityRole({ ...regional, departments: { regional: true, rh: true } }), null);
  assert.equal(
    utilityRole({ ...regional, departments: { regional: true, commercial: true } }),
    null,
  );
  assert.equal(utilityRole({ ...regional, departments: { regional: false } }), null);
});
test("validação rejeita unidades inválidas, repetidas ou seleção excessiva", () => {
  assert.equal(validRegionalUnits(["unidade-1", "unidade-2"]), true);
  for (const ids of [
    null,
    ["../abc"],
    ["unidade-1", "unidade-1"],
    [123],
    Array.from({ length: 201 }, (_, i) => "unidade-" + i),
  ])
    assert.equal(validRegionalUnits(ids), false);
});
