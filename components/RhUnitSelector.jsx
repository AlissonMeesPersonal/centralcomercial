"use client";
import { useMemo, useState } from "react";
import { Building2, Search, CheckSquare, Square } from "lucide-react";

const normalize = (text) =>
  String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export default function RhUnitSelector({
  units = [],
  value = [],
  onChange,
  disabled = false,
  subject = "líder",
}) {
  const [query, setQuery] = useState("");
  const selected = new Set(value);
  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    return units
      .filter((unit) => normalize(unit.name || unit.id).includes(q))
      .sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id, "pt-BR"));
  }, [units, query]);
  const visibleIds = filtered.map((x) => x.id);
  const allVisible = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  const toggleVisible = () => {
    if (disabled || !visibleIds.length) return;
    const next = new Set(value);
    if (allVisible) visibleIds.forEach((id) => next.delete(id));
    else visibleIds.forEach((id) => next.add(id));
    onChange([...next]);
  };
  return (
    <section className="rh-unit-selector" aria-label={"Selecionar unidades do " + subject}>
      <div className="rh-unit-selector-head">
        <div className="rh-unit-selector-heading">
          <Building2 size={19} />
          <span>
            <strong>Unidades autorizadas</strong>
            <small>Escolha as unidades que este {subject} poderá acessar.</small>
          </span>
        </div>
        <span className="rh-unit-selector-count">{selected.size} selecionada(s)</span>
      </div>
      <div className="rh-unit-selector-tools">
        <label className="rh-unit-selector-search">
          <Search size={17} />
          <input
            type="search"
            value={query}
            placeholder="Buscar unidade pelo nome..."
            aria-label="Buscar unidade"
            onChange={(e) => setQuery(e.target.value)}
            disabled={disabled}
          />
        </label>
        <button
          type="button"
          className="rh-unit-selector-toggle"
          onClick={toggleVisible}
          disabled={disabled || !visibleIds.length}
        >
          {allVisible ? <CheckSquare size={16} /> : <Square size={16} />}
          {allVisible ? "Desmarcar exibidas" : "Selecionar exibidas"}
        </button>
      </div>
      <div className="rh-unit-selector-list" role="group" aria-label="Unidades disponíveis">
        {filtered.length ? (
          filtered.map((unit) => (
            <label
              key={unit.id}
              className={"rh-unit-selector-item" + (selected.has(unit.id) ? " selected" : "")}
            >
              <input
                type="checkbox"
                checked={selected.has(unit.id)}
                disabled={disabled}
                onChange={(e) =>
                  onChange(
                    e.target.checked ? [...value, unit.id] : value.filter((id) => id !== unit.id),
                  )
                }
              />
              <span>{unit.name || unit.id}</span>
              {selected.has(unit.id) && <span className="rh-unit-selector-badge">Liberada</span>}
            </label>
          ))
        ) : (
          <div className="rh-unit-selector-empty">Nenhuma unidade corresponde à sua busca.</div>
        )}
      </div>
      <div className="rh-unit-selector-foot">
        <span>
          {filtered.length} de {units.length} unidade(s) exibida(s)
        </span>
        <span>As unidades marcadas permanecem selecionadas ao pesquisar.</span>
      </div>
    </section>
  );
}
