import {
  rhContext,
  respond,
  unitEnabled,
  validCompetence,
  isUuid,
  getSubmission,
  notifySupervisors,
  currentPeriod,
} from "../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noOrigin = (request) => {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
};
const fields =
  "id,unit_id,competence,teacher_id,teacher_name,class_count,invoice_amount,invoice_number,class_rate_applied,invoice_extraction_status,invoice_extraction_note,notes,status,submitted_by,submitted_at,reviewed_by,reviewed_at,review_note,created_at,updated_at";

export async function GET(request) {
  try {
    const ctx = await rhContext();
    if (ctx.error) return ctx.error;
    const { competence: lastMonth, today } = currentPeriod();
    const competence = new URL(request.url).searchParams.get("competence") || lastMonth;
    if (!validCompetence(competence)) return respond({ error: "Competência inválida." }, 422);
    const unitRows = await ctx.sql.query(
      "SELECT t.id,t.name,c.monthly_due_day FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION SELECT id,payload->>'name' AS name FROM cc_unit_records) t JOIN cc_leader_unit_config c ON c.unit_id=t.id AND c.classes_enabled=true ORDER BY t.name",
    );
    const units = ctx.supervisor ? unitRows : unitRows.filter(() => true);
    const authorized = ctx.supervisor
      ? units
      : await ctx.sql
          .query("SELECT unit_id FROM cc_team_unit_assignments WHERE lower(email)=$1", [
            ctx.access.email,
          ])
          .then((rows) => {
            const permitted = new Set(rows.map((x) => x.unit_id));
            return units.filter((u) => permitted.has(u.id));
          });
    const ids = authorized.map((u) => u.id);
    if (!ids.length)
      return respond({
        units: [],
        teachers: [],
        submissions: [],
        documents: [],
        today,
        competence,
        isSupervisor: ctx.supervisor,
        notice: "Nenhuma unidade com aulas coletivas foi habilitada para seu usuário.",
      });
    const [teachers, submissions, documents] = await Promise.all([
      ctx.sql.query(
        "SELECT id,unit_id,teacher_name,active,class_rate FROM cc_rh_class_teachers WHERE unit_id=ANY($1::text[]) ORDER BY teacher_name",
        [ids],
      ),
      ctx.sql.query(
        `SELECT ${fields} FROM cc_rh_class_submissions WHERE unit_id=ANY($1::text[]) AND competence=$2 ORDER BY unit_id,teacher_name`,
        [ids, competence],
      ),
      ctx.sql.query(
        "SELECT d.id,d.submission_id,d.kind,d.filename,d.file_size,d.created_at FROM cc_rh_class_documents d JOIN cc_rh_class_submissions s ON s.id=d.submission_id WHERE s.unit_id=ANY($1::text[]) AND s.competence=$2 ORDER BY d.created_at DESC",
        [ids, competence],
      ),
    ]);
    return respond({
      units: authorized,
      teachers,
      submissions,
      documents,
      today,
      competence,
      isSupervisor: ctx.supervisor,
    });
  } catch (e) {
    console.error("RH classes GET:", e?.code || "error");
    return respond({ error: "Não foi possível carregar as aulas coletivas." }, 503);
  }
}
export async function POST(request) {
  try {
    if (!noOrigin(request)) return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext();
    if (ctx.error) return ctx.error;
    const body = await request.json();
    const unitId = String(body.unitId || "");
    if (!(await unitEnabled(ctx, unitId)))
      return respond({ error: "Unidade não habilitada ou não autorizada." }, 403);
    if (body.action === "teacher") {
      const name = String(body.teacherName || "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 160);
      if (name.length < 2) return respond({ error: "Informe o nome do professor." }, 422);
      const rate = Number(body.classRate);
      if (
        !Number.isFinite(rate) ||
        rate <= 0 ||
        rate > 100000 ||
        Math.abs(Math.round(rate * 100) - rate * 100) > 0.001
      )
        return respond(
          { error: "Informe o valor contratado por aula, com até duas casas decimais." },
          422,
        );
      const rows = await ctx.sql.query(
        "INSERT INTO cc_rh_class_teachers(unit_id,teacher_name,class_rate,created_by) VALUES($1,$2,$3,$4) ON CONFLICT(unit_id,teacher_name) DO UPDATE SET active=true,class_rate=excluded.class_rate RETURNING id,unit_id,teacher_name,active,class_rate",
        [unitId, name, rate, ctx.access.email],
      );
      return respond({ teacher: rows[0] }, 201);
    }
    if (body.action === "rate") {
      if (!isUuid(body.teacherId)) return respond({ error: "Professor inválido." }, 422);
      const rate = Number(body.classRate);
      if (
        !Number.isFinite(rate) ||
        rate <= 0 ||
        rate > 100000 ||
        Math.abs(Math.round(rate * 100) - rate * 100) > 0.001
      )
        return respond({ error: "Valor por aula inválido." }, 422);
      const rows = await ctx.sql.query(
        "UPDATE cc_rh_class_teachers SET class_rate=$3 WHERE id=$1 AND unit_id=$2 RETURNING id,class_rate",
        [body.teacherId, unitId, rate],
      );
      if (!rows.length) return respond({ error: "Professor não pertence à unidade." }, 404);
      return respond({ teacher: rows[0] });
    }
    if (body.action === "submission") {
      const competence = String(body.competence || "");
      if (!validCompetence(competence)) return respond({ error: "Competência inválida." }, 422);
      if (!isUuid(body.teacherId))
        return respond({ error: "Selecione um professor cadastrado." }, 422);
      const teacher = await ctx.sql.query(
        "SELECT id,teacher_name FROM cc_rh_class_teachers WHERE id=$1 AND unit_id=$2 AND active=true",
        [body.teacherId, unitId],
      );
      if (!teacher.length) return respond({ error: "Professor não vinculado à unidade." }, 422);
      const existing = await ctx.sql.query(
        "SELECT id FROM cc_rh_class_submissions WHERE unit_id=$1 AND competence=$2 AND teacher_id=$3",
        [unitId, competence, body.teacherId],
      );
      if (existing.length) return respond({ submissionId: existing[0].id, alreadyExists: true });
      const rows = await ctx.sql.query(
        "INSERT INTO cc_rh_class_submissions(unit_id,competence,teacher_id,teacher_name,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id",
        [unitId, competence, body.teacherId, teacher[0].teacher_name, ctx.access.email],
      );
      return respond({ submissionId: rows[0].id }, 201);
    }
    return respond({ error: "Operação desconhecida." }, 422);
  } catch (e) {
    console.error("RH classes POST:", e?.code || "error");
    return respond({ error: "Não foi possível salvar." }, 503);
  }
}
export async function PATCH(request) {
  try {
    if (!noOrigin(request)) return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext();
    if (ctx.error) return ctx.error;
    const body = await request.json();
    const submission = await getSubmission(ctx, body.submissionId);
    if (!submission) return respond({ error: "Entrega não encontrada ou acesso negado." }, 404);
    if (body.action === "review") {
      if (!ctx.supervisor)
        return respond({ error: "Somente a responsável do RH pode conferir as entregas." }, 403);
      const status = body.status;
      if (!["approved", "changes_requested"].includes(status) || submission.status === "draft")
        return respond({ error: "Situação não permitida." }, 422);
      const reviewNote = String(body.reviewNote || "")
        .trim()
        .slice(0, 1600);
      if (status === "approved" && submission.invoice_extraction_status !== "extracted") {
        return respond(
          {
            error:
              "O valor e o número da nota ainda precisam ser conferidos pelo RH antes da aprovação.",
          },
          422,
        );
      }
      if (status === "changes_requested" && !reviewNote)
        return respond({ error: "Informe o motivo da correção." }, 422);
      await ctx.sql.query(
        "UPDATE cc_rh_class_submissions SET status=$2,reviewed_by=$3,reviewed_at=now(),review_note=$4,updated_at=now() WHERE id=$1",
        [submission.id, status, ctx.access.email, reviewNote],
      );
      return respond({ ok: true, status });
    }
    if (body.action === "confirm_invoice") {
      if (!ctx.supervisor)
        return respond({ error: "Somente o RH pode confirmar uma nota não reconhecida." }, 403);
      if (submission.status === "approved") return respond({ error: "Entrega já aprovada." }, 409);
      const cents = Math.round(Number(body.invoiceAmount) * 100);
      const number = String(body.invoiceNumber || "")
        .trim()
        .slice(0, 80);
      const rate =
        Number(submission.class_rate_applied || 0) ||
        Number(
          (
            await ctx.sql.query("SELECT class_rate FROM cc_rh_class_teachers WHERE id=$1", [
              submission.teacher_id,
            ])
          )[0]?.class_rate || 0,
        );
      const rateCents = Math.round(rate * 100);
      if (!Number.isInteger(cents) || cents <= 0 || cents > 100000000 || !number || !rateCents)
        return respond({ error: "Informe número e valor total válidos da nota fiscal." }, 422);
      if (cents % rateCents !== 0 || cents / rateCents > 500)
        return respond(
          {
            error:
              "O total da nota não corresponde a um número inteiro de aulas. Verifique o valor por aula contratado.",
          },
          422,
        );
      await ctx.sql.query(
        "UPDATE cc_rh_class_submissions SET invoice_amount=$2,invoice_number=$3,class_count=$4,class_rate_applied=$5,invoice_extraction_status='extracted',invoice_extraction_note='Dados fiscais conferidos manualmente pelo RH.',updated_at=now() WHERE id=$1",
        [submission.id, cents / 100, number, cents / rateCents, rate],
      );
      return respond({ ok: true, classCount: cents / rateCents });
    }
    if (!["save", "submit"].includes(body.action))
      return respond({ error: "Operação inválida." }, 422);
    if (submission.status === "approved")
      return respond({ error: "Entrega já aprovada. Solicite reabertura ao RH." }, 409);
    if (submission.status === "submitted" && !ctx.supervisor)
      return respond({ error: "Entrega enviada e em análise. Aguarde a conferência." }, 409);
    const classes = Number(body.classCount);
    const amount = Number(body.invoiceAmount);
    if (
      !Number.isInteger(classes) ||
      classes < 0 ||
      classes > 500 ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      amount > 1000000
    )
      return respond({ error: "Informe quantidade de aulas e valor válidos." }, 422);
    const notes = String(body.notes || "")
      .trim()
      .slice(0, 1600);
    const invoiceNumber = String(body.invoiceNumber || "")
      .trim()
      .slice(0, 80);
    if (body.action === "submit" && submission.invoice_extraction_status === "extracted") {
      const teacherRate = await ctx.sql.query(
        "SELECT class_rate FROM cc_rh_class_teachers WHERE id=$1 AND unit_id=$2",
        [submission.teacher_id, submission.unit_id],
      );
      const rate = Number(submission.class_rate_applied || teacherRate[0]?.class_rate || 0);
      const valueCents = Math.round(amount * 100),
        rateCents = Math.round(rate * 100);
      if (!rateCents || valueCents % rateCents !== 0 || classes !== valueCents / rateCents)
        return respond(
          {
            error:
              "A nota não corresponde a um número inteiro de aulas pelo valor cadastrado. Encaminhe ao RH para conferência.",
          },
          422,
        );
      if (
        Math.abs(amount - Number(submission.invoice_amount)) > 0.001 ||
        invoiceNumber !== submission.invoice_number
      )
        return respond(
          { error: "O valor e número extraídos devem ser preservados na entrega." },
          422,
        );
    }
    if (body.action === "submit") {
      const counts = await ctx.sql.query(
        "SELECT kind,count(*)::int AS amount FROM cc_rh_class_documents WHERE submission_id=$1 GROUP BY kind",
        [submission.id],
      );
      const map = Object.fromEntries(counts.map((x) => [x.kind, Number(x.amount)]));
      if (!map.timesheet || !map.invoice)
        return respond(
          { error: "Anexe ao menos uma folha-ponto e uma nota fiscal antes de enviar." },
          422,
        );
    }
    const newStatus =
      body.action === "submit"
        ? "submitted"
        : submission.status === "changes_requested"
          ? "changes_requested"
          : "draft";
    // Valores fiscais sempre vêm da extração registrada no servidor.
    // Se não foi possível ler a nota, a entrega segue para conferência manual,
    // sem inventar valor ou quantidade de aulas.
    const verified =
      submission.invoice_extraction_status === "extracted" ||
      (submission.invoice_extraction_status === "needs_review" &&
        Number(submission.invoice_amount) > 0 &&
        Boolean(submission.invoice_number));
    const rows = await ctx.sql.query(
      "UPDATE cc_rh_class_submissions SET class_count=$2,invoice_amount=$3,invoice_number=$4,notes=$5,status=$6,submitted_by=CASE WHEN $6='submitted' THEN $7 ELSE submitted_by END,submitted_at=CASE WHEN $6='submitted' THEN now() ELSE submitted_at END,updated_at=now() WHERE id=$1 RETURNING *",
      [
        submission.id,
        verified ? Number(submission.class_count) : 0,
        verified ? Number(submission.invoice_amount) : 0,
        verified ? submission.invoice_number : "",
        notes,
        newStatus,
        ctx.access.email,
      ],
    );
    let emailStatus = null;
    if (body.action === "submit") {
      try {
        emailStatus = await notifySupervisors(ctx, rows[0], "submitted");
      } catch (e) {
        console.error("RH class email:", e?.code || "error");
        emailStatus = "failed";
      }
    }
    return respond({ ok: true, status: newStatus, emailStatus });
  } catch (e) {
    console.error("RH classes PATCH:", e?.code || "error");
    return respond({ error: "Não foi possível atualizar a entrega." }, 503);
  }
}
