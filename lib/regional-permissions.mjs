import { hasWorkspaceTab } from "./workspace-tabs.mjs";
import { hasLeaderTab } from "./leader-tabs.mjs";

// The installation currently has a single company. Regional access is explicit
// and independent of RH/commercial; never infer access from a job title alone.
export const validRegionalUnits = (ids) =>
  Array.isArray(ids) &&
  ids.length <= 200 &&
  new Set(ids).size === ids.length &&
  ids.every((id) => typeof id === "string" && /^[\w-]{6,180}$/.test(id));

export function utilityRole(access) {
  if (access?.allowed !== true) return null;
  if (access.role === "developer") return "owner";
  if (
    access.role === "regional" &&
    access.departments?.regional === true &&
    !access.departments.rh &&
    !access.departments.commercial &&
    hasWorkspaceTab(access, "regional_medidores")
  )
    return "regional";
  if (access.role === "lider" && hasLeaderTab(access, "medidores")) return "leader";
  return null;
}
export const managesUtilities = (access) => ["owner", "regional"].includes(utilityRole(access));
export function filterUtilityUnits(access, units, assignedIds) {
  const role = utilityRole(access);
  if (role === "owner") return units;
  if (!role) return [];
  const scope = new Set(Array.isArray(assignedIds) ? assignedIds : []);
  return units.filter((unit) => scope.has(unit.id));
}
