"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

const months = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];
const days = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const pad = (n) => String(n).padStart(2, "0");
const monthKey = (year, month) => year + "-" + pad(month + 1);
const dateKey = (year, month, day) => monthKey(year, month) + "-" + pad(day);
const parse = (value) => {
  const [year, month, day] = String(value || "")
    .split("-")
    .map(Number);
  return { year: year || new Date().getFullYear(), month: month ? month - 1 : 0, day: day || 1 };
};
export default function RhCalendarPicker({
  label,
  value,
  onChange,
  mode = "date",
  min,
  max,
  disabled = false,
}) {
  const initial = parse(value);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState({ year: initial.year, month: initial.month });
  const root = useRef(null);
  useEffect(() => {
    const v = parse(value);
    setCursor({ year: v.year, month: v.month });
  }, [value]);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
      if (root.current && !root.current.contains(e.target)) setOpen(false);
    };
    const escape = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const selected = parse(value);
  const formatted =
    mode === "month"
      ? months[selected.month] + " de " + selected.year
      : value
        ? pad(selected.day) + " de " + months[selected.month].toLowerCase() + " de " + selected.year
        : "Selecionar data";
  const cells = useMemo(() => {
    const first = new Date(Date.UTC(cursor.year, cursor.month, 1));
    const offset = (first.getUTCDay() + 6) % 7;
    const length = new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate();
    return [...Array(offset).fill(null), ...Array.from({ length }, (_, i) => i + 1)];
  }, [cursor.year, cursor.month]);
  const isDisabled = (key) => (!!min && key < min) || (!!max && key > max);
  const choose = (key) => {
    if (isDisabled(key)) return;
    onChange(key);
    setOpen(false);
  };
  const shift = (amount) =>
    setCursor((cur) => {
      const dt = new Date(Date.UTC(cur.year, cur.month + amount, 1));
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    });
  return (
    <div className="rh-calendar-field" ref={root}>
      <span className="rh-calendar-label">{label}</span>
      <button
        className={"rh-calendar-trigger" + (open ? " active" : "")}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((x) => !x)}
      >
        <CalendarDays size={18} />
        <span>{formatted}</span>
        <ChevronRight className="rh-calendar-trigger-end" size={15} />
      </button>
      {open && (
        <div className="rh-calendar-popover" role="dialog" aria-label={label}>
          <div className="rh-calendar-top">
            <button type="button" aria-label="Mês anterior" onClick={() => shift(-1)}>
              <ChevronLeft size={18} />
            </button>
            <strong>
              {months[cursor.month]} {cursor.year}
            </strong>
            <button type="button" aria-label="Próximo mês" onClick={() => shift(1)}>
              <ChevronRight size={18} />
            </button>
          </div>
          {mode === "month" ? (
            <div className="rh-calendar-months">
              {months.map((m, i) => {
                const key = monthKey(cursor.year, i);
                return (
                  <button
                    type="button"
                    key={m}
                    disabled={isDisabled(key)}
                    className={key === value ? "selected" : ""}
                    onClick={() => choose(key)}
                  >
                    {m.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rh-calendar-days">
              {days.map((d) => (
                <span className="rh-calendar-weekday" key={d}>
                  {d}
                </span>
              ))}
              {cells.map((d, i) => {
                if (!d) return <span key={"gap" + i} />;
                const key = dateKey(cursor.year, cursor.month, d);
                return (
                  <button
                    type="button"
                    key={key}
                    disabled={isDisabled(key)}
                    className={key === value ? "selected" : ""}
                    aria-label={pad(d) + " de " + months[cursor.month] + " de " + cursor.year}
                    onClick={() => choose(key)}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          )}
          <div className="rh-calendar-foot">
            Selecione {mode === "month" ? "o mês de referência" : "o dia desejado"}.
          </div>
        </div>
      )}
    </div>
  );
}
