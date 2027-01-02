import { useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { Card, EstadoCard, Metrica, Metricas } from "../../componentes/Card";
import { GradeIndicadores, GradePaineis, Indicador, PaginaDashboard, TabelaPainel } from "../../componentes/Dashboard";
import { BarraDistribuicao } from "../../componentes/Painel";
import type { Coluna } from "../../componentes/Tabela";
import { abrirCliente } from "./comum";
import {
  atrasados, clientesDoOnboarding, COR_ETAPA, funil, parados, resumoMotivos, tempoNosMarcos,
} from "./dadosDashboardOnboarding";
import {
  DIAS_PARADO, ETAPA_ROTULO, ETAPAS_ORDEM, nomeCurtoEtapa, plural, responsavelExibido, type ClienteMarcos,
} from "./marcos";

// Onboarding → Dashboard de Onboarding (React desde 2026-12-21; antes
// static/js/dashboard.js, carregarDashboardOnboarding): blocos de marcos
// (atraso com motivo, parados, tempo nos marcos, funil) sobre os clientes que
// usam marcos. Visual no padrão dos dashboards das áreas (componentes/Dashboard.tsx).

type Atrasado = ReturnType<typeof atrasados>[number];
type Parado = ReturnType<typeof parados>[number];

const nomeCliente = (c: ClienteMarcos) => c.cliente || c.idcentral || "(sem nome)";
const COLUNAS_ATRASADOS: Coluna<Atrasado>[] = [
  { id: "cliente", rotulo: "Cliente", valor: ({ c }) => nomeCliente(c) },
  { id: "etapa", rotulo: "Marco", valor: ({ c }) => nomeCurtoEtapa(c.etapa) },
  { id: "motivo", rotulo: "Motivo", valor: ({ motivo }) => motivo ?? "Sem motivo" },
  { id: "dias", rotulo: "Atraso", valor: (l) => l.dias, celula: (l) => plural(l.dias, "dia"), num: true, sentidoInicial: "desc" },
];
const COLUNAS_PARADOS: Coluna<Parado>[] = [
  { id: "cliente", rotulo: "Cliente", valor: ({ c }) => nomeCliente(c) },
  { id: "etapa", rotulo: "Marco", valor: ({ c }) => nomeCurtoEtapa(c.etapa) },
  { id: "responsavel", rotulo: "Responsável", valor: ({ c }) => responsavelExibido(c), celula: ({ c }) => responsavelExibido(c) || "-" },
  { id: "cs", rotulo: "CS", valor: ({ c }) => c.csm, celula: ({ c }) => c.csm || "-" },
  { id: "dias", rotulo: "Sem atividade", valor: (l) => l.dias, celula: (l) => plural(l.dias, "dia"), num: true, sentidoInicial: "desc" },
];

export function DashboardOnboarding() {
  const [clientes, setClientes] = useState<ClienteMarcos[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    api<{ ok: boolean; error?: string; clientes?: ClienteMarcos[] }>("/api/clientes")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar.");
        setClientes(clientesDoOnboarding(r.clientes || []));
      })
      .catch((e) => vivo && setErro(e instanceof ErroApi || e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, []);

  const hoje = useMemo(() => new Date(), [clientes]);
  const lista = clientes ?? [];
  const atr = useMemo(() => atrasados(lista, hoje), [lista, hoje]);
  const par = useMemo(() => parados(lista, hoje), [lista, hoje]);
  const tempo = useMemo(() => tempoNosMarcos(lista, hoje), [lista, hoje]);
  const contagemFunil = useMemo(() => funil(lista), [lista]);

  if (erro) return <PaginaDashboard><EstadoCard tipo="erro" texto={`Erro: ${erro}`} /></PaginaDashboard>;
  if (!clientes) return <PaginaDashboard><EstadoCard tipo="carregando" /></PaginaDashboard>;

  return (
    <PaginaDashboard>
      <GradeIndicadores colunas={4}>
        <Indicador rotulo="Clientes acompanhados por marcos" valor={lista.length} />
        <Indicador rotulo="Com marco em atraso" valor={atr.length} />
        <Indicador rotulo="Onboarding parado" valor={par.length} apoio={`Sem atividade há mais de ${DIAS_PARADO} dias`} />
        <Indicador rotulo="TTV médio (até a Quick Win)" valor={tempo.ttv.media === null ? "–" : plural(tempo.ttv.media, "dia")}
          apoio={plural(tempo.ttv.qtd, "cliente")} />
      </GradeIndicadores>

      <Card titulo="Funil do Onboarding (marcos)">
        <BarraDistribuicao total={lista.length}
          itens={ETAPAS_ORDEM.map((e) => ({ chave: e, rotulo: ETAPA_ROTULO[e], qtd: contagemFunil[e], cor: COR_ETAPA[e] }))} />
      </Card>

      <Card titulo="Tempo nos marcos" sub="Média de dias para concluir cada marco">
        <Metricas colunas={tempo.marcos.length}>
          {tempo.marcos.map((m) => (
            <Metrica key={m.marco} valor={m.media === null ? "–" : plural(m.media, "dia")}
              rotulo={<>{nomeCurtoEtapa(m.marco)}<br />meta {m.meta} dias · {plural(m.qtd, "cliente")}</>} />
          ))}
        </Metricas>
        {tempo.semDados && (
          <p className="dash-nota">
            As datas de conclusão dos marcos começaram a ser registradas agora — os números aparecem conforme os clientes forem concluindo marcos.
          </p>
        )}
      </Card>

      <GradePaineis>
        <Card titulo="Clientes com marco em atraso">
          {atr.length > 0 && (
            <div className="dash-chips">
              {resumoMotivos(atr).map(([rotulo, qtd]) => <span key={rotulo} className="dash-chip">{rotulo}: {qtd}</span>)}
            </div>
          )}
          <TabelaPainel linhas={atr} colunas={COLUNAS_ATRASADOS} chave={({ c }) => String(c.id)} rotuloItens="clientes"
            aoClicarLinha={({ c }) => abrirCliente(c)} tituloLinha={({ c }) => `Abrir ${nomeCliente(c)}`}
            vazio="Nenhum cliente com marco atrasado no momento." />
        </Card>
        <Card titulo="Onboarding parado" sub={`Sem atividade há mais de ${DIAS_PARADO} dias`}>
          <TabelaPainel linhas={par} colunas={COLUNAS_PARADOS} chave={({ c }) => String(c.id)} rotuloItens="clientes"
            aoClicarLinha={({ c }) => abrirCliente(c)} tituloLinha={({ c }) => `Abrir ${nomeCliente(c)}`}
            vazio="Nenhum cliente parado no onboarding no momento." />
        </Card>
      </GradePaineis>
    </PaginaDashboard>
  );
}
