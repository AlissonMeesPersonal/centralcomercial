"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, Download, MessageCircle, FileSpreadsheet } from "lucide-react";

const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const currentDate = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type)?.value;
  return value("year") + "-" + value("month") + "-" + value("day");
};
const emptyQuote = () => ({
  supplier: "",
  price: "",
  description: "",
  contact: "",
  eta: "",
  warranty: "",
  link: "",
});
const brl = (value) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hasEntry = (quote) => Object.values(quote).some((value) => value.trim() !== "");

function Field({ label, className = "", ...props }) {
  return (
    <label className={"field " + className}>
      <span>{label}</span>
      <input {...props} />
    </label>
  );
}
function TextField({ label, ...props }) {
  return (
    <label className="field leader-quote-full">
      <span>{label}</span>
      <textarea {...props} />
    </label>
  );
}
function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function MaintenanceQuoteGenerator({ unit, requesterName = "" }) {
  const [form, setForm] = useState({
    requester: requesterName,
    reference: "",
    requestDate: currentDate(),
    equipment: "",
    location: "",
    problem: "",
    urgency: "normal",
    notes: "",
  });
  const [quotes, setQuotes] = useState(() => Array.from({ length: 3 }, emptyQuote));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [generated, setGenerated] = useState(null);
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);

  const filled = quotes.filter(hasEntry);
  const priced = filled
    .filter(
      (q) =>
        q.supplier.trim() &&
        q.price.trim() &&
        Number.isFinite(Number(q.price)) &&
        Number(q.price) >= 0,
    )
    .map((q) => Number(q.price));
  const cheapest = priced.length ? Math.min(...priced) : null;

  function invalidate() {
    setGenerated(null);
    setError("");
    setMessage("");
  }
  function edit(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    invalidate();
  }
  const bind = (key) => ({ value: form[key], onChange: (event) => edit(key, event.target.value) });
  function editQuote(index, key, value) {
    setQuotes((prev) => prev.map((q, i) => (i === index ? { ...q, [key]: value } : q)));
    invalidate();
  }
  const bindQuote = (i, key) => ({
    value: quotes[i][key],
    onChange: (event) => editQuote(i, key, event.target.value),
  });

  async function generate(event) {
    event.preventDefault();
    if (pending.current) return;
    setError("");
    setMessage("");
    setGenerated(null);
    if (!unit?.id) return setError("Selecione uma unidade autorizada.");
    if (!filled.length || filled.some((q) => !q.supplier.trim() || !q.description.trim()))
      return setError("Preencha o prestador e o detalhamento de cada orçamento informado.");
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const response = await fetch("/api/lider/manutencao/orcamentos", {
        method: "POST",
        credentials: "same-origin",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, unitId: unit.id, quotes: filled }),
      });
      if (!response.ok) {
        const info = await response.json().catch(() => ({}));
        throw Error(info.error || "Não foi possível gerar a planilha.");
      }
      if (!response.headers.get("Content-Type")?.includes(mime))
        throw Error("Resposta inválida ao gerar a planilha.");
      const filename =
        response.headers
          .get("Content-Disposition")
          ?.match(/filename="([a-z0-9_.-]+\.xlsx)"/i)?.[1] || "orcamentos_manutencao.xlsx";
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      setGenerated({ file: new File([blob], filename, { type: mime }), count: filled.length });
      setMessage("Planilha pronta. Baixe o Excel ou compartilhe pelo WhatsApp.");
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message || "Não foi possível gerar a planilha.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      pending.current = null;
    }
  }

  function whatsappText() {
    return (
      "Olá! Segue a planilha de orçamentos da unidade " +
      unit.name +
      " para avaliação. Serviço: " +
      form.equipment.trim() +
      ". Total de cotações: " +
      generated.count +
      "."
    );
  }
  function shareManually() {
    if (!generated) return;
    download(generated.file);
    window.open(
      "https://wa.me/?text=" +
        encodeURIComponent(whatsappText() + "\n\nAnexarei a planilha Excel."),
      "_blank",
      "noopener,noreferrer",
    );
    setMessage("Planilha baixada. Selecione a conversa no WhatsApp e anexe o arquivo Excel.");
  }
  async function share() {
    if (!generated) return;
    const { file } = generated;
    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "Orçamentos de manutenção",
          text: whatsappText(),
        });
        return;
      }
    } catch (e) {
      if (e?.name === "AbortError") return;
      setMessage(
        "O compartilhamento direto não está disponível. Use a opção de anexar manualmente.",
      );
      return;
    }
    shareManually();
  }

  return (
    <div className="leader-quotes">
      {!unit?.id && (
        <div className="leader-quote-status" role="alert">
          Selecione uma unidade para criar o orçamento.
        </div>
      )}
      {error && (
        <div className="leader-quote-status" role="alert">
          {error}
        </div>
      )}
      <form onSubmit={generate}>
        <fieldset className="leader-quote-form" disabled={busy || !unit?.id}>
          <section className="panel leader-quote-panel">
            <h2>Dados do orçamento</h2>
            <p>
              Preencha a solicitação de manutenção para gerar a planilha no modelo de orçamento.
            </p>
            <div className="leader-quote-fields">
              <Field label="Unidade" value={unit?.name || ""} readOnly />
              <Field
                label="Nº do orçamento (opcional)"
                maxLength={55}
                placeholder="Ex.: 001/12-2026"
                {...bind("reference")}
              />
              <Field label="Solicitante" required maxLength={130} {...bind("requester")} />
              <Field label="Data" required type="date" {...bind("requestDate")} />
              <Field
                label="Equipamento / serviço"
                required
                maxLength={160}
                placeholder="Ex.: Ar-condicionado"
                {...bind("equipment")}
              />
              <Field
                label="Local (opcional)"
                maxLength={150}
                placeholder="Ex.: Mezanino"
                {...bind("location")}
              />
              <label className="field">
                <span>Prioridade</span>
                <select {...bind("urgency")}>
                  <option value="baixa">Baixa</option>
                  <option value="normal">Normal</option>
                  <option value="alta">Alta</option>
                  <option value="urgente">Urgente</option>
                </select>
              </label>
              <TextField
                label="Descrição do problema / serviço"
                required
                maxLength={1800}
                rows={3}
                placeholder="Descreva o que precisa ser reparado ou contratado."
                {...bind("problem")}
              />
            </div>
          </section>
          <section className="panel leader-quote-panel">
            <div className="leader-quote-panel-head">
              <div>
                <h2>Comparação de prestadores</h2>
                <p>Informe as cotações recebidas. Linhas vazias são ignoradas.</p>
              </div>
              <button
                className="btn secondary"
                type="button"
                disabled={quotes.length >= 15}
                onClick={() => {
                  setQuotes((prev) => [...prev, emptyQuote()]);
                  invalidate();
                }}
              >
                <Plus size={16} /> Adicionar prestador
              </button>
            </div>
            <div className="leader-quote-fields" style={{ gridTemplateColumns: "1fr" }}>
              {quotes.map((q, i) => (
                <div className="leader-quote-row" key={i}>
                  <div className="leader-quote-row-head">
                    <strong>Prestador {i + 1}</strong>
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => {
                        setQuotes((prev) => prev.filter((_, j) => i !== j));
                        invalidate();
                      }}
                      disabled={quotes.length === 1}
                      aria-label={"Remover prestador " + (i + 1)}
                    >
                      <Trash2 size={15} /> Remover
                    </button>
                  </div>
                  <div className="leader-quote-row-fields">
                    <Field
                      label="Prestador / empresa"
                      maxLength={180}
                      required={hasEntry(q)}
                      placeholder="Nome da empresa"
                      {...bindQuote(i, "supplier")}
                    />
                    <Field
                      label="Valor (R$)"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max="100000000"
                      step="0.01"
                      placeholder="0,00"
                      {...bindQuote(i, "price")}
                    />
                    <TextField
                      label="Detalhamento"
                      maxLength={450}
                      rows={3}
                      required={hasEntry(q)}
                      placeholder="Serviço, materiais, formas de pagamento e condições da proposta."
                      {...bindQuote(i, "description")}
                    />
                  </div>
                  <details>
                    <summary>Contato, prazo, garantia e link (opcionais)</summary>
                    <div className="leader-quote-fields">
                      <Field label="Contato" maxLength={150} {...bindQuote(i, "contact")} />
                      <Field label="Prazo" maxLength={150} {...bindQuote(i, "eta")} />
                      <Field label="Garantia" maxLength={160} {...bindQuote(i, "warranty")} />
                      <Field
                        label="Link do orçamento"
                        type="url"
                        maxLength={900}
                        placeholder="https://..."
                        {...bindQuote(i, "link")}
                      />
                    </div>
                  </details>
                </div>
              ))}
            </div>
          </section>
          <section className="panel leader-quote-panel">
            <h2>Observações e envio</h2>
            <div className="leader-quote-fields">
              <TextField
                label="Observações adicionais"
                maxLength={1800}
                rows={3}
                placeholder="Justificativa, urgência ou outras observações."
                {...bind("notes")}
              />
            </div>
            <div className="leader-quote-actions" style={{ marginTop: 16 }}>
              <div className="leader-quote-value">
                <small>Menor valor informado</small>
                <strong>{cheapest === null ? "—" : brl(cheapest)}</strong>
              </div>
              <div className="leader-quote-buttons">
                <button className="btn" type="submit" disabled={busy || !unit?.id}>
                  <FileSpreadsheet size={17} />
                  {busy ? "Gerando..." : "Gerar planilha Excel"}
                </button>
              </div>
            </div>
            <p>
              A planilha inclui campos reservados à aprovação, início, conclusão e pagamento.
              Gerá-la não autoriza despesas.
            </p>
          </section>
        </fieldset>
      </form>
      {generated && (
        <section className="panel leader-quote-panel" aria-label="Planilha gerada">
          <h2>Planilha pronta para envio</h2>
          <p style={{ overflowWrap: "anywhere" }}>{generated.file.name}</p>
          <div className="leader-quote-buttons" style={{ marginTop: 15 }}>
            <button
              type="button"
              className="btn secondary"
              onClick={() => download(generated.file)}
            >
              <Download size={17} /> Baixar Excel
            </button>
            <button type="button" className="btn" onClick={share}>
              <MessageCircle size={17} /> Compartilhar pelo WhatsApp
            </button>
            <button type="button" className="btn secondary" onClick={shareManually}>
              Anexar manualmente
            </button>
          </div>
          <p>
            Em aparelhos compatíveis, escolha o WhatsApp no menu de compartilhamento. No computador,
            baixe e anexe o Excel à conversa.
          </p>
          {message && (
            <div role="status" style={{ marginTop: 12 }} className="leader-quote-status">
              {message}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
