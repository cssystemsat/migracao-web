import { ApoioIndicador, Indicador } from "../../componentes/Dashboard";
import type { Carga } from "./cargaPainel";
import { sufixoPlural } from "./dadosDashboardImplantacao";
import { textoDias, textoMeta, textoMovimento, type RespostaHoje, type RespostaResultados } from "./dadosPainelImplantacao";

// Topo do Dashboard de Implantação: equipe toda, últimos 90 dias. Não segue o
// filtro de implantador nem o período de baixo.

function CardClientes({ hoje, resultados }: { hoje: Carga<RespostaHoje>; resultados: Carga<RespostaResultados> }) {
  const impl = resultados.dados?.implantacoes;
  return (
    <Indicador tamanho="grande" rotulo="Clientes em implantação hoje" valor={hoje.dados ? hoje.dados.total : "–"}
      apoio={hoje.erro && "Não foi possível carregar o total."}>
      <ApoioIndicador>
        {impl ? textoMovimento(impl.iniciadas, impl.concluidas)
          : resultados.erro ? "Entradas e conclusões indisponíveis agora" : "Carregando…"}
      </ApoioIndicador>
    </Indicador>
  );
}

function CardTtfv({ carga }: { carga: Carga<RespostaResultados> }) {
  const valor = carga.dados?.primeiro_valor;
  const media = valor?.media_dias ?? null;
  const comum = { tamanho: "grande", rotulo: "TTFV, tempo até o primeiro valor", info: "Últimos 90 dias" } as const;
  if (!valor || media === null) {
    return (
      <Indicador {...comum} valor="–" apoio={valor ? "Nenhum cliente chegou ao primeiro valor no período"
        : carga.erro ? "Não foi possível carregar o TTFV." : "Carregando…"}>
        {carga.erro && <button type="button" className="dimp-link" onClick={carga.recarregar}>Recarregar TTFV</button>}
      </Indicador>
    );
  }
  return (
    <Indicador {...comum} fundo={media <= valor.meta_dias ? "sucesso" : "atencao"} valor={textoDias(media)}
      complemento={textoMeta(media, valor.meta_dias)}
      barra={{
        pct: (valor.clientes_na_meta / Math.max(1, valor.amostra)) * 100,
        texto: `${valor.clientes_na_meta} de ${valor.amostra} cliente${sufixoPlural(valor.amostra)} na meta`,
      }} />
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
