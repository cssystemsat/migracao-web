import type { Carga } from "./cargaPainel";
import { sufixoPlural } from "./dadosDashboardImplantacao";
import { textoDias, textoMeta, textoMovimento, type RespostaHoje, type RespostaResultados } from "./dadosPainelImplantacao";

// Topo do Dashboard de Implantação: equipe toda, últimos 90 dias. Não segue o
// filtro de implantador nem o período de baixo.

function CardClientes({ hoje, resultados }: { hoje: Carga<RespostaHoje>; resultados: Carga<RespostaResultados> }) {
  const impl = resultados.dados?.implantacoes;
  return (
    <section className="dimp-card" aria-labelledby="dimp-card-clientes">
      <h2 id="dimp-card-clientes">Clientes em implantação hoje</h2>
      <strong className="dimp-card-numero">{hoje.dados ? hoje.dados.total : "–"}</strong>
      {hoje.erro && <span>Não foi possível carregar o total.</span>}
      <span className="dimp-card-rodape">
        {impl ? textoMovimento(impl.iniciadas, impl.concluidas)
          : resultados.erro ? "Entradas e conclusões indisponíveis agora" : "Carregando…"}
      </span>
    </section>
  );
}

function CardTtfv({ carga }: { carga: Carga<RespostaResultados> }) {
  const valor = carga.dados?.primeiro_valor;
  const media = valor?.media_dias ?? null;
  const tom = !valor || media === null ? "" : media <= valor.meta_dias ? " dimp-card-sucesso" : " dimp-card-atencao";
  return (
    <section className={`dimp-card${tom}`} aria-labelledby="dimp-card-ttfv">
      <div className="dimp-card-topo">
        <h2 id="dimp-card-ttfv">TTFV, tempo até o primeiro valor</h2>
        <span>Últimos 90 dias</span>
      </div>
      {valor && media !== null ? (
        <>
          <div className="dimp-card-valor">
            <strong className="dimp-card-numero">{textoDias(media)}</strong>
            <em>{textoMeta(media, valor.meta_dias)}</em>
          </div>
          <div className="dimp-card-rodape dimp-card-meta">
            <span className="dimp-progresso" aria-hidden="true">
              <span style={{ width: `${(valor.clientes_na_meta / Math.max(1, valor.amostra)) * 100}%` }} />
            </span>
            <span>{valor.clientes_na_meta} de {valor.amostra} cliente{sufixoPlural(valor.amostra)} na meta</span>
          </div>
        </>
      ) : (
        <>
          <strong className="dimp-card-numero">–</strong>
          <span className="dimp-card-rodape">
            {valor ? "Nenhum cliente chegou ao primeiro valor no período"
              : carga.erro ? "Não foi possível carregar o TTFV." : "Carregando…"}
          </span>
          {carga.erro && <button type="button" className="dimp-link" onClick={carga.recarregar}>Recarregar TTFV</button>}
        </>
      )}
    </section>
  );
}

export function CardsImplantacao({ hoje, resultados }: { hoje: Carga<RespostaHoje>; resultados: Carga<RespostaResultados> }) {
  return (
    <div className="dimp-cards">
      <CardClientes hoje={hoje} resultados={resultados} />
      <CardTtfv carga={resultados} />
    </div>
  );
}
