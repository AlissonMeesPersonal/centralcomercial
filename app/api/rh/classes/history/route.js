import { rhContext, respond, currentPeriod } from "../../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Histórico real das competências já registradas, inclusive as encerradas.
// Não cria competências nem altera os documentos.
export async function GET() {
  try {
    const ctx = await rhContext("classes_read");
    if (ctx.error) return ctx.error;
    if (!ctx.supervisor)
      return respond({ error: "A consulta consolidada é exclusiva da supervisão do RH." }, 403);
    const current = currentPeriod().today.slice(0, 7);
    const rows = await ctx.sql.query(
      `SELECT u.competence,u.unit_id,u.status,p.status AS period_status,
        COALESCE(n.name,u.unit_id) AS unit_name,
        (SELECT count(*)::int FROM cc_rh_class_monthly_roster r
         WHERE r.competence=u.competence AND r.unit_id=u.unit_id) AS teacher_count,
        (SELECT count(*)::int FROM cc_rh_class_monthly_roster r
         WHERE r.competence=u.competence AND r.unit_id=u.unit_id
           AND (r.no_classes OR EXISTS (
             SELECT 1 FROM cc_rh_class_submissions s
             WHERE s.competence=r.competence AND s.unit_id=r.unit_id
               AND s.teacher_id=r.teacher_id AND s.status IN ('submitted','approved')
               AND EXISTS (SELECT 1 FROM cc_rh_class_documents d WHERE d.submission_id=s.id AND d.kind='invoice')
               AND EXISTS (SELECT 1 FROM cc_rh_class_documents d WHERE d.submission_id=s.id AND d.kind='timesheet')
           ))) AS complete_count,
        (SELECT count(*)::int FROM cc_rh_class_documents d
          JOIN cc_rh_class_submissions s ON s.id=d.submission_id
          WHERE s.competence=u.competence AND s.unit_id=u.unit_id
            AND s.status IN ('submitted','approved') AND d.kind IN ('invoice','timesheet')) AS document_count
      FROM cc_rh_class_monthly_units u
      JOIN cc_rh_class_periods p ON p.competence=u.competence
      LEFT JOIN LATERAL (
        SELECT name FROM (
          SELECT id,payload->>'name' AS name FROM cc_unit_seed
          UNION SELECT id,payload->>'name' AS name FROM cc_unit_records
        ) names WHERE names.id=u.unit_id LIMIT 1
      ) n ON true
      WHERE u.competence < $1
      ORDER BY u.competence DESC,unit_name ASC
      LIMIT 600`,
      [current],
    );
    return respond({ items: rows });
  } catch (e) {
    console.error("RH class history GET:", e?.code || "error");
    return respond({ error: "Não foi possível consultar o histórico de competências." }, 503);
  }
}
