import { getPlatformAccess } from "../../../lib/access";
import { database } from "../../../lib/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const send = (data, status = 200) => Response.json(data, { status, headers });
const privileged = (access) => ["developer", "admin"].includes(access.role);
async function admin() {
  const access = await getPlatformAccess();
  if (!access.allowed || !access.departments?.commercial || !privileged(access))
    return {
      error: send({ error: "Somente a administração geral pode alterar departamentos." }, 403),
    };
  return { access, sql: database() };
}
export async function GET() {
  try {
    const { access, sql, error } = await admin();
    if (error) return error;
    const users = await sql.query(
      "SELECT m.email,m.name,m.role,m.status,COALESCE(d.commercial,true) commercial,COALESCE(d.rh,m.role='admin') rh,EXISTS(SELECT 1 FROM cc_leader_supervisors s WHERE lower(s.email)=lower(m.email)) rh_supervisor FROM cc_team_members m LEFT JOIN cc_department_access d ON lower(d.email)=lower(m.email) ORDER BY m.name",
    );
    return send({ users });
  } catch {
    return send({ error: "Não foi possível carregar as permissões." }, 503);
  }
}
export async function PATCH(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return send({ error: "Origem não autorizada." }, 403);
    const { access, sql, error } = await admin();
    if (error) return error;
    const body = await request.json();
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const commercial = body.commercial === true,
      rh = body.rh === true;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (!commercial && !rh))
      return send({ error: "Selecione ao menos um departamento." }, 422);
    if (email === access.email && !commercial)
      return send(
        { error: "Seu próprio acesso comercial de administração não pode ser desabilitado." },
        422,
      );
    const member = await sql.query(
      "SELECT status FROM cc_team_members WHERE lower(email)=$1 LIMIT 1",
      [email],
    );
    if (!member.length) return send({ error: "Usuário não encontrado na equipe." }, 404);
    await sql.query(
      "INSERT INTO cc_department_access(email,commercial,rh,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO UPDATE SET commercial=excluded.commercial,rh=excluded.rh,updated_by=excluded.updated_by,updated_at=now()",
      [email, commercial, rh, access.email],
    );
    await sql.query(
      "INSERT INTO cc_department_access_audit(actor_email,target_email,commercial,rh) VALUES($1,$2,$3,$4)",
      [access.email, email, commercial, rh],
    );
    return send({ ok: true, email, commercial, rh });
  } catch {
    return send({ error: "Não foi possível alterar as permissões." }, 503);
  }
}
