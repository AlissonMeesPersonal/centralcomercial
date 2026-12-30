"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Trash2,
  Download,
  MessageCircle,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
const currentDate = () => {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const v = (t) => p.find((x) => x.type === t)?.value;
  return v("year") + "-" + v("month") + "-" + v("day");
};
const emptyQuote = () => ({
  supplier: "",
  description: "",
  contact: "",
  eta: "",
  warranty: "",
  price: "",
  link: "",
});
const slug = (s) =>
  String(s || "unidade")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 75);
export default function MaintenanceQuoteGenerator() {
  const [units, setUnits] = useState([]);
  const [unitId, setUnitId] = useState("");
  const [requester, setRequester] = useState("");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(currentDate);
  const [equipment, setEquipment] = useState("");
  const [location, setLocation] = useState("");
  const [problem, setProblem] = useState("");
  const [urgency, setUrgency] = useState("normal");
  const [notes, setNotes] = useState("");
  const [quotes, setQuotes] = useState([emptyQuote()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [generated, setGenerated] = useState(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/rh/weekly-point", { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => {
        const j = await res.json();
        if (!res.ok) throw Error(j.error || "Não foi possível buscar as unidades.");
        return j;
      })
      .then((data) => {
        if (!alive) return;
        setUnits(data.units || []);
        setUnitId((prev) =>
          (data.units || []).some((u) => u.id === prev) ? prev : data.units?.[0]?.id || "",
        );
      })
      .catch((err) => {
        if (alive) setError(err.message);
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(
    () => () => {
      if (generated?.url) URL.revokeObjectURL(generated.url);
    },
    [generated],
  );
  const unit = units.find((u) => u.id === unitId);
  const priced = useMemo(
    () =>
      quotes
        .map((q) => (q.price === "" ? null : Number(q.price)))
        .filter((n) => n !== null && Number.isFinite(n)),
    [quotes],
  );
  const cheapest = priced.length ? Math.min(...priced) : null;
  function invalidate() {
    setGenerated(null);
    setError("");
    setMessage("");
  }
  function editQuote(i, k, v) {
    setQuotes((prev) => prev.map((q, j) => (i === j ? { ...q, [k]: v } : q)));
    invalidate();
  }
  function download(f) {
    const a = document.createElement("a");
    a.href = f.url;
    a.download = f.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  async function generate() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (!unitId || !requester.trim() || !equipment.trim() || !problem.trim())
        throw Error("Preencha unidade, solicitante, equipamento e problema.");
      const validQuotes = quotes.filter((q) => q.supplier.trim() || q.description.trim());
      if (
        !validQuotes.length ||
        validQuotes.some((q) => !q.supplier.trim() || !q.description.trim())
      )
        throw Error("Informe a empresa e o serviço de cada orçamento.");
      const response = await fetch("/api/lider/manutencao/orcamentos", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unitId,
          requester,
          reference,
          requestDate: date,
          equipment,
          location,
          problem,
          urgency,
          notes,
          quotes: validQuotes,
        }),
      });
      if (!response.ok) {
        const info = await response.json().catch(() => ({}));
        throw Error(info.error || "Erro ao gerar a planilha.");
      }
      const blob = await response.blob();
      const filename = "orcamentos_manutencao_" + slug(unit?.name) + "_" + date + ".xlsx";
      const file = { blob, url: URL.createObjectURL(blob), filename };
      setGenerated(file);
      download(file);
      setMessage(
        "Planilha de manutenção gerada e baixada. Agora você pode encaminhá-la pelo WhatsApp.",
      );
    } catch (e) {
      setError(e.message || "Não foi possível gerar a planilha.");
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    if (!generated) return;
    const msg =
      "Olá! Encaminho a solicitação de manutenção da unidade " +
      (unit?.name || "") +
      ". Equipamento/local: " +
      equipment +
      ". Prioridade: " +
      urgency +
      ". " +
      quotes.length +
      " orçamento(s) para avaliação. Solicitante: " +
      requester +
      ".";
    const file = new File([generated.blob], generated.filename, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    if (navigator.canShare?.({ files: [file] }) && navigator.share) {
      try {
        await navigator.share({ files: [file], title: "Orçamentos de manutenção", text: msg });
        return;
      } catch (e) {
        if (e?.name === "AbortError") return;
      }
    }
    download(generated);
    window.open(
      "https://api.whatsapp.com/send?text=" +
        encodeURIComponent(msg + "\n\nAnexar a planilha Excel baixada."),
      "_blank",
      "noopener,noreferrer",
    );
    setMessage(
      "WhatsApp aberto com a mensagem pronta. Anexe o arquivo Excel baixado para concluir o envio.",
    );
  }
  return (
    <section className="panel" style={{ padding: 22, marginTop: 18, display: "grid", gap: 16 }}>
      <header>
        <span className="eyebrow">VELORA ONE • GESTÃO DA UNIDADE</span>
        <h2 style={{ margin: "8px 0" }}>Gerar planilha de orçamentos de manutenção</h2>
        <p style={{ margin: 0, opacity: 0.73 }}>
          Preencha o serviço e compare os fornecedores. O Excel é gerado para enviar ao setor
          responsável, sem aprovar gastos automaticamente.
        </p>
      </header>
      {error && (
        <p role="alert" style={{ color: "#AD2D21", margin: 0 }}>
          <AlertTriangle size={16} /> {error}
        </p>
      )}
      {message && (
        <p role="status" style={{ color: "#267146", margin: 0 }}>
          <CheckCircle2 size={16} /> {message}
        </p>
      )}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))",
          gap: 12,
        }}
      >
        <label className="field">
          <span>Unidade</span>
          <select
            value={unitId}
            onChange={(e) => {
              setUnitId(e.target.value);
              invalidate();
            }}
          >
            {units.map((u) => (
              <option value={u.id} key={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Nº do orçamento (opcional)</span>
          <input
            maxLength={55}
            value={reference}
            onChange={(e) => {
              setReference(e.target.value);
              invalidate();
            }}
            placeholder="Ex.: 001/12-2026"
          />
        </label>
        <label className="field">
          <span>Solicitante</span>
          <input
            maxLength={130}
            value={requester}
            onChange={(e) => {
              setRequester(e.target.value);
              invalidate();
            }}
            placeholder="Nome do líder"
          />
        </label>
        <label className="field">
          <span>Data</span>
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              invalidate();
            }}
          />
        </label>
        <label className="field">
          <span>Prioridade</span>
          <select
            value={urgency}
            onChange={(e) => {
              setUrgency(e.target.value);
              invalidate();
            }}
          >
            <option value="baixa">Baixa</option>
            <option value="normal">Normal</option>
            <option value="alta">Alta</option>
            <option value="urgente">Urgente</option>
          </select>
        </label>
        <label className="field">
          <span>Equipamento / serviço</span>
          <input
            maxLength={160}
            value={equipment}
            onChange={(e) => {
              setEquipment(e.target.value);
              invalidate();
            }}
            placeholder="Ex.: Ar-condicionado"
          />
        </label>
        <label className="field">
          <span>Local do problema</span>
          <input
            maxLength={150}
            value={location}
            onChange={(e) => {
              setLocation(e.target.value);
              invalidate();
            }}
            placeholder="Ex.: Mezanino"
          />
        </label>
      </div>
      <label className="field">
        <span>Problema e serviço necessário</span>
        <textarea
          rows={3}
          maxLength={1800}
          value={problem}
          onChange={(e) => {
            setProblem(e.target.value);
            invalidate();
          }}
          placeholder="Descreva a ocorrência e o reparo solicitado."
        />
      </label>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h3 style={{ margin: 0 }}>Orçamentos dos fornecedores</h3>
          <p style={{ margin: "4px 0 0", opacity: 0.7, fontSize: 13 }}>
            Inclua um ou vários orçamentos para comparação.
          </p>
        </div>
        <button
          className="btn secondary"
          type="button"
          disabled={quotes.length >= 15}
          onClick={() => {
            setQuotes((q) => [...q, emptyQuote()]);
            invalidate();
          }}
        >
          <Plus size={16} /> Adicionar orçamento
        </button>
      </div>
      <div style={{ display: "grid", gap: 12 }}>
        {quotes.map((q, i) => (
          <div
            key={i}
            style={{
              padding: 15,
              border: "1px solid #e1e6ea",
              borderRadius: 12,
              display: "grid",
              gap: 12,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
              }}
            >
              <strong>Orçamento {i + 1}</strong>
              <button
                type="button"
                className="btn secondary"
                disabled={quotes.length === 1}
                onClick={() => {
                  setQuotes((prev) => prev.filter((_, j) => j !== i));
                  invalidate();
                }}
              >
                <Trash2 size={15} /> Remover
              </button>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))",
                gap: 12,
              }}
            >
              <label className="field">
                <span>Empresa / prestador</span>
                <input
                  maxLength={180}
                  value={q.supplier}
                  onChange={(e) => editQuote(i, "supplier", e.target.value)}
                  placeholder="Nome da empresa"
                />
              </label>
              <label className="field">
                <span>Valor total (R$)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={q.price}
                  onChange={(e) => editQuote(i, "price", e.target.value)}
                  placeholder="Opcional"
                />
              </label>
              <label className="field">
                <span>Telefone / contato</span>
                <input
                  maxLength={150}
                  value={q.contact}
                  onChange={(e) => editQuote(i, "contact", e.target.value)}
                />
              </label>
              <label className="field">
                <span>Prazo de execução</span>
                <input
                  maxLength={150}
                  value={q.eta}
                  onChange={(e) => editQuote(i, "eta", e.target.value)}
                  placeholder="Ex.: 3 dias úteis"
                />
              </label>
              <label className="field">
                <span>Garantia</span>
                <input
                  maxLength={160}
                  value={q.warranty}
                  onChange={(e) => editQuote(i, "warranty", e.target.value)}
                  placeholder="Ex.: 90 dias"
                />
              </label>
              <label className="field" style={{ gridColumn: "1/-1" }}>
                <span>Serviço incluído no orçamento</span>
                <textarea
                  rows={2}
                  maxLength={450}
                  value={q.description}
                  onChange={(e) => editQuote(i, "description", e.target.value)}
                  placeholder="Peças, mão de obra e escopo do reparo"
                />
              </label>
              <label className="field" style={{ gridColumn: "1/-1" }}>
                <span>Link do orçamento / fornecedor (opcional)</span>
                <input
                  type="url"
                  maxLength={900}
                  value={q.link}
                  onChange={(e) => editQuote(i, "link", e.target.value)}
                  placeholder="https://..."
                />
              </label>
            </div>
          </div>
        ))}
      </div>
      <label className="field">
        <span>Observações adicionais</span>
        <textarea
          rows={2}
          maxLength={1800}
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            invalidate();
          }}
          placeholder="Justificativas, restrições ou observações para a aprovação."
        />
      </label>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <small style={{ opacity: 0.7 }}>Menor cotação informada</small>
          <strong style={{ display: "block", fontSize: 22 }}>
            {cheapest === null
              ? "—"
              : cheapest.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
          </strong>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            className="btn"
            type="button"
            disabled={busy || !unitId || !requester.trim() || !equipment.trim() || !problem.trim()}
            onClick={generate}
          >
            <FileSpreadsheet size={16} />
            {busy ? "Gerando..." : "Gerar planilha Excel"}
          </button>
          {generated && (
            <>
              <button type="button" className="btn secondary" onClick={() => download(generated)}>
                <Download size={16} /> Baixar novamente
              </button>
              <button type="button" className="btn secondary" onClick={share}>
                <MessageCircle size={16} /> Enviar pelo WhatsApp
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
