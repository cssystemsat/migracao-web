import { useMemo } from "react";
import { Botao } from "../../componentes/Botao";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OpcaoFiltro } from "../../componentes/tabela/filtros";
import { podeOperar } from "../../tarefas/usuario";
import {
  categoriaMotivo, desempateChurn, detalhesDoRegistro, faltaNoRegistro, formatarMoeda, importado, saidaFutura,
  defsFiltroChurn, valoresDeOrdem, type CampoOrdem, type ColunaFiltroChurn, type FiltrosCliente, type Ordem, type RegistroChurn,
} from "./dados";

// Tabela "Clientes cancelados" do CRM → Churn, sobre a <Tabela> padrão.
// Linha clicável abre a Ficha; a seta expande os detalhes sem sair da tela.
// Pendências viram selos ("Sem motivo"/"Sem boleto"): âmbar nos registros da
// Ficha, cinza nos importados da planilha. "Completar" aparece nas linhas da
// Ficha com pendência, exceto para o perfil Visualização (que vê só a ›).
// A ordem fica na URL pelo fluxo da TelaChurn (filtrosParaUrl). Só a
// contagem vai em `ferramentas`: os filtros da Churn valem para a tela
// inteira (KPIs, gráficos e tabela) e ficam no topo da tela.

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

function Selo({ texto, historico }: { texto: string; historico: boolean }) {
  return (
    <span className={`selo ${historico ? "selo-neutro selo-churn-historico" : "selo-alerta selo-churn-pendente"}`}>{texto}</span>
  );
}

export function TabelaChurn({
  registros, motivos, hoje, ordem, aoOrdenar, filtros, aoMudarFiltro, opcoesFiltro,
}: {
  registros: RegistroChurn[];
  motivos: string[];
  hoje: Date;
  ordem: Ordem;
  aoOrdenar: (o: Ordem) => void;
  filtros: FiltrosCliente;
  aoMudarFiltro: (chave: ColunaFiltroChurn, valor: string) => void;
  opcoesFiltro: Record<ColunaFiltroChurn, OpcaoFiltro[]>;
}) {
  const operar = podeOperar();
  const previstas = registros.filter((r) => saidaFutura(r, hoje)).length;
  const efetivas = registros.length - previstas;

  const colunas = useMemo((): Coluna<RegistroChurn>[] => {
    const v = valoresDeOrdem(motivos);
    const defs = defsFiltroChurn(motivos);
    const filtro = (chave: ColunaFiltroChurn) => ({ ...defs[chave], opcoes: opcoesFiltro[chave] });
    return [
      {
        id: "cliente", rotulo: "Cliente", valor: v.cliente, sentidoInicial: "asc",
        celula: (r) => (
          <>
            <div className="churn-cliente-nome">{r.nome}</div>
            {(r.tipo || r.persona) && (
              <div className="churn-etiquetas">
                {r.tipo && <span className="churn-etiqueta">{r.tipo}</span>}
                {r.persona && <span className="churn-etiqueta">{r.persona}</span>}
              </div>
            )}
          </>
        ),
      },
      {
        id: "saida", rotulo: "Saída", valor: v.saida, sentidoInicial: "desc", className: "churn-col-data",
        celula: (r) => (
          <>
            {r.data_saida || "—"}
            {saidaFutura(r, hoje) && <> <span className="selo selo-info selo-churn-prevista">Prevista</span></>}
          </>
        ),
      },
      { id: "tempo", rotulo: "Tempo de casa", valor: v.tempo, sentidoInicial: "desc", num: true, filtro: filtro("tempo"),
        celula: (r) => plural(r.meses_casa, "mês", "meses") },
      {
        id: "motivo", rotulo: "Motivo", valor: v.motivo, sentidoInicial: "asc", filtro: filtro("motivo"),
        celula: (r) => {
          const historico = importado(r);
          const categoria = categoriaMotivo(r, motivos);
          return faltaNoRegistro(r, motivos).includes("motivo")
            ? <Selo texto={historico ? "Não informado" : categoria} historico={historico} />
            : categoria;
        },
      },
      { id: "csm", rotulo: "CSM", valor: v.csm, sentidoInicial: "asc", filtro: filtro("csm"), celula: (r) => r.csm || "—" },
      { id: "vendedor", rotulo: "Vendedor", valor: v.vendedor, sentidoInicial: "asc", filtro: filtro("vendedor"),
        celula: (r) => r.vendedor || "—" },
      {
        id: "boleto", rotulo: "Boleto", valor: v.boleto, sentidoInicial: "desc", num: true,
        celula: (r) => (r.boleto_valor != null
          ? formatarMoeda(r.boleto_valor)
          : <Selo texto="Sem boleto" historico={importado(r)} />),
      },
    ] satisfies (Coluna<RegistroChurn> & { id: CampoOrdem })[];
  }, [motivos, hoje, opcoesFiltro]);

  return (
    <Tabela
      linhas={registros}
      colunas={colunas}
      chave={(r) => String(r.id)}
      ordem={ordem}
      aoOrdenar={(o) => aoOrdenar(o as Ordem)}
      desempate={desempateChurn}
      aoClicarLinha={(r) => window.irParaFicha?.(r.idcentral)}
      tituloLinha="Abrir a Ficha do cliente"
      idBase="churn"
      className="churn-tabela"
      rotuloDetalhe={(r) => r.nome}
      detalhe={(r) => {
        const detalhes = detalhesDoRegistro(r);
        return (
          <>
            <dl className="churn-detalhe-lista">
              <div><dt>Entrada</dt><dd>{r.data_entrada || "—"}</dd></div>
              <div><dt>Registrado por</dt><dd>{r.registrado_por || "—"}</dd></div>
              {detalhes.map((d) => <div key={d.rotulo}><dt>{d.rotulo}</dt><dd>{d.texto}</dd></div>)}
            </dl>
            {!detalhes.length && <p className="churn-detalhe-vazio">Sem detalhes registrados.</p>}
          </>
        );
      }}
      acao={(r) => (!importado(r) && faltaNoRegistro(r, motivos).length > 0 && operar ? (
        <Botao papel="secondary" tamanho="sm"
          onClick={() => window.abrirCaminhoApp?.(`/cliente/${encodeURIComponent(r.idcentral)}/churn`)}>
          Completar
        </Botao>
      ) : <span className="churn-linha-seta" aria-hidden="true">›</span>)}
      filtros={{
        valores: { motivo: [filtros.motivo], csm: [filtros.csm], vendedor: [filtros.vendedor], tempo: [filtros.tempo] },
        aoMudar: (chave, valores) => aoMudarFiltro(chave as ColunaFiltroChurn, valores[0] ?? ""),
      }}
      ferramentas={
        <p className="tabela-contagem" aria-live="polite">
          {plural(efetivas, "cancelamento", "cancelamentos")}
          {previstas > 0 && ` · ${plural(previstas, "prevista", "previstas")}`}
        </p>
      }
      vazio="Nenhum cancelamento encontrado para os filtros atuais."
    />
  );
}
