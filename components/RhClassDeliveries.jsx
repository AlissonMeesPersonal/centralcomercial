"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  FileText,
  LoaderCircle,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";

const currency = (value) =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const labels = {
  draft: "Rascunho",
  submitted: "Enviado — em análise",
  changes_requested: "Correção solicitada",
  approved: "Aprovado",
};
const isCompleted = (s, docs) =>
  !!s &&
  ["submitted", "approved"].includes(s.status) &&
  docs.some((d) => d.submission_id === s.id && d.kind === "timesheet") &&
  docs.some((d) => d.submission_id === s.id && d.kind === "invoice");
function previousMonth() {
  const now = new Date();
  const pts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).formatToParts(now);
  const get = (x) => Number(pts.find((v) => v.type === x)?.value);
  return new Date(Date.UTC(get("year"), get("month") - 2, 1)).toISOString().slice(0, 7);
}
function deadline(competence, day) {
  const [y, m] = competence.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + 1, day)).toISOString().slice(0, 10);
  return date;
}

export default function RhClassDeliveries({ supervisor = false, onPendingChange }) {
  const [competence, setCompetence] = useState(previousMonth);
  const [data, setData] = useState(null);
  const [unitId, setUnitId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [newTeacher, setNewTeacher] = useState("");
  const [newRate, setNewRate] = useState("");
  const [editRate, setEditRate] = useState("");
  const [draft, setDraft] = useState({
    classCount: "",
    invoiceAmount: "",
    invoiceNumber: "",
    notes: "",
  });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [review, setReview] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [rhInvoiceAmount, setRhInvoiceAmount] = useState("");
  const [rhInvoiceNumber, setRhInvoiceNumber] = useState("");
  const [analysisDetail, setAnalysisDetail] = useState("");
  const [filePreview, setFilePreview] = useState(null);
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/rh/classes?competence=" + encodeURIComponent(competence), {
        cache: "no-store",
        credentials: "same-origin",
      });
      const out = await res.json();
      if (!res.ok) throw Error(out.error || "Não foi possível carregar.");
      setData(out);
      setUnitId((old) => (out.units.some((u) => u.id === old) ? old : out.units[0]?.id || ""));
      setError("");
    } catch (e) {
      setError(e.message || "Não foi possível consultar as entregas.");
    }
  }, [competence]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    setTeacherId("");
  }, [unitId, competence]);
  const units = data?.units || [],
    teachers = data?.teachers || [],
    submissions = data?.submissions || [],
    documents = data?.documents || [];
  const unit = units.find((x) => x.id === unitId);
  const teacherList = teachers.filter((t) => t.unit_id === unitId && t.active);
  const teacher = teacherList.find((t) => t.id === teacherId);
  useEffect(() => {
    setEditRate(teacher?.class_rate ? String(teacher.class_rate) : "");
  }, [teacher?.id, teacher?.class_rate]);
  const submission = submissions.find((s) => s.unit_id === unitId && s.teacher_id === teacherId);
  const files = documents.filter((d) => d.submission_id === submission?.id);
  const editable = !submission || !["approved", "submitted"].includes(submission.status);
  const completedUnits = useMemo(
    () =>
      units.map((u) => {
        const roster = teachers.filter((t) => t.unit_id === u.id && t.active);
        const missing = roster.filter(
          (t) =>
            !isCompleted(
              submissions.find((s) => s.teacher_id === t.id && s.unit_id === u.id),
              documents,
            ),
        );
        return {
          ...u,
          rosterCount: roster.length,
          missing,
          complete: roster.length > 0 && missing.length === 0,
          due: deadline(competence, u.monthly_due_day || 5),
        };
      }),
    [units, teachers, submissions, documents, competence],
  );
  const pending = completedUnits.filter((u) => !u.complete);
  useEffect(() => {
    onPendingChange?.(pending.length);
  }, [pending.length, onPendingChange]);
  useEffect(() => {
    setDraft({
      classCount: String(submission?.class_count || ""),
      invoiceAmount: String(submission?.invoice_amount || ""),
      invoiceNumber: submission?.invoice_number || "",
      notes: submission?.notes || "",
    });
    setReviewNote(submission?.review_note || "");
  }, [submission?.id, submission?.updated_at]);
  const act = async (path, method, body, success) => {
    setBusy(method + "-" + path);
    setError("");
    setMessage("");
    try {
      const opts = { method, credentials: "same-origin" };
      if (body instanceof FormData) opts.body = body;
      else {
        opts.headers = { "Content-Type": "application/json" };
        opts.body = JSON.stringify(body);
      }
      const res = await fetch(path, opts);
      const result = await res.json();
      if (!res.ok) throw Error(result.error || "Erro ao salvar.");
      await load();
      setMessage(success || "Dados atualizados.");
      if (
        result.emailStatus === "failed" ||
        result.emailStatus === "not_configured" ||
        result.emailStatus === "no_recipient"
      )
        setMessage(
          "Documentação salva e enviada no portal. O aviso por e-mail ainda não foi entregue (" +
            result.emailStatus +
            ").",
        );
      return result;
    } catch (e) {
      setError(e.message || "Não foi possível salvar.");
      return null;
    } finally {
      setBusy("");
    }
  };
  async function addTeacher(e) {
    e.preventDefault();
    if (!newTeacher.trim() || !unitId) return;
    const result = await act(
      "/api/rh/classes",
      "POST",
      { action: "teacher", unitId, teacherName: newTeacher, classRate: Number(newRate) },
      "Professor cadastrado nesta unidade.",
    );
    if (result?.teacher) {
      setNewTeacher("");
      setNewRate("");
      setTeacherId(result.teacher.id);
    }
  }
  async function createSubmission() {
    const result = await act(
      "/api/rh/classes",
      "POST",
      { action: "submission", unitId, teacherId, competence },
      "Entrega aberta. Anexe a folha-ponto e a nota fiscal.",
    );
    return result?.submissionId;
  }
  async function analyzeDocument(submissionId, invoiceDocument = null, localFile = null) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    let worker = null;
    try {
      let body = { submissionId };
      const file =
        invoiceDocument ||
        [...files]
          .filter((item) => item.kind === "invoice")
          .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))[0];
      if (file && /\.(png|jpe?g|webp)$/i.test(file.filename)) {
        setAnalysisDetail("Lendo a imagem neste computador, sem enviar para uma API paga...");
        let input = localFile;
        if (!input) {
          const response = await fetch("/api/rh/classes/files?id=" + encodeURIComponent(file.id), {
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          });
          if (!response.ok)
            throw new Error("Não foi possível abrir a imagem anexada para análise.");
          input = await response.blob();
        }
        const { createWorker } = await import("tesseract.js");
        // Executa WebWorker no navegador; não inicia o worker Node incompatível do Vercel.
        worker = await Promise.race([
          createWorker("por", 1, {
            workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js",
            langPath: "https://tessdata.projectnaptha.com/4.0.0",
            corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0",
          }),
          new Promise((_, reject) =>
            setTimeout(
              () =>
                reject(
                  new Error(
                    "Não foi possível iniciar o OCR gratuito no navegador. Verifique a conexão ou envie para conferência.",
                  ),
                ),
              30000,
            ),
          ),
        ]);
        // Melhora leitura dos pequenos textos do DANFSe em capturas JPG/PNG.
        // Processamento inteiramente local no navegador, sem enviar imagem a serviços externos.
        let ocrImage = input;
        try {
          const bitmap = await createImageBitmap(input);
          const scale = Math.min(2.5, 2600 / Math.max(1, bitmap.width));
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(bitmap.width * Math.max(1, scale));
          canvas.height = Math.round(bitmap.height * Math.max(1, scale));
          const context = canvas.getContext("2d", { willReadFrequently: false });
          if (context) {
            context.filter = "grayscale(1) contrast(1.65)";
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            ocrImage = canvas;
          }
          bitmap.close();
        } catch {
          ocrImage = input;
        }
        const result = await Promise.race([
          worker.recognize(ocrImage, {}, { tsv: true }),
          new Promise((_, reject) =>
            setTimeout(
              () =>
                reject(
                  new Error("A análise da imagem excedeu o tempo limite. Envie para conferência."),
                ),
              35000,
            ),
          ),
        ]);
        const text = String(result.data?.text || "");
        if (text.trim().length < 30)
          throw new Error(
            "Não foi possível reconhecer texto suficiente na imagem. Envie para a Verônica conferir.",
          );
        body = {
          submissionId,
          action: "browser_ocr",
          documentId: file.id,
          ocrText: text.slice(0, 30000),
          ocrTsv: String(result.data?.tsv || "").slice(0, 600000),
        };
      }
      const response = await fetch("/api/rh/classes/extract", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const raw = await response.text();
      let result;
      try {
        result = JSON.parse(raw);
      } catch {
        throw new Error(
          response.status >= 500
            ? "O serviço de leitura não respondeu corretamente. O arquivo continua salvo."
            : "Resposta inesperada do servidor. Envie para conferência do RH.",
        );
      }
      if (!response.ok) throw new Error(result.error || "Leitura não concluída.");
      setDraft((d) => ({
        ...d,
        classCount: String(result.classCount ?? ""),
        invoiceAmount: String(result.invoiceAmount ?? ""),
        invoiceNumber: result.invoiceNumber || "",
      }));
      setAnalysisDetail(
        "Leitura concluída com " +
          (["tesseract_ocr", "tesseract_layout"].includes(result.extractionMethod)
            ? "OCR gratuito no navegador"
            : "extração de texto do PDF") +
          (result.requiresReview ? ". Resultado sujeito à confirmação da Verônica." : "."),
      );
      await load();
      setMessage(
        result.exact
          ? "Nota identificada: " +
              currency(result.invoiceAmount) +
              " ÷ " +
              currency(result.classRate) +
              " = " +
              result.classCount +
              " aula(s)."
          : "Nota identificada, mas a quantidade de aulas precisa de conferência do RH.",
      );
      return result;
    } catch (e) {
      const message =
        e.name === "AbortError"
          ? "A análise excedeu o tempo de resposta. O documento está salvo para conferência."
          : e.message || "Erro na leitura do documento.";
      setError(message);
      setAnalysisDetail("A leitura não foi concluída: " + message);
      setMessage("");
      return null;
    } finally {
      clearTimeout(timeout);
      if (worker) void worker.terminate().catch(() => {});
    }
  }
  async function upload(kind, event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 4_400_000) {
      setError("Máximo de 4,4 MB por anexo.");
      return;
    }
    let id = submission?.id;
    if (!id) id = await createSubmission();
    if (!id) return;
    const form = new FormData();
    form.append("submissionId", id);
    form.append("kind", kind);
    form.append("file", file);
    const uploaded = await act("/api/rh/classes/files", "POST", form, "Documento anexado.");
    if (uploaded && kind === "invoice") {
      setBusy("extract");
      setMessage("Lendo a nota fiscal para identificar número e valor…");
      try {
        await analyzeDocument(id, uploaded.document, file);
      } finally {
        setBusy("");
      }
    }
  }
  async function reanalyze() {
    if (!submission?.id) return;
    setBusy("extract");
    setError("");
    setMessage("Analisando número e valor da nota fiscal…");
    try {
      await analyzeDocument(submission.id);
    } finally {
      setBusy("");
    }
  }
  async function save(action) {
    let id = submission?.id;
    if (!id) id = await createSubmission();
    if (!id) return;
    await act(
      "/api/rh/classes",
      "PATCH",
      {
        action,
        submissionId: id,
        classCount: Number(draft.classCount),
        invoiceAmount: Number(draft.invoiceAmount),
        invoiceNumber: draft.invoiceNumber,
        notes: draft.notes,
      },
      action === "submit" ? "Documentação enviada à gestão de RH." : "Rascunho salvo.",
    );
  }
  async function reviewSubmission(status) {
    if (!submission) return;
    await act(
      "/api/rh/classes",
      "PATCH",
      { action: "review", submissionId: submission.id, status, reviewNote },
      status === "approved" ? "Documentos aprovados." : "Correção solicitada ao líder.",
    );
  }
  const check = (s) => documents.filter((f) => f.submission_id === s?.id);
  if (!data && !error)
    return (
      <div className="panel rh-class-loading">
        <LoaderCircle size={18} /> Carregando aulas coletivas…
      </div>
    );
  return (
    <section className="rh-classes">
      <div className="rh-classes-head">
        <div>
          <span className="eyebrow">26FIT • ENTREGA MENSAL</span>
          <h2>Folhas-ponto e notas fiscais</h2>
          <p>Envie e acompanhe a documentação de cada professor de aulas coletivas da unidade.</p>
        </div>
        <label className="field">
          <span>Competência das aulas</span>
          <input type="month" value={competence} onChange={(e) => setCompetence(e.target.value)} />
        </label>
      </div>
      {error && (
        <div className="validation" role="alert">
          <AlertTriangle size={17} />
          {error}
        </div>
      )}
      {message && (
        <div className="leader-success" role="status">
          <CheckCircle2 size={17} />
          {message}
        </div>
      )}
      <div className="rh-class-metrics">
        <div>
          <strong>{units.length}</strong>
          <span>Unidades com aulas coletivas</span>
        </div>
        <div>
          <strong>{completedUnits.filter((u) => u.complete).length}</strong>
          <span>Documentação enviada</span>
        </div>
        <div>
          <strong>{pending.length}</strong>
          <span>Unidades com pendências</span>
        </div>
        <div>
          <strong>
            {currency(
              submissions
                .filter((s) => ["submitted", "approved"].includes(s.status))
                .reduce((a, s) => a + Number(s.invoice_amount), 0),
            )}
          </strong>
          <span>Notas enviadas no período</span>
        </div>
      </div>
      {pending.length > 0 && (
        <div className="rh-class-reminder" role="status">
          <Clock3 size={21} />
          <div>
            <strong>Pendência mensal de aulas coletivas</strong>
            <p>
              {pending.length} unidade(s) ainda possuem documentação pendente.{" "}
              {supervisor
                ? "Confira os envios abaixo e acompanhe os líderes."
                : "Envie a folha-ponto e a nota fiscal de cada professor cadastrado."}{" "}
              O lembrete reaparecerá quando você acessar o RH, até que as entregas estejam
              completas.
            </p>
          </div>
        </div>
      )}
      {units.length === 0 ? (
        <div className="panel rh-class-empty">
          Nenhuma unidade de aulas coletivas está habilitada para o seu acesso. A responsável do RH
          deve ativar a unidade em <strong>Gestão de unidades</strong>.
        </div>
      ) : (
        <>
          <div className="rh-class-layout">
            <aside className="panel rh-class-units">
              <h3>Unidades e prazos</h3>
              {completedUnits.map((u) => (
                <button
                  type="button"
                  key={u.id}
                  className={"rh-class-unit " + (unitId === u.id ? "active" : "")}
                  onClick={() => setUnitId(u.id)}
                >
                  <span>
                    <strong>{u.name}</strong>
                    <small>
                      Prazo: {u.due.split("-").reverse().join("/")} · {u.rosterCount} professor(es)
                    </small>
                  </span>
                  <em className={u.complete ? "done" : data.today > u.due ? "late" : "pending"}>
                    {u.complete
                      ? "Recebido"
                      : u.rosterCount === 0
                        ? "Sem professores"
                        : data.today > u.due
                          ? "Atrasado"
                          : "Pendente"}
                  </em>
                </button>
              ))}
            </aside>
            <div className="panel rh-class-body">
              <div className="rh-class-title">
                <h3>{unit?.name || "Selecione uma unidade"}</h3>
                <p>
                  Competência {competence.split("-").reverse().join("/")} · Prazo de envio: dia{" "}
                  {unit?.monthly_due_day || 5} do mês seguinte.
                </p>
              </div>
              <form onSubmit={addTeacher} className="rh-class-add-teacher">
                <label className="field">
                  <span>Cadastrar professor(a) desta unidade</span>
                  <input
                    value={newTeacher}
                    onChange={(e) => setNewTeacher(e.target.value)}
                    maxLength={160}
                    placeholder="Nome do professor de aulas coletivas"
                  />
                </label>
                <label className="field rh-class-rate-new">
                  <span>Valor contratado por aula (R$)</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    max="100000"
                    required
                    value={newRate}
                    onChange={(e) => setNewRate(e.target.value)}
                    placeholder="Ex.: 50,00"
                  />
                </label>
                <button
                  type="submit"
                  className="btn secondary"
                  disabled={
                    !!busy || !unitId || newTeacher.trim().length < 2 || !(Number(newRate) > 0)
                  }
                >
                  <Plus size={16} /> Adicionar
                </button>
              </form>
              <div className="rh-class-teacher-grid">
                {teacherList.map((t) => {
                  const s = submissions.find((x) => x.teacher_id === t.id && x.unit_id === unitId);
                  const docs = check(s);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={"rh-class-teacher " + (teacherId === t.id ? "active" : "")}
                      onClick={() => setTeacherId(t.id)}
                    >
                      <span>
                        <strong>{t.teacher_name}</strong>
                        <small>{s ? labels[s.status] : "Não enviado"}</small>
                      </span>
                      <span
                        className={
                          "rh-class-teacher-marker " + (isCompleted(s, documents) ? "ok" : "wait")
                        }
                      >
                        {isCompleted(s, documents) ? <Check size={16} /> : <Clock3 size={15} />}
                      </span>
                    </button>
                  );
                })}
              </div>
              {!teacherList.length && (
                <p className="rh-class-hint">
                  Cadastre os professores que ministram aulas coletivas nesta unidade. A
                  documentação será exigida mensalmente para cada um.
                </p>
              )}
              {teacher && (
                <div className="rh-class-editor">
                  <div className="rh-class-editor-heading">
                    <h4>{teacher.teacher_name}</h4>
                    <span className={"rh-class-badge " + (submission?.status || "draft")}>
                      {submission ? labels[submission.status] : "Nova entrega"}
                    </span>
                  </div>
                  <div className="rh-class-rate-profile">
                    <label className="field">
                      <span>Valor contratado por aula (R$)</span>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        max="100000"
                        value={editRate}
                        onChange={(e) => setEditRate(e.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn secondary"
                      disabled={!!busy || !(Number(editRate) > 0)}
                      onClick={() =>
                        act(
                          "/api/rh/classes",
                          "POST",
                          { action: "rate", unitId, teacherId, classRate: Number(editRate) },
                          "Valor por aula atualizado.",
                        )
                      }
                    >
                      Salvar valor da aula
                    </button>
                  </div>
                  <div className="rh-class-calculation-status">
                    {submission?.invoice_extraction_status === "extracted" ? (
                      <>
                        <CheckCircle2 size={17} /> Nota lida automaticamente.{" "}
                        {currency(submission.invoice_amount)} ÷{" "}
                        {currency(submission.class_rate_applied || teacher.class_rate)} ={" "}
                        <strong>{submission.class_count} aulas</strong>.
                      </>
                    ) : submission?.invoice_extraction_status === "needs_review" ? (
                      <>
                        <AlertTriangle size={17} />
                        {Number(submission.invoice_amount) > 0 && submission.invoice_number ? (
                          <>
                            Dados sugeridos: nota nº {submission.invoice_number},{" "}
                            {currency(submission.invoice_amount)},{" "}
                            {Number(submission.class_count) > 0
                              ? submission.class_count + " aula(s). "
                              : "quantidade de aulas não confirmada. "}
                            A Verônica deverá validar o documento original.
                          </>
                        ) : (
                          <>
                            Não foi possível identificar os dados da nota com segurança. O documento
                            pode ser enviado para conferência.
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        {files.some((f) => f.kind === "invoice")
                          ? "Nota anexada, mas sem dados confirmados. Clique em “Analisar novamente a nota fiscal” e verifique o aviso abaixo."
                          : "Anexe a nota fiscal para calcular o total de aulas automaticamente."}
                      </>
                    )}
                  </div>
                  {analysisDetail && (
                    <p className="rh-class-analysis-feedback" role="status">
                      {analysisDetail}
                    </p>
                  )}
                  {submission && files.some((f) => f.kind === "invoice") && editable && (
                    <button
                      type="button"
                      className="btn secondary rh-class-reanalyze"
                      disabled={!!busy}
                      onClick={reanalyze}
                    >
                      <RefreshCw size={16} />{" "}
                      {busy === "extract"
                        ? "Analisando nota..."
                        : "Analisar novamente a nota fiscal"}
                    </button>
                  )}
                  {supervisor &&
                    submission &&
                    submission.status === "submitted" &&
                    submission.invoice_extraction_status !== "extracted" && (
                      <div className="rh-class-manual-verification">
                        <strong>Conferência fiscal pela Verônica</strong>
                        <p>
                          A leitura automática não foi concluída. Confira a nota anexada e confirme
                          os dados abaixo para calcular as aulas.
                        </p>
                        <div className="rh-class-fields">
                          <label className="field">
                            <span>Valor total da nota (R$)</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={rhInvoiceAmount}
                              onChange={(e) => setRhInvoiceAmount(e.target.value)}
                            />
                          </label>
                          <label className="field">
                            <span>Número da nota fiscal</span>
                            <input
                              type="text"
                              maxLength={80}
                              value={rhInvoiceNumber}
                              onChange={(e) => setRhInvoiceNumber(e.target.value)}
                            />
                          </label>
                        </div>
                        <button
                          type="button"
                          className="btn secondary"
                          disabled={
                            !!busy || !rhInvoiceNumber.trim() || !(Number(rhInvoiceAmount) > 0)
                          }
                          onClick={() =>
                            act(
                              "/api/rh/classes",
                              "PATCH",
                              {
                                action: "confirm_invoice",
                                submissionId: submission.id,
                                invoiceNumber: rhInvoiceNumber,
                                invoiceAmount: Number(rhInvoiceAmount),
                              },
                              "Nota conferida e aulas calculadas.",
                            )
                          }
                        >
                          Confirmar nota e calcular aulas
                        </button>
                      </div>
                    )}
                  {submission?.review_note && (
                    <div className="rh-class-correction">
                      <AlertTriangle size={17} /> Parecer RH: {submission.review_note}
                    </div>
                  )}
                  <div className="rh-class-fields">
                    <label className="field">
                      <span>Aulas calculadas automaticamente</span>
                      <input
                        type="number"
                        min="0"
                        max="500"
                        step="1"
                        disabled
                        value={draft.classCount}
                        onChange={(e) => setDraft((d) => ({ ...d, classCount: e.target.value }))}
                        placeholder="Ex.: 12"
                      />
                    </label>
                    <label className="field">
                      <span>Valor extraído da nota (R$)</span>
                      <input
                        type="number"
                        min="0"
                        max="1000000"
                        step="0.01"
                        disabled
                        value={draft.invoiceAmount}
                        onChange={(e) => setDraft((d) => ({ ...d, invoiceAmount: e.target.value }))}
                        placeholder="Ex.: 864,00"
                      />
                    </label>
                    <label className="field">
                      <span>Número extraído da nota fiscal</span>
                      <input
                        disabled
                        maxLength={80}
                        value={draft.invoiceNumber}
                        onChange={(e) => setDraft((d) => ({ ...d, invoiceNumber: e.target.value }))}
                        placeholder="Número da NFS-e"
                      />
                    </label>
                  </div>
                  <label className="field">
                    <span>Observações do envio</span>
                    <textarea
                      disabled={!editable}
                      value={draft.notes}
                      maxLength={1600}
                      onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
                      placeholder="Informações adicionais para a Verônica..."
                    />
                  </label>
                  <div className="rh-class-uploads">
                    {[
                      ["timesheet", "Folha-ponto"],
                      ["invoice", "Nota fiscal"],
                    ].map(([kind, label]) => (
                      <div key={kind} className="rh-class-upload-card">
                        <div>
                          <FileText size={20} />
                          <strong>{label} *</strong>
                        </div>
                        {files
                          .filter((f) => f.kind === kind)
                          .map((f) => (
                            <div key={f.id} className="rh-class-attached">
                              <button type="button" onClick={() => setFilePreview(f)}>
                                {f.filename}
                              </button>
                              {editable && (
                                <button
                                  type="button"
                                  aria-label={"Excluir " + f.filename}
                                  disabled={!!busy}
                                  onClick={() =>
                                    act(
                                      "/api/rh/classes/files?id=" + encodeURIComponent(f.id),
                                      "DELETE",
                                      null,
                                      "Anexo removido.",
                                    )
                                  }
                                >
                                  <X size={14} />
                                </button>
                              )}
                            </div>
                          ))}
                        {editable && (
                          <label className="rh-class-file-select">
                            <UploadCloud size={16} />
                            {files.some((f) => f.kind === kind)
                              ? "Adicionar outro arquivo"
                              : "Anexar " + label.toLowerCase()}
                            <input
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                              disabled={!!busy}
                              onChange={(e) => upload(kind, e)}
                            />
                          </label>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="rh-class-actions">
                    {editable && (
                      <>
                        <button
                          className="btn secondary"
                          type="button"
                          disabled={!!busy}
                          onClick={() => save("save")}
                        >
                          Salvar rascunho
                        </button>
                        <button
                          className="btn"
                          type="button"
                          disabled={
                            !!busy ||
                            !files.some((f) => f.kind === "timesheet") ||
                            !files.some((f) => f.kind === "invoice")
                          }
                          onClick={() => save("submit")}
                        >
                          <Send size={16} /> Enviar para conferência da Verônica
                        </button>
                      </>
                    )}
                    {supervisor &&
                      submission &&
                      ["submitted", "approved", "changes_requested"].includes(
                        submission.status,
                      ) && (
                        <div className="rh-class-review">
                          <label className="field">
                            <span>Parecer da Verônica</span>
                            <input
                              placeholder="Motivo de correção, se necessário..."
                              maxLength={1600}
                              value={reviewNote}
                              onChange={(e) => setReviewNote(e.target.value)}
                            />
                          </label>
                          <button
                            type="button"
                            className="btn secondary"
                            disabled={!!busy}
                            onClick={() => reviewSubmission("changes_requested")}
                          >
                            Solicitar correção
                          </button>
                          <button
                            type="button"
                            className="btn"
                            disabled={!!busy || submission.status === "approved"}
                            onClick={() => reviewSubmission("approved")}
                          >
                            <CheckCircle2 size={15} /> Aprovar
                          </button>
                        </div>
                      )}
                  </div>
                  <p className="rh-class-privacy">
                    <ShieldCheck size={15} /> A leitura da nota é automatizada, mas os dados e a
                    correspondência com a folha-ponto dependem da conferência do RH.
                  </p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
      {filePreview && (
        <div
          className="rh-class-preview-backdrop"
          onMouseDown={(e) => e.target === e.currentTarget && setFilePreview(null)}
        >
          <div
            className="rh-class-preview-modal"
            role="dialog"
            aria-modal="true"
            aria-label={"Documento: " + filePreview.filename}
          >
            <header>
              <strong>{filePreview.filename}</strong>
              <button
                type="button"
                aria-label="Fechar documento"
                onClick={() => setFilePreview(null)}
              >
                <X size={21} />
              </button>
            </header>
            {/\.(png|jpe?g|webp)$/i.test(filePreview.filename) ? (
              <img
                alt={filePreview.filename}
                src={"/api/rh/classes/files?id=" + encodeURIComponent(filePreview.id)}
              />
            ) : (
              <iframe
                title={filePreview.filename}
                src={
                  "/api/rh/classes/files?id=" + encodeURIComponent(filePreview.id) + "#toolbar=1"
                }
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}
