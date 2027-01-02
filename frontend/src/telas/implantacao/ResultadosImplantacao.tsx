import { useState, type ReactNode } from "react";
import { EstadoCard } from "../../componentes/Card";
import { IndicadorClicavel } from "../../componentes/Dashboard";
import { LinhaMensal } from "../../componentes/Graficos";
import { BarraDistribuicao } from "../../componentes/Painel";
import { Segmentado } from "../../componentes/Segmentado";
import type { Carga } from "./cargaPainel";
import { rotuloResponsabilidade, sufixoPlural } from "./dadosDashboardImplantacao";
import {
  faixaDoPeriodo, naMetaDoMes, ordenarRanking, PERIODOS, pontosDaSerie, textoAjuste, textoDias,
  type CausaImpedimento, type ObjetivoRanking, type Periodo, type RespostaResultados, type VisaoRanking,
} from "./dadosPainelImplantacao";
import { listaImpedimentos, listaObjetivo } from "./listasImplantacao";
import { ModalLista, type DefLista } from "./ModalLista";

// Dashboard de Implantação, última parte: resultados dos últimos 30 dias, 90 dias ou
// 12 meses. O período vale só daqui para baixo; as listas que abrem, não.

// Quantos aparecem com a lista fechada (--itens, no CSS).
const OBJETIVOS = 6;
const CAUSAS = 5;
const VISOES: { valor: VisaoRanking; rotulo: string }[] = [
  { valor: "usados", rotulo: "Mais usados" }, { valor: "demorados", rotulo: "Mais demorados" },
  { valor: "atrasados", rotulo: "Mais atrasados" }, { valor: "menos_concluidos", rotulo: "Menos concluídos" },
];
const RANKING_VAZIO: Partial<Record<VisaoRanking, string>> = {
  demorados: "Nenhum objetivo concluído com data no período.", atrasados: "Nenhum objetivo atrasado.",
};
const RESPONSAVEIS = ["cliente", "systemsat", "terceiro"];
type Abrir = (l: DefLista<any>) => void;

// Título e primeiros itens numa parte, o resto e o botão em outra: as duas listas
// dividem as mesmas linhas da grade, e abrir uma não mexe na outra.
function ListaQueAbre({ classe, titulo, topo, vazio, itens, cabem }: {
  classe: string; titulo: string; topo: ReactNode; vazio: string; itens: ReactNode[]; cabem: number;
}) {
  const [aberta, setAberta] = useState(false);
  const sobram = itens.length > cabem;
  return (
    <section className={classe} aria-label={titulo}>
      <div className="dimp-base">
        {topo}
        <ol className="dimp-lista">{itens.length ? itens.slice(0, cabem) : <li><EstadoCard tipo="vazio" texto={vazio} /></li>}</ol>
      </div>
      <div className="dimp-resto">
        {aberta && sobram && <ol className="dimp-lista" start={cabem + 1}>{itens.slice(cabem)}</ol>}
        {sobram && (
          <button type="button" className="dimp-link" aria-expanded={aberta} onClick={() => setAberta((a) => !a)}>
            {aberta ? "Ver menos" : `Ver todos (${itens.length})`}
          </button>
        )}
      </div>
    </section>
  );
}

function PrimeiroValor({ dados }: { dados: RespostaResultados }) {
  const { media_dias: media, meta_dias: meta, serie } = dados.primeiro_valor;
  const impl = dados.implantacoes;
  const pontos = pontosDaSerie(serie);
  const valores = pontos.flatMap((p) => p.media_dias ?? []);
  // Folga em cima e embaixo para os números dos pontos.
  const [menor, maior] = [Math.min(meta, ...valores), Math.max(meta, ...valores)];
  const folga = Math.max(3, (maior - menor) * 0.2);
  return (
    <div className="dimp-valor">
      <figure className="dimp-grafico" aria-label={`Dias até o primeiro valor por mês, com meta de ${meta}`}>
        {!valores.length ? <EstadoCard tipo="vazio" texto="Nenhum primeiro valor nos últimos 12 meses." /> : (
          <>
            <LinhaMensal dados={pontos} chave="media_dias" cor="var(--crm-marca-solid)" nome="Até o primeiro valor"
              dominio={[menor - folga, maior + folga]} simples
              faixa={faixaDoPeriodo(pontos, dados.de, dados.ate)} referencia={{ valor: meta, rotulo: `meta ${meta}` }}
              detalhe={(p) => p.detalhe} subEixo={naMetaDoMes} />
            <p>Abaixo de cada mês, quantos clientes ficaram na meta.</p>
            <ul className="sr-only">{pontos.map((p) => <li key={p.mes}>{p.detalhe}</li>)}</ul>
          </>
        )}
      </figure>
      <dl className="dimp-numeros">
        <div><dd>{media === null ? "–" : textoDias(media)}</dd><dt>até o primeiro valor, em média</dt></div>
        <div><dd>{impl.iniciadas}</dd><dt>implantações iniciadas</dt></div>
        <div>
          <dd>{impl.concluidas}</dd><dt>implantações concluídas</dt>
          {impl.ajuste_em_massa > 0 && <dd className="dimp-nota">{textoAjuste(impl.ajuste_em_massa)}</dd>}
        </div>
        <div><dd>{impl.tempo_medio_dias === null ? "–" : textoDias(impl.tempo_medio_dias)}</dd><dt>da entrada à conclusão, em média</dt></div>
      </dl>
    </div>
  );
}

function Ranking({ lista, abrir }: { lista: ObjetivoRanking[]; abrir: Abrir }) {
  const [visao, setVisao] = useState<VisaoRanking>("usados");
  const demorados = visao === "demorados";
  const itens = ordenarRanking(lista, visao);
  const maior = Math.max(1, ...itens.map((i) => i.tempo_medio_dias ?? 0));
  return (
    <ListaQueAbre classe={`dimp-ranking dimp-ranking-${visao === "usados" ? "info" : "atencao"}`} titulo="Ranking de objetivos" cabem={OBJETIVOS}
      topo={(
        <div className="dimp-topo">
          <h3>Ranking de objetivos</h3>
          <Segmentado rotulo="Ordenar objetivos" opcoes={VISOES} valor={visao} aoMudar={setVisao} />
        </div>
      )}
      vazio={RANKING_VAZIO[visao] ?? "Nenhum objetivo em andamento ou concluído no período."}
      itens={itens.map((o, i) => (
        <li key={o.nome}>
          <button type="button" title={`Ver clientes com o objetivo ${o.nome}`} onClick={() => abrir(listaObjetivo(o.nome))}>
            <span className="dimp-posicao">#{i + 1}</span>
            <span className="dimp-ranking-meio">
              <strong>{o.nome}</strong>
              <span className="dimp-progresso" aria-hidden="true">
                <span style={{ width: `${demorados ? ((o.tempo_medio_dias ?? 0) / maior) * 100 : o.pct_conclusao}%` }} />
              </span>
              <small>
                <span>Usado {o.usados}x</span>
                {o.tempo_medio_dias !== null && <span>{textoDias(o.tempo_medio_dias)} em média</span>}
                <span>{o.usados - o.concluidos} em andamento</span>
                {o.atrasados > 0 && <span className="dimp-atrasados">{o.atrasados} atrasado{sufixoPlural(o.atrasados)}</span>}
              </small>
            </span>
            <span className="dimp-ranking-valor">
              <strong>{demorados ? textoDias(o.tempo_medio_dias ?? 0) : `${o.pct_conclusao}%`}</strong>
              <small>{o.concluidos}/{o.usados} concluídos</small>
            </span>
          </button>
        </li>
      ))} />
  );
}

function Causas({ causas, dias, abrir }: { causas: CausaImpedimento[]; dias: Record<string, number>; abrir: Abrir }) {
  const [filtro, setFiltro] = useState("");
  const lista = causas.filter((c) => !filtro || c.responsabilidade === filtro);
  const maior = Math.max(1, ...causas.map((c) => c.dias_parados));
  const responsaveis = RESPONSAVEIS.map((r) => ({
    chave: r, rotulo: rotuloResponsabilidade(r), qtd: dias[r] ?? 0, cor: `var(--impl-resp-${r})`,
  }));
  return (
    <ListaQueAbre classe="dimp-causas" titulo="O que mais trava" cabem={CAUSAS}
      topo={(
        <>
          <div className="dimp-topo"><h3>O que mais trava</h3></div>
          <p>Dias parados por causa, somando todos os clientes do período.</p>
          <BarraDistribuicao semLegenda itens={responsaveis} total={responsaveis.reduce((s, r) => s + r.qtd, 0)} />
          <div className="dimp-responsaveis" role="group" aria-label="Filtrar por responsável">
            {responsaveis.map((r) => (
              <IndicadorClicavel key={r.chave} tamanho="pequeno" tom="info" marcador={r.cor} rotulo={r.rotulo} valor={textoDias(r.qtd)}
                vazio={!r.qtd} selecionado={filtro === r.chave} aoClicar={() => setFiltro(filtro === r.chave ? "" : r.chave)} />
            ))}
          </div>
        </>
      )}
      vazio="Nenhum dia parado no período."
      itens={lista.map((c) => {
        const responsavel = rotuloResponsabilidade(c.responsabilidade);
        return (
          <li key={`${c.causa}-${c.responsabilidade}`}>
            <button type="button" title={`Ver impedimentos: ${c.causa} (${responsavel})`}
              onClick={() => abrir(listaImpedimentos(c.causa, c.responsabilidade))}>
              <span className="dimp-causa-topo"><span>{c.causa}</span><strong>{textoDias(c.dias_parados)}</strong></span>
              <span className="dimp-progresso" aria-hidden="true"><span style={{ width: `${(c.dias_parados / maior) * 100}%` }} /></span>
              <small>{responsavel}, {c.clientes} cliente{sufixoPlural(c.clientes)}</small>
            </button>
          </li>
        );
      })} />
  );
}

export function ResultadosImplantacao({ carga, periodo, aoMudarPeriodo }: {
  carga: Carga<RespostaResultados>; periodo: Periodo; aoMudarPeriodo: (p: Periodo) => void;
}) {
  const [lista, setLista] = useState<DefLista<any> | null>(null);
  const { dados, erro, carregando, recarregar } = carga;
  let corpo: ReactNode = <EstadoCard tipo="carregando" />;
  if (dados) {
    corpo = (
      <div className="dimp-resultados" aria-busy={carregando}>
        <PrimeiroValor dados={dados} />
        <div className="dimp-dupla">
          <Ranking lista={dados.ranking_objetivos} abrir={setLista} />
          <Causas causas={dados.causas_impedimento} dias={dados.dias_por_responsavel} abrir={setLista} />
        </div>
      </div>
    );
  } else if (erro && !carregando) {
    corpo = (
      <>
        <EstadoCard tipo="erro" texto={`Não foi possível carregar os resultados: ${erro}`} />
        <button type="button" className="dimp-link" onClick={recarregar}>Tentar de novo</button>
      </>
    );
  }
  return (
    <section className="dimp-parte" aria-label="Resultados">
      <div className="dimp-topo">
        <h2>Estamos entregando valor mais rápido?</h2>
        <Segmentado rotulo="Período" opcoes={PERIODOS} valor={periodo} aoMudar={aoMudarPeriodo} />
      </div>
      {corpo}
      {lista && <ModalLista def={lista} aoFechar={() => setLista(null)} />}
    </section>
  );
}
