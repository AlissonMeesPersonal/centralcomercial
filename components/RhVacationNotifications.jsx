"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { Bell, CheckCheck, X, CalendarCheck } from "lucide-react";

const label = {
  submitted: "Novo pedido de férias para análise",
  approved: "Sua solicitação de férias foi aprovada",
  rejected: "Sua solicitação de férias foi recusada",
};
const fmt = (x) =>
  x ? new Date(x).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";
const asDate = (x) => {
  const y = String(x || "")
    .slice(0, 10)
    .split("-");
  return y.length === 3 ? y[2] + "/" + y[1] + "/" + y[0] : "—";
};
export default function RhVacationNotifications({ onOpenVacation }) {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [error, setError] = useState("");
  const initialized = useRef(false);
  const ids = useRef(new Set());
  const timer = useRef(null);
  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/rh/ferias/notificacoes", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) return;
      const payload = await res.json();
      const next = payload.items || [];
      const unread = next.filter((x) => !x.read_at);
      if (!initialized.current) {
        ids.current = new Set(next.map((x) => x.id));
        if (unread.length) setToast(unread[0]);
        initialized.current = true;
      } else {
        const arrivals = unread.filter((x) => !ids.current.has(x.id));
        if (arrivals.length) {
          setToast(arrivals[0]);
          // Opcional e apenas enquanto o navegador está aberto.
          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            new Notification("26Fit • Gestão de RH", {
              body: label[arrivals[0].event] || "Você tem um novo aviso.",
            });
          }
        }
        ids.current = new Set(next.map((x) => x.id));
      }
      setItems(next);
    } catch {
      /* A falha de rede não interrompe o RH. */
    }
  }, []);
  useEffect(() => {
    refresh();
    timer.current = setInterval(() => {
      if (!document.hidden) refresh();
    }, 30000);
    const onVisibility = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer.current);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refresh]);
  async function mark(item) {
    try {
      const res = await fetch("/api/rh/ferias/notificacoes", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      if (res.ok) await refresh();
    } catch {}
  }
  const unread = items.filter((x) => !x.read_at).length;
  const startVacations = async (item) => {
    if (item) await mark(item);
    setOpen(false);
    setToast(null);
    onOpenVacation?.();
  };
  return (
    <div className="rh-vacation-bell-area">
      <button
        type="button"
        className="rh-vacation-bell"
        onClick={() => setOpen((x) => !x)}
        aria-expanded={open}
        aria-label={"Avisos de férias: " + unread + " não lidos"}
      >
        <Bell size={18} />
        <span>Avisos</span>
        {unread > 0 && <strong>{unread > 99 ? "99+" : unread}</strong>}
      </button>
      {open && (
        <div className="rh-vacation-popover">
          <header>
            <strong>Notificações de férias</strong>
            <button type="button" onClick={() => setOpen(false)} aria-label="Fechar avisos">
              <X size={17} />
            </button>
          </header>
          <div>
            {!items.length && (
              <p className="rh-vacation-notification-empty">Nenhuma notificação registrada.</p>
            )}
            {items.slice(0, 25).map((item) => (
              <button
                type="button"
                key={item.id}
                className={"rh-vacation-notification " + (!item.read_at ? "unread" : "")}
                onClick={() => startVacations(item)}
              >
                <CalendarCheck size={17} />
                <span>
                  <strong>{label[item.event] || "Atualização de férias"}</strong>
                  <small>
                    {item.employee_name} • {asDate(item.requested_start)} a{" "}
                    {asDate(item.requested_end)}
                  </small>
                  <small>{fmt(item.created_at)}</small>
                  {item.event === "rejected" && item.review_note && <em>{item.review_note}</em>}
                </span>
              </button>
            ))}
          </div>
          {unread > 0 && (
            <button
              className="rh-vacation-clear"
              type="button"
              onClick={async () => {
                await fetch("/api/rh/ferias/notificacoes", {
                  method: "PATCH",
                  credentials: "same-origin",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "read_all" }),
                });
                await refresh();
              }}
            >
              <CheckCheck size={15} /> Marcar todos como lidos
            </button>
          )}
        </div>
      )}
      {toast && (
        <div className="rh-vacation-toast" role="status">
          <CalendarCheck size={20} />
          <div>
            <strong>{label[toast.event] || "Novo aviso de férias"}</strong>
            <small>
              {toast.employee_name} • {asDate(toast.requested_start)} a{" "}
              {asDate(toast.requested_end)}
            </small>
            <button type="button" onClick={() => startVacations(toast)}>
              Ver solicitação
            </button>
          </div>
          <button
            className="rh-vacation-toast-x"
            type="button"
            aria-label="Fechar aviso"
            onClick={() => setToast(null)}
          >
            <X size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
