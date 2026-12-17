import { randomBytes } from "node:crypto";
import { getRhAccess } from "../../../../lib/access";
import { database } from "../../../../lib/db";
import { hashToken } from "../../../../lib/invitations";
import { sendCentralTeamInvite } from "../../../../lib/emails/team-invite";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
const emailOK = (x) =>
  typeof x === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x) && x.length <= 255;
export async function POST(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return reply({ error: "Origem não autorizada." }, 403);
    const access = await getRhAccess();
    if (!access.allowed) return reply({ error: "Faça login." }, 401);
    const sql = database();
    const supervisor =
      ["developer", "admin"].includes(access.role) ||
      (access.role !== "lider" &&
        (
          await sql.query("SELECT 1 FROM cc_leader_supervisors WHERE lower(email)=$1 LIMIT 1", [
            access.email,
          ])
        ).length > 0);
    if (!supervisor)
      return reply({ error: "Somente a responsável de ponto pode convidar líderes." }, 403);
    const body = await request.json();
    const name = String(body.name || "")
      .trim()
      .slice(0, 120);
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const unitIds = Array.isArray(body.unitIds) ? [...new Set(body.unitIds)] : [];
    if (
      name.length < 2 ||
      !emailOK(email) ||
      !unitIds.length ||
      unitIds.length > 100 ||
      !unitIds.every((x) => typeof x === "string" && /^[\w-]{6,180}$/.test(x))
    )
      return reply({ error: "Informe nome, e-mail e unidades válidas." }, 422);
    const [existing, hidden, found] = await Promise.all([
      sql.query("SELECT status FROM cc_team_members WHERE lower(email)=$1 LIMIT 1", [email]),
      sql.query("SELECT 1 FROM cc_hidden_developers WHERE lower(email)=$1 LIMIT 1", [email]),
      sql.query(
        "SELECT id FROM cc_unit_seed WHERE id=ANY($1::text[]) UNION SELECT id FROM cc_unit_records WHERE id=ANY($1::text[])",
        [unitIds],
      ),
    ]);
    if (existing.length || hidden.length)
      return reply(
        {
          error:
            "Este usuário já existe. Gerencie suas unidades na Equipe ou utilize outro e-mail.",
        },
        409,
      );
    if (found.length !== unitIds.length)
      return reply({ error: "Há unidades desconhecidas no cadastro." }, 422);
    const token = randomBytes(32).toString("base64url");
    const tokenHash = hashToken(token);
    await sql.query(
      "WITH old AS (UPDATE cc_team_invitations SET revoked_at=now() WHERE lower(email)=$1 AND accepted_at IS NULL AND revoked_at IS NULL RETURNING token_hash) INSERT INTO cc_team_invitations(token_hash,email,name,role,invited_by,expires_at,unit_ids) VALUES($2,$1,$3,'lider',$4,now()+interval '7 days',$5::text[])",
      [email, tokenHash, name, access.email, unitIds],
    );
    // Convites originados no RH recebem acesso exclusivamente ao RH.
    // O líder só enxerga as unidades vinculadas ao convite.
    await sql.query(
      "INSERT INTO cc_department_access(email,commercial,rh,updated_by) VALUES($1,false,true,$2) ON CONFLICT(email) DO UPDATE SET commercial=false,rh=true,updated_by=excluded.updated_by,updated_at=now()",
      [email, access.email],
    );
    await sql.query(
      "INSERT INTO cc_team_audit(actor_email,target_email,action,new_value) VALUES($1,$2,'invite',$3::jsonb)",
      [
        access.email,
        email,
        JSON.stringify({ role: "lider", name, unitIds, source: "gestao_lideres" }),
      ],
    );
    const url = "https://centralcomercial-eta.vercel.app/convite/" + token;
    const delivery = await sendCentralTeamInvite({
      email,
      name,
      role: "lider",
      url,
      tokenHash,
      department: "rh",
    });
    return reply(
      {
        url,
        emailStatus: delivery.status,
        message:
          delivery.status === "accepted"
            ? "Convite de líder encaminhado por e-mail."
            : "Convite criado; compartilhe o link de convite individual caso o e-mail não seja entregue.",
      },
      201,
    );
  } catch (e) {
    console.error("leader invite:", e?.code || "error");
    return reply({ error: "Falha ao convidar líder." }, 503);
  }
}
