import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BarraFiltros } from "../../componentes/Filtros";
import { CampoCalendario } from "../../componentes/CampoCalendario";
import { PeriodoFiltro } from "../../componentes/PeriodoFiltro";
import { api, ErroApi } from "../../api";
import type { Coluna } from "../../componentes/Tabela";
import { Card, EstadoCard, Metrica, Metricas } from "../../componentes/Card";
import { GradeIndicadores, GradePaineis, Indicador, PaginaDashboard, TabelaPainel } from "../../componentes/Dashboard";
import { BarrasHorizontais } from "../../componentes/Graficos";
import { BarraDistribuicao } from "../../componentes/Painel";
import { Segmentado } from "../../componentes/Segmentado";
import {
  calcularPeriodo, detalheDestravar, envelhecimento, motivoDestravar, ordenarRanking, PERIODOS, queryPeriodo,
  sufixoPlural, textoDias, textoTtfv, textoVencimento, tiposDeTravamento, type CategoriaImpedimento,
  type ClienteDestravar, type ClienteVencimento, type DadosDashboard, type ItemRanking, type Periodo, type TipoPeriodo,
} from "./dadosDashboardImplantacao";
import { dataBr, type ClienteMarcos } from "./marcos";
import { ModalLista, type DefLista } from "./ModalLista";
import { irParaFicha } from "../../acoesApp";
import { guardarImplantacaoClientesCache } from "../../casca/listasClientes";

// Onboarding → Dashboard de Implantação. Mesma estrutura do Dashboard de
// Onboarding (2027-01-02): 4 indicadores, a barra da carteira, os tempos médios
// e os painéis em pares. Indicador, barra do gráfico e objetivo do ranking
// abrem a lista (ModalLista); clicar num cliente abre a Ficha.

// Período (botões e datas) fica guardado enquanto a página está aberta.
let tipoGuardado: TipoPeriodo = "tudo";
let periodoGuardado: Periodo = { de: null, ate: null };

const erroTexto = (e: unknown) => (e instanceof ErroApi || e instanceof Error ? e.message : String(e));
const traco = (v: unknown) => (v === null || v === undefined || v === "" ? "-" : String(v));

// --- Painéis ------------------------------------------------------------------
const nomeCliente = (c: { idcentral?: string; cliente_nome?: string }) => c.cliente_nome || c.idcentral || "(sem nome)";
const abrirFicha = (c: { idcentral?: string }) => { if (c.idcentral) irParaFicha(c.idcentral); };

const COLUNAS_DESTRAVAR: Coluna<ClienteDestravar>[] = [
  { id: "cliente", rotulo: "Cliente", valor: nomeCliente },
  { id: "motivo", rotulo: "Motivo", valor: (c) => motivoDestravar(c).motivo },
  { id: "dias", rotulo: "Travado há", valor: (c) => motivoDestravar(c).dias, num: true, sentidoInicial: "desc",
    celula: (c) => { const n = motivoDestravar(c).dias; return n ? textoDias(n) : "–"; } },
];
const COLUNAS_VENCIMENTO: Coluna<ClienteVencimento>[] = [
  { id: "cliente", rotulo: "Cliente", valor: nomeCliente },
  { id: "vencimento", rotulo: "Vencimento", valor: (c) => c.dias_para_vencimento,
    celula: (c) => textoVencimento(c.dias_para_vencimento), num: true },
];

// Faixas em ordem de tempo: um tom só, do claro ao escuro.
const TONS_FAIXA = [30, 47, 64, 82, 100].map((p) => `color-mix(in srgb, var(--azul) ${p}%, var(--painel))`);

// Só impedimentos ativos, uma barra por tipo; clicar na barra abre a lista.
function GraficoTravamentos({ categorias, abrir }: { categorias: CategoriaImpedimento[]; abrir: (l: DefLista<any>) => void }) {
  const tipos = tiposDeTravamento(categorias);
  if (!tipos.length) return <EstadoCard tipo="vazio" texto="Nenhum impedimento ativo no momento." />;
  return (
    <BarrasHorizontais itens={tipos} cor="var(--azul)" rotuloValor="Impedimentos ativos" larguraRotulo={190}
      rotuloAcao="Ver impedimentos ativos"
      aoSelecionar={(nome) => {
        const tipo = tipos.find((x) => x.nome === nome);
        if (tipo) abrir(listaImpedimentosAtivos(tipo.filtro, nome));
      }} />
  );
}

const PRIMEIROS = 5;

// Ranking de objetivos: o visual de antes de 28/12/2026 (classes .di-ranking-*),
// com as duas listas numa só. "Mais demorados" só tem quem já tem tempo médio.
type VisaoRanking = "usados" | "demorados";
const VISOES_RANKING: { valor: VisaoRanking; rotulo: string }[] = [
  { valor: "usados", rotulo: "Mais usados" },
  { valor: "demorados", rotulo: "Mais demorados" },
];

function RankingObjetivos({ lista, estado, aoAbrir }: {
  lista: ItemRanking[] | null; estado: ReactNode; aoAbrir: (nome: string) => void;
}) {
  const [visao, setVisao] = useState<VisaoRanking>("usados");
  const [todos, setTodos] = useState(false);
  const tempo = visao === "demorados";
  const itens = ordenarRanking(lista ?? [], visao);
  const maiorTempo = tempo ? Math.max(...itens.map((i) => i.tempo_medio_dias || 0), 1) : 0;
  return (
    <Card titulo="Ranking de objetivos"
      acoes={<Segmentado pequeno rotulo="Ordenar o ranking de objetivos" opcoes={VISOES_RANKING} valor={visao} aoMudar={setVisao} />}>
      {!lista ? estado : (
        <div className="di-ranking">
          {!itens.length && (
            <div className="di-ranking-vazio">
              <span className="material-symbols-outlined" aria-hidden="true">{tempo ? "schedule" : "checklist"}</span>
              {tempo ? "Ainda não há objetivos com tempo de conclusão suficiente pra calcular."
                : "Nenhum objetivo cadastrado nos clientes de Implantação ainda."}
            </div>
          )}
          {(todos ? itens : itens.slice(0, PRIMEIROS)).map((item, i) => {
            const pct = item.pct_conclusao ?? 0;
            const largura = tempo ? Math.round(((item.tempo_medio_dias || 0) / maiorTempo) * 100) : pct;
            const classeBarra = tempo ? " tempo" : pct >= 100 ? " completa" : "";
            return (
              <button type="button" key={item.nome} className="di-ranking-linha" title={`Ver clientes com o objetivo ${item.nome}`}
                onClick={() => aoAbrir(item.nome)}>
                <span className="di-ranking-posicao">#{i + 1}</span>
                <span className="di-ranking-corpo">
                  <span className="di-ranking-nome">{item.nome}</span>
                  <span className="di-ranking-barra"><span className={`di-ranking-barra-fill${classeBarra}`} style={{ width: `${largura}%` }} /></span>
                  <span className="di-ranking-meta">
                    <span>Usado {item.usados}x</span>
                    {!!item.atrasados && <span className="di-ranking-chip atraso">{item.atrasados} atrasado{sufixoPlural(item.atrasados)}</span>}
                  </span>
                </span>
                <span className="di-ranking-valor-wrap">
                  <span className="di-ranking-valor">{tempo ? textoDias(item.tempo_medio_dias ?? 0) : `${pct}%`}</span>
                  <span className="di-ranking-valor-sub">{item.concluidos}/{item.usados} concluídos</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {itens.length > PRIMEIROS && (
        <button type="button" className="di-ranking-ver" aria-expanded={todos} onClick={() => setTodos((t) => !t)}>
          {todos ? "Ver menos" : `Ver os ${itens.length} objetivos`}
        </button>
      )}
    </Card>
  );
}

// --- Listas de detalhamento ---------------------------------------------------
type LinhaObjetivoCliente = { idcentral?: string; cliente_nome?: string; feito?: boolean; atrasado?: boolean; concluido_em?: string };
type LinhaAtrasado = { idcentral?: string; cliente_nome?: string; objetivo_nome?: string; prazo_previsto?: string; dias_atraso: number };
type LinhaImpedimento = { idcentral?: string; cliente_nome?: string; objetivo_nome?: string; categoria?: string; data_inicio?: string };

const colIdcentral = <T extends { idcentral?: string }>(): Coluna<T> =>
  ({ id: "idcentral", rotulo: "IdCentral", valor: (l) => l.idcentral, celula: (l) => traco(l.idcentral) });
const colCliente = <T extends { cliente_nome?: string }>(): Coluna<T> =>
  ({ id: "cliente", rotulo: "Cliente", valor: (l) => l.cliente_nome, celula: (l) => l.cliente_nome || "(sem nome)" });
const colData = <T,>(id: string, rotulo: string, ler: (l: T) => string | undefined): Coluna<T> =>
  ({ id, rotulo, valor: ler, celula: (l) => (ler(l) ? dataBr(ler(l)) || ler(l) : "-") });

const statusObjetivo = (l: LinhaObjetivoCliente) => (l.feito ? "Concluído" : l.atrasado ? "Atrasado" : "Em andamento");

function listaObjetivo(nome: string): DefLista<LinhaObjetivoCliente> {
  return {
    titulo: `Clientes com o objetivo "${nome}"`,
    url: `/api/dashboard-implantacao/objetivo-clientes?nome=${encodeURIComponent(nome)}`,
    chave: "clientes",
    vazio: "Nenhum cliente com esse objetivo.",
    colunas: [colIdcentral(), colCliente(), { id: "status", rotulo: "Status", valor: statusObjetivo },
      colData("concluido_em", "Concluído em", (l) => l.concluido_em)],
  };
}

const LISTA_ATRASADOS: DefLista<LinhaAtrasado> = {
  titulo: "Objetivos atrasados",
  url: "/api/dashboard-implantacao/objetivos-atrasados",
  chave: "objetivos",
  colunas: [colIdcentral(), colCliente(),
    { id: "objetivo", rotulo: "Objetivo", valor: (l) => l.objetivo_nome, celula: (l) => traco(l.objetivo_nome) },
    colData("prazo", "Prazo previsto", (l) => l.prazo_previsto),
    { id: "atraso", rotulo: "Atraso", valor: (l) => l.dias_atraso, celula: (l) => `${l.dias_atraso} dia${sufixoPlural(l.dias_atraso)}`, num: true }],
};

function listaImpedimentosAtivos(filtro: { responsabilidade?: string; categoria?: string }, rotulo?: string): DefLista<LinhaImpedimento> {
  const params = new URLSearchParams({ ...filtro, status: "ativo" });
  return {
    titulo: rotulo ? `Impedimentos ativos — ${rotulo}` : "Impedimentos ativos",
    url: `/api/dashboard-implantacao/impedimentos?${params.toString()}`,
    chave: "impedimentos",
    vazio: "Nenhum impedimento ativo.",
    colunas: [colIdcentral(), colCliente(),
      { id: "objetivo", rotulo: "Objetivo", valor: (l) => l.objetivo_nome, celula: (l) => traco(l.objetivo_nome) },
      { id: "categoria", rotulo: "Categoria", valor: (l) => l.categoria, celula: (l) => traco(l.categoria) },
      colData("inicio", "Início", (l) => l.data_inicio)],
  };
}

// -----------------------------------------------------------------------------
export function DashboardImplantacao() {
  const [tipo, setTipo] = useState<TipoPeriodo>(tipoGuardado);
  const [periodo, setPeriodo] = useState<Periodo>(periodoGuardado);
  const [dados, setDados] = useState<DadosDashboard | null>(null);
  const [erro, setErro] = useState("");
  const [clientes, setClientes] = useState<ClienteMarcos[] | null>(null);
  const [lista, setLista] = useState<DefLista<any> | null>(null);

  useEffect(() => { tipoGuardado = tipo; periodoGuardado = periodo; }, [tipo, periodo]);

  useEffect(() => {
    let vivo = true;
    api<DadosDashboard>(`/api/dashboard-implantacao${queryPeriodo(periodo)}`)
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar o dashboard.");
        setDados(r);
        setErro("");
      })
      .catch((e) => vivo && setErro(erroTexto(e)));
    return () => { vivo = false; };
  }, [periodo]);

  // Envelhecimento da carteira usa a lista de clientes (não depende do período).
  useEffect(() => {
    let vivo = true;
    api<{ ok: boolean; clientes?: ClienteMarcos[] }>("/api/clientes")
      .then((r) => {
        if (!vivo || !r.ok) return;
        setClientes(r.clientes || []);
        guardarImplantacaoClientesCache(r.clientes || []);
      })
      .catch(() => { if (vivo) setClientes([]); });
    return () => { vivo = false; };
  }, []);

  const escolherTipo = (t: TipoPeriodo) => {
    setTipo(t);
    if (t !== "custom") setPeriodo(calcularPeriodo(t));
  };
  // Mexer numa data vira "Personalizado", mantendo a outra ponta (início
  // depois do fim: troca as duas de lugar, como no Churn).
  const mudarData = (parcial: Partial<Periodo>) => {
    setTipo("custom");
    setPeriodo((p) => {
      const { de, ate } = { ...p, ...parcial };
      return de && ate && de > ate ? { de: ate, ate: de } : { de, ate };
    });
  };

  const env = useMemo(() => envelhecimento(clientes ?? []), [clientes]);
  const d: DadosDashboard = dados ?? { ok: false };
  const imp = d.impedimentos || {};
  const ativ = d.ativacao || {};
  const carregado = dados !== null;
  const carregando = erro ? null : <EstadoCard tipo="carregando" />;
  const v = <T,>(x: T | undefined | null) => (carregado && x != null ? x : "–");
  const amostra = d.tempo_medio_implantacao_amostra ?? 0;
  const tempo = (x: number | undefined | null) => (x == null ? "–" : textoDias(x));

  return (
    <PaginaDashboard>
      <BarraFiltros>
        <PeriodoFiltro valor={tipo} atalhos={PERIODOS} aoMudar={escolherTipo} padrao="tudo"
          textoAtivo={tipo === "custom" ? "Personalizado" : PERIODOS.find((p) => p.valor === tipo)?.rotulo ?? ""}
          de={<CampoCalendario rotulo="Data inicial do período" valor={periodo.de || ""} aoMudar={(v) => mudarData({ de: v || null })} />}
          ate={<CampoCalendario rotulo="Data final do período" valor={periodo.ate || ""} aoMudar={(v) => mudarData({ ate: v || null })} />} />
      </BarraFiltros>

      {erro && <EstadoCard tipo="erro" texto={`Erro: ${erro}`} />}

      <GradeIndicadores colunas={4}>
        <Indicador rotulo="Clientes em implantação" valor={v(d.implantacao_ativos)} />
        <Indicador rotulo="Objetivos atrasados" valor={v(d.total_objetivos_atrasados)}
          aoClicar={carregado ? () => setLista(LISTA_ATRASADOS) : undefined} />
        <Indicador rotulo="Impedimentos ativos" valor={v(imp.total_ativos)}
          aoClicar={carregado ? () => setLista(listaImpedimentosAtivos({})) : undefined} />
        <Indicador rotulo="TTFV médio (até o primeiro objetivo)" valor={tempo(d.ttfv_tempo_medio_dias)}
          apoio={carregado ? textoTtfv(d) : undefined} />
      </GradeIndicadores>

      <Card titulo="Há quanto tempo estão em implantação"
        sub={env.semData ? `${env.semData} cliente${sufixoPlural(env.semData)} sem data de início fora da conta` : undefined}>
        {clientes === null ? <EstadoCard tipo="carregando" />
          : !env.total ? <EstadoCard tipo="vazio" texto="Nenhum cliente ativo com data de início registrada." />
          : <BarraDistribuicao total={env.total}
              itens={env.faixas.map((f, i) => ({ chave: String(i), rotulo: f.rotulo, qtd: f.qtd, cor: TONS_FAIXA[i] }))} />}
      </Card>

      <Card titulo="Tempos médios">
        <Metricas colunas={4}>
          <Metrica valor={tempo(d.tempo_medio_implantacao_dias)}
            rotulo={<>Implantação concluída{amostra ? <><br />{amostra} cliente{sufixoPlural(amostra)}</> : null}</>} />
          <Metrica valor={tempo(d.tempo_medio_conclusao_objetivo_dias)} rotulo="Conclusão de um objetivo" />
          <Metrica valor={tempo(ativ.tempo_medio_primeiro_valor_dias)} rotulo="Até o cliente perceber valor" />
          <Metrica valor={tempo(imp.tempo_medio_resolucao_dias)} rotulo="Resolução de um impedimento" />
        </Metricas>
        {!!d.total_objetivos_sem_data_retroativa && (
          <p className="dash-nota">
            {d.total_objetivos_sem_data_retroativa} objetivo(s) concluído(s) antes do controle de data — fora das médias de tempo.
          </p>
        )}
      </Card>

      <GradePaineis>
        <Card titulo="Clientes para destravar">
          {!carregado ? carregando : (
            <TabelaPainel linhas={d.clientes_para_destravar || []} colunas={COLUNAS_DESTRAVAR} chave={(c) => String(c.cliente_id)}
              rotuloItens="clientes" aoClicarLinha={abrirFicha} tituloLinha={detalheDestravar}
              vazio="Nenhum cliente com objetivo atrasado ou impedimento ativo." />
          )}
        </Card>
        <Card titulo="Por que trava" sub="Impedimentos ativos por tipo">
          {!carregado ? carregando : <GraficoTravamentos categorias={imp.ranking_categorias || []} abrir={setLista} />}
        </Card>
        <RankingObjetivos lista={dados && (d.ranking_objetivos || [])} estado={carregando} aoAbrir={(n) => setLista(listaObjetivo(n))} />
        <Card titulo="Perto do vencimento sem perceber valor">
          {!carregado ? carregando : (
            <TabelaPainel linhas={ativ.clientes_proximos_vencimento_sem_valor || []} colunas={COLUNAS_VENCIMENTO}
              chave={(c) => String(c.cliente_id ?? c.idcentral)} rotuloItens="clientes" aoClicarLinha={abrirFicha}
              tituloLinha={(c) => `Abrir ${nomeCliente(c)}`}
              vazio="Nenhum cliente perto do vencimento sem ter percebido valor." />
          )}
        </Card>
      </GradePaineis>

      {lista && <ModalLista def={lista} aoFechar={() => setLista(null)} />}
    </PaginaDashboard>
  );
}
