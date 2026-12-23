// Ferramentas Auxiliares (/ferramentas e /ferramentas/<sub>), rodada 2a.
// Os cards eram HTML fixo (templates/telas/ferramentas.html); as sub-telas já
// eram React. Exceção à regra "tela sai, desmonta": uma sub-tela já aberta
// fica montada (escondida) enquanto se está em Ferramentas, como antes, para
// Voltar/Avançar não perder um conversor ou uma consulta em andamento.
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation, useParams } from "react-router";
import { abrirValidadorPlanilha } from "../telas/ferramentas/Validador";
import { navegar } from "./navegar";
import { abaLiberada, subFerramentaValida, telaLiberada, type SubFerramenta } from "./regras";
import { useVersoesFerramentas } from "./versoesFerramentas";
import { CONVERSORES, type TipoConversor } from "../telas/ferramentas/conversores/configs";

const Comandos = lazy(() => import("../telas/ferramentas/Comandos").then((m) => ({ default: m.Comandos })));
const SyncPlanilha = lazy(() => import("../telas/ferramentas/SyncPlanilha").then((m) => ({ default: m.SyncPlanilha })));
const QuebraString = lazy(() => import("../telas/ferramentas/quebra-string/QuebraString").then((m) => ({ default: m.QuebraString })));
const CentralImportacao = lazy(() => import("../telas/ferramentas/importacao/CentralImportacao").then((m) => ({ default: m.CentralImportacao })));
const ImportacaoConsulta = lazy(() => import("../telas/ferramentas/importacao/ImportacaoConsulta").then((m) => ({ default: m.ImportacaoConsulta })));
const Atalhos = lazy(() => import("../telas/ferramentas/importacao/Atalhos").then((m) => ({ default: m.Atalhos })));
const ConversorKml = lazy(() => import("../telas/ferramentas/kml/ConversorKml").then((m) => ({ default: m.ConversorKml })));
const ConversorPlanilha = lazy(() => import("../telas/ferramentas/conversores/Conversor").then((m) => ({ default: m.ConversorPlanilha })));

const EM_CONSTRUCAO = <p className="placeholder">Em construção — essa tela ainda não está disponível.</p>;

// Mesmos ids e classes dos templates antigos (CSS e testes de ponta a ponta).
type Sub = { id?: string; cabecalho?: boolean; raiz?: string };
const SUBS: Record<SubFerramenta, Sub> = {
  "importacao-consulta": { id: "ferramentas-sub-importacao", raiz: "importacao-consulta-raiz" },
  comandos: { cabecalho: true, raiz: "comandos-raiz" },
  "sync-planilha": { cabecalho: true, raiz: "sync-planilha-raiz" },
  "quebra-string": { raiz: "quebra-string-raiz" },
  "conversor-kml": { cabecalho: true, raiz: "conversor-kml-raiz" },
  "central-importacao": { raiz: "central-importacao-raiz" },
  "conversor-clientes": { cabecalho: true, raiz: "conversor-clientes-raiz" },
  "conversor-veiculos": { cabecalho: true, raiz: "conversor-veiculos-raiz" },
  "conversor-rastreadores": { cabecalho: true, raiz: "conversor-rastreadores-raiz" },
  "conversor-simcards": { cabecalho: true, raiz: "conversor-simcards-raiz" },
  "conversor-areas": { cabecalho: true, raiz: "conversor-areas-raiz" },
  "conversor-uo": { cabecalho: true, raiz: "conversor-uo-raiz" },
  "conversor-colaboradores": { cabecalho: true, raiz: "conversor-colaboradores-raiz" },
  "conversor-viagens": { cabecalho: true },
  "conversor-abastecimento": { cabecalho: true },
  atalhos: { raiz: "atalhos-raiz" },
};

const cabecalhoVazio = <div className="conteudo-header"><div /></div>;

function conteudoSub(sub: SubFerramenta, versoes: Record<string, number>, entrada: number): ReactNode {
  if (sub === "comandos") return <Comandos />;
  if (sub === "sync-planilha") return <SyncPlanilha />;
  if (sub === "quebra-string") return <QuebraString />;
  if (sub === "central-importacao") return <CentralImportacao />;
  if (sub === "importacao-consulta") return <ImportacaoConsulta entrada={entrada} />;
  if (sub === "atalhos") return <Atalhos key={versoes.atalhos || 0} />;
  if (sub === "conversor-kml") return <ConversorKml key={versoes.kml || 0} />;
  if (sub === "conversor-viagens" || sub === "conversor-abastecimento") return EM_CONSTRUCAO;
  const tipo = sub.replace("conversor-", "") as TipoConversor;
  const config = CONVERSORES[tipo];
  return config ? <ConversorPlanilha key={`${tipo}-${versoes[tipo] || 0}`} config={config} /> : null;
}

function perfilUsuario() {
  return document.body.dataset.usuarioPerfil || "";
}

const SETA = (
  <svg className="area-card-seta" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></svg>
);

const icone = (filhos: ReactNode) => (
  <span className="area-card-icone"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{filhos}</svg></span>
);

type Card = { id: string; classe: string; titulo: string; desc: string; icone: ReactNode; visivel: () => boolean; abrir: () => void };

// Cada card = uma aba do perfil de acesso (permissoes.py, 2026-12-09).
const CARDS: Card[] = [
  {
    id: "card-ferramentas-central-importacao", classe: "card-ferr-conversor", titulo: "Central de Importação SSX",
    desc: "Prepare planilhas de clientes, veículos, rastreadores e SIM cards para importar na SSX.",
    icone: icone(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /></>),
    visivel: () => abaLiberada("ferramentas-central-importacao"),
    abrir: () => navegar("/ferramentas/central-importacao"),
  },
  {
    id: "card-ferramentas-comandos", classe: "card-ferr-comandos", titulo: "Envio de Comandos",
    desc: "Envie comandos por SMS pra rastreadores e gerencie os modelos de comando cadastrados.",
    icone: icone(<><line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" /></>),
    visivel: () => perfilUsuario() !== "visualizacao" && abaLiberada("ferramentas-comandos"),
    abrir: () => navegar("/ferramentas/comandos"),
  },
  {
    id: "card-ferramentas-quebra-string", classe: "card-ferr-quebrastring", titulo: "Quebra-String",
    desc: "Analisa byte a byte a string bruta enviada por um rastreador.",
    icone: icone(<><polyline points="4 17 10 11 4 5" /><line x1="12" y1="19" x2="20" y2="19" /></>),
    visivel: () => abaLiberada("ferramentas-quebra-string"),
    abrir: () => navegar("/ferramentas/quebra-string"),
  },
  {
    id: "card-ferramentas-validador", classe: "card-ferr-validador", titulo: "Validador de Planilha de Importação",
    desc: "Confere a planilha contra as regras oficiais de cada tipo de importação da SSX antes de importar de verdade.",
    icone: icone(<><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>),
    visivel: () => abaLiberada("ferramentas-validador"),
    abrir: () => abrirValidadorPlanilha(),
  },
  {
    id: "card-ferramentas-sync-planilha", classe: "card-ferr-sync-planilha", titulo: "Sincronizar Planilha",
    desc: "Traz as atualizações da planilha de CS pros cadastros de cliente do app.",
    icone: icone(<><polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" /><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10" /><path d="M20.49 15a9 9 0 0 1-14.85 3.36L1 14" /></>),
    visivel: () => perfilUsuario() === "adm",
    abrir: () => navegar("/ferramentas/sync-planilha"),
  },
];

export function TelaFerramentas() {
  const { sub } = useParams();
  const location = useLocation();
  const versoes = useVersoesFerramentas();
  const valida = subFerramentaValida(sub) ? sub : null;
  const [abertas, setAbertas] = useState<SubFerramenta[]>(valida ? [valida] : []);
  // A Área de Importação e Consulta começa a saída do zero a cada entrada.
  const [entrada, setEntrada] = useState(0);

  useEffect(() => {
    if (!valida) return;
    setAbertas((lista) => (lista.includes(valida) ? lista : [...lista, valida]));
    if (valida === "importacao-consulta") setEntrada((n) => n + 1);
  }, [valida, location.key]);

  if ((sub && !valida) || !telaLiberada("ferramentas", valida || undefined)) return <Navigate to="/" replace />;

  const visiveis = abertas.includes(valida as SubFerramenta) || !valida ? abertas : [...abertas, valida];
  return (
    <section id="tela-ferramentas" className="panel">
      <div className={`conteudo-header${valida ? " hidden" : ""}`} id="ferramentas-cards-header"><div /></div>
      <div className={`area-cards${valida ? " hidden" : ""}`} id="ferramentas-cards">
        {CARDS.filter((c) => c.visivel()).map((c) => (
          <button key={c.id} type="button" className={`area-card ${c.classe}`} id={c.id} onClick={c.abrir}>
            <div className="area-card-topo">
              {c.icone}
              <h3 className="area-card-titulo">{c.titulo}</h3>
            </div>
            <p className="area-card-desc">{c.desc}</p>
            {SETA}
          </button>
        ))}
      </div>
      {visiveis.map((s) => {
        const info = SUBS[s];
        const conteudo = conteudoSub(s, versoes, entrada);
        return (
          <div key={s} id={info.id || `ferramentas-sub-${s}`} className={`ferramentas-subtela${s === valida ? "" : " hidden"}`}>
            {info.cabecalho && cabecalhoVazio}
            <Suspense fallback={null}>
              {info.raiz ? <div id={info.raiz}>{conteudo}</div> : conteudo}
            </Suspense>
          </div>
        );
      })}
    </section>
  );
}
