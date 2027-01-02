import { getPlatformAccess } from "../../../../lib/access";
import { database } from "../../../../lib/db";
import { canManageLeaderTabs, validLeaderTabs } from "../../../../lib/leader-tabs.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const send = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });

export async function PATCH(request) {
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin)
      return send({ error: "Origem não autorizada." }, 403);
    const access = await getPlatformAccess();
    if (!canManageLeaderTabs(access))
      return send({ error: "Somente o administrador geral pode liberar as abas." }, 403);
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const tabs = body.tabs;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255 || !validLeaderTabs(tabs))
      return send({ error: "Usuário ou abas inválidos." }, 422);
    const rows = await database().query(
      `WITH old AS MATERIALIZED (
        SELECT email,leader_tabs FROM cc_team_members
        WHERE lower(email)=$1 AND role='lider'
         AND NOT EXISTS (SELECT 1 FROM cc_hidden_developers h WHERE lower(h.email)=$1)
        FOR UPDATE
      ), changed AS (
        UPDATE cc_team_members m SET leader_tabs=$2::text[],updated_at=now()
        FROM old WHERE m.email=old.email AND m.role='lider'
        RETURNING m.email,m.leader_tabs
      ), audit AS (
        INSERT INTO cc_team_audit(actor_email,target_email,action,old_value,new_value)
        SELECT $3,changed.email,'leader_tab_permissions',
          jsonb_build_object('tabs',old.leader_tabs),jsonb_build_object('tabs',changed.leader_tabs)
        FROM changed JOIN old USING(email) RETURNING target_email
      ) SELECT changed.leader_tabs FROM changed JOIN audit ON audit.target_email=changed.email`,
      [email, tabs, access.email],
    );
    if (!rows.length) return send({ error: "Líder não encontrado." }, 404);
    return send({ ok: true, tabs: rows[0].leader_tabs });
  } catch {
    return send({ error: "Não foi possível atualizar as abas do líder." }, 503);
  }
}
