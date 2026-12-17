"use client";
import { useMemo, useState } from "react";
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

      <div className="rh-library-notice">
        <Info size={18} />
        <p>
          Os resumos abaixo facilitam a consulta. Para ler ou baixar o{" "}
          <strong>arquivo original</strong>, acesse a pasta oficial de manuais no SharePoint. Em
          caso de diferença, prevalece o documento oficial atualizado pelo Departamento Pessoal.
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
                  {item.file.endsWith(".webp") ? "IMAGEM" : "PDF"} · {item.pages}{" "}
                  {item.pages === 1 ? "pág." : "págs."}
                </span>
              </div>
              <span className="rh-library-category">{item.category}</span>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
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
