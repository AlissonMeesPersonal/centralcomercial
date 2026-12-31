"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Droplets,
  Zap,
  Camera,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  Download,
  Plus,
  RefreshCw,
  FileImage,
  CalendarDays,
} from "lucide-react";
const monthNow = () => {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  return p.find((x) => x.type === "year").value + "-" + p.find((x) => x.type === "month").value;
};
const currentDay = () => {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const v = (k) => p.find((x) => x.type === k)?.value;
  return v("year") + "-" + v("month") + "-" + v("day");
};
const money = (x) => Number(x).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const amount = (x) => Number(x).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const labelType = (kind) => (kind === "water" ? "Água" : "Energia");
const unitType = (kind) => (kind === "water" ? "m³ (conforme medidor)" : "kWh");
const monthLabel = (v) =>
  v
    ? new Date(v + "-01T12:00:00Z").toLocaleDateString("pt-BR", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : "";
async function preparePhoto(file) {
  if (file.size <= 3_000_000) return file;
  if (typeof createImageBitmap !== "function") return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.78));
  if (!blob || blob.size >= file.size) return file;
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
}
export default function RhUtilityReadings({ supervisor = false }) {
  const [month, setMonth] = useState(monthNow);
  const [data, setData] = useState(null);
  const [unitId, setUnitId] = useState("");
  const [meterId, setMeterId] = useState("");
  const [day, setDay] = useState(currentDay);
  const [value, setValue] = useState("");
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [newKind, setNewKind] = useState("water");
  const [newLabel, setNewLabel] = useState("");
  const [newTariff, setNewTariff] = useState("");
  const [photoView, setPhotoView] = useState(null);
  const load = useCallback(async () => {
    const res = await fetch("/api/rh/utilities?month=" + encodeURIComponent(month), {
      credentials: "same-origin",
      cache: "no-store",
    });
    const body = await res.json();
    if (!res.ok) {
      setData(null);
      throw Error(body.error || "Não foi possível carregar as leituras.");
    }
    setData(body);
    setUnitId((old) => (body.units.some((u) => u.id === old) ? old : body.units[0]?.id || ""));
    return body;
  }, [month]);
  useEffect(() => {
    let mounted = true;
    load()
      .then(() => {
        if (mounted) setError("");
      })
      .catch((e) => {
        if (mounted) setError(e.message);
      });
    return () => {
      mounted = false;
    };
  }, [load]);
  useEffect(() => {
    const today = currentDay();
    setDay(month === today.slice(0, 7) ? today : month + "-01");
    setValue("");
    setPhoto(null);
  }, [month]);
  const meters = useMemo(
    () => (data?.meters || []).filter((m) => m.unit_id === unitId),
    [data, unitId],
  );
  useEffect(
    () =>
      setMeterId((old) =>
        meters.some((m) => m.id === old && m.active) ? old : meters.find((m) => m.active)?.id || "",
      ),
    [meters],
  );
  const meter = meters.find((m) => m.id === meterId);
  const readings = useMemo(
    () => (data?.readings || []).filter((r) => meters.some((m) => m.id === r.meter_id)),
    [data, meters],
  );
  const baseline = useMemo(
    () => new Map((data?.baseline || []).map((r) => [r.meter_id, Number(r.value)])),
    [data],
  );
  const aggregates = useMemo(() => {
    return meters.map((m) => {
      const list = readings
        .filter((r) => r.meter_id === m.id)
        .slice()
        .sort((a, b) => a.measured_on.localeCompare(b.measured_on));
      let previous = baseline.get(m.id),
        consumed = 0,
        parts = 0,
        anomalies = 0;
      const detailed = list.map((r) => {
        const now = Number(r.value);
        const delta = previous === undefined ? null : now >= previous ? now - previous : null;
        if (delta !== null) {
          consumed += delta;
          parts++;
        }
        if (previous !== undefined && now < previous) anomalies++;
        previous = now;
        return { ...r, delta };
      });
      return { ...m, detailed, consumed, parts, anomalies };
    });
  }, [meters, readings, baseline]);
  const selectedMeter = aggregates.find((m) => m.id === meterId);
  const totalRecords = aggregates.reduce((sum, m) => sum + m.detailed.length, 0);
  async function postJson(payload) {
    const response = await fetch("/api/rh/utilities", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || "Falha ao salvar.");
    return result;
  }
  async function uploadReading(e) {
    e.preventDefault();
    if (!meterId || !photo) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      form.set("meterId", meterId);
      form.set("measuredOn", day);
      form.set("value", value.trim());
      const resized = await preparePhoto(photo);
      if (resized.size > 3_000_000)
        throw Error("A foto excede 3 MB mesmo após otimização. Escolha imagem menor.");
      form.set("photo", resized);
      const res = await fetch("/api/rh/utilities", {
        method: "POST",
        body: form,
        credentials: "same-origin",
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error || "Não foi possível salvar.");
      await load();
      setValue("");
      setPhoto(null);
      const fileInput = document.getElementById("rh-utility-photo-input");
      if (fileInput) fileInput.value = "";
      setNotice("Leitura e fotografia registradas com sucesso.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function addMeter(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await postJson({ action: "add_meter", unitId, kind: newKind, label: newLabel });
      await load();
      setNewLabel("");
      setNotice("Medidor cadastrado.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function saveTariff() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await postJson({ action: "tariff", unitId, meterId, tariff: newTariff });
      await load();
      setNotice("Tarifa de referência atualizada.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(
    () =>
      setNewTariff(
        meter?.tariff_per_unit === null || meter?.tariff_per_unit === undefined
          ? ""
          : String(meter.tariff_per_unit),
      ),
    [meter?.id, meter?.tariff_per_unit],
  );
  async function exportExcel() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/rh/utilities/export?month=" + encodeURIComponent(month), {
        credentials: "same-origin",
      });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        throw Error(b.error || "Exportação indisponível.");
      }
      const blob = await res.blob(),
        url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "leituras_agua_luz_" + month + ".xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const regionalOverview =
    supervisor && data?.isSupervisor
      ? (data.units || []).map((unit) => {
          const active = (data.meters || []).filter((m) => m.unit_id === unit.id && m.active);
          const readingMeters = new Set((data.readings || []).map((r) => r.meter_id));
          return {
            ...unit,
            meters: active.length,
            withReading: active.filter((m) => readingMeters.has(m.id)).length,
          };
        })
      : [];
  return (
    <section className="rh-utilities">
      <div className="panel" style={{ padding: 22, marginBottom: 16 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 14,
            alignItems: "start",
          }}
        >
          <div>
            <span className="eyebrow">VELORA ONE · CONTROLE OPERACIONAL</span>
            <h2 style={{ margin: "8px 0" }}>Água e energia</h2>
            <p style={{ margin: 0 }}>
              {supervisor
                ? "Acompanhe o consumo, as evidências e os medidores das unidades sob sua responsabilidade."
                : "Informe a numeração do medidor e anexe uma foto. Acompanhe o consumo semanal e mensal por unidade."}
            </p>
          </div>
          <button
            className="btn secondary"
            type="button"
            onClick={() => load().catch((e) => setError(e.message))}
          >
            <RefreshCw size={16} /> Atualizar
          </button>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))",
            gap: 14,
            marginTop: 20,
          }}
        >
          <label className="field">
            <span>Unidade</span>
            <select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              {(data?.units || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Competência</span>
            <input
              type="month"
              value={month}
              max={monthNow()}
              onChange={(e) => setMonth(e.target.value)}
            />
          </label>
        </div>
      </div>
      {regionalOverview.length > 0 && (
        <section className="panel regional-overview" style={{ padding: 20, marginBottom: 16 }}>
          <div className="regional-overview-heading">
            <div>
              <h3>Panorama da região</h3>
              <p>Medidores ativos com pelo menos uma leitura na competência selecionada.</p>
            </div>
            <strong>{regionalOverview.length} unidade(s)</strong>
          </div>
          <div className="regional-overview-stats">
            <div>
              <small>Com todos os medidores lidos</small>
              <strong>
                {regionalOverview.filter((u) => u.meters > 0 && u.withReading === u.meters).length}
              </strong>
            </div>
            <div>
              <small>Com medidores sem leitura</small>
              <strong>{regionalOverview.filter((u) => u.meters > u.withReading).length}</strong>
            </div>
            <div>
              <small>Sem medidores ativos</small>
              <strong>{regionalOverview.filter((u) => u.meters === 0).length}</strong>
            </div>
          </div>
          <div className="regional-overview-list" aria-label="Situação das unidades">
            {regionalOverview.map((u) => (
              <button
                type="button"
                key={u.id}
                className={"regional-unit-status" + (unitId === u.id ? " active" : "")}
                onClick={() => setUnitId(u.id)}
                aria-pressed={unitId === u.id}
              >
                <strong>{u.name}</strong>
                <small>
                  {u.meters
                    ? u.withReading + " de " + u.meters + " medidores lidos"
                    : "Sem medidores ativos"}
                </small>
                <span
                  className={
                    u.meters && u.withReading === u.meters
                      ? "regional-complete"
                      : "regional-pending"
                  }
                >
                  {u.meters && u.withReading === u.meters
                    ? "Todos lidos"
                    : u.meters
                      ? "A conferir"
                      : "Configurar"}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      {error && (
        <div role="alert" className="validation">
          <AlertTriangle size={17} />
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="leader-success">
          <CheckCircle2 size={17} />
          {notice}
        </div>
      )}
      {!data ? (
        <div className="panel" style={{ padding: 20 }}>
          Carregando leituras...
        </div>
      ) : !data.units.length ? (
        <div className="panel" style={{ padding: 20 }}>
          Nenhuma unidade vinculada ao seu acesso.
        </div>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))",
              gap: 14,
              marginBottom: 16,
            }}
          >
            <div className="panel" style={{ padding: 18 }}>
              <div style={{ opacity: 0.7, fontSize: 13 }}>Leituras no mês</div>
              <strong style={{ fontSize: 26 }}>{totalRecords}</strong>
            </div>
            <div className="panel" style={{ padding: 18 }}>
              <div style={{ opacity: 0.7, fontSize: 13 }}>Medidores cadastrados</div>
              <strong style={{ fontSize: 26 }}>{meters.length}</strong>
            </div>
            <div className="panel" style={{ padding: 18 }}>
              <div style={{ opacity: 0.7, fontSize: 13 }}>Competência</div>
              <strong style={{ fontSize: 19, textTransform: "capitalize" }}>
                {monthLabel(month)}
              </strong>
            </div>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))",
              gap: 16,
              alignItems: "start",
            }}
          >
            <div className="panel" style={{ padding: 22 }}>
              <h3>Registrar leitura</h3>
              <p>O número deve corresponder exatamente ao visor. A fotografia é obrigatória.</p>
              {meters.length === 0 ? (
                <p>
                  Nenhum medidor cadastrado nesta unidade. Solicite o cadastro à Coordenação
                  Regional.
                </p>
              ) : (
                <form onSubmit={uploadReading} style={{ display: "grid", gap: 14 }}>
                  <label className="field">
                    <span>Medidor</span>
                    <select value={meterId} onChange={(e) => setMeterId(e.target.value)}>
                      {meters
                        .filter((m) => m.active)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {labelType(m.kind)} · {m.label}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Data da leitura</span>
                    <input
                      type="date"
                      required
                      min={month + "-01"}
                      max={
                        month === monthNow()
                          ? currentDay()
                          : new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0))
                              .toISOString()
                              .slice(0, 10)
                      }
                      value={day}
                      onChange={(e) => setDay(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>
                      Valor exibido no medidor {meter ? "(" + unitType(meter.kind) + ")" : ""}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      maxLength={17}
                      placeholder="Ex.: 12122"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>
                      Foto legível do medidor (JPG, PNG ou WebP; fotos grandes são otimizadas
                      automaticamente)
                    </span>
                    <input
                      id="rh-utility-photo-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      required
                      onChange={(e) => setPhoto(e.target.files?.[0] || null)}
                    />
                  </label>
                  {photo && (
                    <small style={{ color: "#426b45" }}>
                      <FileImage size={14} /> {photo.name} · {(photo.size / 1024 / 1024).toFixed(2)}{" "}
                      MB
                    </small>
                  )}
                  <button
                    className="btn"
                    type="submit"
                    disabled={
                      busy || !meterId || !photo || !value.trim() || day.slice(0, 7) !== month
                    }
                  >
                    <UploadCloud size={16} />
                    {busy ? "Enviando..." : "Enviar leitura e foto"}
                  </button>
                </form>
              )}
            </div>
            <div className="panel" style={{ padding: 22 }}>
              <h3>Resumo por medidor</h3>
              <p>
                Consumo calculado apenas entre leituras existentes. Valores faltantes não entram
                como zero.
              </p>
              {aggregates.map((m) => (
                <div
                  key={m.id}
                  style={{
                    border: "1px solid #e4e5e8",
                    borderRadius: 12,
                    padding: 14,
                    marginTop: 10,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      justifyContent: "space-between",
                    }}
                  >
                    <strong>
                      {m.kind === "water" ? <Droplets size={17} /> : <Zap size={17} />}{" "}
                      {labelType(m.kind)} · {m.label}
                    </strong>
                    <span style={{ opacity: 0.7, fontSize: 12 }}>
                      {m.detailed.length} leitura(s)
                    </span>
                  </div>
                  <div style={{ marginTop: 8, fontSize: 13 }}>
                    Consumo apurado:{" "}
                    <b>
                      {m.parts
                        ? amount(m.consumed) + " " + unitType(m.kind)
                        : "Aguardando duas leituras"}
                    </b>
                  </div>
                  {m.kind === "electricity" && m.parts && m.tariff_per_unit !== null && (
                    <div style={{ fontSize: 13 }}>
                      Custo estimado: <b>{money(m.consumed * Number(m.tariff_per_unit))}</b>
                    </div>
                  )}
                  {m.anomalies > 0 && (
                    <small style={{ color: "#b45309" }}>
                      <AlertTriangle size={13} /> {m.anomalies} leitura(s) menor(es) que a anterior;
                      conferir medidor.
                    </small>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="panel" style={{ padding: 22, marginTop: 16 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <div>
                <h3 style={{ margin: "0 0 5px" }}>Histórico de leituras · {monthLabel(month)}</h3>
                <p style={{ margin: 0 }}>Fotos registradas com data, responsável e medidor.</p>
              </div>
              {supervisor && (
                <button
                  type="button"
                  className="btn secondary"
                  onClick={exportExcel}
                  disabled={busy}
                >
                  <Download size={16} /> Exportar Excel
                </button>
              )}
            </div>
            {readings.length === 0 ? (
              <p style={{ marginTop: 14 }}>Nenhuma leitura registrada neste mês.</p>
            ) : (
              <div style={{ overflowX: "auto", marginTop: 15 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
                  <thead>
                    <tr>
                      {["Data", "Tipo", "Medidor", "Leitura", "Enviado por", "Foto"].map((h) => (
                        <th
                          key={h}
                          style={{
                            textAlign: "left",
                            padding: "10px",
                            borderBottom: "1px solid #ddd",
                          }}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {readings
                      .slice()
                      .sort((a, b) => b.measured_on.localeCompare(a.measured_on))
                      .map((r) => {
                        const m = meters.find((x) => x.id === r.meter_id);
                        return (
                          <tr key={r.id}>
                            <td style={{ padding: 10, borderBottom: "1px solid #eee" }}>
                              {r.measured_on.split("-").reverse().join("/")}
                            </td>
                            <td style={{ padding: 10, borderBottom: "1px solid #eee" }}>
                              {labelType(m?.kind)}
                            </td>
                            <td style={{ padding: 10, borderBottom: "1px solid #eee" }}>
                              {m?.label}
                            </td>
                            <td style={{ padding: 10, borderBottom: "1px solid #eee" }}>
                              <strong>{amount(r.value)}</strong>
                            </td>
                            <td style={{ padding: 10, borderBottom: "1px solid #eee" }}>
                              {r.submitted_by}
                            </td>
                            <td style={{ padding: 10, borderBottom: "1px solid #eee" }}>
                              <button
                                type="button"
                                className="btn secondary"
                                onClick={() => setPhotoView(r.id)}
                              >
                                <Camera size={15} /> Ver foto
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {supervisor && (
            <div className="panel" style={{ padding: 22, marginTop: 16 }}>
              <h3>Administração dos medidores</h3>
              <p>
                Unidades com mais de um medidor podem cadastrar identificações individuais para não
                misturar leituras.
              </p>
              <form
                onSubmit={addMeter}
                style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}
              >
                <label className="field" style={{ flex: "1 1 160px" }}>
                  <span>Tipo</span>
                  <select value={newKind} onChange={(e) => setNewKind(e.target.value)}>
                    <option value="water">Água</option>
                    <option value="electricity">Energia</option>
                  </select>
                </label>
                <label className="field" style={{ flex: "2 1 220px" }}>
                  <span>Identificação</span>
                  <input
                    placeholder="Ex.: Medidor 2"
                    value={newLabel}
                    maxLength={80}
                    onChange={(e) => setNewLabel(e.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="btn secondary"
                  disabled={busy || newLabel.trim().length < 2}
                >
                  <Plus size={15} /> Adicionar medidor
                </button>
              </form>
              {meter?.kind === "electricity" && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 10,
                    alignItems: "end",
                    marginTop: 18,
                  }}
                >
                  <label className="field">
                    <span>Tarifa de referência R$/kWh — {meter.label}</span>
                    <input
                      type="number"
                      min="0"
                      max="1000"
                      step="0.0001"
                      value={newTariff}
                      onChange={(e) => setNewTariff(e.target.value)}
                      placeholder="Ex.: 1.07"
                    />
                  </label>
                  <button
                    className="btn secondary"
                    type="button"
                    disabled={busy}
                    onClick={saveTariff}
                  >
                    Salvar tarifa
                  </button>
                  <small>O custo projetado não substitui a fatura de energia.</small>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {photoView && (
        <div
          role="presentation"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 10000,
            background: "rgba(0,0,0,.74)",
            display: "grid",
            placeItems: "center",
            padding: 18,
          }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPhotoView(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Foto do medidor"
            style={{
              background: "#fff",
              padding: 12,
              borderRadius: 12,
              maxWidth: "min(94vw,760px)",
              maxHeight: "92vh",
              overflow: "auto",
            }}
          >
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
              <button className="btn secondary" type="button" onClick={() => setPhotoView(null)}>
                Fechar
              </button>
            </div>
            <img
              alt="Foto enviada para comprovar a leitura do medidor"
              src={"/api/rh/utilities/photo?id=" + encodeURIComponent(photoView)}
              style={{ maxWidth: "100%", maxHeight: "75vh", objectFit: "contain" }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
