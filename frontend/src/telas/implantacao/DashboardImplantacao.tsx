import { useEffect, useMemo, useState } from "react";
import { BarraFiltros } from "../../componentes/Filtros";
import { CampoCalendario } from "../../componentes/CampoCalendario";
import { PeriodoFiltro } from "../../componentes/PeriodoFiltro";
import { api, ErroApi } from "../../api";
import type { Coluna } from "../../componentes/Tabela";
import { Card, EstadoCard, Metrica, Metricas } from "../../componentes/Card";
import {
  CelulaPct, GradeIndicadores, GradePaineis, Indicador, PaginaDashboard, TabelaPainel,
} from "../../componentes/Dashboard";
import { BarraDistribuicao, BarrasRanking } from "../../componentes/Painel";
import {
  calcularPeriodo, dias, envelhecimento, pctObjetivosConcluidos, PERIODOS, queryPeriodo, rotuloResponsabilidade,
  sufixoPlural, textoTtfv, textoVencimento, type DadosDashboard, type ItemRanking, type Periodo, type TipoPeriodo,
} from "./dadosDashboardImplantacao";
import { dataBr, type ClienteMarcos } from "./marcos";
import { ModalLista, type DefLista } from "./ModalLista";
import { irParaFicha } from "../../acoesApp";
import { guardarImplantacaoClientesCache } from "../../casca/listasClientes";

// Onboarding → Dashboard de Implantação (React desde 2026-12-21; antes
// static/js/dashboard.js, carregarDashboardImplantacao). Visual no padrão dos
// dashboards das áreas (componentes/Dashboard.tsx). "Objetivos atrasados" e
// "Implantações concluídas (por objetivos)", rankings e impedimentos abrem
// listas de detalhamento (ModalLista); clicar num cliente abre a Ficha.

// Período (botões e datas) fica guardado enquanto a página está aberta.
let tipoGuardado: TipoPeriodo = "tudo";
let periodoGuardado: Periodo = { de: null, ate: null };

const erroTexto = (e: unknown) => (e instanceof ErroApi || e instanceof Error ? e.message : String(e));
const traco = (v: unknown) => (v === null || v === undefined || v === "" ? "-" : String(v));

// --- Tabelas dos painéis ------------------------------------------------------
const colObjetivo: Coluna<ItemRanking> = { id: "nome", rotulo: "Objetivo", valor: (i) => i.nome };
const COLUNAS_RECORRENTES: Coluna<ItemRanking>[] = [
  colObjetivo,
  { id: "usados", rotulo: "Concluídos", valor: (i) => i.usados, celula: (i) => `${i.concluidos} de ${i.usados}`,
    num: true, sentidoInicial: "desc" },
  { id: "atrasados", rotulo: "Atrasados", valor: (i) => i.atrasados ?? 0, num: true, sentidoInicial: "desc" },
  { id: "pct", rotulo: "Conclusão", valor: (i) => i.pct_conclusao ?? 0, celula: (i) => <CelulaPct pct={i.pct_conclusao ?? 0} />,
    num: true, sentidoInicial: "desc" },
];
const COLUNAS_TEMPO: Coluna<ItemRanking>[] = [
  colObjetivo,
  { id: "concluidos", rotulo: "Concluídos", valor: (i) => i.concluidos, celula: (i) => `${i.concluidos} de ${i.usados}`,
    num: true, sentidoInicial: "desc" },
  { id: "tempo", rotulo: "Tempo médio", valor: (i) => i.tempo_medio_dias, celula: (i) => dias(i.tempo_medio_dias),
    num: true, sentidoInicial: "desc" },
];

type LinhaCliente = { chave: string; idcentral?: string; nome: string; dias: number };

function TabelaClientes({ linhas, rotuloDias, textoDias, vazio }: {
  linhas: LinhaCliente[]; rotuloDias: string; textoDias: (dias: number) => string; vazio: string;
}) {
  const colunas: Coluna<LinhaCliente>[] = [
    { id: "nome", rotulo: "Cliente", valor: (l) => l.nome },
    { id: "dias", rotulo: rotuloDias, valor: (l) => l.dias, celula: (l) => textoDias(l.dias), num: true },
  ];
  return (
    <TabelaPainel linhas={linhas} colunas={colunas} chave={(l) => l.chave} vazio={vazio} rotuloItens="clientes"
      aoClicarLinha={(l) => { if (l.idcentral) irParaFicha(l.idcentral); }} tituloLinha="Abrir a ficha do cliente" />
  );
}

const linhaCliente = (c: { idcentral?: string; cliente_nome?: string }, i: number, dias: number): LinhaCliente =>
  ({ chave: `${c.idcentral}-${i}`, idcentral: c.idcentral, nome: c.cliente_nome || c.idcentral || "(sem nome)", dias });

// Faixas em ordem de tempo: um tom só, do claro ao escuro.
const TONS_FAIXA = [30, 47, 64, 82, 100].map((p) => `color-mix(in srgb, var(--azul) ${p}%, var(--painel))`);

// --- Listas de detalhamento ---------------------------------------------------
type LinhaObjetivoCliente = { idcentral?: string; cliente_nome?: string; feito?: boolean; atrasado?: boolean; concluido_em?: string };
type LinhaAtrasado = { idcentral?: string; cliente_nome?: string; objetivo_nome?: string; prazo_previsto?: string; dias_atraso: number };
type LinhaConcluido = { idcentral?: string; cliente_nome?: string; total_objetivos?: number; concluido_em?: string };
type LinhaImpedimento = { idcentral?: string; cliente_nome?: string; objetivo_nome?: string; categoria?: string; status?: string; data_inicio?: string };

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

function listaConcluidos(p: Periodo): DefLista<LinhaConcluido> {
  return {
    titulo: "Implantações concluídas (por objetivos)",
    url: `/api/dashboard-implantacao/concluidos-por-objetivos${queryPeriodo(p) || "?"}`,
    chave: "clientes",
    colunas: [colIdcentral(), colCliente(),
      { id: "objetivos", rotulo: "Objetivos", valor: (l) => l.total_objetivos, celula: (l) => traco(l.total_objetivos), num: true },
      colData("concluido_em", "Concluído em", (l) => l.concluido_em)],
  };
}

function listaImpedimentos(filtro: { responsabilidade?: string; categoria?: string }, rotulo: string): DefLista<LinhaImpedimento> {
  const params = new URLSearchParams();
  if (filtro.responsabilidade) params.set("responsabilidade", filtro.responsabilidade);
  if (filtro.categoria) params.set("categoria", filtro.categoria);
  return {
    titulo: `Impedimentos — ${rotulo}`,
    url: `/api/dashboard-implantacao/impedimentos?${params.toString()}`,
    chave: "impedimentos",
    vazio: "Nenhum impedimento encontrado.",
    colunas: [colIdcentral(), colCliente(),
      { id: "objetivo", rotulo: "Objetivo", valor: (l) => l.objetivo_nome, celula: (l) => traco(l.objetivo_nome) },
      { id: "categoria", rotulo: "Categoria", valor: (l) => l.categoria, celula: (l) => traco(l.categoria) },
      { id: "status", rotulo: "Status", valor: (l) => (l.status === "resolvido" ? "Resolvido" : "Ativo") },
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
  const respEntradas = Object.entries(imp.por_responsabilidade || {});
  const categorias = imp.ranking_categorias || [];
  const rotuloCategoria = (c: { categoria: string; responsabilidade: string }) =>
    `${c.categoria} (${rotuloResponsabilidade(c.responsabilidade)})`;
  const carregado = dados !== null;
  const carregando = erro ? null : <EstadoCard tipo="carregando" />;
  const v = <T,>(x: T | undefined | null) => (carregado && x != null ? x : "–");

  return (
    <PaginaDashboard>
      <BarraFiltros>
        <PeriodoFiltro valor={tipo} atalhos={PERIODOS} aoMudar={escolherTipo} padrao="tudo"
          textoAtivo={tipo === "custom" ? "Personalizado" : PERIODOS.find((p) => p.valor === tipo)?.rotulo ?? ""}
          de={<CampoCalendario rotulo="Data inicial do período" valor={periodo.de || ""} aoMudar={(v) => mudarData({ de: v || null })} />}
          ate={<CampoCalendario rotulo="Data final do período" valor={periodo.ate || ""} aoMudar={(v) => mudarData({ ate: v || null })} />} />
      </BarraFiltros>

      {erro && <EstadoCard tipo="erro" texto={`Erro: ${erro}`} />}

      <GradeIndicadores colunas={3}>
        <Indicador rotulo="Clientes em implantação (ativos)" valor={v(d.implantacao_ativos)} />
        <Indicador rotulo="Implantações iniciadas no período" valor={v(d.implantacoes_iniciadas_periodo)} />
        <Indicador rotulo="Implantações concluídas (por objetivos)" valor={v(d.implantacoes_concluidas_por_objetivos)}
          aoClicar={carregado ? () => setLista(listaConcluidos(periodo)) : undefined} />
        <Indicador rotulo="TTFV — Time to First Value" valor={v(dias(d.ttfv_tempo_medio_dias))}
          apoio={carregado ? textoTtfv(d) : undefined} />
        <Indicador rotulo="Tempo médio de implantação (concluídas)" valor={v(dias(d.tempo_medio_implantacao_dias))}
          apoio={d.tempo_medio_implantacao_amostra
            ? `${d.tempo_medio_implantacao_amostra} cliente${sufixoPlural(d.tempo_medio_implantacao_amostra)}` : undefined} />
        <Indicador rotulo="Objetivos atrasados (do prazo individual)" valor={v(d.total_objetivos_atrasados)}
          aoClicar={carregado ? () => setLista(LISTA_ATRASADOS) : undefined} />
      </GradeIndicadores>

      <GradePaineis>
        <Card titulo={'Objetivo "Implantação"'}>
          <Metricas>
            <Metrica rotulo="Tempo médio pra implantação" valor={v(dias(d.universal_tempo_medio_dias))} />
            <Metrica rotulo="Clientes com objetivo concluído" valor={v(`${d.universal_concluidos ?? 0} de ${d.universal_total ?? 0}`)} />
            <Metrica rotulo="Clientes com objetivo atrasado" valor={v(d.universal_atrasados ?? 0)} />
          </Metricas>
        </Card>
        <Card titulo="Objetivos gerais">
          <Metricas>
            <Metrica rotulo="Objetivos concluídos" valor={v(`${pctObjetivosConcluidos(d)}%`)} />
            <Metrica rotulo="Tempo médio de conclusão" valor={v(dias(d.tempo_medio_conclusao_objetivo_dias))} />
            <Metrica rotulo="Progresso médio por cliente" valor={v(`${d.progresso_medio_por_cliente ?? 0}%`)} />
          </Metricas>
          {!!d.total_objetivos_sem_data_retroativa && (
            <p className="dash-nota">
              {d.total_objetivos_sem_data_retroativa} objetivo(s) concluído(s) antes do controle de data — fora das médias de tempo.
            </p>
          )}
        </Card>
        <Card titulo="Objetivos mais recorrentes">
          {!carregado ? carregando : (
            <TabelaPainel linhas={d.ranking_objetivos || []} colunas={COLUNAS_RECORRENTES} chave={(i) => i.nome}
              aoClicarLinha={(i) => setLista(listaObjetivo(i.nome))} rotuloItens="objetivos"
              tituloLinha={(i) => `Ver clientes com o objetivo ${i.nome}`}
              vazio="Nenhum objetivo cadastrado nos clientes de Implantação ainda." />
          )}
        </Card>
        <Card titulo="Objetivos com maior tempo médio de conclusão">
          {!carregado ? carregando : (
            <TabelaPainel linhas={d.objetivos_maior_tempo || []} colunas={COLUNAS_TEMPO} chave={(i) => i.nome}
              aoClicarLinha={(i) => setLista(listaObjetivo(i.nome))} rotuloItens="objetivos"
              tituloLinha={(i) => `Ver clientes com o objetivo ${i.nome}`}
              vazio="Ainda não há objetivos com tempo de conclusão suficiente pra calcular." />
          )}
        </Card>

        <Card titulo="Impedimentos por responsabilidade">
          <Metricas colunas={2}>
            <Metrica rotulo="Impedimentos ativos" valor={v(imp.total_ativos ?? 0)} />
            <Metrica rotulo="Tempo médio de resolução" valor={v(dias(imp.tempo_medio_resolucao_dias))} />
          </Metricas>
          {carregado && (
            <BarrasRanking vazio="Nenhum impedimento registrado ainda."
              linhas={respEntradas.some(([, x]) => x.total > 0) ? respEntradas.map(([resp, x]) => ({
                chave: resp, nome: rotuloResponsabilidade(resp), total: x.total, extra: `${x.ativos} ativo${sufixoPlural(x.ativos)}`,
                titulo: `Ver impedimentos de responsabilidade ${rotuloResponsabilidade(resp)}`,
              })) : []}
              aoClicar={(resp) => setLista(listaImpedimentos({ responsabilidade: resp }, rotuloResponsabilidade(resp)))} />
          )}
        </Card>
        <Card titulo="Maiores categorias de impedimento">
          {!carregado ? carregando : (
            <BarrasRanking vazio="Nenhum impedimento registrado ainda."
              linhas={categorias.map((cat, i) => ({
                chave: String(i), nome: rotuloCategoria(cat), total: cat.total, titulo: `Ver impedimentos ${rotuloCategoria(cat)}`,
              }))}
              aoClicar={(i) => {
                const cat = categorias[Number(i)];
                setLista(listaImpedimentos({ responsabilidade: cat.responsabilidade, categoria: cat.categoria }, rotuloCategoria(cat)));
              }} />
          )}
        </Card>
        <Card titulo="Clientes com mais atraso por impedimento">
          {!carregado ? carregando : (
            <TabelaClientes rotuloDias="Impedimento" textoDias={(n) => `${n} dia${sufixoPlural(n)}`}
              vazio="Nenhum cliente com impedimento ativo no momento."
              linhas={(imp.clientes_mais_atrasados || []).map((c, i) => linhaCliente(c, i, c.dias))} />
          )}
        </Card>
        <Card titulo="Perto do vencimento sem ter percebido valor">
          {!carregado ? carregando : (
            <TabelaClientes rotuloDias="Vencimento" textoDias={textoVencimento}
              vazio="Nenhum cliente perto do vencimento sem ter percebido valor."
              linhas={(ativ.clientes_proximos_vencimento_sem_valor || []).map((c, i) => linhaCliente(c, i, c.dias_para_vencimento))} />
          )}
        </Card>

        <Card titulo="Ativação e prevenção de churn">
          <Metricas>
            <Metrica rotulo="Já perceberam valor" valor={v(`${ativ.clientes_com_primeiro_valor ?? 0} de ${ativ.total_clientes ?? 0}`)} />
            <Metrica rotulo="Taxa de ativação" valor={v(`${ativ.taxa_ativacao_pct ?? 0}%`)} />
            <Metrica rotulo="Tempo médio até o 1º valor" valor={v(dias(ativ.tempo_medio_primeiro_valor_dias))} />
          </Metricas>
        </Card>
        <Card titulo="Envelhecimento da carteira" sub="Clientes ativos por tempo em implantação">
          {clientes === null ? carregando
            : !env.total ? <EstadoCard tipo="vazio" texto="Nenhum cliente ativo com data de início registrada." />
            : <BarraDistribuicao total={env.total}
                itens={env.faixas.map((f, i) => ({ chave: String(i), rotulo: f.rotulo, qtd: f.qtd, cor: TONS_FAIXA[i] }))} />}
        </Card>
      </GradePaineis>

      {lista && <ModalLista def={lista} aoFechar={() => setLista(null)} />}
    </PaginaDashboard>
  );
}
