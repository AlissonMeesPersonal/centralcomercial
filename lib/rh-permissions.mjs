import { hasWorkspaceTab, RH_TAB_PERMISSION } from "./workspace-tabs.mjs";
import { canUseLeaderRhModule } from "./leader-tabs.mjs";

// Server-side permission vocabulary, also used to render the administrative controls.
// All current operational records belong to the legacy 26Fit installation.
// Do not onboard another tenant until every legacy query and file is scoped.
export const RH_PERMISSIONS = Object.freeze({
  leaders_read: "Consultar líderes e unidades",
  leaders_register: "Pré-cadastrar e convidar líderes",
  leaders_assign: "Vincular unidades",
  leaders_transfer: "Trocar responsáveis",
  leaders_status: "Bloquear ou reativar líderes",
  units_config: "Configurar unidades e prazos",
  weekly_point: "Conferências semanais e rankings",
  classes_read: "Consultar aulas coletivas e competências",
  classes_teachers: "Gerenciar professores e valores",
  classes_documents: "Gerenciar folhas ponto e notas fiscais",
  classes_review: "Conferir e aprovar entregas",
  classes_closing: "Abrir e fechar competências",
  classes_download: "Baixar documentos e ZIP",
  certificates: "Gerenciar atestados",
  vacations: "Gerenciar férias",
  library: "Gerenciar documentos de apoio",
  purchases: "Gerar planilhas de compras",
  unit_demands: "Consultar e gerenciar demandas de unidade",
});
export const RH_KEYS = Object.freeze(Object.keys(RH_PERMISSIONS));
export const validGrants = (value) =>
  Array.isArray(value) &&
  value.length <= RH_KEYS.length &&
  new Set(value).size === value.length &&
  value.every((key) => RH_KEYS.includes(key));
export const isPlatformOwner = (access) => access?.allowed === true && access.role === "developer";
export const isRhSupervisor = (access) =>
  access?.allowed === true &&
  access.departments?.rh === true &&
  (["developer", "admin"].includes(access.role) ||
    access.role === "rh_admin" ||
    access.leaderSupervisor === true);
export function hasRhPermission(access, permission) {
  if (!isRhSupervisor(access) || !RH_KEYS.includes(permission)) return false;
  if (access.role !== "developer" && !hasWorkspaceTab(access, RH_TAB_PERMISSION[permission]))
    return false;
  if (access.role === "rh_admin") return access.rhPermissions?.includes(permission) === true;
  return true;
}
export function canUseRhModule(access, permission, leaderTab) {
  if (!access?.allowed || !access.departments?.rh || !RH_KEYS.includes(permission)) return false;
  return access.role === "lider"
    ? canUseLeaderRhModule(access, permission, leaderTab)
    : hasRhPermission(access, permission);
}
