"use client";
import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Search,
  ArrowUpRight,
  ExternalLink,
  FileText,
  ClipboardList,
  CalendarClock,
  Clock3,
  ShieldCheck,
  CheckCircle2,
  GraduationCap,
  Info,
  DownloadCloud,
  Filter,
  X,
  ChevronDown,
  ListChecks,
  Smartphone,
  AlertTriangle,
  ArrowLeft,
} from "lucide-react";

const FOLDER =
  "https://26fitacademia-my.sharepoint.com/:f:/g/personal/veronica_dp_26fit_com_br/IgBdTE_WA0fWT4wYT_t5vd80AaWIVCYBzyQ2ygxgkJxzyFA";
// Lista de guias elaborada a partir dos documentos oficiais recebidos.
// Os links externos restritos do Departamento Pessoal NÃO integram o módulo.
const LIBRARY = [
  {
    id: "boas-vindas",
    title: "Manual de boas-vindas",
    file: "Manual_de_Boas_Vindas_DP_26FIT.pdf",
    category: "Início e integração",
    audience: "Todos",
    pages: 2,
    icon: "welcome",
    description:
      "O essencial para receber novos colaboradores e orientá-los sobre marcações, aplicativo e suporte do DP.",
    highlights: [
      "O registro deve ser feito no computador da recepção da unidade.",
      "A sequência da jornada é entrada, pausa, retorno e saída.",
      "Colaboradores devem conferir periodicamente o próprio espelho de ponto.",
    ],
    topics: [
      "Registro da jornada",
      "App PontoTel Gestão",
      "Responsabilidade individual",
      "Rotinas da unidade",
      "Canais do Departamento Pessoal",
    ],
  },
  {
    id: "registro",
    title: "Como registrar o ponto",
    file: "PASSO A PASSO REGITRO DE PONTO.pdf",
    category: "PontoTel",
    audience: "Todos",
    pages: 2,
    icon: "clock",
    description:
      "Tutorial visual para realizar corretamente entrada, pausa, retorno e saída, com exemplos do coletor.",
    highlights: [
      "Digite seu PIN no computador autorizado.",
      "Selecione a movimentação correspondente à jornada.",
      "Não clique em “Descadastrar coletor” no equipamento da unidade.",
    ],
    topics: [
      "Acesso ao coletor",
      "Quatro marcações",
      "Foto de identificação",
      "Confirmação de registro",
    ],
  },
  {
    id: "app",
    title: "PontoTel Gestão no celular",
    file: "App PontoTel Gestão.webp",
    category: "PontoTel",
    audience: "Todos",
    pages: 1,
    icon: "app",
    description:
      "Guia ilustrado de consulta dos horários, pendências e banco de horas para CLT e estagiários.",
    highlights: [
      "Abra o App PontoTel Gestão e consulte a folha.",
      "Estagiários: verifique o total de horas trabalhadas.",
      "CLT: acompanhe saldo mensal e saldo geral do banco de horas.",
    ],
    topics: ["Acesso ao app", "Espelho de ponto", "Horas trabalhadas", "Saldo geral", "Pendências"],
  },
  {
    id: "ajustes",
    title: "Ajustes de horas e batidas",
    file: "PASSO A PASSO AJUSTES DE HORAS.pdf",
    category: "PontoTel",
    audience: "Liderança",
    pages: 2,
    icon: "adjust",
    description:
      "Procedimento de correção de marcações de entrada, saída ou intervalo pelo site e pelo aplicativo.",
    highlights: [
      "Localize o colaborador e a data que precisa de correção.",
      "Informe o horário e justifique o ajuste.",
      "Notas não substituem os ajustes de marcação do ponto.",
    ],
    topics: [
      "Folha de ponto",
      "Ponto manual",
      "Justificativa obrigatória",
      "Conferência da correção",
    ],
  },
  {
    id: "notas",
    title: "Cadastro de notas no ponto",
    file: "PASSO A PASSO CADASTRO DE NOTAS.pdf",
    category: "PontoTel",
    audience: "Liderança",
    pages: 1,
    icon: "note",
    description:
      "Onde localizar o colaborador e inserir uma nota no espelho de ponto quando o procedimento exigir.",
    highlights: [
      "Acesse a Folha de pontos e localize a pessoa.",
      "No dia correspondente, selecione o menu e a opção Nota.",
      "Descreva a informação necessária de forma clara e salve.",
    ],
    topics: ["Encontrar colaborador", "Abrir espelho", "Menu de opções", "Cadastrar nota"],
  },
  {
    id: "banco",
    title: "Consulta do banco de horas",
    file: "PASSO A PASSO VISUALIZAR BANCO DE HORAS.pdf",
    category: "PontoTel",
    audience: "CLT e liderança",
    pages: 1,
    icon: "hours",
    description: "Passo a passo ilustrado para localizar o saldo geral do banco no aplicativo.",
    highlights: [
      "Entre na opção de folha e escolha o colaborador.",
      "Role a página do espelho até o final.",
      "Localize o quadro SALDO GERAL.",
    ],
    topics: ["Espelho de ponto", "Saldo mensal", "Saldo geral", "Leitura de horas"],
  },
  {
    id: "norma",
    title: "Norma interna de registro de ponto",
    file: "Norma Ponto.pdf",
    category: "Normas e políticas",
    audience: "Todos",
    pages: 1,
    icon: "shield",
    description:
      "Regras oficiais sobre registro de ponto, batidas manuais excepcionais e responsabilidades.",
    highlights: [
      "Marque entrada, pausa, retorno e saída no coletor da unidade.",
      "O documento determina limite de cinco registros manuais por mês.",
      "Em casos de dúvida ou divergência, solicite orientação do DP.",
    ],
    topics: [
      "Registro eletrônico",
      "Batidas manuais",
      "Limites e regras",
      "Responsabilidade do colaborador",
    ],
  },
  {
    id: "educacao",
    title: "Política de auxílio-educação",
    file: "Política Auxílio Educação.pdf",
    category: "Normas e políticas",
    audience: "Todos",
    pages: 4,
    icon: "education",
    description:
      "Política institucional com condições, documentos exigidos e procedimento de encaminhamento do benefício.",
    highlights: [
      "Consulte no documento os requisitos de elegibilidade antes de solicitar.",
      "A política informa 20% da mensalidade, limitado a R$ 90 por mês.",
      "Confira os prazos e documentos exigidos junto ao Departamento Pessoal.",
    ],
    topics: ["Elegibilidade", "Requerimento", "Comprovantes", "Prazos", "Termo de recebimento"],
  },
  {
    id: "rotina",
    title: "Rotina do Departamento Pessoal",
    file: "📌 ROTINA.pdf",
    category: "Gestão do DP",
    audience: "Supervisão RH",
    pages: 2,
    icon: "routine",
    supervisorOnly: true,
    description:
      "Referência operacional da gestão: conferência semanal, fechamento, pendências e orientações à liderança.",
    highlights: [
      "Conferir os registros dos colaboradores toda sexta-feira.",
      "O período de fechamento indicado é do dia 26 ao dia 25.",
      "As pendências devem estar tratadas antes do fechamento.",
    ],
    topics: [
      "Conferência de sexta-feira",
      "Fechamento do ponto",
      "Folgas",
      "Notas e ajustes",
      "Prazos internos",
    ],
  },
];

const categories = [
  "Todos",
  "PontoTel",
  "Início e integração",
  "Normas e políticas",
  "Gestão do DP",
];
const glyphs = {
  welcome: BookOpen,
  clock: Clock3,
  app: Smartphone,
  adjust: CalendarClock,
  note: ClipboardList,
  hours: Clock3,
  shield: ShieldCheck,
  education: GraduationCap,
  routine: ListChecks,
};
const normalize = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export default function RhSupportLibrary({ isSupervisor = false }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Todos");
  const [selected, setSelected] = useState(null);
  const [viewer, setViewer] = useState(null);
  const [files, setFiles] = useState({});
  const [uploading, setUploading] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [uploadedMessage, setUploadedMessage] = useState("");
  const [viewerVersion, setViewerVersion] = useState(0);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchResults, setBatchResults] = useState([]);
  const [batchOpen, setBatchOpen] = useState(false);
  const nameToId = (name) => {
    const n = normalize(name).replace(/\s*\(\d+\)(?=\.)/g, "");
    if (n.includes("boas_vindas") || n.includes("boas vindas")) return "boas-vindas";
    if (n.includes("ajustes de horas")) return "ajustes";
    if (n.includes("cadastro de notas")) return "notas";
    if (
      n.includes("regitro de ponto") ||
      n.includes("registro de ponto") ||
      n.includes("registro ponto")
    )
      return "registro";
    if (n.includes("visualizar banco de horas")) return "banco";
    if (n.includes("norma ponto")) return "norma";
    if (n.includes("politica auxilio educacao")) return "educacao";
    if (n.includes("app pontotel gestao")) return "app";
    if (n.includes("rotina") && !n.includes("url")) return "rotina";
    return null;
  };
  async function bulkUpload(selectedFiles) {
    if (!selectedFiles?.length || batchBusy) return;
    setUploadError("");
    setUploadedMessage("");
    setBatchResults([]);
    setBatchBusy(true);
    const results = [];
    const seen = new Set();
    for (const file of Array.from(selectedFiles)) {
      const id = nameToId(file.name);
      if (!id || seen.has(id) || file.name.toLowerCase().endsWith(".url")) {
        results.push({ name: file.name, ok: false, reason: "Nome não reconhecido ou duplicado." });
        continue;
      }
      seen.add(id);
      try {
        const body = new FormData();
        body.append("id", id);
        body.append("file", file);
        const response = await fetch("/api/rh/library", {
          method: "POST",
          credentials: "same-origin",
          body,
        });
        const output = await response.json();
        if (!response.ok) throw Error(output.error || "Não foi possível importar.");
        results.push({ name: file.name, ok: true });
      } catch (error) {
        results.push({ name: file.name, ok: false, reason: error.message || "Falha ao enviar" });
      }
      setBatchResults([...results]);
    }
    await refreshFiles();
    setViewerVersion((n) => n + 1);
    setBatchBusy(false);
    setUploadedMessage(
      results.filter((item) => item.ok).length + " documento(s) adicionados à biblioteca.",
    );
  }

  async function refreshFiles() {
    try {
      const response = await fetch("/api/rh/library", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Falha ao consultar os arquivos.");
      setFiles(Object.fromEntries((result.files || []).map((file) => [file.document_id, file])));
    } catch {
      setUploadError("Não foi possível verificar os documentos armazenados.");
    }
  }
  useEffect(() => {
    refreshFiles();
  }, []);
  async function uploadFile(id, file) {
    if (!file) return;
    setUploadError("");
    setUploadedMessage("");
    if (file.size > 4_400_000) {
      setUploadError("O documento deve ter até 4,4 MB.");
      return;
    }
    setUploading(id);
    try {
      const body = new FormData();
      body.append("id", id);
      body.append("file", file);
      const response = await fetch("/api/rh/library", {
        method: "POST",
        credentials: "same-origin",
        body,
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Falha ao enviar o documento.");
      await refreshFiles();
      setViewerVersion((n) => n + 1);
      setUploadedMessage(
        "Arquivo salvo! O documento já pode ser aberto por usuários autorizados do RH.",
      );
    } catch (error) {
      setUploadError(error.message || "Falha ao enviar documento.");
    } finally {
      setUploading("");
    }
  }

  const visible = useMemo(
    () =>
      LIBRARY.filter(
        (d) =>
          (isSupervisor || !d.supervisorOnly) &&
          (category === "Todos" || d.category === category) &&
          normalize([d.title, d.description, d.category, d.file, ...d.topics].join(" ")).includes(
            normalize(query.trim()),
          ),
      ),
    [isSupervisor, category, query],
  );
  const count = LIBRARY.filter((d) => isSupervisor || !d.supervisorOnly).length;
  const active = LIBRARY.find((d) => d.id === selected && (isSupervisor || !d.supervisorOnly));
  return (
    <section className="rh-library">
      <header className="rh-library-hero">
        <div className="rh-library-hero-copy">
          <span className="rh-library-kicker">
            <BookOpen size={14} /> CENTRAL DE CONHECIMENTO • 26FIT
          </span>
          <h2>Documentos e orientações em um só lugar.</h2>
          <p>
            Manuais, procedimentos e políticas para apoiar a rotina dos líderes e colaboradores da
            rede.
          </p>
          <div className="rh-library-stats">
            <span>
              <FileText size={16} /> {count} materiais de referência
            </span>
            <span>
              <ShieldCheck size={16} /> Conteúdo do Departamento Pessoal
            </span>
          </div>
        </div>
        <a
          href={FOLDER}
          target="_blank"
          rel="noopener noreferrer"
          className="rh-library-folder-btn"
        >
          <ExternalLink size={17} /> Abrir pasta oficial <ArrowUpRight size={16} />
        </a>
      </header>

      {isSupervisor && (
        <section className="rh-library-batch">
          <div className="rh-library-batch-header">
            <div>
              <strong>
                <DownloadCloud size={19} /> Importar documentos originais
              </strong>
              <p>
                Selecione PDFs ou imagens PNG, JPG, JPEG e WebP de uma vez. Cada arquivo será
                identificado pelo nome e vinculado ao card correspondente.
              </p>
            </div>
            <button
              type="button"
              className="btn secondary"
              onClick={() => setBatchOpen((v) => !v)}
              aria-expanded={batchOpen}
            >
              {batchOpen ? "Recolher" : "Enviar documentos"} <ChevronDown size={16} />
            </button>
          </div>
          {batchOpen && (
            <div className="rh-library-batch-content">
              <label className="rh-library-batch-upload">
                <DownloadCloud size={23} />
                <strong>
                  {batchBusy
                    ? "Enviando arquivos..."
                    : "Escolher PDFs e imagens (PNG, JPG, JPEG, WebP)"}
                </strong>
                <small>
                  Arquivos individuais até 4,4 MB. O arquivo “ROTINA” fica disponível somente à
                  supervisão do RH.
                </small>
                <input
                  type="file"
                  multiple
                  accept=".pdf,.webp,.png,.jpg,.jpeg,application/pdf,image/webp,image/png,image/jpeg"
                  disabled={batchBusy}
                  onChange={(e) => {
                    const selected = e.target.files;
                    if (selected?.length) void bulkUpload(selected);
                    e.target.value = "";
                  }}
                />
              </label>
              {batchResults.length > 0 && (
                <div className="rh-library-batch-results">
                  {batchResults.map((r, i) => (
                    <p key={i} className={r.ok ? "ok" : "error"}>
                      <span>{r.ok ? "✓" : "!"}</span>
                      {r.name}
                      {!r.ok && <small>{r.reason}</small>}
                    </p>
                  ))}
                </div>
              )}
              {uploadedMessage && (
                <div role="status" className="cc-invite-auth-success">
                  {uploadedMessage}
                </div>
              )}
              {uploadError && (
                <div role="alert" className="cc-invite-auth-error">
                  {uploadError}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <div className="rh-library-notice">
        <Info size={18} />
        <p>
          Selecione <strong>Abrir documento</strong> para ler o PDF aqui mesmo, sem sair do portal.
          Os resumos ajudam na consulta; em caso de dúvida, prevalece a versão oficial
          disponibilizada pelo Departamento Pessoal.
        </p>
      </div>

      <div className="rh-library-controls">
        <label className="rh-library-search">
          <Search size={18} />
          <input
            type="search"
            placeholder="Buscar manual, tema ou procedimento..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Pesquisar documentos"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Limpar busca">
              <X size={15} />
            </button>
          )}
        </label>
        <div className="rh-library-filters" aria-label="Filtrar documentos por categoria">
          {categories
            .filter((x) => x !== "Gestão do DP" || isSupervisor)
            .map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={category === cat}
                className={category === cat ? "active" : ""}
                onClick={() => {
                  setCategory(cat);
                  setSelected(null);
                }}
              >
                {cat}
              </button>
            ))}
        </div>
      </div>

      <div className="rh-library-resultbar">
        <span>
          <Filter size={15} /> {visible.length}{" "}
          {visible.length === 1 ? "material encontrado" : "materiais encontrados"}
        </span>
        <span>Selecione um card para visualizar o guia</span>
      </div>
      <div className="rh-library-grid">
        {visible.map((item) => {
          const Icon = glyphs[item.icon] || FileText;
          const opened = selected === item.id;
          return (
            <article className={"rh-library-card" + (opened ? " active" : "")} key={item.id}>
              <div className="rh-library-card-top">
                <div className={"rh-library-icon " + item.icon}>
                  <Icon size={22} />
                </div>
                <span className="rh-library-file-pill">
                  {files[item.id]
                    ? /\.(png|jpe?g|webp)$/i.test(files[item.id].filename)
                      ? "IMAGEM"
                      : "PDF"
                    : item.file.endsWith(".webp")
                      ? "IMAGEM"
                      : "PDF"}{" "}
                  · {item.pages} {item.pages === 1 ? "pág." : "págs."}
                </span>
              </div>
              <span className="rh-library-category">{item.category}</span>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
              <button
                type="button"
                className="rh-library-open-document"
                onClick={() => {
                  setViewer(item.id);
                  setUploadError("");
                  setUploadedMessage("");
                }}
              >
                <FileText size={16} />
                {files[item.id] ? "Visualizar PDF" : "Consultar orientações"}
                <ArrowUpRight size={15} />
              </button>
              <div className="rh-library-card-bottom">
                <span>
                  <ShieldCheck size={14} />
                  {item.audience}
                </span>
                <button
                  type="button"
                  onClick={() => setSelected(opened ? null : item.id)}
                  aria-expanded={opened}
                  aria-controls={"rh-guide-" + item.id}
                >
                  {opened ? "Fechar guia" : "Ver guia"} <ChevronDown size={16} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {!visible.length && (
        <div className="rh-library-empty">
          <Search size={22} />
          <strong>Nenhum material encontrado</strong>
          <p>Experimente outro termo ou selecione a categoria “Todos”.</p>
          <button
            className="btn secondary"
            onClick={() => {
              setQuery("");
              setCategory("Todos");
            }}
          >
            Limpar filtros
          </button>
        </div>
      )}

      {active && (
        <section
          id={"rh-guide-" + active.id}
          className="rh-library-guide"
          aria-label={"Guia: " + active.title}
        >
          <div className="rh-library-guide-title">
            <div className="rh-library-guide-badge">
              <FileText size={17} /> GUIA RÁPIDO
            </div>
            <button type="button" onClick={() => setSelected(null)} aria-label="Fechar guia">
              <X size={19} />
            </button>
          </div>
          <h3>{active.title}</h3>
          <p>{active.description}</p>
          <div className="rh-library-guide-layout">
            <div>
              <h4>
                <ListChecks size={18} /> O que você precisa saber
              </h4>
              <ol>
                {active.highlights.map((x, i) => (
                  <li key={i}>
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    {x}
                  </li>
                ))}
              </ol>
            </div>
            <aside>
              <h4>Assuntos abordados</h4>
              <div className="rh-library-topics">
                {active.topics.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
              <p>
                <strong>Arquivo de referência:</strong>
                <br />
                {active.file}
              </p>
              <a href={FOLDER} target="_blank" rel="noopener noreferrer" className="btn secondary">
                <ExternalLink size={15} /> Localizar original no SharePoint
              </a>
            </aside>
          </div>
        </section>
      )}

      {viewer &&
        (() => {
          const doc = LIBRARY.find((d) => d.id === viewer && (isSupervisor || !d.supervisorOnly));
          if (!doc) return null;
          const record = files[viewer];
          const isImage = /\.(webp|png|jpe?g)$/i.test(record?.filename || "");
          return (
            <div
              className="rh-library-viewer-backdrop"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setViewer(null);
              }}
            >
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="rh-library-viewer-title"
                className="rh-library-viewer"
              >
                <header className="rh-library-viewer-header">
                  <div>
                    <span className="rh-library-viewer-eyebrow">BIBLIOTECA DE APOIO • 26FIT</span>
                    <h2 id="rh-library-viewer-title">{doc.title}</h2>
                    <p>
                      {doc.category} ·{" "}
                      {record ? "Documento oficial disponível" : "Aguardando arquivo"}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Fechar documento"
                    className="rh-library-viewer-close"
                    onClick={() => setViewer(null)}
                  >
                    <X size={21} />
                  </button>
                </header>
                {record ? (
                  <div className="rh-library-document-frame">
                    {isImage ? (
                      <img
                        src={
                          "/api/rh/library?id=" + encodeURIComponent(viewer) + "&v=" + viewerVersion
                        }
                        alt={doc.title}
                      />
                    ) : (
                      <iframe
                        key={viewer + "-" + viewerVersion}
                        title={"Documento: " + doc.title}
                        src={
                          "/api/rh/library?id=" +
                          encodeURIComponent(viewer) +
                          "&v=" +
                          viewerVersion +
                          "#toolbar=1&navpanes=0"
                        }
                      />
                    )}
                  </div>
                ) : (
                  <div className="rh-library-document-empty">
                    <div className="rh-library-fallback-content">
                      <div className="rh-library-fallback-heading">
                        <span>GUIA DE CONSULTA • {doc.category}</span>
                        <h3>{doc.title}</h3>
                        <p>{doc.description}</p>
                      </div>
                      <h4>Principais orientações</h4>
                      <ol>
                        {doc.highlights.map((point, index) => (
                          <li key={index}>
                            <span>{index + 1}</span>
                            <p>{point}</p>
                          </li>
                        ))}
                      </ol>
                      <h4>Assuntos abordados</h4>
                      <div className="rh-library-topics">
                        {doc.topics.map((topic) => (
                          <span key={topic}>{topic}</span>
                        ))}
                      </div>
                      <div className="rh-library-fallback-note">
                        <Info size={17} />
                        <p>
                          <strong>Este é um resumo para consulta.</strong> O PDF original ainda não
                          foi importado no portal.{" "}
                          {isSupervisor
                            ? "Para que todos visualizem o documento completo, utilize Carregar documento abaixo ou Importar documentos originais no início desta página."
                            : "Solicite à responsável do RH a publicação do arquivo original."}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                {uploadError && (
                  <div className="cc-invite-auth-error" role="alert">
                    {uploadError}
                  </div>
                )}
                {uploadedMessage && (
                  <div className="cc-invite-auth-success" role="status">
                    {uploadedMessage}
                  </div>
                )}
                <footer className="rh-library-viewer-actions">
                  {isSupervisor && (
                    <label className="rh-library-upload-btn">
                      <DownloadCloud size={17} />
                      {uploading === viewer
                        ? "Enviando..."
                        : record
                          ? "Substituir arquivo"
                          : "Carregar documento"}
                      <input
                        type="file"
                        accept={
                          viewer === "app"
                            ? ".pdf,.webp,.png,.jpg,.jpeg,application/pdf,image/webp,image/png,image/jpeg"
                            : ".pdf,application/pdf"
                        }
                        disabled={!!uploading}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void uploadFile(viewer, file);
                        }}
                      />
                    </label>
                  )}
                  <button type="button" className="btn secondary" onClick={() => setViewer(null)}>
                    Fechar
                  </button>
                </footer>
              </section>
            </div>
          );
        })()}

      <footer className="rh-library-footer">
        <div>
          <ShieldCheck size={19} />
          <span>
            <strong>Procedimentos administrativos protegidos</strong>
            <small>
              Atestados, solicitação de férias e desligamentos devem seguir os canais autorizados do
              RH. Os links administrativos não são disponibilizados nesta biblioteca da liderança.
            </small>
          </span>
        </div>
      </footer>
    </section>
  );
}
