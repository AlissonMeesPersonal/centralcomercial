import { getRhAccess } from "../../../../lib/access";
import { database } from "../../../../lib/db";
import { respond, currentPeriod } from "../../../../lib/rh-classes";
import { grantedLeaderTabs } from "../../../../lib/leader-tabs.mjs";
import { isRhSupervisor } from "../../../../lib/rh-permissions.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const access = await getRhAccess();
    if (!access.allowed || !["developer", "admin", "lider"].includes(access.role))
      return respond({ error: "Acesso à liderança não autorizado." }, 403);
    const sql = database();
    const supervisor = isRhSupervisor(access);
    const units = await sql.query(
      `SELECT DISTINCT ON(id) id,name FROM (
        SELECT id,payload->>'name' AS name FROM cc_unit_seed
        UNION ALL SELECT id,payload->>'name' AS name FROM cc_unit_records
      ) u WHERE name IS NOT NULL AND ($1::boolean OR EXISTS (
        SELECT 1 FROM cc_team_unit_assignments a WHERE lower(a.email)=$2 AND a.unit_id=u.id
      )) ORDER BY id,name`,
      [supervisor, access.email],
    );
    return respond({
      units: units.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
      tabs: grantedLeaderTabs(access),
      today: currentPeriod().today,
    });
  } catch {
    return respond({ error: "Não foi possível carregar o acesso às ferramentas." }, 503);
  }
}
