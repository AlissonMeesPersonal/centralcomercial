import { database } from "../../../../lib/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const respond = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
export async function POST(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    if (Number(request.headers.get("content-length") || 0) > 1000)
      return respond({ error: "Solicitação inválida." }, 413);
    const { email } = await request.json();
    const normalized = String(email || "")
      .trim()
      .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 255)
      return respond({ error: "Informe um e-mail válido." }, 422);
    const rows = await database().query(
      "SELECT m.name FROM cc_team_members m JOIN cc_department_access d ON lower(d.email)=lower(m.email) AND d.rh=true AND NOT d.commercial LEFT JOIN cc_rh_manager_access g ON g.email=lower(m.email) WHERE lower(m.email)=$1 AND ((m.role='lider' AND m.status='suspended' AND m.activation_pending) OR (m.role='colaborador' AND m.status='active' AND g.enabled)) LIMIT 1",
      [normalized],
    );
    if (!rows.length)
      return respond(
        {
          error: "Cadastro ainda não autorizado pelo RH. Solicite o pré-cadastro à sua liderança.",
        },
        403,
      );
    return respond({ ok: true, name: rows[0].name, email: normalized });
  } catch {
    return respond({ error: "Não foi possível validar o pré-cadastro." }, 503);
  }
}
