"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Trash2,
  FileSpreadsheet,
  Download,
  MessageCircle,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
const todaySP = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const n = (x) => parts.find((p) => p.type === x)?.value;
  return n("year") + "-" + n("month") + "-" + n("day");
};
const empty = () => ({ description: "", quantity: "1", category: "", link: "", unitPrice: "" });
const money = (x) => Number(x || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export default function RhPurchaseSheet({ supervisor = false }) {
  const [units, setUnits] = useState([]);
  const [unitId, setUnitId] = useState("");
  const [requester, setRequester] = useState("");
  const [date, setDate] = useState(todaySP);
  const [items, setItems] = useState([empty(), empty(), empty()]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [generated, setGenerated] = useState(null);
  const load = useCallback(async () => {
    const response = await fetch("/api/rh/purchase-sheet", {
      credentials: "same-origin",
      cache: "no-store",
    });
    const payload = await response.json();
    if (!response.ok) throw Error(payload.error || "Não foi possível carregar suas unidades.");
    setUnits(payload.units || []);
    setUnitId((old) =>
      (payload.units || []).some((u) => u.id === old) ? old : payload.units?.[0]?.id || "",
    );
  }, []);
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);
  useEffect(
    () => () => {
      if (generated?.url) URL.revokeObjectURL(generated.url);
    },
    [generated],
  );
  const unit = units.find((x) => x.id === unitId);
  const total = useMemo(
    () =>
      items.reduce((sum, item) => {
        const p = item.unitPrice === "" ? 0 : Number(item.unitPrice),
          q = Number(item.quantity);
        return sum + (Number.isFinite(p) && Number.isFinite(q) ? Math.max(0, p * q) : 0);
      }, 0),
    [items],
  );
  function update(index, key, value) {
    setItems((prev) => prev.map((x, i) => (i === index ? { ...x, [key]: value } : x)));
    if (generated) setGenerated(null);
  }
  const fileName = () => {
    const name = (unit?.name || "unidade")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    return "solicitacao_compras_" + name + "_" + date + ".xlsx";
  };
  const outputItems = () =>
    items
      .filter((x) => x.description.trim())
      .map((x) => ({
        description: x.description.trim(),
        quantity: Number(x.quantity),
        category: x.category.trim(),
        link: x.link.trim(),
        unitPrice: x.unitPrice === "" ? null : Number(x.unitPrice),
      }));
  function download(file) {
    const a = document.createElement("a");
    a.href = file.url;
    a.download = file.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  async function generate() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const products = outputItems();
      if (!unitId || !requester.trim() || !products.length)
        throw Error("Preencha a unidade, seu nome e pelo menos um produto.");
      if (products.some((x) => !(x.quantity > 0)))
        throw Error("Todas as quantidades devem ser maiores que zero.");
      const response = await fetch("/api/rh/purchase-sheet", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unitId, requester, requestDate: date, items: products, notes }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw Error(body.error || "Falha ao gerar a planilha.");
      }
      const blob = await response.blob();
      const filename = fileName(),
        url = URL.createObjectURL(blob);
      const file = { blob, url, filename };
      setGenerated(file);
      download(file);
      setMessage(
        "Planilha gerada e baixada. Compartilhe o arquivo com o setor de compras pelo WhatsApp.",
      );
    } catch (e) {
      setError(e.message || "Falha ao gerar a planilha.");
    } finally {
      setBusy(false);
    }
  }
  async function shareWhatsApp() {
    if (!generated) return;
    const summary =
      "Olá, setor de Compras! Segue solicitação de compra da unidade " +
      (unit?.name || "") +
      " referente a " +
      date.split("-").reverse().join("/") +
      ", solicitada por " +
      requester.trim() +
      ". " +
      outputItems().length +
      " produto(s).";
    const file = new File([generated.blob], generated.filename, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          files: [file],
          title: "Solicitação de compras 26Fit",
          text: summary,
        });
        return;
      } catch (e) {
        if (e?.name === "AbortError") return;
      }
    }
    download(generated);
    const url =
      "https://api.whatsapp.com/send?text=" +
      encodeURIComponent(summary + "\n\nAnexar a planilha Excel baixada.");
    window.open(url, "_blank", "noopener,noreferrer");
    setMessage(
      "WhatsApp aberto com a mensagem pronta. Anexe manualmente a planilha Excel baixada; o navegador não envia anexos automaticamente pelo WhatsApp Web.",
    );
  }
  return (
    <section className="rh-purchase-generator" style={{ display: "grid", gap: 16 }}>
      <div className="panel" style={{ padding: 22 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "start",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <span className="eyebrow">26FIT · SOLICITAÇÕES INTERNAS</span>
            <h2 style={{ margin: "8px 0" }}>Gerador de planilha de compras</h2>
            <p style={{ margin: 0 }}>
              Preencha os produtos, gere o Excel no padrão da 26Fit e encaminhe ao setor de Compras
              pelo WhatsApp. Nenhuma solicitação é enviada automaticamente.
            </p>
          </div>
          <button
            className="btn secondary"
            type="button"
            onClick={() => load().catch((e) => setError(e.message))}
          >
            <RefreshCw size={15} /> Atualizar
          </button>
        </div>
        {error && (
          <div className="validation" role="alert" style={{ marginTop: 15 }}>
            <AlertTriangle size={16} />
            {error}
          </div>
        )}
        {message && (
          <div className="leader-success" role="status" style={{ marginTop: 15 }}>
            <CheckCircle2 size={16} />
            {message}
          </div>
        )}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(215px,1fr))",
            gap: 14,
            marginTop: 22,
          }}
        >
          <label className="field">
            <span>Unidade solicitante</span>
            <select
              value={unitId}
              onChange={(e) => {
                setUnitId(e.target.value);
                setGenerated(null);
              }}
            >
              {units.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Solicitante</span>
            <input
              maxLength={130}
              placeholder="Nome de quem solicita"
              value={requester}
              onChange={(e) => {
                setRequester(e.target.value);
                setGenerated(null);
              }}
            />
          </label>
          <label className="field">
            <span>Data da solicitação</span>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setGenerated(null);
              }}
            />
          </label>
        </div>
      </div>
      <div className="panel" style={{ padding: 22 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 12,
          }}
        >
          <div>
            <h3 style={{ margin: "0 0 4px" }}>Produtos solicitados</h3>
            <p style={{ margin: 0 }}>
              Informe descrição, quantidade, tipo de investimento e, se tiver, o link e preço.
            </p>
          </div>
          <button
            type="button"
            className="btn secondary"
            disabled={items.length >= 50}
            onClick={() => {
              setItems((prev) => [...prev, empty()]);
              setGenerated(null);
            }}
          >
            <Plus size={16} /> Adicionar produto
          </button>
        </div>
        <div style={{ display: "grid", gap: 12 }}>
          {items.map((item, i) => (
            <div key={i} style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 15 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                <strong>Produto {i + 1}</strong>
                <button
                  type="button"
                  className="btn secondary"
                  aria-label={"Excluir produto " + (i + 1)}
                  disabled={items.length === 1}
                  onClick={() => {
                    setItems((prev) => prev.filter((_, j) => j !== i));
                    setGenerated(null);
                  }}
                >
                  <Trash2 size={15} /> Excluir
                </button>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit,minmax(165px,1fr))",
                  gap: 12,
                }}
              >
                <label className="field" style={{ gridColumn: "1/-1" }}>
                  <span>Descrição do produto</span>
                  <input
                    value={item.description}
                    maxLength={250}
                    placeholder="Ex.: Papel toalha interfolhado"
                    onChange={(e) => update(i, "description", e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Quantidade</span>
                  <input
                    type="number"
                    min="0.001"
                    step="any"
                    value={item.quantity}
                    onChange={(e) => update(i, "quantity", e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Reposição / investimento</span>
                  <select
                    value={item.category}
                    onChange={(e) => update(i, "category", e.target.value)}
                  >
                    <option value="">Selecione</option>
                    <option value="Reposição">Reposição</option>
                    <option value="Investimento">Investimento</option>
                    <option value="Manutenção">Manutenção</option>
                    <option value="Outro">Outro</option>
                  </select>
                </label>
                <label className="field">
                  <span>Preço unitário estimado (R$)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Opcional"
                    value={item.unitPrice}
                    onChange={(e) => update(i, "unitPrice", e.target.value)}
                  />
                </label>
                <label className="field" style={{ gridColumn: "1/-1" }}>
                  <span>Link do produto / fornecedor</span>
                  <input
                    type="url"
                    maxLength={1000}
                    placeholder="https://..."
                    value={item.link}
                    onChange={(e) => update(i, "link", e.target.value)}
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
        <label className="field" style={{ marginTop: 15 }}>
          <span>Observações e justificativas</span>
          <textarea
            rows={4}
            maxLength={1500}
            placeholder="Explique a necessidade da compra, urgência ou detalhes para o setor de Compras."
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setGenerated(null);
            }}
          />
        </label>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            marginTop: 16,
          }}
        >
          <div>
            <small>Estimativa dos itens com preço informado</small>
            <div style={{ fontSize: 23, fontWeight: 750 }}>{money(total)}</div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              className="btn"
              type="button"
              disabled={busy || !unitId || !requester.trim() || !outputItems().length}
              onClick={generate}
            >
              <FileSpreadsheet size={17} />
              {busy ? "Gerando..." : "Gerar planilha Excel"}
            </button>
            {generated && (
              <>
                <button className="btn secondary" type="button" onClick={() => download(generated)}>
                  <Download size={16} /> Baixar novamente
                </button>
                <button className="btn secondary" type="button" onClick={shareWhatsApp}>
                  <MessageCircle size={17} /> Enviar via WhatsApp
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
