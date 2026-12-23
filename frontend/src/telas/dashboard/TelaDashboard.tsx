import { useCallback, useEffect, useState } from "react";
import { api, ErroApi } from "../../api";
import { CardIndicadorKpi } from "./CardIndicador";
import type { CardIndicador } from "./indicadores";
import { ModalListaKpi } from "./ModalListaKpi";
import { aplicarTema, irParaFicha } from "../../acoesApp";
import { guardarBuscaGlobalClientes } from "../../casca/listasClientes";

// Dashboard inicial (antes static/js/dashboard.js + templates/telas/
// dashboard.html montado à mão). Indicadores, Modo TV e modo noturno.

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
      onClick={() => aplicarTema(!escuro)}>
      <span className="material-symbols-outlined" aria-hidden="true">{escuro ? "light_mode" : "dark_mode"}</span>
      <span className="kpi-btn-noturno-texto">{escuro ? "Modo claro" : "Modo noturno"}</span>
    </button>
  );
}

type Indicadores = { cards: CardIndicador[] } | { erro: string } | null;

export function TelaDashboard() {
  const [indicadores, setIndicadores] = useState<Indicadores>(null);
  const [lista, setLista] = useState<{ card: CardIndicador; chave: string } | null>(null);
  const [tv, setTv] = useState(false);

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
    // Atualiza a lista da busca global da topbar. Falha silenciosa: a busca
    // carrega sozinha quando for usada.
    api<{ ok: boolean; clientes?: unknown[] }>("/api/clientes")
      .then((r) => { if (r.ok) guardarBuscaGlobalClientes(r.clientes || []); })
      .catch(() => {});
  }, [carregarIndicadores]);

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
    irParaFicha(idcentral);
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
      {lista && <ModalListaKpi card={lista.card} chave={lista.chave} aoFechar={() => setLista(null)} aoAbrirFicha={abrirFicha} />}
    </>
  );
}
