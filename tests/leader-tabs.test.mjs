import test from "node:test";
import assert from "node:assert/strict";
import {
  LEADER_TAB_KEYS,
  validLeaderTabs,
  grantedLeaderTabs,
  hasLeaderTab,
  canManageLeaderTabs,
  taskCategoryAllowed,
  taskScope,
} from "../lib/leader-tabs.mjs";
import { canUseRhModule, RH_KEYS, hasRhPermission } from "../lib/rh-permissions.mjs";
import { utilityRole } from "../lib/regional-permissions.mjs";
const leader = { role: "lider", allowed: true, departments: { rh: true, commercial: false } };
const owner = { role: "developer", allowed: true, departments: { rh: true, commercial: true } };
const manager = {
  role: "rh_admin",
  workspaceTabs: null,
  allowed: true,
  departments: { rh: true },
  rhPermissions: ["weekly_point", "unit_demands"],
};

test("novo líder começa sem abas; grants desconhecidos, duplicados e malformados negam", () => {
  assert.equal(validLeaderTabs([]), true);
  assert.equal(validLeaderTabs(LEADER_TAB_KEYS), true);
  for (const value of [
    null,
    undefined,
    "aulas",
    {},
    ["painel"],
    ["*"],
    ["aulas", "aulas"],
    [null],
  ]) {
    assert.equal(validLeaderTabs(value), false);
    assert.deepEqual(grantedLeaderTabs({ ...leader, leaderTabs: value }), []);
  }
  assert.ok(RH_KEYS.every((key) => !canUseRhModule({ ...leader, leaderTabs: [] }, key)));
});
test("cada ferramenta autoriza apenas suas APIs, incluindo downloads e documentos", () => {
  const mapping = {
    compras: ["purchases"],
    ponto: ["weekly_point"],
    aulas: [
      "classes_read",
      "classes_teachers",
      "classes_documents",
      "classes_review",
      "classes_closing",
      "classes_download",
    ],
    atestados: ["certificates"],
    ferias: ["vacations"],
    documentos: ["library"],
    demandas: ["unit_demands"],
    manutencao: ["unit_demands"],
    orcamentos: [],
    medidores: [],
  };
  for (const tab of LEADER_TAB_KEYS) {
    const access = { ...leader, leaderTabs: [tab] };
    assert.deepEqual(grantedLeaderTabs(access), [tab]);
    for (const key of RH_KEYS)
      assert.equal(canUseRhModule(access, key), mapping[tab].includes(key), tab + "/" + key);
    assert.equal(canUseRhModule(access, "unit_demands", "orcamentos"), tab === "orcamentos");
    assert.equal(utilityRole(access), tab === "medidores" ? "leader" : null);
    assert.equal(hasRhPermission(access, "leaders_register"), false);
  }
});
test("manutenção e demandas separam categorias; orçamentos não liberam demandas ou fotos", () => {
  for (const [tabs, scope] of [
    [[], [false, false]],
    [["demandas"], [true, false]],
    [["manutencao"], [false, true]],
    [
      ["demandas", "manutencao"],
      [true, true],
    ],
    [["orcamentos"], [false, false]],
  ]) {
    const access = { ...leader, leaderTabs: tabs };
    assert.deepEqual(taskScope(access), { general: scope[0], maintenance: scope[1] });
    assert.equal(taskCategoryAllowed(access, "geral"), scope[0]);
    assert.equal(taskCategoryAllowed(access, "manutencao"), scope[1]);
  }
});
test("somente proprietário concede abas; suspensão e revogação RH prevalecem", () => {
  assert.equal(canManageLeaderTabs(owner), true);
  for (const access of [leader, manager, { ...owner, role: "admin" }, { ...owner, allowed: false }])
    assert.equal(canManageLeaderTabs(access), false);
  for (const access of [
    { ...leader, allowed: false, leaderTabs: LEADER_TAB_KEYS },
    { ...leader, departments: { rh: false }, leaderTabs: LEADER_TAB_KEYS },
  ]) {
    assert.deepEqual(grantedLeaderTabs(access), []);
    assert.equal(hasLeaderTab(access, "aulas"), false);
    assert.equal(utilityRole(access), null);
  }
  assert.equal(canUseRhModule(manager, "weekly_point"), true);
  assert.equal(canUseRhModule(manager, "unit_demands", "orcamentos"), true);
  assert.equal(canUseRhModule(manager, "vacations"), false);
  assert.deepEqual(grantedLeaderTabs(owner), LEADER_TAB_KEYS);
});
