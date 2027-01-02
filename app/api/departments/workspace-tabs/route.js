import { getPlatformAccess } from "../../../../lib/access";
import { database } from "../../../../lib/db";
import { isPlatformOwner } from "../../../../lib/rh-permissions.mjs";
import {
  eligibleWorkspaceTabs,
  memberWorkspaceAccess,
  validWorkspaceTabs,
} from "../../../../lib/workspace-tabs.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const send = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
export async function PATCH(request) {
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin)
      return send({ error: "Origem não autorizada." }, 403);
    const access = await getPlatformAccess();
    if (!isPlatformOwner(access))
      return send({ error: "Somente a administração geral pode liberar ferramentas." }, 403);
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 255 ||
      !validWorkspaceTabs(body?.tabs)
    )
      return send({ error: "Usuário ou ferramentas inválidos." }, 422);
    const sql = database();
    const current = await sql.query(
      `SELECT m.email,m.role,m.workspace_tabs,
      COALESCE(d.commercial,true) commercial,COALESCE(d.rh,m.role='admin') rh,
      COALESCE(d.regional,false) regional,COALESCE(g.enabled,false) rh_manager,
      EXISTS(SELECT 1 FROM cc_leader_supervisors s WHERE lower(s.email)=lower(m.email)) leader_supervisor
      FROM cc_team_members m LEFT JOIN cc_department_access d ON lower(d.email)=lower(m.email)
      LEFT JOIN cc_rh_manager_access g ON g.email=lower(m.email)
      WHERE lower(m.email)=$1 AND NOT EXISTS(SELECT 1 FROM cc_hidden_developers h WHERE lower(h.email)=$1)`,
      [email],
    );
    if (!current.length) return send({ error: "Usuário indisponível." }, 404);
    const eligible = eligibleWorkspaceTabs(memberWorkspaceAccess(current[0]));
    if (!body.tabs.every((key) => eligible.includes(key)))
      return send({ error: "Ferramenta incompatível com o perfil ou departamento." }, 422);
    const rows = await sql.query(
      `WITH old AS MATERIALIZED (
      SELECT email,workspace_tabs FROM cc_team_members WHERE lower(email)=$1
      AND role=$4 AND workspace_tabs IS NOT DISTINCT FROM $5::text[]
      AND NOT EXISTS(SELECT 1 FROM cc_hidden_developers h WHERE lower(h.email)=$1) FOR UPDATE
    ), changed AS (
      UPDATE cc_team_members m SET workspace_tabs=$2::text[],updated_at=now()
      FROM old WHERE m.email=old.email RETURNING m.email,m.workspace_tabs
    ), audit AS (
      INSERT INTO cc_team_audit(actor_email,target_email,action,old_value,new_value)
      SELECT $3,changed.email,'workspace_tab_permissions',jsonb_build_object('tabs',old.workspace_tabs),
      jsonb_build_object('tabs',changed.workspace_tabs) FROM changed JOIN old USING(email) RETURNING target_email
    ) SELECT changed.workspace_tabs FROM changed JOIN audit ON audit.target_email=changed.email`,
      [email, body.tabs, access.email, current[0].role, current[0].workspace_tabs],
    );
    if (!rows.length)
      return send({ error: "A configuração mudou. Atualize a lista e tente novamente." }, 409);
    return send({ ok: true, tabs: rows[0].workspace_tabs });
  } catch {
    return send({ error: "Não foi possível atualizar as ferramentas." }, 503);
  }
}
