import { useState } from "react";
import { Card, EstadoCard, ItemLista, LinkCard, Metrica, Metricas, SecaoCard } from "../../componentes/Card";
import { dataCurta, formatarNumero } from "../evolucao-ficha/dados";
import type { PeriodoUrs } from "../evolucao-ficha/dados";
import {
  PRIORIDADE_CHAMADO, categoriaNps, comSinal, dataHoraBr, dataMedicao, descontosHealth, pctPt, rotuloPeriodo,
  subtituloHealthCard, textoSemDadosHealth,
} from "./dados";
import type {
  Assincrono, Avaliacao, Chamado, CrescimentoUrs, GrupoInfoVM, Health, InfoVM, Urs,
} from "./tipos";

// --- Chamados abertos (SSX Desk) ---------------------------------------------

function LinhaChamado({ chamado }: { chamado: Chamado }) {
  const [aberto, setAberto] = useState(false);
  const prioridade = chamado.priority ? PRIORIDADE_CHAMADO[chamado.priority] : null;
  const info = [chamado.category, chamado.ticketNumber ? `#${chamado.ticketNumber}` : null, dataHoraBr(chamado.createdAt)]
    .filter(Boolean).join(" · ");
  return (
    <div className="vg-chamado">
      <ItemLista titulo={chamado.title || "(sem título)"} aoClicar={() => setAberto((v) => !v)}
        direita={
          <span className="vg-chamado-meta">
            {chamado.priority ? (
              <span className={`vg-chamado-prioridade${prioridade ? ` ${prioridade}` : ""}`} title={`Prioridade: ${chamado.priority}`} />
            ) : null}
            {chamado.status}
          </span>
        } />
      {aberto ? (
        <div className="vg-chamado-detalhe">
          {info ? <span className="vg-chamado-info">{info}</span> : null}
          {chamado.description ? <p className="vg-chamado-descricao">{chamado.description}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

export function CardChamados({ estado }: { estado: Assincrono<{ abertos: Chamado[] }> }) {
  const lista = estado && estado !== "erro" ? estado.abertos : null;
  return (
    <Card titulo="Chamados abertos" contador={lista ? lista.length : null} className="vg-chamados">
      {estado === null ? <EstadoCard tipo="carregando" /> : null}
      {estado === "erro" ? <EstadoCard tipo="erro" texto="Não foi possível carregar os chamados do SSX Desk agora." /> : null}
      {lista && !lista.length ? <EstadoCard tipo="vazio" texto="Nenhum chamado em aberto." /> : null}
      {lista?.length ? <div className="vg-lista">{lista.map((c, i) => <LinhaChamado key={c.ticketNumber ?? i} chamado={c} />)}</div> : null}
    </Card>
  );
}

// --- Avaliações NPS (Wootric) -------------------------------------------------

const NPS_POR_PAGINA = 5;

export function CardNps({ estado }: { estado: Assincrono<Avaliacao[]> }) {
  const [pagina, setPagina] = useState(0);
  const lista = estado && estado !== "erro" ? estado : null;
  const totalPaginas = lista ? Math.max(1, Math.ceil(lista.length / NPS_POR_PAGINA)) : 1;
  const atual = Math.min(pagina, totalPaginas - 1);
  const itens = lista ? lista.slice(atual * NPS_POR_PAGINA, (atual + 1) * NPS_POR_PAGINA) : [];
  return (
    <Card titulo="Avaliações NPS" contador={lista?.length ? lista.length : null} className="vg-nps"
      rodape={totalPaginas > 1 ? (
        <span className="vg-paginacao">
          <LinkCard aoClicar={() => setPagina(Math.max(0, atual - 1))}>← Anterior</LinkCard>
          <span>Página {atual + 1} de {totalPaginas}</span>
          <LinkCard aoClicar={() => setPagina(Math.min(totalPaginas - 1, atual + 1))}>Próxima →</LinkCard>
        </span>
      ) : undefined}>
      {estado === null ? <EstadoCard tipo="carregando" /> : null}
      {estado === "erro" ? <EstadoCard tipo="erro" texto="Não foi possível carregar as avaliações da Wootric agora." /> : null}
      {lista && !lista.length ? <EstadoCard tipo="vazio" texto="Cliente nunca avaliou" /> : null}
      {itens.length ? (
        <div className="vg-lista">
          {itens.map((a, i) => (
            <div key={`${a.created_at}-${i}`} className={`vg-nps-item vg-nps-${categoriaNps(a.score)}`}>
              <div className="vg-nps-topo">
                <span className="vg-nps-score">{a.score}<span className="vg-nps-de">/10</span></span>
                <span className="vg-nps-data">{dataHoraBr(a.created_at) || "Data não informada"}</span>
              </div>
              <p className="vg-nps-comentario">{(a.text || "").trim() || "O cliente não deixou comentário."}</p>
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  );
}

// --- Health Score -------------------------------------------------------------

const TOM_HEALTH = { verde: "bom", ambar: "atencao", vermelho: "ruim" } as const;

export function CardHealth({ estado }: { estado: Assincrono<Health> }) {
  const h = estado && estado !== "erro" ? estado : null;
  const descontos = h ? descontosHealth(h) : [];
  const semDados = h ? textoSemDadosHealth(h) : null;
  return (
    <Card titulo="Health Score" direita={h ? subtituloHealthCard(h) : undefined} className="vg-health">
      {estado === null ? <EstadoCard tipo="carregando" texto="Calculando..." /> : null}
      {estado === "erro" ? <EstadoCard tipo="erro" texto="Não foi possível calcular o Health Score agora." /> : null}
      {h ? (
        <>
          <Metrica grande valor={<>{h.score}<span className="vg-health-de"> / 100 pts</span></>} tom={TOM_HEALTH[h.cor]} />
          <p className="vg-health-porque">
            {descontos.length ? descontos.map((f, i) => (
              <span key={f.chave}>{i ? " · " : ""}<strong>−{f.desconto}</strong> {f.texto}</span>
            )) : "Nenhum fator descontou pontos."}
          </p>
          {semDados ? <p className="vg-health-sem-dados">{semDados}</p> : null}
        </>
      ) : null}
    </Card>
  );
}

// --- URs ----------------------------------------------------------------------

const PERIODOS_URS: PeriodoUrs[] = [7, 30, 90, "tudo"];

function DataMedicao({ iso }: { iso: string }) {
  const m = dataMedicao(iso);
  return <span className={m.antiga ? "vg-data-antiga" : undefined}>{m.texto}</span>;
}

export function CardUrs({ estado, crescimento, periodo, aoTrocarPeriodo }: {
  estado: Assincrono<Urs>; crescimento: Assincrono<CrescimentoUrs>; periodo: PeriodoUrs;
  aoTrocarPeriodo: (p: PeriodoUrs) => void;
}) {
  const u = estado && estado !== "erro" ? estado : null;
  const com = u?.comunicacao ?? null;
  const base = u?.base ?? null;
  return (
    <Card titulo="URs" className="vg-urs">
      {estado === null ? <EstadoCard tipo="carregando" /> : null}
      {estado === "erro" ? <EstadoCard tipo="erro" texto="Não foi possível carregar as URs agora." /> : null}
      {u && !com && !base ? <EstadoCard tipo="vazio" texto="Sem medição de URs" /> : null}
      {com ? <SecaoComunicacao com={com} /> : null}
      {base ? (
        <SecaoCard titulo="Base" direita={<DataMedicao iso={base.data} />}>
          <p className="vg-urs-base">
            {formatarNumero(base.qtd_atual)} URs
            {base.dif_7d !== null ? (
              <span className={`vg-urs-variacao${base.dif_7d > 0 ? " sobe" : base.dif_7d < 0 ? " desce" : ""}`}>
                {" · 7 dias "}{base.dif_7d > 0 ? "↑" : base.dif_7d < 0 ? "↓" : "→"} {comSinal(base.dif_7d)}
                {base.pct_7d !== null ? ` (${base.pct_7d.toLocaleString("pt-BR")}%)` : ""}
              </span>
            ) : null}
          </p>
        </SecaoCard>
      ) : null}
      {com ? (
        <SecaoCard titulo="Crescimento da base x real" direita={
          <span className="vg-periodos" role="group" aria-label="Período">
            {PERIODOS_URS.map((p) => (
              <button key={p} type="button" className={p === periodo ? "ativo" : undefined} aria-pressed={p === periodo}
                onClick={() => { if (p !== periodo) aoTrocarPeriodo(p); }}>{rotuloPeriodo(p)}</button>
            ))}
          </span>
        }>
          <Crescimento c={crescimento} />
        </SecaoCard>
      ) : null}
    </Card>
  );
}

function SecaoComunicacao({ com }: { com: Urs["comunicacao"] & object }) {
  // Desatualizadas negativo = mais atualizadas que o total: mostra como veio, com aviso.
  const negativo = com.desatualizadas < 0;
  const pct = com.total ? (com.desatualizadas / com.total) * 100 : null;
  return (
    <SecaoCard titulo="Comunicação" direita={<DataMedicao iso={com.data} />}>
      <Metricas>
        <Metrica valor={formatarNumero(com.total - com.desatualizadas)} rotulo="atualizadas" />
        <Metrica valor={negativo ? comSinal(com.desatualizadas) : formatarNumero(com.desatualizadas)}
          rotulo="desatualizadas" tom={negativo ? "ruim" : "neutro"} />
        <Metrica valor={pct === null ? "—" : pctPt(pct)} rotulo="desatualizadas (%)" tom={negativo ? "ruim" : "neutro"} />
      </Metricas>
      {negativo ? (
        <p className="vg-aviso">
          Mais URs atualizadas ({formatarNumero(com.total - com.desatualizadas)}) do que o total da base
          ({formatarNumero(com.total)}): possível exclusão de URs nessa data.
        </p>
      ) : null}
    </SecaoCard>
  );
}

function Crescimento({ c }: { c: Assincrono<CrescimentoUrs> }) {
  if (c === null) return <EstadoCard tipo="carregando" />;
  if (c === "erro") return <EstadoCard tipo="erro" texto="Não foi possível calcular agora." />;
  if (c.situacao === "dados insuficientes") return <EstadoCard tipo="vazio" texto="Dados insuficientes (menos de 2 medições)." />;
  const voltaram = c.sem_comunicacao < 0;
  const pctVerde = c.crescimento_base > 0 ? Math.max(0, Math.min(100, (c.crescimento_real / c.crescimento_base) * 100)) : null;
  return (
    <>
      <Metricas>
        <Metrica valor={comSinal(c.crescimento_base)} rotulo="Base" />
        <Metrica valor={comSinal(c.crescimento_real)} rotulo="Real" tom="bom" />
        {voltaram
          ? <Metrica valor={`+${formatarNumero(-c.sem_comunicacao)}`} rotulo="Voltaram a comunicar" tom="bom" />
          : <Metrica valor={comSinal(c.sem_comunicacao)} rotulo="Sem comunicação" tom="atencao" />}
      </Metricas>
      {pctVerde !== null ? (
        <div className="vg-urs-barra-wrap">
          <div className="vg-urs-barra" role="img" aria-label={`${c.pct_real.toLocaleString("pt-BR")}% do crescimento da base é real`}>
            <span className="vg-urs-barra-real" style={{ width: `${pctVerde}%` }} />
            <span className="vg-urs-barra-sem" style={{ width: `${100 - pctVerde}%` }} />
          </div>
          <span className="vg-urs-pct-real">{c.pct_real.toLocaleString("pt-BR")}% real</span>
        </div>
      ) : null}
      <p className="vg-urs-legenda">
        {c.situacao.charAt(0).toUpperCase()}{c.situacao.slice(1)} · de{" "}
        <span className={c.inicio_antes_da_janela ? "vg-data-antiga" : undefined}
          title={c.inicio_antes_da_janela ? `Sem medição entre ${dataCurta(c.inicio_data)} e o início do período (${dataCurta(c.janela_inicio)})` : undefined}>
          {dataCurta(c.inicio_data)}
        </span>{" "}a {dataCurta(c.fim_data)}
      </p>
    </>
  );
}

// --- Informações operacionais (planilha de CS) --------------------------------

export function CardOperacional({ indicadores }: { indicadores: InfoVM[] }) {
  if (!indicadores.length) return null;
  return (
    <Card titulo="Informações operacionais" className="vg-operacional">
      <SecaoCard titulo="Indicadores (planilha de CS)">
        <GradeInfo itens={indicadores} />
      </SecaoCard>
    </Card>
  );
}

function GradeInfo({ itens }: { itens: InfoVM[] }) {
  return (
    <dl className="vg-info-grade">
      {itens.map((it) => (
        <div key={it.rotulo} className="vg-info">
          <dt>{it.rotulo}</dt>
          <dd className={it.valor ? undefined : "vazio"}>{it.valor || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

// --- Dados cadastrais (resumo) -----------------------------------------------

export function CardDadosCadastrais({ grupos }: { grupos: GrupoInfoVM[] }) {
  return (
    <Card titulo="Dados cadastrais" className="vg-dados">
      {grupos.map((g, i) => (
        <SecaoCard key={g.titulo ?? i} titulo={g.titulo}>
          <GradeInfo itens={g.itens} />
        </SecaoCard>
      ))}
    </Card>
  );
}
