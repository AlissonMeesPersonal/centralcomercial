import { rhContext, respond, validCompetence } from "../../../../../lib/rh-classes";
import { makeZip, filenameSlug, monthName, extension } from "../../../../../lib/rh-class-zip";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_EXPORT_BYTES = 80 * 1024 * 1024;

export async function GET(request) {
  try {
    const ctx = await rhContext("classes_download");
    if (ctx.error) return ctx.error;
    if (!ctx.supervisor)
      return respond(
        { error: "Somente a administração do RH pode baixar a competência completa." },
        403,
      );
    const params = new URL(request.url).searchParams;
    const competence = params.get("competence");
    const unitId = params.get("unitId");
    if (!validCompetence(competence) || !unitId || !/^[\w-]{6,180}$/.test(unitId))
      return respond({ error: "Unidade ou competência inválida." }, 422);
    const [units, period] = await Promise.all([
      ctx.sql.query(
        `SELECT id,name FROM (
        SELECT id,payload->>'name' AS name FROM cc_unit_seed
        UNION SELECT id,payload->>'name' AS name FROM cc_unit_records
      ) t WHERE id=$1`,
        [unitId],
      ),
      ctx.sql.query("SELECT 1 FROM cc_rh_class_monthly_units WHERE competence=$1 AND unit_id=$2", [
        competence,
        unitId,
      ]),
    ]);
    if (!units.length || !period.length)
      return respond({ error: "Unidade não participa desta competência." }, 404);
    const teachers = await ctx.sql.query(
      "SELECT teacher_id,teacher_name,no_classes FROM cc_rh_class_monthly_roster WHERE competence=$1 AND unit_id=$2 ORDER BY teacher_name,teacher_id",
      [competence, unitId],
    );
    if (!teachers.length) return respond({ error: "Não há professores nesta competência." }, 404);
    const documents = await ctx.sql.query(
      `SELECT d.id,d.kind,s.teacher_id,encode(d.file_bytes,'base64') AS b64
       FROM cc_rh_class_documents d
       JOIN cc_rh_class_submissions s ON s.id=d.submission_id
       WHERE s.competence=$1 AND s.unit_id=$2 AND s.status IN ('submitted','approved')
         AND d.kind IN ('invoice','timesheet')
       ORDER BY d.created_at DESC,d.id DESC`,
      [competence, unitId],
    );
    const latest = new Map();
    for (const doc of documents) {
      const key = doc.teacher_id + ":" + doc.kind;
      if (!latest.has(key)) latest.set(key, doc);
    }
    const city = filenameSlug(
      units[0].name
        .replace(/^26\s*fit\s*[-–:]?\s*/i, "")
        .replace(/^unidade\s*\d+\s*[-–:]?\s*/i, "")
        .replace(/\s*[-/–]\s*[A-Z]{2}$/i, ""),
    );
    const month = monthName(competence);
    const entries = [],
      missing = [],
      names = new Set();
    let totalSize = 0;
    for (const teacher of teachers) {
      if (teacher.no_classes) continue;
      for (const [kind, prefix] of [
        ["invoice", "nota"],
        ["timesheet", "folha"],
      ]) {
        const doc = latest.get(teacher.teacher_id + ":" + kind);
        if (!doc) {
          missing.push(
            teacher.teacher_name + " — " + (kind === "invoice" ? "nota fiscal" : "folha ponto"),
          );
          continue;
        }
        const bytes = Buffer.from(doc.b64, "base64");
        const ext = extension(bytes);
        if (!ext)
          return respond(
            {
              error: "Um dos documentos possui formato inválido. Corrija o anexo antes de baixar.",
            },
            422,
          );
        const base = prefix + "_" + filenameSlug(teacher.teacher_name) + "_" + city + "_" + month;
        let name = base + "." + ext;
        if (names.has(name))
          name = base + "_" + filenameSlug(String(teacher.teacher_id)) + "." + ext;
        names.add(name);
        totalSize += bytes.length;
        if (totalSize > MAX_EXPORT_BYTES)
          return respond(
            { error: "O pacote ultrapassa 80 MB. Solicite divisão dos documentos." },
            413,
          );
        entries.push({ name, bytes });
      }
    }
    if (!entries.length)
      return respond({ error: "Nenhum documento enviado disponível para download." }, 404);
    if (missing.length) {
      const content =
        "COMPETÊNCIA INCOMPLETA — " +
        competence +
        "\nUnidade: " +
        units[0].name +
        "\n\nDocumentos pendentes:\n" +
        missing.join("\n") +
        "\n";
      entries.push({ name: "DOCUMENTOS_PENDENTES.txt", bytes: Buffer.from(content, "utf8") });
    }
    const filename = "unidade_" + city + "_" + month + ".zip";
    const zip = makeZip(entries);
    return new Response(zip, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Length": String(zip.length),
        Vary: "Cookie",
      },
    });
  } catch (error) {
    console.error("RH classes ZIP:", error?.code || error?.message || "error");
    return respond({ error: "Não foi possível gerar o pacote da competência." }, 503);
  }
}
