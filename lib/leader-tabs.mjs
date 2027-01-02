import { hasWorkspaceTab } from "./workspace-tabs.mjs";
// Module grants are independent of the leader's unit assignments.
// Only the platform owner can change these grants; unknown values deny access.
export const LEADER_TABS = Object.freeze({
  demandas: "Minhas demandas",
  manutencao: "Manutenção",
  orcamentos: "Orçamentos",
  compras: "Solicitação de compras",
  medidores: "Água e energia",
  ponto: "Rotina de ponto",
  aulas: "Aulas coletivas",
  atestados: "Atestados",
  ferias: "Solicitação de férias",
  documentos: "Documentos de apoio",
});
export const LEADER_TAB_KEYS = Object.freeze(Object.keys(LEADER_TABS));
export const validLeaderTabs = (value) =>
  Array.isArray(value) &&
  value.length <= LEADER_TAB_KEYS.length &&
  new Set(value).size === value.length &&
  value.every((key) => typeof key === "string" && LEADER_TAB_KEYS.includes(key));

export function grantedLeaderTabs(access) {
  if (access?.allowed !== true || access.departments?.rh !== true) return [];
  if (access.role === "developer") return [...LEADER_TAB_KEYS];
  if (access.role === "admin") {
    const workspace = {
      demandas: "rh_demandas",
      manutencao: "rh_demandas",
      orcamentos: "rh_demandas",
      compras: "rh_compras",
      ponto: "rh_ponto",
      aulas: "rh_aulas",
      atestados: "rh_atestados",
      ferias: "rh_ferias",
      documentos: "rh_documentos",
    };
    return LEADER_TAB_KEYS.filter(
      (key) => key !== "medidores" && hasWorkspaceTab(access, workspace[key]),
    );
  }
  if (access.role !== "lider" || !validLeaderTabs(access.leaderTabs)) return [];
  return LEADER_TAB_KEYS.filter((key) => access.leaderTabs.includes(key));
}
export function hasLeaderTab(access, tab) {
  return grantedLeaderTabs(access).includes(tab);
}
export function canManageLeaderTabs(access) {
  return access?.allowed === true && access.role === "developer";
}
const leaderRhTabs = Object.freeze({
  weekly_point: "ponto",
  classes_read: "aulas",
  classes_teachers: "aulas",
  classes_documents: "aulas",
  classes_review: "aulas",
  classes_closing: "aulas",
  classes_download: "aulas",
  certificates: "atestados",
  vacations: "ferias",
  library: "documentos",
  purchases: "compras",
});
export function canUseLeaderRhModule(access, permission, overrideTab) {
  if (access?.role !== "lider") return false;
  // The quotation generator formerly shared the demands permission; its tab is independent.
  if (permission === "unit_demands") {
    if (overrideTab === "orcamentos") return hasLeaderTab(access, "orcamentos");
    return hasLeaderTab(access, "demandas") || hasLeaderTab(access, "manutencao");
  }
  return hasLeaderTab(access, leaderRhTabs[permission]);
}
export function taskCategoryAllowed(access, category) {
  if (access?.role !== "lider") return true; // Caller already checked RH supervisor permission.
  return hasLeaderTab(access, category === "manutencao" ? "manutencao" : "demandas");
}
export function taskScope(access) {
  if (access?.role !== "lider") return { general: true, maintenance: true };
  return {
    general: hasLeaderTab(access, "demandas"),
    maintenance: hasLeaderTab(access, "manutencao"),
  };
}
