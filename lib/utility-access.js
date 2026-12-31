import { getPlatformAccess } from "./access";
import { database } from "./db";
import { respond } from "./rh-classes";
import { filterUtilityUnits, managesUtilities, utilityRole } from "./regional-permissions.mjs";

export async function utilityContext() {
  const access = await getPlatformAccess();
  const role = utilityRole(access);
  if (!role)
    return {
      error: respond({ error: "Acesso ao controle de água e energia não autorizado." }, 403),
    };
  return { access, sql: database(), role, supervisor: managesUtilities(access) };
}
export async function utilityUnits(ctx) {
  const known = await ctx.sql.query(
    "SELECT DISTINCT ON (id) id,name FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION ALL SELECT id,payload->>'name' AS name FROM cc_unit_records) t WHERE name IS NOT NULL ORDER BY id,name",
  );
  let assigned = [];
  if (ctx.role === "regional") {
    const rows = await ctx.sql.query(
      "SELECT regional_unit_ids FROM cc_department_access WHERE lower(email)=$1 AND regional AND NOT commercial AND NOT rh",
      [ctx.access.email],
    );
    assigned = rows[0]?.regional_unit_ids || [];
  } else if (ctx.role === "leader") {
    const rows = await ctx.sql.query(
      "SELECT unit_id FROM cc_team_unit_assignments WHERE lower(email)=$1",
      [ctx.access.email],
    );
    assigned = rows.map((row) => row.unit_id);
  }
  return filterUtilityUnits(ctx.access, known, assigned).sort((a, b) =>
    a.name.localeCompare(b.name, "pt-BR"),
  );
}
export async function utilityUnitAuthorized(ctx, unitId) {
  if (typeof unitId !== "string" || !/^[\w-]{6,180}$/.test(unitId)) return false;
  return (await utilityUnits(ctx)).some((unit) => unit.id === unitId);
}
