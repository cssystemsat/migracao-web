import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { api, ErroApi } from "../../api";
import { LinhaClicavel } from "./comum";
import type { Coluna } from "../../componentes/Tabela";
import { StatTile } from "../../componentes/Painel";
import {
  calcularPeriodo, dias, envelhecimento, pctObjetivosConcluidos, PERIODOS, queryPeriodo, rotuloResponsabilidade,
  sufixoPlural, textoTtfv, textoVencimento, type DadosDashboard, type ItemRanking, type Periodo, type TipoPeriodo,
} from "./dadosDashboardImplantacao";
import { dataBr, type ClienteMarcos } from "./marcos";
import { ModalLista, type DefLista } from "./ModalLista";
import { irParaFicha } from "../../acoesApp";
import { guardarImplantacaoClientesCache } from "../../casca/listasClientes";

// Onboarding → Dashboard de Implantação (React desde 2026-12-21; antes
// static/js/dashboard.js, carregarDashboardImplantacao). Mesmas rotas e
// classes (.di-*, .stat-tile, .insight-card). Tiles "Objetivos atrasados" e
// "Implantações concluídas (por objetivos)", rankings e impedimentos abrem
// listas de detalhamento (ModalLista); clicar num cliente abre a Ficha.

// Período (botões e datas) fica guardado enquanto a página está aberta.
let tipoGuardado: TipoPeriodo = "tudo";
let periodoGuardado: Periodo = { de: null, ate: null };

const erroTexto = (e: unknown) => (e instanceof ErroApi || e instanceof Error ? e.message : String(e));
const traco = (v: unknown) => (v === null || v === undefined || v === "" ? "-" : String(v));

function Resumo({ itens }: { itens: [string, ReactNode][] }) {
  return (
    <div className="di-objetivos-resumo">
      {itens.map(([rotulo, valor]) => (
        <div key={rotulo} className="di-objetivos-resumo-item">
          <span className="di-objetivos-resumo-label">{rotulo}</span>
          <span className="di-objetivos-resumo-valor">{valor}</span>
        </div>
      ))}
    </div>
  );
}

function RankingVazio({ icone, children }: { icone: string; children: ReactNode }) {
  return (
    <div className="di-ranking-vazio">
      <span className="material-symbols-outlined" aria-hidden="true">{icone}</span>
      <span>{children}</span>
    </div>
  );
}

function RankingObjetivos({ lista, vazio, tempo, aoAbrir }: {
  lista?: ItemRanking[]; vazio: string; tempo?: boolean; aoAbrir: (nome: string) => void;
}) {
  if (!lista?.length) return <div className="di-ranking"><RankingVazio icone={tempo ? "schedule" : "checklist"}>{vazio}</RankingVazio></div>;
  const maiorTempo = tempo ? Math.max(...lista.map((i) => i.tempo_medio_dias || 0), 1) : 0;
  return (
    <div className="di-ranking">
      {lista.map((item, i) => {
        const pct = item.pct_conclusao ?? 0;
        const largura = tempo ? Math.round(((item.tempo_medio_dias || 0) / maiorTempo) * 100) : pct;
        const classeBarra = tempo ? " tempo" : pct >= 100 ? " completa" : "";
        return (
          <LinhaClicavel key={item.nome} className="di-ranking-linha" aoClicar={() => aoAbrir(item.nome)}
            rotulo={`Ver clientes com o objetivo ${item.nome}`}>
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
              <span className="di-ranking-valor">{tempo ? `${item.tempo_medio_dias} dias` : `${pct}%`}</span>
              <span className="di-ranking-valor-sub">{item.concluidos}/{item.usados} concluídos</span>
            </span>
          </LinhaClicavel>
        );
      })}
    </div>
  );
}

function ListaClientes({ itens, vazio }: { itens: { chave: string; idcentral?: string; nome: string; dias: string }[]; vazio: string }) {
  if (!itens.length) return <p className="placeholder">{vazio}</p>;
  return (
    <div className="lista-atrasados">
      {itens.map((i) => (
        <LinhaClicavel key={i.chave} className="lista-atrasados-item" rotulo={`Abrir ${i.nome}`}
          aoClicar={i.idcentral ? () => irParaFicha(i.idcentral!) : undefined}>
          <span className="lista-atrasados-nome">{i.nome}</span>
          <span className="lista-atrasados-dias">{i.dias}</span>
        </LinhaClicavel>
      ))}
    </div>
  );
}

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
  const [custom, setCustom] = useState<Periodo>(tipoGuardado === "custom" ? periodoGuardado : { de: null, ate: null });
  const [dados, setDados] = useState<DadosDashboard | null>(null);
  const [erro, setErro] = useState("");
  const [clientes, setClientes] = useState<ClienteMarcos[]>([]);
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
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  const escolherTipo = (t: TipoPeriodo) => {
    setTipo(t);
    if (t !== "custom") setPeriodo(calcularPeriodo(t));
  };
  const aplicarCustom = () => {
    if (!custom.de && !custom.ate) return;
    setPeriodo({ de: custom.de || null, ate: custom.ate || null });
  };

  const env = useMemo(() => envelhecimento(clientes), [clientes]);
  const d: DadosDashboard = dados ?? { ok: false };
  const imp = d.impedimentos || {};
  const ativ = d.ativacao || {};
  const respEntradas = Object.entries(imp.por_responsabilidade || {});
  const maiorResp = Math.max(...respEntradas.map(([, v]) => v.total), 1);
  const categorias = imp.ranking_categorias || [];
  const maiorCategoria = Math.max(...categorias.map((c) => c.total), 1);
  const carregado = dados !== null;
  const v = <T,>(x: T | undefined | null) => (carregado && x != null ? x : "–");

  return (
    <>
      <div className="di-periodo">
        <span className="di-periodo-label">Período</span>
        <div className="di-periodo-botoes" role="group" aria-label="Selecionar período">
          {PERIODOS.map((p) => (
            <button key={p.valor} type="button" className={`di-periodo-btn${tipo === p.valor ? " ativo" : ""}`}
              aria-pressed={tipo === p.valor} onClick={() => escolherTipo(p.valor)}>{p.rotulo}</button>
          ))}
        </div>
        {tipo === "custom" && (
          <div className="di-periodo-custom">
            <input type="date" aria-label="Data inicial do período" value={custom.de || ""}
              onChange={(e) => setCustom((c) => ({ ...c, de: e.target.value || null }))} />
            <span>até</span>
            <input type="date" aria-label="Data final do período" value={custom.ate || ""}
              onChange={(e) => setCustom((c) => ({ ...c, ate: e.target.value || null }))} />
            <button type="button" className="btn-secondary" onClick={aplicarCustom}>Aplicar</button>
          </div>
        )}
      </div>

      {erro && <p className="placeholder erro">Erro: {erro}</p>}

      <div className="dashboard-tiles">
        <StatTile rotulo="Clientes em implantação (ativos)" valor={v(d.implantacao_ativos)} cor="var(--crm-atencao-solid)" />
        <StatTile rotulo="Implantações iniciadas no período" valor={v(d.implantacoes_iniciadas_periodo)} cor="var(--crm-marca-solid)" />
      </div>
      <div className="dashboard-tiles">
        <StatTile rotulo="Tempo médio de implantação (concluídas)" valor={carregado ? dias(d.tempo_medio_implantacao_dias) : "–"}
          cor="var(--crm-info-solid)" sub={d.tempo_medio_implantacao_amostra
            ? `${d.tempo_medio_implantacao_amostra} cliente${sufixoPlural(d.tempo_medio_implantacao_amostra)}` : undefined} />
        <div className="stat-tile stat-tile-destaque" style={{ "--tile-accent": "var(--crm-sucesso-solid)" } as CSSProperties}>
          <div className="stat-tile-label">TTFV — Time to First Value</div>
          <div className="stat-tile-valor">{carregado ? dias(d.ttfv_tempo_medio_dias) : "–"}</div>
          {carregado && <div className="stat-tile-sub">{textoTtfv(d)}</div>}
        </div>
        <LinhaClicavel className="stat-tile stat-tile-clicavel" estilo={{ "--tile-accent": "var(--crm-atencao-solid)" } as CSSProperties}
          aoClicar={() => setLista(LISTA_ATRASADOS)} rotulo={`Objetivos atrasados: ${v(d.total_objetivos_atrasados)}. Ver lista`}>
          <div className="stat-tile-label">Objetivos atrasados (do prazo individual)</div>
          <div className="stat-tile-valor">{v(d.total_objetivos_atrasados)}</div>
        </LinhaClicavel>
        <LinhaClicavel className="stat-tile stat-tile-clicavel" estilo={{ "--tile-accent": "var(--crm-sucesso-solid)" } as CSSProperties}
          aoClicar={() => setLista(listaConcluidos(periodo))}
          rotulo={`Implantações concluídas por objetivos: ${v(d.implantacoes_concluidas_por_objetivos)}. Ver lista`}>
          <div className="stat-tile-label">Implantações concluídas (por objetivos)</div>
          <div className="stat-tile-valor">{v(d.implantacoes_concluidas_por_objetivos)}</div>
        </LinhaClicavel>
      </div>

      <div className="dashboard-insights">
        <div className="insight-card">
          <h3>Objetivos</h3>
          <div className="di-objetivo-universal">
            <h4 className="di-ranking-titulo">Objetivo "Implantação"</h4>
            <Resumo itens={[
              ["Tempo médio pra implantação", carregado ? dias(d.universal_tempo_medio_dias) : "–"],
              ["Clientes com objetivo concluído", carregado ? `${d.universal_concluidos ?? 0} de ${d.universal_total ?? 0}` : "–"],
              ["Clientes com objetivo atrasado", carregado ? d.universal_atrasados ?? 0 : "–"],
            ]} />
          </div>
          <h4 className="di-ranking-titulo">Objetivos Gerais</h4>
          <Resumo itens={[
            ["% de objetivos concluídos", carregado ? `${pctObjetivosConcluidos(d)}%` : "–"],
            ["Tempo médio de conclusão", carregado ? dias(d.tempo_medio_conclusao_objetivo_dias) : "–"],
            ["Progresso médio por cliente", carregado ? `${d.progresso_medio_por_cliente}%` : "–"],
          ]} />
          {!!d.total_objetivos_sem_data_retroativa && (
            <p className="placeholder di-objetivos-aviso-legado">
              {d.total_objetivos_sem_data_retroativa} objetivo(s) concluído(s) antes do controle de data — fora das médias de tempo.
            </p>
          )}
          <h4 className="di-ranking-titulo">Ranking dos objetivos mais recorrentes</h4>
          <RankingObjetivos lista={d.ranking_objetivos} aoAbrir={(n) => setLista(listaObjetivo(n))}
            vazio="Nenhum objetivo cadastrado nos clientes de Implantação ainda." />
          <h4 className="di-ranking-titulo">Objetivos com maior tempo médio de conclusão</h4>
          <RankingObjetivos lista={d.objetivos_maior_tempo} tempo aoAbrir={(n) => setLista(listaObjetivo(n))}
            vazio="Ainda não há objetivos com tempo de conclusão suficiente pra calcular." />
        </div>
      </div>

      <div className="dashboard-insights">
        <div className="insight-card">
          <h3>Impedimentos e gargalos</h3>
          <Resumo itens={[
            ["Impedimentos ativos", carregado ? imp.total_ativos ?? 0 : "–"],
            ["Tempo médio de resolução", carregado ? dias(imp.tempo_medio_resolucao_dias) : "–"],
          ]} />
          <h4 className="di-ranking-titulo">Por responsabilidade</h4>
          <div className="di-ranking">
            {!respEntradas.some(([, x]) => x.total > 0)
              ? <div className="di-ranking-vazio">Nenhum impedimento registrado ainda.</div>
              : respEntradas.map(([resp, x]) => (
                <LinhaClicavel key={resp} className="di-ranking-linha di-ranking-linha-simples"
                  rotulo={`Ver impedimentos de responsabilidade ${rotuloResponsabilidade(resp)}`}
                  aoClicar={() => setLista(listaImpedimentos({ responsabilidade: resp }, rotuloResponsabilidade(resp)))}>
                  <span className="di-ranking-nome">{rotuloResponsabilidade(resp)}</span>
                  <span className="di-ranking-barra"><span className="di-ranking-barra-fill" style={{ width: `${(x.total / maiorResp) * 100}%` }} /></span>
                  <span className="di-ranking-valor">{x.total} ({x.ativos} ativo{sufixoPlural(x.ativos)})</span>
                </LinhaClicavel>
              ))}
          </div>
          <h4 className="di-ranking-titulo">Maiores categorias de impedimento</h4>
          <div className="di-ranking">
            {!categorias.length
              ? <div className="di-ranking-vazio">Nenhum impedimento registrado ainda.</div>
              : categorias.map((cat, i) => {
                const rotulo = `${cat.categoria} (${rotuloResponsabilidade(cat.responsabilidade)})`;
                return (
                  <LinhaClicavel key={`${cat.responsabilidade}|${cat.categoria}`} className="di-ranking-linha"
                    rotulo={`Ver impedimentos ${rotulo}`}
                    aoClicar={() => setLista(listaImpedimentos({ responsabilidade: cat.responsabilidade, categoria: cat.categoria }, rotulo))}>
                    <span className="di-ranking-posicao">#{i + 1}</span>
                    <span className="di-ranking-corpo">
                      <span className="di-ranking-nome">{rotulo}</span>
                      <span className="di-ranking-barra"><span className="di-ranking-barra-fill" style={{ width: `${(cat.total / maiorCategoria) * 100}%` }} /></span>
                    </span>
                    <span className="di-ranking-valor">{cat.total}</span>
                  </LinhaClicavel>
                );
              })}
          </div>
        </div>
        <div className="insight-card">
          <h3>Clientes com mais atraso por impedimento</h3>
          <ListaClientes vazio="Nenhum cliente com impedimento ativo no momento."
            itens={(imp.clientes_mais_atrasados || []).map((c, i) => ({
              chave: `${c.idcentral}-${i}`, idcentral: c.idcentral, nome: c.cliente_nome || c.idcentral || "(sem nome)",
              dias: `${c.dias} dia${sufixoPlural(c.dias)} de impedimento`,
            }))} />
        </div>
      </div>

      <div className="dashboard-insights">
        <div className="insight-card">
          <h3>Ativação e prevenção de churn</h3>
          <Resumo itens={[
            ["Já perceberam valor", carregado ? `${ativ.clientes_com_primeiro_valor ?? 0} de ${ativ.total_clientes ?? 0}` : "–"],
            ["Taxa de ativação", carregado ? `${ativ.taxa_ativacao_pct ?? 0}%` : "–"],
            ["Tempo médio até o 1º valor", carregado ? dias(ativ.tempo_medio_primeiro_valor_dias) : "–"],
          ]} />
        </div>
        <div className="insight-card">
          <h3>Perto do vencimento sem ter percebido valor</h3>
          <ListaClientes vazio="Nenhum cliente perto do vencimento sem ter percebido valor."
            itens={(ativ.clientes_proximos_vencimento_sem_valor || []).map((c, i) => ({
              chave: `${c.idcentral}-${i}`, idcentral: c.idcentral, nome: c.cliente_nome || c.idcentral || "(sem nome)",
              dias: textoVencimento(c.dias_para_vencimento),
            }))} />
        </div>
      </div>

      <div className="dashboard-insights">
        <div className="insight-card">
          <h3>Envelhecimento da carteira (clientes ativos)</h3>
          {!env.total ? <p className="placeholder">Nenhum cliente ativo com data de início registrada.</p> : (
            <div className="di-ranking">
              {env.faixas.map((f) => (
                <div key={f.rotulo} className="di-ranking-linha">
                  <span className="di-ranking-nome">{f.rotulo}</span>
                  <span className="di-ranking-barra"><span className="di-ranking-barra-fill" style={{ width: `${(f.qtd / env.total) * 100}%` }} /></span>
                  <span className="di-ranking-valor">{f.qtd} cliente{sufixoPlural(f.qtd)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {lista && <ModalLista def={lista} aoFechar={() => setLista(null)} />}
    </>
  );
}
