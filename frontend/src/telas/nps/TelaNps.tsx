import { useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { BarraFiltros, CampoFiltro, SelectFiltro } from "../../componentes/Filtros";
import { AbasSimples, type Aba as OpcaoAba } from "../../componentes/Abas";
import { DashboardNps } from "./DashboardNps";
import {
  categoria, classeNota, filtrar, formatarNumero, META_NPS, metricas, opcoesResponsavel, PERIODOS, textoAnterior, textoMeta,
  variacao, type Avaliacao, type Categoria, type Dias, type FiltroCartao, type Metricas, type Variacao,
} from "./dados";

// Página CRM → NPS em React (Fase 4 do docs/PLANO_MIGRACAO_REACT.md,
// 2026-12-16). Lê /api/nps?dias=N (tabela local wootric_avaliacoes; a
// sincronização com a Wootric roda em segundo plano no servidor). Período:
// último mês, 3 meses ou ano; variação dos cartões = período atual menos o
// anterior de mesmo tamanho. Cartões filtram a lista por categoria; busca e
// responsável recalculam os cartões (sem variação). Clique numa avaliação de
// cliente cadastrado abre a Ficha (window.irParaFicha).
// Duas abas (2026-12-16): Notas (a lista) e Dashboard (DashboardNps.tsx).
// Cabeçalho, período, cartões e filtros valem para as duas; nos Indicadores,
// clicar num cartão abre a aba Notas já filtrada por aquela categoria.

declare global {
  interface Window {
    irParaFicha?: (idcentral: string) => void;
  }
}

type Resposta = { ok: boolean; avaliacoes?: Avaliacao[]; atual?: Metricas; anterior?: Metricas; error?: string };

// Período e filtros sobrevivem a sair e voltar para a tela (ex.: abrir a
// Ficha e voltar), como na tela antiga, que guardava tudo em variáveis
// globais. Só na memória da página: recarregar volta ao padrão.
type Aba = "notas" | "dashboard";
const ABAS: OpcaoAba<Aba>[] = [
  { valor: "notas", rotulo: "Notas", icone: "reviews" },
  { valor: "dashboard", rotulo: "Indicadores", icone: "dashboard" },
];
const estadoGuardado = { aba: "notas" as Aba, dias: 30 as Dias, filtro: "nps" as FiltroCartao, responsavel: "", busca: "" };

// Nomes de responsáveis com carteira (mesma fonte dos outros filtros de
// responsável, /api/responsaveis-filtro?tipo=cs), buscados uma vez por página.
let nomesResponsaveis: Promise<string[]> | null = null;
function buscarNomesResponsaveis() {
  nomesResponsaveis ??= api<{ ok: boolean; nomes?: string[] }>("/api/responsaveis-filtro?tipo=cs")
    .then((d) => (d.ok ? d.nomes || [] : []))
    .catch(() => {
      nomesResponsaveis = null;
      return [];
    });
  return nomesResponsaveis;
}

const CARTOES: { chave: FiltroCartao; rotulo: string; titulo: string; melhorSeSobe: boolean | null }[] = [
  { chave: "nps", rotulo: "NPS", titulo: "Mostrar todas as avaliações", melhorSeSobe: true },
  { chave: "detratores", rotulo: "Detratores", titulo: "Mostrar só detratores", melhorSeSobe: false },
  { chave: "passivos", rotulo: "Passivos", titulo: "Mostrar só passivos", melhorSeSobe: null },
  { chave: "promotores", rotulo: "Promotores", titulo: "Mostrar só promotores", melhorSeSobe: true },
];

const ROTULO_VAZIO: Record<FiltroCartao, string> = {
  nps: "", detratores: "de detratores ", passivos: "de passivos ", promotores: "de promotores ",
};

export function TelaNps() {
  const [aba, setAba] = useState<Aba>(estadoGuardado.aba);
  const [dias, setDias] = useState<Dias>(estadoGuardado.dias);
  const [filtro, setFiltro] = useState<FiltroCartao>(estadoGuardado.filtro);
  const [responsavelFiltro, setResponsavelFiltro] = useState(estadoGuardado.responsavel);
  const [busca, setBusca] = useState(estadoGuardado.busca);
  const [dados, setDados] = useState<{ avaliacoes: Avaliacao[]; atual: Metricas; anterior: Metricas | null } | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [nomes, setNomes] = useState<string[] | null>(null);

  useEffect(() => {
    Object.assign(estadoGuardado, { aba, dias, filtro, responsavel: responsavelFiltro, busca });
  }, [aba, dias, filtro, responsavelFiltro, busca]);

  useEffect(() => {
    let vivo = true;
    buscarNomesResponsaveis().then((n) => vivo && setNomes(n));
    return () => { vivo = false; };
  }, []);

  // Troca de período no meio de uma carga: a resposta atrasada é descartada.
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setErro("");
    api<Resposta>(`/api/nps?dias=${dias}`)
      .then((d) => {
        if (!vivo) return;
        if (!d.ok || !d.atual) throw new Error(d.error || "Falha ao carregar as avaliações de NPS.");
        setDados({ avaliacoes: d.avaliacoes || [], atual: d.atual, anterior: d.anterior || null });
      })
      .catch((e: unknown) => {
        if (vivo) setErro(e instanceof ErroApi || e instanceof Error ? e.message : String(e));
      })
      .finally(() => vivo && setCarregando(false));
    return () => { vivo = false; };
  }, [dias]);

  const avaliacoes = useMemo(() => dados?.avaliacoes ?? [], [dados]);
  const opcoes = useMemo(() => opcoesResponsavel(avaliacoes, nomes || []), [avaliacoes, nomes]);

  // Responsável guardado que não existe mais nas opções volta para "todos"
  // (só depois de os nomes chegarem, para não perder o filtro na carga).
  useEffect(() => {
    if (nomes && dados && responsavelFiltro && !opcoes.includes(responsavelFiltro)) setResponsavelFiltro("");
  }, [nomes, dados, opcoes, responsavelFiltro]);

  const filtradas = useMemo(() => filtrar(avaliacoes, responsavelFiltro, busca), [avaliacoes, responsavelFiltro, busca]);
  const comFiltro = !!responsavelFiltro || !!busca.trim();
  const cartaoAtual = dados ? (comFiltro ? metricas(filtradas) : dados.atual) : null;
  const cartaoAnterior = dados && !comFiltro ? dados.anterior : null;
  const visiveis = filtro === "nps" ? filtradas : filtradas.filter((a) => categoria(a.score) === filtro);

  const subtitulo = carregando || !dados
    ? "Carregando..."
    : aba === "dashboard"
      ? `${filtradas.length} ${filtradas.length === 1 ? "avaliação" : "avaliações"} no período${comFiltro ? " (com filtros)" : ""}.`
      : `${visiveis.length} ${visiveis.length === 1 ? "avaliação exibida" : "avaliações exibidas"} · mais recentes primeiro.`;

  // No Notas, o cartão alterna o filtro (clicar no ativo volta para todas);
  // nos Indicadores, abre o Notas filtrado.
  function clicarCartao(chave: FiltroCartao) {
    if (aba === "dashboard") {
      setFiltro(chave);
      setAba("notas");
    } else {
      setFiltro(filtro === chave ? "nps" : chave);
    }
  }

  return (
    <>
      <AbasSimples abas={ABAS} valor={aba} aoMudar={setAba} rotulo="Visão da página de NPS" idPainel="nps-painel-aba" />
      <div className="nps-cabecalho">
        <div className="nps-cabecalho-topo">
          <div>
            <h2 className="nps-titulo">Avaliações NPS {PERIODOS[dias].titulo}</h2>
            <p className="nps-subtitulo">{subtitulo}</p>
          </div>
          <div className="nps-periodo" role="group" aria-label="Período das avaliações">
            {([30, 90, 365] as Dias[]).map((d) => (
              <button key={d} type="button" className={`nps-periodo-btn${d === dias ? " ativo" : ""}`}
                aria-pressed={d === dias} onClick={() => setDias(d)}>
                {PERIODOS[d].botao}
              </button>
            ))}
          </div>
        </div>
        <div className="nps-cartoes">
          {CARTOES.map((c) => (
            <CartaoNps key={c.chave} chave={c.chave} rotulo={c.rotulo}
              titulo={aba === "dashboard" ? (c.chave === "nps" ? "Ver todas as avaliações" : `Ver as avaliações de ${c.rotulo.toLowerCase()}`) : c.titulo}
              ativo={aba === "notas" && filtro === c.chave}
              atual={cartaoAtual} anterior={cartaoAnterior} melhorSeSobe={c.melhorSeSobe} dias={dias}
              aoClicar={() => clicarCartao(c.chave)} />
          ))}
        </div>
      </div>
      <BarraFiltros className="nps-filtros">
        <CampoFiltro rotulo="Buscar" className="filtro-busca filtro-busca-larga">
          <input type="search" placeholder="Cliente, IdCentral, e-mail ou comentário..." value={busca}
            onChange={(e) => setBusca(e.target.value)} />
        </CampoFiltro>
        <CampoFiltro rotulo="Responsável">
          <SelectFiltro valor={responsavelFiltro} aoMudar={setResponsavelFiltro} opcoes={opcoes}
            placeholder="Todos os responsáveis" />
        </CampoFiltro>
      </BarraFiltros>
      {erro && <p className="feed-erro">{erro}</p>}
      <div id="nps-painel-aba" role="tabpanel" aria-label={aba === "notas" ? "Notas" : "Indicadores"}>
        {aba === "dashboard"
          ? <DashboardNps metricas={cartaoAtual} avaliacoes={filtradas} responsavelFiltro={responsavelFiltro} busca={busca} />
          : dados && (
            <div className="nps-lista">
              {visiveis.length
                ? visiveis.map((a) => <ItemNps key={a.wootric_id} a={a} />)
                : <Vazio titulo={`Nenhuma avaliação ${ROTULO_VAZIO[filtro]}${PERIODOS[dias].titulo}`} />}
            </div>
          )}
      </div>
    </>
  );
}

function CartaoNps({ chave, rotulo, titulo, ativo, atual, anterior, melhorSeSobe, dias, aoClicar }: {
  chave: FiltroCartao; rotulo: string; titulo: string; ativo: boolean; atual: Metricas | null;
  anterior: Metricas | null; melhorSeSobe: boolean | null; dias: Dias; aoClicar: () => void;
}) {
  let valor = "–";
  let sub = "";
  let v: Variacao | null = null;
  if (atual) {
    const temAnterior = !!anterior && anterior.total > 0;
    if (chave === "nps") {
      valor = atual.nps === null ? "–" : String(atual.nps);
      sub = `${atual.total} ${atual.total === 1 ? "avaliação" : "avaliações"} · meta ${META_NPS}`;
      v = variacao(temAnterior && atual.nps !== null && anterior!.nps !== null ? atual.nps - anterior!.nps : null, "", true);
    } else {
      const cat = chave as Categoria;
      valor = String(atual[cat]);
      sub = `${formatarNumero(atual[`pct_${cat}`])}% do total`;
      v = variacao(temAnterior && atual.total ? atual[`pct_${cat}`] - anterior![`pct_${cat}`] : null, " p.p.", melhorSeSobe);
    }
  }
  return (
    <button type="button" className={`nps-cartao nps-cartao-${chave}${ativo ? " nps-cartao-ativo" : ""}`}
      title={titulo} aria-pressed={ativo} onClick={aoClicar}>
      <span className="nps-cartao-rotulo">{rotulo}</span>
      <div className="nps-cartao-linha">
        <strong>{valor}</strong>
        <span className={["nps-variacao", v?.classe].filter(Boolean).join(" ")}
          title={v && !v.texto.startsWith("=") ? `Comparado ${PERIODOS[dias].anterior}` : undefined}>
          {v?.texto ?? ""}
        </span>
      </div>
      <small>{sub}</small>
    </button>
  );
}

function ItemNps({ a }: { a: Avaliacao }) {
  const anterior = textoAnterior(a);
  const conteudo = (
    <>
      {/* A Wootric não manda o nome da empresa: só dá para mostrar o nome
          quando o ID central bate com um cliente cadastrado no app. */}
      <p className={`nps-item-titulo${a.cliente ? "" : " nps-item-titulo-sem-cliente"}`}>
        {a.cliente ? a.cliente.nome : "Cliente não encontrado"}
      </p>
      <p className="nps-item-meta">{textoMeta(a)}</p>
      <span className={`nps-nota ${classeNota(a.score)}`}>
        <span className="material-symbols-outlined">star</span>{`${a.score}/10`}
      </span>
      <p className={`nps-item-texto${a.texto ? "" : " nps-item-texto-vazio"}`}>
        {a.texto || "O cliente não deixou comentário."}
      </p>
      {anterior && <p className="nps-item-anterior">{anterior}</p>}
    </>
  );
  if (!a.cliente) return <div className="nps-item">{conteudo}</div>;
  const idcentral = a.cliente.idcentral;
  return (
    <button type="button" className="nps-item" title="Abrir a Ficha do cliente" onClick={() => window.irParaFicha?.(idcentral)}>
      {conteudo}
    </button>
  );
}

// Mesmo bloco vazio do resto do app (construirFichaHistoricoVazio,
// static/js/ficha-historico.js).
function Vazio({ titulo }: { titulo: string }) {
  return (
    <div className="ficha-historico-vazio">
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
      <p className="ficha-historico-vazio-titulo">{titulo}</p>
    </div>
  );
}
