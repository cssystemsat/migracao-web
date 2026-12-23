import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, ErroApi } from "../../api";
import { Modal } from "../../componentes/Modal";
import { BarraDistribuicao } from "../../componentes/Painel";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { PainelContatos } from "../painel-contatos/PainelContatos";
import { PainelUrsQueda } from "../painel-urs/PainelUrsQueda";
import { CardIndicadorKpi } from "./CardIndicador";
import {
  contarFlagsCarteira, dataSimples, FLAGS_RESUMO, ROTULO_LISTA_FLAG, rotuloStatusFlag, STATUS_VEICULO_COR,
  STATUS_VEICULO_ORDEM, type CardIndicador, type ClienteDashboard, type LinhaLista,
} from "./indicadores";

// Dashboard inicial (antes static/js/dashboard.js + templates/telas/
// dashboard.html montado à mão). Indicadores, Modo TV, modo noturno, flags da
// carteira, veículos por status e a coluna lateral (contatos e URs em queda).

declare global {
  interface Window {
    aplicarTema?: (escuro: boolean) => void;
    // Cache da busca global da topbar (navegacao.js): reaproveita a lista de clientes.
    guardarBuscaGlobalClientes?: (lista: unknown[]) => void;
    atualizarStickyLateral?: () => void;
  }
}

// O Modo TV atualiza os números a cada 5 min (mesmo tempo do cache da API).
const MODO_TV_ATUALIZAR_MS = 5 * 60 * 1000;

const mensagem = (e: unknown) => (e instanceof ErroApi || e instanceof Error ? e.message : String(e));

function useTemaEscuro() {
  const ler = () => document.documentElement.getAttribute("data-theme") === "dark";
  const [escuro, setEscuro] = useState(ler);
  useEffect(() => {
    const obs = new MutationObserver(() => setEscuro(ler()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return escuro;
}

function BotaoNoturno({ className }: { className: string }) {
  const escuro = useTemaEscuro();
  return (
    <button type="button" className={className} title="Alternar entre modo noturno e claro" aria-pressed={escuro}
      onClick={() => window.aplicarTema?.(!escuro)}>
      <span className="material-symbols-outlined" aria-hidden="true">{escuro ? "light_mode" : "dark_mode"}</span>
      <span className="kpi-btn-noturno-texto">{escuro ? "Modo claro" : "Modo noturno"}</span>
    </button>
  );
}

type LinhaComIndice = LinhaLista & { __i: number };
const COLUNAS_LISTA: Coluna<LinhaComIndice>[] = [
  { id: "cliente", rotulo: "Cliente", valor: (l) => l.cliente || "", celula: (l) => l.cliente || "-" },
  { id: "idcentral", rotulo: "IdCentral", valor: (l) => l.idcentral || "", celula: (l) => l.idcentral || "-" },
  { id: "aberta_em", rotulo: "Aberta em", valor: (l) => l.aberta_em || "", celula: (l) => dataSimples(l.aberta_em) || "-" },
  { id: "dias", rotulo: "Aberta há", valor: (l) => l.dias ?? null, celula: (l) => (l.dias === null || l.dias === undefined ? "-" : `${l.dias} dia${l.dias === 1 ? "" : "s"}`) },
  { id: "responsavel", rotulo: "Responsável", valor: (l) => l.responsavel || "", celula: (l) => l.responsavel || "-" },
  { id: "status", rotulo: "Status", valor: (l) => rotuloStatusFlag(l.status), celula: (l) => rotuloStatusFlag(l.status) || "-" },
  { id: "problema", rotulo: "Problema", valor: (l) => l.problema || "", celula: (l) => l.problema || "-" },
];

// Lista rápida de um card: os dados já vêm na resposta (card.listas). Clicar
// na linha sai do Modo TV e abre a Ficha.
function ModalListaKpi({ card, chave, aoFechar, aoAbrirFicha }: {
  card: CardIndicador; chave: string; aoFechar: () => void; aoAbrirFicha: (idcentral: string) => void;
}) {
  const linhas = ((card.listas && card.listas[chave]) || []).map((l, i) => ({ ...l, __i: i }));
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);
  const titulo = `${ROTULO_LISTA_FLAG[chave] || card.titulo} abertas · ${linhas.length} cliente${linhas.length === 1 ? "" : "s"}`;
  return (
    <Modal titulo={titulo} aoFechar={aoFechar} className="modal-implantados modal-kpi-lista" classeOverlay="overlay-kpi-lista" focarCampo={false}>
      <Tabela<LinhaComIndice> linhas={linhas} colunas={COLUNAS_LISTA} chave={(l) => String(l.__i)} ordem={ordem} aoOrdenar={setOrdem}
        aoClicarLinha={(l) => { if (l.idcentral) { aoFechar(); aoAbrirFicha(l.idcentral); } }}
        tituloLinha="Abrir a ficha do cliente" vazio="Nenhum registro encontrado." />
    </Modal>
  );
}

function CardFlags({ clientes, responsavel }: { clientes: ClienteDashboard[]; responsavel: string }) {
  const contagem = contarFlagsCarteira(clientes, responsavel);
  const total = Object.values(contagem).reduce((a, b) => a + b, 0);
  return (
    <div className="insight-card">
      <h3>Flags de atenção · sua carteira</h3>
      {total === 0 ? <p className="placeholder">Nenhum cliente seu com flag no momento.</p> : (
        <div className="flags-resumo">
          {FLAGS_RESUMO.filter(({ flag }) => contagem[flag]).map(({ flag, classe }) => (
            <span key={flag} className={`flag-resumo-item ${classe}`}>{`${flag}: ${contagem[flag]}`}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function CardVeiculos({ total, porStatus }: { total: number; porStatus: Record<string, number> }) {
  return (
    <div className="insight-card">
      <h3>Veículos por status (Migração)</h3>
      {total === 0 ? <p className="placeholder">Nenhum veículo cadastrado em migração ainda.</p>
        : <BarraDistribuicao ordem={STATUS_VEICULO_ORDEM} cores={STATUS_VEICULO_COR} contagens={porStatus} total={total} />}
    </div>
  );
}

type Indicadores = { cards: CardIndicador[] } | { erro: string } | null;
type Resumo = { totalVeiculos: number; porStatus: Record<string, number>; clientes: ClienteDashboard[] } | null;

export function TelaDashboard() {
  const responsavel = document.body.dataset.usuarioResponsavel || "";
  const [indicadores, setIndicadores] = useState<Indicadores>(null);
  const [resumo, setResumo] = useState<Resumo>(null);
  const [lista, setLista] = useState<{ card: CardIndicador; chave: string } | null>(null);
  const [tv, setTv] = useState(false);
  const lateralRef = useRef<HTMLElement>(null);

  const carregarIndicadores = useCallback(async () => {
    try {
      const data = await api<{ ok: boolean; error?: string; cards?: CardIndicador[] }>("/api/dashboard/indicadores");
      if (!data.ok) throw new Error(data.error || "Falha ao carregar indicadores.");
      setIndicadores({ cards: data.cards || [] });
    } catch (e) {
      setIndicadores({ erro: mensagem(e) });
    }
  }, []);

  useEffect(() => {
    carregarIndicadores();
    (async () => {
      try {
        const data = await api<{ ok: boolean; total_veiculos?: number; por_status?: Record<string, number> }>("/api/dashboard");
        if (!data.ok) return;
        const dataClientes = await api<{ ok: boolean; clientes?: ClienteDashboard[] }>("/api/clientes");
        const clientes = dataClientes.ok ? dataClientes.clientes || [] : [];
        if (dataClientes.ok) window.guardarBuscaGlobalClientes?.(clientes);
        setResumo({ totalVeiculos: data.total_veiculos || 0, porStatus: data.por_status || {}, clientes });
      } catch {
        // Silencioso: os cards de baixo não aparecem e o resto do app segue normal.
      }
    })();
  }, [carregarIndicadores]);

  // Coluna lateral: some sem painel visível; sticky só quando cabe na janela.
  // Os painéis avisam (window.atualizarStickyLateral) quando mudam de altura.
  const atualizarLateral = useCallback(() => {
    const lateral = lateralRef.current;
    if (!lateral) return;
    const visivel = [...lateral.children].some((c) => c.childElementCount > 0 && !c.classList.contains("hidden"));
    lateral.classList.toggle("hidden", !visivel);
    const rolagem = lateral.closest(".conteudo");
    lateral.classList.toggle("sticky", !!rolagem && lateral.offsetHeight + 32 <= rolagem.clientHeight);
  }, []);
  useLayoutEffect(() => { atualizarLateral(); });
  useEffect(() => {
    window.atualizarStickyLateral = atualizarLateral;
    window.addEventListener("resize", atualizarLateral);
    return () => {
      window.removeEventListener("resize", atualizarLateral);
      if (window.atualizarStickyLateral === atualizarLateral) delete window.atualizarStickyLateral;
    };
  }, [atualizarLateral]);

  // Modo TV: só os indicadores, em tela cheia e sem menus (CSS body.modo-tv).
  // Tenta a tela cheia do navegador; se ele negar, a camada fixa já ocupa a
  // janela. Esc, sair da tela cheia, voltar no navegador ou "Sair do Modo TV"
  // saem. Mouse parado esconde o cursor e a barra de sair.
  const sairTv = useCallback(() => {
    document.body.classList.remove("modo-tv", "modo-tv-mouse");
    setTv(false);
  }, []);
  useEffect(() => {
    if (!tv) return;
    const corpo = document.body;
    corpo.classList.add("modo-tv");
    const raiz = document.documentElement;
    if (raiz.requestFullscreen && !document.fullscreenElement) raiz.requestFullscreen().catch(() => {});
    const timer = setInterval(carregarIndicadores, MODO_TV_ATUALIZAR_MS);
    let timerMouse: ReturnType<typeof setTimeout> | undefined;
    const aoMudarTelaCheia = () => { if (!document.fullscreenElement) sairTv(); };
    const aoTeclar = (ev: KeyboardEvent) => { if (ev.key === "Escape") sairTv(); };
    const aoMexer = () => {
      corpo.classList.add("modo-tv-mouse");
      clearTimeout(timerMouse);
      timerMouse = setTimeout(() => corpo.classList.remove("modo-tv-mouse"), 2500);
    };
    document.addEventListener("fullscreenchange", aoMudarTelaCheia);
    document.addEventListener("keydown", aoTeclar);
    document.addEventListener("mousemove", aoMexer);
    window.addEventListener("popstate", sairTv);
    return () => {
      clearInterval(timer);
      clearTimeout(timerMouse);
      document.removeEventListener("fullscreenchange", aoMudarTelaCheia);
      document.removeEventListener("keydown", aoTeclar);
      document.removeEventListener("mousemove", aoMexer);
      window.removeEventListener("popstate", sairTv);
      corpo.classList.remove("modo-tv", "modo-tv-mouse");
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    };
  }, [tv, carregarIndicadores, sairTv]);

  const abrirFicha = (idcentral: string) => {
    sairTv(); // a Ficha não aparece por baixo da camada do Modo TV
    window.irParaFicha?.(idcentral);
  };

  return (
    <>
      <div className="conteudo-header conteudo-header-com-acao">
        <div />
        <div className="kpi-acoes">
          <BotaoNoturno className="btn-secondary kpi-btn-tv kpi-btn-noturno" />
          <button type="button" className="btn-secondary kpi-btn-tv" title="Indicadores em tela cheia, sem menus (Esc para sair)"
            onClick={() => setTv(true)}>
            <span className="material-symbols-outlined" aria-hidden="true">tv</span>
            Modo TV
          </button>
        </div>
      </div>
      {/* Barra do Modo TV: só aparece nele, quando o mouse se mexe. */}
      <div className="kpi-tv-barra">
        <BotaoNoturno className="kpi-tv-botao kpi-btn-noturno" />
        <button type="button" className="kpi-tv-botao" title="Sair do Modo TV (Esc)" onClick={sairTv}>
          <span className="material-symbols-outlined" aria-hidden="true">close_fullscreen</span>
          Sair do Modo TV
        </button>
      </div>
      <div className="kpi-grid" aria-live="polite">
        {indicadores === null ? <p className="placeholder">Carregando indicadores...</p>
          : "erro" in indicadores ? <p className="placeholder">{`Não foi possível carregar os indicadores: ${indicadores.erro}`}</p>
          : indicadores.cards.map((c) => <CardIndicadorKpi key={c.chave} card={c} aoAbrirLista={(card, chave) => setLista({ card, chave })} />)}
      </div>
      <div className="dashboard-colunas">
        <div className="dashboard-insights">
          {resumo && responsavel && <CardFlags clientes={resumo.clientes} responsavel={responsavel} />}
          {resumo && <CardVeiculos total={resumo.totalVeiculos} porStatus={resumo.porStatus} />}
        </div>
        <aside ref={lateralRef} className="dashboard-lateral hidden" aria-label="Painéis">
          <div>{responsavel && <PainelContatos responsavel={responsavel} />}</div>
          <div>{responsavel && <PainelUrsQueda responsavel={responsavel} />}</div>
        </aside>
      </div>
      {lista && <ModalListaKpi card={lista.card} chave={lista.chave} aoFechar={() => setLista(null)} aoAbrirFicha={abrirFicha} />}
    </>
  );
}
