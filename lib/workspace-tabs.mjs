// Workspace grants only restrict existing role/department/action rights.
// A null grant list is the compatibility state for users predating rollout.
// New users have an explicit empty list and must be enabled by the owner.
export const WORKSPACE_TABS = Object.freeze({
  rh_ponto: "Rotina de ponto e conferências",
  rh_aulas: "Aulas coletivas, professores e competências",
  rh_compras: "Solicitação de compras",
  rh_atestados: "Atestados",
  rh_ferias: "Solicitação de férias",
  rh_documentos: "Documentos de apoio",
  rh_unidades: "Gestão de unidades e prazos",
  rh_lideres: "Acessos e gerenciamento de líderes",
  rh_demandas: "Operações de demandas e orçamentos das unidades",
  com_planejamento: "Planejamento · visão geral, demandas, campanhas, calendário e acervo",
  com_leads: "Black Friday · Leads",
  com_levantamento: "Levantamento comercial",
  com_unidades: "Unidades e gerenciamento de unidades",
  com_churn: "Churn das unidades",
  com_historico: "Histórico",
  com_equipe: "Equipe",
  com_config: "Configurações",
  regional_medidores: "Água e energia",
});
export const WORKSPACE_KEYS = Object.freeze(Object.keys(WORKSPACE_TABS));
export const validWorkspaceTabs = (value) =>
  Array.isArray(value) &&
  value.length <= WORKSPACE_KEYS.length &&
  new Set(value).size === value.length &&
  value.every((key) => WORKSPACE_KEYS.includes(key));

export const RH_TAB_PERMISSION = Object.freeze({
  leaders_read: "rh_lideres",
  leaders_register: "rh_lideres",
  leaders_assign: "rh_lideres",
  leaders_transfer: "rh_lideres",
  leaders_status: "rh_lideres",
  units_config: "rh_unidades",
  weekly_point: "rh_ponto",
  classes_read: "rh_aulas",
  classes_teachers: "rh_aulas",
  classes_documents: "rh_aulas",
  classes_review: "rh_aulas",
  classes_closing: "rh_aulas",
  classes_download: "rh_aulas",
  certificates: "rh_atestados",
  vacations: "rh_ferias",
  library: "rh_documentos",
  purchases: "rh_compras",
  unit_demands: "rh_demandas",
});
export const COMMERCIAL_NAV_TAB = Object.freeze({
  "Visão geral": "com_planejamento",
  Demandas: "com_planejamento",
  Campanhas: "com_planejamento",
  "Black Friday • Leads": "com_leads",
  "Levantamento comercial": "com_levantamento",
  Calendário: "com_planejamento",
  Unidades: "com_unidades",
  "Churn das unidades": "com_churn",
  "Gerenciar unidades": "com_unidades",
  Acervo: "com_planejamento",
  Histórico: "com_historico",
  Equipe: "com_equipe",
  Configurações: "com_config",
});
const roleManagers = ["developer", "admin", "gestor"];
export function eligibleWorkspaceTabs(access) {
  if (access?.allowed !== true) return [];
  if (access.role === "developer") return [...WORKSPACE_KEYS];
  const keys = [];
  if (
    access.departments?.rh &&
    access.role !== "lider" &&
    (["admin", "rh_admin"].includes(access.role) || access.leaderSupervisor === true)
  ) {
    keys.push(...WORKSPACE_KEYS.filter((k) => k.startsWith("rh_")));
  }
  if (access.departments?.commercial && !["rh_admin", "regional"].includes(access.role)) {
    keys.push("com_planejamento", "com_unidades");
    if (["admin", "gestor", "lider"].includes(access.role)) keys.push("com_churn");
    if (roleManagers.includes(access.role))
      keys.push("com_leads", "com_historico", "com_equipe", "com_config");
    if (access.role === "admin") keys.push("com_levantamento");
  }
  if (
    access.role === "regional" &&
    access.departments?.regional &&
    !access.departments.rh &&
    !access.departments.commercial
  )
    keys.push("regional_medidores");
  return WORKSPACE_KEYS.filter((key) => keys.includes(key));
}
export function grantedWorkspaceTabs(access) {
  const eligible = eligibleWorkspaceTabs(access);
  if (access?.role === "developer" || access?.workspaceTabs === null) return eligible;
  if (!validWorkspaceTabs(access?.workspaceTabs)) return [];
  return eligible.filter((key) => access.workspaceTabs.includes(key));
}
export const hasWorkspaceTab = (access, key) => grantedWorkspaceTabs(access).includes(key);

// Admin table rows describe registered profiles, even before email verification.
export function memberWorkspaceAccess(u) {
  const role = u.regional ? "regional" : u.rh_manager ? "rh_admin" : u.role;
  return {
    allowed: true,
    role,
    departments: { rh: !!u.rh, commercial: !!u.commercial, regional: !!u.regional },
    leaderSupervisor: !!u.leader_supervisor,
    workspaceTabs: u.workspace_tabs,
  };
}
