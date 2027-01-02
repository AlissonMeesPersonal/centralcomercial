import { getPlatformAccess } from "../../../lib/access";
import { database } from "../../../lib/db";
import { isPlatformOwner, validGrants } from "../../../lib/rh-permissions.mjs";
import { validRegionalUnits } from "../../../lib/regional-permissions.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const send = (data, status = 200) => Response.json(data, { status, headers });
const validEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 255;
async function admin() {
  const access = await getPlatformAccess();
  if (!isPlatformOwner(access))
    return {
      error: send({ error: "Somente o administrador geral pode alterar departamentos." }, 403),
    };
  return { access, sql: database() };
}
async function regionalUnitsExist(sql, ids) {
  if (!validRegionalUnits(ids)) return false;
  const rows = await sql.query(
    "SELECT id FROM cc_unit_seed WHERE id=ANY($1::text[]) UNION SELECT id FROM cc_unit_records WHERE id=ANY($1::text[])",
    [ids],
  );
  return rows.length === ids.length;
}
const sameOrigin = (request) => request.headers.get("origin") === new URL(request.url).origin;
export async function GET(request) {
  try {
    const { sql, error } = await admin();
    if (error) return error;
    const email = new URL(request.url).searchParams.get("history");
    if (email) {
      if (!validEmail(email)) return send({ error: "E-mail inválido." }, 422);
      const history = await sql.query(
        "SELECT action,actor_email,old_value,new_value,created_at FROM cc_team_audit WHERE lower(target_email)=$1 ORDER BY id DESC LIMIT 100",
        [email.toLowerCase()],
      );
      return send({ history });
    }
    const users = await sql.query(
      `SELECT m.email,m.name,m.role,m.status,m.leader_tabs,m.workspace_tabs,COALESCE(d.commercial,true) commercial,
        COALESCE(d.rh,m.role='admin') rh,COALESCE(g.enabled,false) rh_manager,
        COALESCE(g.permissions,'[]'::jsonb) rh_permissions,COALESCE(d.regional,false) regional,
        COALESCE(d.regional_unit_ids,'{}'::text[]) regional_unit_ids,'26Fit' company,
        EXISTS(SELECT 1 FROM cc_leader_supervisors s WHERE lower(s.email)=lower(m.email)) leader_supervisor,
        EXISTS(SELECT 1 FROM neon_auth."user" a WHERE lower(a.email)=lower(m.email) AND a."emailVerified"=true) verified
        FROM cc_team_members m LEFT JOIN cc_department_access d ON lower(d.email)=lower(m.email)
        LEFT JOIN cc_rh_manager_access g ON g.email=lower(m.email)
        WHERE NOT EXISTS(SELECT 1 FROM cc_hidden_developers h WHERE lower(h.email)=lower(m.email)) ORDER BY m.name`,
    );
    const units = await sql.query(
      "SELECT DISTINCT ON(id) id,name FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION ALL SELECT id,payload->>'name' AS name FROM cc_unit_records) t WHERE name IS NOT NULL ORDER BY id,name",
    );
    return send({ users, units });
  } catch {
    return send({ error: "Não foi possível carregar as permissões." }, 503);
  }
}
export async function POST(request) {
  try {
    if (!sameOrigin(request)) return send({ error: "Origem não autorizada." }, 403);
    const { access, sql, error } = await admin();
    if (error) return error;
    const body = await request.json();
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const name = String(body.name || "").trim();
    const regional = body.regional === true;
    const regionalUnits = body.regionalUnits ?? [];
    // This installation currently contains only 26Fit data. Never accept a tenant ID from the client.
    if (
      !validEmail(email) ||
      name.length < 2 ||
      name.length > 120 ||
      !validGrants(body.permissions) ||
      !validRegionalUnits(regionalUnits) ||
      (regional
        ? !regionalUnits.length || body.permissions.length !== 0
        : regionalUnits.length !== 0) ||
      !(await regionalUnitsExist(sql, regionalUnits))
    )
      return send({ error: "Nome, e-mail ou permissões inválidos." }, 422);
    const created = await sql.query(
      `WITH member AS (
      INSERT INTO cc_team_members(email,name,role,status,created_by)
      SELECT $1,$2,'colaborador','active',$3
      WHERE NOT EXISTS(SELECT 1 FROM cc_hidden_developers WHERE lower(email)=$1)
        AND NOT EXISTS(SELECT 1 FROM cc_team_members WHERE lower(email)=$1)
        AND NOT EXISTS(SELECT 1 FROM cc_team_invitations WHERE lower(email)=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now())
        AND NOT EXISTS(SELECT 1 FROM neon_auth."user" WHERE lower(email)=$1)
      ON CONFLICT DO NOTHING RETURNING email
    ), dept AS (
      INSERT INTO cc_department_access(email,commercial,rh,updated_by,regional,regional_unit_ids)
      SELECT email,false,NOT $5::boolean,$3,$5::boolean,$6::text[] FROM member RETURNING email
    ), grant_access AS (
      INSERT INTO cc_rh_manager_access(email,enabled,permissions,updated_by)
      SELECT email,true,$4::jsonb,$3 FROM member WHERE NOT $5::boolean RETURNING email
    ), audit AS (
      INSERT INTO cc_team_audit(actor_email,target_email,action,new_value)
      SELECT $3,email,CASE WHEN $5::boolean THEN 'register_regional' ELSE 'register_rh_manager' END,jsonb_build_object('role',CASE WHEN $5::boolean THEN 'regional' ELSE 'rh_admin' END,'permissions',$4::jsonb,'regional_unit_ids',$6::text[],'company','26Fit') FROM member RETURNING target_email
    ) SELECT email FROM member`,
      [email, name, access.email, JSON.stringify(body.permissions), regional, regionalUnits],
    );
    if (!created.length) return send({ error: "E-mail já cadastrado ou indisponível." }, 409);
    return send({ ok: true, email, registrationUrl: "/cadastro-lider" }, 201);
  } catch {
    return send({ error: "Não foi possível pré-cadastrar." }, 503);
  }
}
export async function PATCH(request) {
  try {
    if (!sameOrigin(request)) return send({ error: "Origem não autorizada." }, 403);
    const { access, sql, error } = await admin();
    if (error) return error;
    const body = await request.json();
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const { commercial, rh, rhManager, permissions, status, regional, regionalUnits } = body;
    if (
      !validEmail(email) ||
      typeof commercial !== "boolean" ||
      typeof rh !== "boolean" ||
      typeof rhManager !== "boolean" ||
      !validGrants(permissions) ||
      !["active", "suspended"].includes(status) ||
      typeof regional !== "boolean" ||
      !validRegionalUnits(regionalUnits) ||
      (!commercial && !rh && !regional) ||
      (rhManager && (!rh || commercial || regional)) ||
      (regional
        ? commercial || rh || rhManager || !regionalUnits.length || permissions.length !== 0
        : regionalUnits.length !== 0) ||
      !(await regionalUnitsExist(sql, regionalUnits))
    )
      return send(
        {
          error:
            "Configuração inválida. Coordenação Regional e Gestão de RH são perfis independentes.",
        },
        422,
      );
    const rows = await sql.query(
      `WITH old AS MATERIALIZED (
      SELECT m.email,m.role,m.status,COALESCE(d.commercial,true) commercial,
       COALESCE(d.rh,m.role='admin') rh,COALESCE(g.enabled,false) rh_manager,
       COALESCE(g.permissions,'[]'::jsonb) permissions,COALESCE(d.regional,false) regional,
       COALESCE(d.regional_unit_ids,'{}'::text[]) regional_unit_ids
      FROM cc_team_members m LEFT JOIN cc_department_access d ON lower(d.email)=lower(m.email)
       LEFT JOIN cc_rh_manager_access g ON g.email=lower(m.email)
      WHERE lower(m.email)=$1 AND NOT EXISTS(SELECT 1 FROM cc_hidden_developers h WHERE lower(h.email)=$1)
       AND (NOT ($4 OR $8) OR m.role='colaborador')
    ), member AS (
      UPDATE cc_team_members m SET status=$6,activation_pending=CASE WHEN $6='suspended' THEN false ELSE m.activation_pending END,
      updated_at=now() FROM old WHERE m.email=old.email RETURNING m.email
    ), dept AS (
      INSERT INTO cc_department_access(email,commercial,rh,updated_by,regional,regional_unit_ids)
      SELECT email,$2,$3,$7,$8,$9::text[] FROM member ON CONFLICT(email) DO UPDATE SET commercial=excluded.commercial,rh=excluded.rh,regional=excluded.regional,regional_unit_ids=excluded.regional_unit_ids,updated_by=excluded.updated_by,updated_at=now() RETURNING email
    ), grants AS (
      INSERT INTO cc_rh_manager_access(email,enabled,permissions,updated_by)
      SELECT email,$4,$5::jsonb,$7 FROM member WHERE $4 OR EXISTS(SELECT 1 FROM cc_rh_manager_access WHERE email=member.email)
      ON CONFLICT(email) DO UPDATE SET enabled=excluded.enabled,permissions=excluded.permissions,updated_by=excluded.updated_by,updated_at=now() RETURNING email
    ), audit AS (
      INSERT INTO cc_team_audit(actor_email,target_email,action,old_value,new_value)
      SELECT $7,email,'department_permissions',to_jsonb(old),jsonb_build_object('commercial',$2::boolean,'rh',$3::boolean,'rh_manager',$4::boolean,'permissions',$5::jsonb,'status',$6::text,'regional',$8::boolean,'regional_unit_ids',$9::text[]) FROM old RETURNING target_email
    ), legacy_audit AS (
      INSERT INTO cc_department_access_audit(actor_email,target_email,commercial,rh) SELECT $7,email,$2,$3 FROM member
    ) SELECT email FROM member`,
      [
        email,
        commercial,
        rh,
        rhManager,
        JSON.stringify(permissions),
        status,
        access.email,
        regional,
        regionalUnits,
      ],
    );
    if (!rows.length) return send({ error: "Usuário indisponível ou perfil incompatível." }, 403);
    return send({ ok: true });
  } catch {
    return send({ error: "Não foi possível alterar as permissões." }, 503);
  }
}
