// Rotas do app (React Router 7, rodada 2a). As URLs são as mesmas de antes
// (links salvos, notificações, e-mails). Cada tela é desenhada dentro de uma
// <section> com os mesmos ids e classes dos antigos templates/telas/*.html
// (o CSS depende deles) e é desmontada ao sair. A casca (lateral, topbar,
// título, Voltar) continua no navegacao.js até a rodada 2b: a cada mudança de
// URL o Layout avisa por window.aoMudarRotaApp.
import { lazy, Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { createBrowserRouter, Navigate, Outlet, useLocation, useParams, type RouteObject } from "react-router";
import type { FiltrosClientes } from "../telas/clientes-crm/dados";
import type { PostParaFocar } from "../telas/feed/TelaFeed";
import { resolverConfig, telaLiberada } from "./regras";

declare global {
  interface Window {
    aoMudarRotaApp?: (caminho: string, estado: unknown) => void;
    // Pontes de filtros/foco iniciais: quem abre a tela preenche, a rota lê e limpa.
    clientesCrmFiltrosIniciais?: Partial<FiltrosClientes> | null;
    contatosFiltrosIniciais?: { responsavel?: string; grupo?: string; status?: string } | null;
    feedPostParaFocar?: PostParaFocar | null;
  }
}

const TelaMeuPainel = lazy(() => import("../telas/meu-painel/TelaMeuPainel").then((m) => ({ default: m.TelaMeuPainel })));
const TelaDashboard = lazy(() => import("../telas/dashboard/TelaDashboard").then((m) => ({ default: m.TelaDashboard })));
const TelaFeed = lazy(() => import("../telas/feed/TelaFeed").then((m) => ({ default: m.TelaFeed })));
const TelaEquipe = lazy(() => import("../telas/equipe/TelaEquipe").then((m) => ({ default: m.TelaEquipe })));
const QuadroTarefas = lazy(() => import("../tarefas/QuadroTarefas").then((m) => ({ default: m.QuadroTarefas })));
const DashboardImplantacao = lazy(() => import("../telas/implantacao/DashboardImplantacao").then((m) => ({ default: m.DashboardImplantacao })));
const DashboardOnboarding = lazy(() => import("../telas/implantacao/DashboardOnboarding").then((m) => ({ default: m.DashboardOnboarding })));
const ControleMarcos = lazy(() => import("../telas/implantacao/ControleMarcos").then((m) => ({ default: m.ControleMarcos })));
const ControleMigracao = lazy(() => import("../telas/migracao/ControleMigracao").then((m) => ({ default: m.ControleMigracao })));
const DashboardMigracao = lazy(() => import("../telas/migracao/DashboardMigracao").then((m) => ({ default: m.DashboardMigracao })));
const TelaDashboardCrm = lazy(() => import("../telas/dashboard-crm/TelaDashboardCrm").then((m) => ({ default: m.TelaDashboardCrm })));
const TelaClientesCrm = lazy(() => import("../telas/clientes-crm/TelaClientesCrm").then((m) => ({ default: m.TelaClientesCrm })));
const TelaChurn = lazy(() => import("../telas/churn/TelaChurn").then((m) => ({ default: m.TelaChurn })));
const TelaContatos = lazy(() => import("../telas/contatos/TelaContatos").then((m) => ({ default: m.TelaContatos })));
// Como o montar antigo: o painel do NPS relê os números a cada entrada.
const TelaNps = lazy(() => Promise.all([import("../telas/nps/TelaNps"), import("../telas/nps/DashboardNps")])
  .then(([tela, painel]) => ({
    default: function RotaNps() {
      useState(() => painel.limparCacheDashboardNps());
      return <tela.TelaNps />;
    },
  })));
const TelaFlags = lazy(() => import("../telas/flags/TelaFlags").then((m) => ({ default: m.TelaFlags })));
const TelaProjetosCrm = lazy(() => import("../telas/projetos-crm/TelaProjetosCrm").then((m) => ({ default: m.TelaProjetosCrm })));
const TelaClientesFase = lazy(() => import("../telas/clientes-fase/TelaClientesFase").then((m) => ({ default: m.TelaClientesFase })));
const TelaAppPersonalizado = lazy(() => import("../telas/app-personalizado/TelaAppPersonalizado").then((m) => ({ default: m.TelaAppPersonalizado })));
const RotaFicha = lazy(() => import("../telas/ficha/tela/RotaFicha").then((m) => ({ default: m.RotaFicha })));
const TelaMinhaConta = lazy(() => import("../telas/minha-conta/TelaMinhaConta").then((m) => ({ default: m.TelaMinhaConta })));
const TelaNotificacoes = lazy(() => import("../telas/notificacoes/TelaNotificacoes").then((m) => ({ default: m.TelaNotificacoes })));
const TelaFerramentas = lazy(() => import("./TelaFerramentas").then((m) => ({ default: m.TelaFerramentas })));
const TelaConfiguracoes = lazy(() => import("../telas/configuracoes/TelaConfiguracoes").then((m) => ({ default: m.TelaConfiguracoes })));

// --- Peças comuns ----------------------------------------------------------------

// Aba não liberada pelo perfil de acesso (link, URL digitada, Voltar) cai na
// tela inicial, sem deixar a URL barrada no histórico.
function Liberada({ tela, children }: { tela: string; children: ReactNode }) {
  return telaLiberada(tela) ? children : <Navigate to="/" replace />;
}

// Cada navegação abre a tela do zero (o montar antigo usava key={Date.now()}).
function PorNavegacao({ children }: { children: ReactNode }) {
  const { key } = useLocation();
  return <Suspense key={key} fallback={null}>{children}</Suspense>;
}

// Ponte antiga -> tela: o valor é lido uma vez, ao montar, e limpo depois.
function useValorDaPonte<T>(ler: () => T | null | undefined, limpar: () => void): T | null {
  const [valor] = useState(() => ler() ?? null);
  useEffect(() => { limpar(); }, [limpar]);
  return valor;
}

type PropsPainel = { id: string; classe?: string; raiz?: string; classeRaiz?: string; children: ReactNode };

function Painel({ id, classe, raiz, classeRaiz, children }: PropsPainel) {
  return (
    <section id={id} className={`panel${classe ? ` ${classe}` : ""}`}>
      {raiz ? <div id={raiz} className={classeRaiz}>{children}</div> : children}
    </section>
  );
}

function tela(caminho: string | string[], nome: string, conteudo: ReactNode, chavear = true): RouteObject[] {
  const elemento = <Liberada tela={nome}>{chavear ? <PorNavegacao>{conteudo}</PorNavegacao> : conteudo}</Liberada>;
  return (Array.isArray(caminho) ? caminho : [caminho]).map((path) => ({ path, element: elemento }));
}

// --- Telas que recebem algo da URL ou das pontes ------------------------------------

const limparFiltrosCrm = () => { window.clientesCrmFiltrosIniciais = null; };
function RotaClientesCrm() {
  const filtros = useValorDaPonte(() => window.clientesCrmFiltrosIniciais, limparFiltrosCrm);
  return <TelaClientesCrm filtrosIniciais={filtros} />;
}

const limparFiltrosContatos = () => { window.contatosFiltrosIniciais = null; };
function RotaContatos() {
  const filtros = useValorDaPonte(() => window.contatosFiltrosIniciais, limparFiltrosContatos);
  return <TelaContatos filtrosIniciais={filtros} />;
}

const limparFocoFeed = () => { window.feedPostParaFocar = null; };
function RotaFeed() {
  const foco = useValorDaPonte(() => window.feedPostParaFocar, limparFocoFeed);
  return <TelaFeed postParaFocar={foco} />;
}

function RotaEquipe() {
  const { usuarioId } = useParams();
  return <TelaEquipe usuarioId={usuarioId} />;
}

function RotaConfiguracoes() {
  const { painel, area, aba } = useParams();
  const rota = resolverConfig(painel, area, aba);
  if ("redirecionar" in rota) return <Navigate to={rota.redirecionar} replace />;
  return (
    <Painel id="tela-configuracoes">
      <div className="conteudo-header"><div /></div>
      <div id="config-react-raiz">
        <PorNavegacao><TelaConfiguracoes painel={rota.painel} sub2={rota.sub2} sub3={rota.sub3} /></PorNavegacao>
      </div>
    </Painel>
  );
}

function DashboardOngoing() {
  return (
    <Painel id="tela-dashboard-ongoing">
      <div className="ongoing-em-construcao">
        <div className="ficha-historico-vazio">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          <p className="ficha-historico-vazio-titulo">Dashboard de Ongoing em construção</p>
          <p className="ficha-historico-vazio-texto">Os indicadores do time de Ongoing vão aparecer aqui.</p>
        </div>
      </div>
    </Painel>
  );
}

// --- Layout -----------------------------------------------------------------------------

function Layout() {
  const location = useLocation();
  // Antes de pintar: lateral, título e Voltar já certos no mesmo quadro.
  useLayoutEffect(() => {
    window.aoMudarRotaApp?.(location.pathname, location.state);
  }, [location]);
  return <Suspense fallback={null}><Outlet /></Suspense>;
}

function RotaMinhaConta() {
  return <TelaMinhaConta loginInicial={document.body.dataset.usuarioLogin || ""} />;
}

export const ROTAS: RouteObject[] = [{
  element: <Layout />,
  children: [
    ...tela("/", "meu-painel", <Painel id="tela-meu-painel" raiz="meu-painel-raiz"><TelaMeuPainel /></Painel>),
    ...tela("/dashboard", "dashboard", <Painel id="tela-dashboard" raiz="dashboard-raiz"><TelaDashboard /></Painel>),
    ...tela("/feed", "feed", <Painel id="tela-feed" raiz="feed-raiz"><RotaFeed /></Painel>),
    ...tela("/equipe/tarefas", "quadro-tarefas", <Painel id="tela-quadro-tarefas"><QuadroTarefas /></Painel>),
    ...tela("/equipe/:usuarioId?", "equipe", <Painel id="tela-equipe" raiz="equipe-raiz"><RotaEquipe /></Painel>),
    ...tela("/implantacao/dashboard", "dashboard-implantacao",
      <Painel id="tela-dashboard-implantacao" raiz="dashboard-implantacao-raiz"><DashboardImplantacao /></Painel>),
    ...tela("/onboarding/dashboard", "dashboard-onboarding",
      <Painel id="tela-dashboard-onboarding" raiz="dashboard-onboarding-raiz" classeRaiz="dashboard-insights"><DashboardOnboarding /></Painel>),
    // "/onboarding": a antiga lista "Clientes em Onboarding" saiu; cai no Controle de Marcos.
    ...tela(["/implantacao", "/onboarding"], "implantacao",
      <Painel id="tela-implantacao" classe="saida-panel" raiz="controle-marcos-raiz" classeRaiz="saida-corpo"><ControleMarcos /></Painel>),
    ...tela("/migracao", "migracao",
      <Painel id="tela-migracao" classe="saida-panel" raiz="controle-migracao-raiz" classeRaiz="saida-corpo"><ControleMigracao /></Painel>),
    ...tela("/migracao/dashboard", "dashboard-migracao",
      <Painel id="tela-dashboard-migracao" raiz="dashboard-migracao-raiz"><DashboardMigracao /></Painel>),
    ...tela("/crm/dashboard", "dashboard-crm", <Painel id="tela-dashboard-crm" raiz="dashboard-crm-raiz"><TelaDashboardCrm /></Painel>),
    ...tela("/crm/clientes", "clientes-crm", <Painel id="tela-clientes-crm" raiz="clientes-crm-raiz"><RotaClientesCrm /></Painel>),
    ...tela("/crm/churn", "churn-crm", <Painel id="tela-churn-crm" classe="churn-panel" raiz="churn-raiz"><TelaChurn /></Painel>),
    ...tela("/crm/contatos", "contatos-crm", <Painel id="tela-contatos-crm" raiz="contatos-raiz"><RotaContatos /></Painel>),
    ...tela("/crm/nps", "nps-crm", <Painel id="tela-nps-crm" raiz="nps-raiz"><TelaNps /></Painel>),
    ...tela("/crm/flags", "flags-crm", <Painel id="tela-flags-crm"><TelaFlags /></Painel>),
    ...tela("/crm/projetos", "projetos-crm",
      <Painel id="tela-projetos-crm" classe="churn-panel" raiz="projetos-crm-raiz"><TelaProjetosCrm /></Painel>),
    ...tela("/ongoing", "clientes-ongoing",
      <Painel id="tela-clientes-ongoing" raiz="clientes-ongoing-raiz"><TelaClientesFase fase="ongoing" /></Painel>),
    ...tela("/ongoing/dashboard", "dashboard-ongoing", <DashboardOngoing />),
    ...tela("/app-personalizado", "app-personalizado",
      <Painel id="tela-app-personalizado" raiz="app-personalizado-raiz"><TelaAppPersonalizado /></Painel>),
    // Ferramentas e Ficha cuidam sozinhas de cada navegação (sem remontar).
    { path: "/ferramentas/:sub?", element: <TelaFerramentas /> }, // Suspense: o do Layout
    { path: "/cliente/:idcentral/:segmento?", element: <Suspense fallback={null}><RotaFicha /></Suspense> },
    ...tela("/minha-conta", "minha-conta",
      <Painel id="tela-minha-conta" raiz="minha-conta-raiz"><RotaMinhaConta /></Painel>),
    ...tela("/notificacoes", "notificacoes", <Painel id="tela-notificacoes" raiz="notificacoes-raiz"><TelaNotificacoes /></Painel>),
    { path: "/configuracoes/:painel?/:area?/:aba?", element: <RotaConfiguracoes /> },
    { path: "*", element: <Navigate to="/" replace /> },
  ],
}];

export function criarRoteador() {
  return createBrowserRouter(ROTAS);
}
