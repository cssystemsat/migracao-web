import { useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { Botao } from "../../componentes/Botao";
import { CartaoGrafico, CartaoKpi } from "../../componentes/Cartoes";
import { Dica } from "../../componentes/Dica";
import { BarraFiltros, CampoFiltro, FiltrosAtivos, SelectFiltro } from "../../componentes/Filtros";
import { BarrasHorizontais, BarrasVerticais, LinhaMensal } from "../../componentes/Graficos";
import { Segmentado, type OpcaoSegmentado } from "../../componentes/Segmentado";
import { LinhaVariacao } from "../../componentes/Variacao";
import {
  ATALHO_PADRAO, ATALHOS, calcularKpis, calcularTaxa, contarPor, evolucaoMensal, filtrarRegistros, filtroQueTiraTaxa,
  comparacoesDoPeriodo, filtrarExceto, filtrarPorDias, FILTROS_VAZIOS, filtrosAtivos,
  intervaloEfetivo, mediaMensalDoPeriodo, pendencias, rotuloIntervalo, variacao, type Kpis, type Pendencia, filtrosDaUrl, filtrosParaUrl, formatarMoeda, formatarPercentual, mesIso, MESES_LABELS,
  mesPorExtenso, opcoesContadas, opcoesDeMotivo, PERIODO_TUDO, periodoDoAtalho, periodoDoIntervalo, porMotivo,
  periodoDoMes, porTempoDeCasa, rotuloPeriodo, saidaFutura, type Atalho, type BaseMensal, type FiltrosCliente, type Periodo,
  type MedidaTendencia, type RegistroChurn, type VistaResponsavel,
  CAMPOS_FILTRO, nomeArquivoExcel, ordenarRegistros,
} from "./dados";
import { TabelaChurn } from "./TabelaChurn";

const MEDIDAS_TENDENCIA: OpcaoSegmentado<MedidaTendencia>[] = [
  { valor: "cancelamentos", rotulo: "Cancelamentos" },
  { valor: "receita", rotulo: "Receita perdida" },
  { valor: "taxa", rotulo: "Taxa" },
];
const VISTAS_RESPONSAVEL: OpcaoSegmentado<VistaResponsavel>[] = [
  { valor: "vendedor", rotulo: "Comercial" },
  { valor: "csm", rotulo: "CSM" },
];
// Gráficos de dimensão: cada um ignora o próprio filtro (filtro cruzado).
const DIMENSOES = ["motivo", "tempo", "tipo", "persona", "vendedor", "csm"] as const;

// Página CRM → Churn em React (Fase 3 do docs/PLANO_MIGRACAO_REACT.md).
// Lê /api/churn (cancelamentos, só do banco) e /api/churn/base-mensal (base
// ativa no início de cada mês, para a taxa). Busca de novo toda vez que a
// tela monta. Clique numa linha abre a Ficha (window.irParaFicha).
// Período e filtros ficam na query string (dados.ts, filtrosParaUrl): ao
// abrir, a tela lê de lá; ao mudar, regrava com replaceState (o Voltar não
// passa por cada clique). Assim um link traz a mesma visão e voltar da Ficha
// mantém os filtros.

declare global {
  interface Window {
    irParaFicha?: (idcentral: string) => void;
    abrirCaminhoApp?: (caminho: string) => void;
  }
}

const TEXTO_COMPARACAO = "Comparação: o mesmo número de meses logo antes, até o mesmo dia; e, em períodos de menos de"
  + " 12 meses, o mesmo período do ano anterior. Com os mesmos filtros.";

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

type RespostaChurn = { ok: boolean; registros?: RegistroChurn[]; aviso?: string; motivos?: string[]; error?: string };
type RespostaBase = BaseMensal & { ok: boolean; error?: string };

function mensagemDeErro(e: unknown) {
  return e instanceof ErroApi || e instanceof Error ? e.message : String(e);
}

// Mês e ano de uma ponta do intervalo ("de" ou "até").
function SeletorMesAno({ valor, anos, aoMudar, rotulo, desabilitado }: {
  valor: string; anos: number[]; aoMudar: (mes: string) => void; rotulo: string; desabilitado: boolean;
}) {
  const [ano, mes] = valor.split("-").map(Number);
  return (
    <span className="churn-mes-ano">
      <select aria-label={`Mês (${rotulo})`} value={mes} disabled={desabilitado}
        onChange={(e) => aoMudar(mesIso(ano, Number(e.target.value)))}>
        {MESES_LABELS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
      <select aria-label={`Ano (${rotulo})`} value={ano} disabled={desabilitado}
        onChange={(e) => aoMudar(mesIso(Number(e.target.value), mes))}>
        {anos.map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
    </span>
  );
}

export function TelaChurn({ hoje: hojeFixo }: { hoje?: Date }) {
  // "Hoje" fixo enquanto a tela está aberta (os testes passam um dia fixo).
  const [hoje] = useState(() => hojeFixo ?? new Date());
  const [registros, setRegistros] = useState<RegistroChurn[]>([]);
  const [motivos, setMotivos] = useState<string[]>([]);
  const [base, setBase] = useState<BaseMensal | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  // Período e filtros começam pelo que está na URL (link colado, Voltar da Ficha).
  const [inicial] = useState(() => filtrosDaUrl(window.location.search, hoje));
  const [periodo, setPeriodoBruto] = useState<Periodo>(inicial.periodo);
  // Período de antes do clique num mês da tendência (o 2º clique volta a ele).
  // Qualquer outra mudança de período o esquece.
  const [periodoAntesDoMes, setPeriodoAntesDoMes] = useState<Periodo | null>(null);
  const setPeriodo = (p: Periodo) => {
    setPeriodoBruto(p);
    setPeriodoAntesDoMes(null);
  };
  const [visao, setVisao] = useState(inicial.visao);
  const [filtros, setFiltros] = useState<FiltrosCliente>(inicial.filtros);
  const [caminhoDaTela] = useState(() => window.location.pathname);
  const [exportando, setExportando] = useState(false);
  const [erroExportar, setErroExportar] = useState("");

  useEffect(() => {
    let ativo = true;
    Promise.all([api<RespostaChurn>("/api/churn"), api<RespostaBase>("/api/churn/base-mensal")])
      .then(([churn, b]) => {
        if (!ativo) return;
        if (!churn.ok) throw new Error(churn.error || "Não foi possível carregar os cancelamentos.");
        setRegistros(churn.registros ?? []);
        setMotivos(churn.motivos ?? []);
        setAviso(churn.aviso ?? "");
        // Sem a base, a tela continua (só sem taxa).
        if (b.ok) setBase(b);
      })
      .catch((e: unknown) => ativo && setErro(mensagemDeErro(e)))
      .finally(() => ativo && setCarregando(false));
    return () => {
      ativo = false;
    };
  }, []);

  // Regrava a query string (300 ms depois da última mudança, para a busca por
  // texto não gravar a cada letra). Só enquanto a URL ainda é a desta tela.
  useEffect(() => {
    const temporizador = window.setTimeout(() => {
      if (window.location.pathname !== caminhoDaTela) return;
      const alvo = caminhoDaTela + filtrosParaUrl(periodo, filtros, visao);
      if (window.location.pathname + window.location.search !== alvo) {
        window.history.replaceState(window.history.state, "", alvo);
      }
    }, 300);
    return () => window.clearTimeout(temporizador);
  }, [periodo, filtros, visao, caminhoDaTela]);

  const filtrados = useMemo(
    () => filtrarRegistros(registros, periodo, filtros, motivos), [registros, periodo, filtros, motivos]);
  const ordenados = useMemo(
    () => ordenarRegistros(filtrados, visao.ordem, motivos), [filtrados, visao.ordem, motivos]);
  const efetivados = useMemo(() => filtrados.filter((r) => !saidaFutura(r, hoje)), [filtrados, hoje]);
  const kpis = useMemo(() => calcularKpis(efetivados), [efetivados]);
  const taxa = useMemo(
    () => (base ? calcularTaxa(efetivados, periodo, filtros, base) : null),
    [efetivados, periodo, filtros, base],
  );
  const evolucao = useMemo(() => {
    if (!base) return [];
    const semPeriodo = filtrarRegistros(registros, PERIODO_TUDO, filtros, motivos).filter((r) => !saidaFutura(r, hoje));
    return evolucaoMensal(semPeriodo, periodo, filtros, base);
  }, [registros, periodo, filtros, motivos, base, hoje]);

  const semOProprio = useMemo(() => Object.fromEntries(DIMENSOES.map((chave) => [
    chave, filtrarExceto(registros, periodo, filtros, motivos, chave).filter((r) => !saidaFutura(r, hoje)),
  ])) as Record<(typeof DIMENSOES)[number], RegistroChurn[]>, [registros, periodo, filtros, motivos, hoje]);

  // Clique numa barra: liga o filtro; na barra já escolhida, tira.
  const alternarFiltro = (chave: keyof FiltrosCliente) => (valor: string) =>
    setFiltros((f) => ({ ...f, [chave]: f[chave] === valor ? "" : valor }));
  const outraVista: VistaResponsavel = visao.responsavel === "csm" ? "vendedor" : "csm";

  // Clique num mês da tendência: período = só aquele mês; de novo no mesmo
  // mês, volta ao período de antes (ou ao padrão, se não houver).
  const mesSelecionado = periodo.de && periodo.de === periodo.ate ? periodo.de : null;
  const clicarMes = (mes: string) => {
    if (mes === mesSelecionado) {
      setPeriodoBruto(periodoAntesDoMes ?? periodoDoAtalho(ATALHO_PADRAO, hoje));
      setPeriodoAntesDoMes(null);
      return;
    }
    setPeriodoAntesDoMes((antes) => antes ?? periodo);
    setPeriodoBruto(periodoDoMes(mes, hoje));
  };

  // Opções dos selects: só quem tem cancelamento no período, com a contagem.
  const noPeriodo = useMemo(
    () => filtrarRegistros(registros, periodo, FILTROS_VAZIOS, motivos), [registros, periodo, motivos]);

  // Anos do intervalo: da saída mais antiga até o ano atual (ou o da saída
  // prevista mais distante), incluindo os do período escolhido.
  const anos = useMemo(() => {
    const lista = registros.filter((r) => r.data_saida_iso).map((r) => Number(r.data_saida_iso.slice(0, 4)));
    lista.push(hoje.getFullYear());
    if (periodo.de) lista.push(Number(periodo.de.slice(0, 4)));
    if (periodo.ate) lista.push(Number(periodo.ate.slice(0, 4)));
    const [min, max] = [Math.min(...lista), Math.max(...lista)];
    return Array.from({ length: max - min + 1 }, (_, i) => max - i);
  }, [registros, periodo, hoje]);

  // de/até mostrados com "Tudo": o histórico inteiro (desabilitados).
  const exibido = periodo.de && periodo.ate
    ? { de: periodo.de, ate: periodo.ate }
    : { de: mesIso(anos[anos.length - 1], 1), ate: mesIso(hoje.getFullYear(), hoje.getMonth() + 1) };

  const mudarFiltro = (campo: keyof FiltrosCliente) => (valor: string) => setFiltros((f) => ({ ...f, [campo]: valor }));

  const ativos = filtrosAtivos(periodo, filtros);
  const removerFiltro = (chave: string) => {
    if (chave === "periodo") setPeriodo(periodoDoAtalho(ATALHO_PADRAO, hoje));
    else mudarFiltro(chave as keyof FiltrosCliente)("");
  };
  const limparFiltros = () => {
    setPeriodo(periodoDoAtalho(ATALHO_PADRAO, hoje));
    setFiltros(FILTROS_VAZIOS);
  };

  async function exportar() {
    setExportando(true);
    setErroExportar("");
    try {
      const resp = await fetch("/api/churn/exportar", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registros: ordenados }),
      });
      if (resp.redirected && new URL(resp.url).pathname === "/login-app") {
        throw new Error("Sua sessão expirou. Entre novamente e repita a operação.");
      }
      if (!resp.ok) throw new Error("Não foi possível gerar o Excel. Tente novamente em alguns segundos.");
      const url = URL.createObjectURL(await resp.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = nomeArquivoExcel(periodo, CAMPOS_FILTRO.some((c) => filtros[c.chave].trim()));
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setErroExportar(mensagemDeErro(e));
    } finally {
      setExportando(false);
    }
  }

  // Com filtro de motivo a taxa continua, mas é a fatia daquele motivo na taxa
  // total (o rótulo diz isso, para não ser lida como a taxa geral).
  const fatiaMotivo = filtros.motivo.trim();
  const tituloTaxa = fatiaMotivo ? `Taxa de churn · só ${fatiaMotivo}` : "Taxa de churn";
  const corte = base ?`${mesPorExtenso(base.corte)}${base.corte_confirmado ? "" : " (a confirmar)"}` : "";
  const rotuloTaxa = (() => {
    if (!base || !taxa) return { valor: "—", sub: carregando ? "" : "Base ativa indisponível." };
    if (taxa.ok) {
      return {
        valor: formatarPercentual(taxa.taxa),
        sub: (fatiaMotivo ? "Fatia da taxa total: só este motivo ÷ base inteira · " : "")
          + `${taxa.cancelados} de ${taxa.base} na base`
          + (taxa.mediaMensal !== null ? ` · média mensal ${formatarPercentual(taxa.mediaMensal, 2)}` : "")
          + (taxa.parcial ? " · mês atual parcial, fora da média" : ""),
      };
    }
    if (taxa.motivo === "filtro") return { valor: "—", sub: "Só sem os filtros de cliente, tipo, tempo de casa, CSM, vendedor e persona." };
    if (taxa.motivo === "antes-do-corte") return { valor: "—", sub: `Só a partir de ${corte}: antes, só a contagem.` };
    return { valor: "—", sub: "Sem base ativa no período." };
  })();

  const periodoTexto = rotuloPeriodo(periodo);
  const futuros = filtrados.length - efetivados.length;

  // Pendências de dados: período e filtros atuais (menos o próprio filtro de
  // pendência), inclusive saídas previstas.
  const pend = pendencias(filtrarExceto(registros, periodo, filtros, motivos, "pendencia"), motivos);
  const filtrarPendencia = (valor: Pendencia) => setFiltros((f) => ({ ...f, pendencia: valor }));

  // Comparações dos KPIs (período anterior e ano anterior).
  const comparacoes = comparacoesDoPeriodo(periodo, hoje).map((c) => ({
    ...c,
    kpis: calcularKpis(filtrarPorDias(registros, c.intervalo, filtros, motivos)),
    taxa: base ? mediaMensalDoPeriodo(registros, c.periodoMeses, filtros, motivos, base, hoje) : null,
  }));
  const linhasComparacao = (
    pegar: (k: Kpis) => number, subirE: "ruim" | "neutro", formatar: (v: number) => string,
    unidade: string | [string, string],
  ) => comparacoes.map((c) => (
    <LinhaVariacao key={c.tipo} {...variacao(pegar(kpis), pegar(c.kpis), subirE)} contra={c.rotulo}
      formatar={formatar} unidadeExtenso={unidade} />
  ));
  const pontosPercentuais = (v: number) =>
    `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} p.p.`;
  const linhasTaxa = (() => {
    if (!taxa || !taxa.ok || !comparacoes.length) return null;
    if (taxa.mediaMensal === null) {
      return <div className="churn-kpi-secundario">Sem comparação: o período não tem mês fechado.</div>;
    }
    const atual = taxa.mediaMensal;
    return comparacoes.map((c) => {
      const iv = intervaloEfetivo(c.periodoMeses, hoje);
      const contra = iv ? rotuloIntervalo(iv) : c.rotulo;
      if (!c.taxa || c.taxa.media === null) {
        const porque = c.taxa?.motivo === "antes-do-corte" ? `sem base antes de ${corte}` : "sem taxa";
        return <div key={c.tipo} className="churn-kpi-secundario">Média mensal vs {contra}: {porque}</div>;
      }
      return (
        <LinhaVariacao key={c.tipo} {...variacao(atual, c.taxa.media, "ruim")} contra={contra}
          formatar={pontosPercentuais} unidadeExtenso="na média mensal" />
      );
    });
  })();

  return (
    <>
      <BarraFiltros className="churn-topbar">
        <CampoFiltro rotulo="Período" className="churn-filtro-campo churn-filtro-periodo" comoLabel={false}>
          <div className="churn-periodo">
            <select aria-label="Período" value={periodo.atalho}
              onChange={(e) => {
                const atalho = e.target.value as Atalho;
                if (atalho !== "personalizado") setPeriodo(periodoDoAtalho(atalho, hoje));
              }}>
              {ATALHOS.map((a) => <option key={a.valor} value={a.valor}>{a.rotulo}</option>)}
              <option value="personalizado" disabled={periodo.atalho !== "personalizado"}>Personalizado</option>
            </select>
            <span className="churn-periodo-intervalo">
              <span className="churn-periodo-texto">de</span>
              <SeletorMesAno rotulo="de" valor={exibido.de} anos={anos} desabilitado={!periodo.de}
                aoMudar={(de) => setPeriodo(periodoDoIntervalo(de, exibido.ate, hoje))} />
              <span className="churn-periodo-texto">até</span>
              <SeletorMesAno rotulo="até" valor={exibido.ate} anos={anos} desabilitado={!periodo.de}
                aoMudar={(ate) => setPeriodo(periodoDoIntervalo(exibido.de, ate, hoje))} />
            </span>
          </div>
        </CampoFiltro>
        <CampoFiltro rotulo="Cliente" className="churn-filtro-campo filtro-busca">
          <input type="search" placeholder="Buscar cliente..." value={filtros.busca}
            onChange={(e) => mudarFiltro("busca")(e.target.value)} />
        </CampoFiltro>
        <CampoFiltro rotulo="Motivo" className="churn-filtro-campo">
          <SelectFiltro valor={filtros.motivo} aoMudar={mudarFiltro("motivo")} placeholder="Todos"
            opcoes={opcoesDeMotivo(noPeriodo, motivos, filtros.motivo)} />
        </CampoFiltro>
        <CampoFiltro rotulo="Tipo" className="churn-filtro-campo">
          <SelectFiltro valor={filtros.tipo} aoMudar={mudarFiltro("tipo")} placeholder="Todos"
            opcoes={opcoesContadas(noPeriodo, "tipo", filtros.tipo)} />
        </CampoFiltro>
        <CampoFiltro rotulo="CSM" className="churn-filtro-campo">
          <SelectFiltro valor={filtros.csm} aoMudar={mudarFiltro("csm")} placeholder="Todos"
            opcoes={opcoesContadas(noPeriodo, "csm", filtros.csm)} />
        </CampoFiltro>
        <CampoFiltro rotulo="Vendedor" className="churn-filtro-campo">
          <SelectFiltro valor={filtros.vendedor} aoMudar={mudarFiltro("vendedor")} placeholder="Todos"
            opcoes={opcoesContadas(noPeriodo, "vendedor", filtros.vendedor)} />
        </CampoFiltro>
        <CampoFiltro rotulo="Persona" className="churn-filtro-campo">
          <SelectFiltro valor={filtros.persona} aoMudar={mudarFiltro("persona")} placeholder="Todas"
            opcoes={opcoesContadas(noPeriodo, "persona", filtros.persona)} />
        </CampoFiltro>
      </BarraFiltros>

      <div className="churn-conteudo">
        <FiltrosAtivos itens={ativos} aoRemover={removerFiltro} aoLimpar={limparFiltros} />
        {erro && <p className="feed-erro" role="alert">{erro}</p>}
        {aviso && <p className="feed-erro" role="status">{aviso}</p>}
        {carregando && <p className="placeholder">Carregando cancelamentos…</p>}

        {!carregando && !erro && (
          <>
            {(pend.ficha > 0 || pend.planilha > 0) && (
              <div className={`churn-pendencias${pend.ficha > 0 ? " ativo" : ""}`} role="status">
                {pend.ficha > 0 ? (
                  <>
                    <span className="churn-pendencias-icone" aria-hidden="true">⚠</span>
                    <span>
                      {pend.fichaSemMotivo > 0 && (
                        <button type="button" className="churn-pendencias-link" onClick={() => filtrarPendencia("ficha-motivo")}>
                          {plural(pend.fichaSemMotivo, "cancelamento sem motivo", "cancelamentos sem motivo")}
                        </button>
                      )}
                      {pend.fichaSemMotivo > 0 && pend.fichaSemBoleto > 0 && " · "}
                      {pend.fichaSemBoleto > 0 && (
                        <button type="button" className="churn-pendencias-link" onClick={() => filtrarPendencia("ficha-boleto")}>
                          {plural(pend.fichaSemBoleto, "sem boleto", "sem boleto")}
                        </button>
                      )}
                    </span>
                    <Botao papel="secondary" tamanho="sm" onClick={() => filtrarPendencia("ficha")}>Ver na tabela</Botao>
                  </>
                ) : (
                  <span>Nenhuma pendência nos cancelamentos registrados pela Ficha.</span>
                )}
                <Dica rotulo="Sobre as pendências">
                  Cancelamentos do período e dos filtros atuais (inclusive saídas previstas) registrados pela Ficha
                  sem um motivo da lista ou sem o valor do boleto. Na tabela, "Completar" abre a aba Churn da Ficha.
                  {pend.planilha > 0 && (
                    <>
                      {" "}Além disso, {plural(pend.planilha, "antigo da planilha", "antigos da planilha")} sem
                      motivo/boleto ({pend.planilhaSemMotivo} sem motivo, {pend.planilhaSemBoleto} sem boleto): são
                      histórico e não entram no aviso.{" "}
                      <button type="button" className="churn-pendencias-link" onClick={() => filtrarPendencia("planilha")}>
                        Ver os antigos
                      </button>
                    </>
                  )}
                </Dica>
              </div>
            )}

            <div className="churn-kpis">
              <CartaoKpi cor="var(--vermelho)" rotulo={`Cancelamentos · ${periodoTexto}`} valor={kpis.cancelamentos}
                info={
                  <Dica rotulo="Sobre cancelamentos">
                    Cancelamentos com saída no período, até hoje.
                    {futuros > 0 && ` ${plural(futuros, "cancelamento", "cancelamentos")} com saída futura ("cancelamento anunciado") aparece${futuros > 1 ? "m" : ""} na tabela como "prevista", mas só conta${futuros > 1 ? "m" : ""} quando a data chegar.`}
                    {" "}{TEXTO_COMPARACAO}
                  </Dica>
                }>
                {linhasComparacao((k) => k.cancelamentos, "ruim", String, ["cancelamento", "cancelamentos"])}
                {futuros > 0 && <div className="churn-kpi-secundario">+{futuros} prevista{futuros > 1 ? "s" : ""} (ainda não conta{futuros > 1 ? "m" : ""})</div>}
              </CartaoKpi>
              <CartaoKpi cor="var(--violeta)" rotulo={tituloTaxa} valor={rotuloTaxa.valor} sub={rotuloTaxa.sub}
                info={
                  <Dica rotulo="Sobre a taxa de churn">
                    Taxa de churn = cancelados ÷ base ativa no início do período. Calculada a partir de {corte}; antes,
                    só a contagem.
                    {base && base.sem_entrada > 0 && ` ${plural(base.sem_entrada, "cliente", "clientes")} sem data de entrada conta${base.sem_entrada > 1 ? "m" : ""} na base desde sempre.`}
                    {" "}A média mensal usa só os meses fechados (o mês atual, parcial, fica fora).
                    {" "}A comparação é pela média mensal de cada período, por mês inteiro; "Mês atual" não tem mês
                    fechado, então fica sem comparação.
                    {fatiaMotivo && " Com filtro de motivo, é a fatia da taxa total causada por ele (cancelados por esse motivo ÷ base inteira)."}
                  </Dica>
                }>
                {linhasTaxa}
              </CartaoKpi>
              <CartaoKpi cor="var(--laranja)" rotulo="Receita mensal perdida" valor={formatarMoeda(kpis.totalBoletos)}
                info={
                  <Dica rotulo="Sobre a receita mensal perdida">
                    Soma do valor mensal do boleto dos clientes que cancelaram no período. Quem não tem boleto
                    informado conta como R$ 0. {TEXTO_COMPARACAO}
                  </Dica>
                }>
                {linhasComparacao((k) => k.totalBoletos, "ruim", formatarMoeda, "de receita")}
                {kpis.semBoleto > 0 && (
                  <div className="churn-kpi-secundario">{plural(kpis.semBoleto, "sem boleto", "sem boleto")} (conta{kpis.semBoleto > 1 ? "m" : ""} R$ 0)</div>
                )}
              </CartaoKpi>
              <CartaoKpi cor="var(--azul)" rotulo="Tempo médio de casa" valor={`${kpis.mediaTempo} meses`}
                info={
                  <Dica rotulo="Sobre o tempo médio de casa">
                    Média do tempo entre a entrada e a saída dos clientes que cancelaram no período. A comparação
                    não tem cor: cancelar mais cedo ou mais tarde não é, sozinho, melhor nem pior. {TEXTO_COMPARACAO}
                  </Dica>
                }>
                {linhasComparacao((k) => k.mediaTempo, "neutro", String, ["mês", "meses"])}
                {kpis.maisAntigo && (
                  <div className="churn-kpi-secundario">
                    Mais antigo: {kpis.maisAntigo.nome} · {kpis.maisAntigo.meses_casa} meses
                  </div>
                )}
              </CartaoKpi>
            </div>

            <section className="churn-secao" aria-labelledby="churn-titulo-tendencia">
              <h2 className="churn-secao-titulo" id="churn-titulo-tendencia">Tendência</h2>
              <CartaoGrafico
                className="churn-tendencia"
                titulo={visao.tendencia === "taxa" ? `${tituloTaxa} mês a mês`
                  : visao.tendencia === "receita" ? "Receita perdida mês a mês (boletos)" : "Cancelamentos mês a mês"}
                acoes={<Segmentado comoAbas rotulo="Medida da tendência" idPainel="churn-painel-tendencia"
                  opcoes={MEDIDAS_TENDENCIA} valor={visao.tendencia}
                  aoMudar={(tendencia) => setVisao((v) => ({ ...v, tendencia }))} />}
                nota={[
                  "Clique num mês para ver só ele; clique de novo para voltar ao período anterior.",
                  visao.tendencia === "taxa" && fatiaMotivo && !filtroQueTiraTaxa(filtros)
                    ? "Fatia da taxa total causada por este motivo." : "",
                  evolucao.some((p) => p.parcial) ? "O último mês está em andamento (parcial)." : "",
                ].filter(Boolean).join(" ")}
              >
                <div id="churn-painel-tendencia" role="tabpanel" aria-labelledby="churn-titulo-tendencia">
                  {visao.tendencia === "cancelamentos" && (
                    <LinhaMensal dados={evolucao} chave="cancelamentos" cor="var(--vermelho)" nome="Cancelamentos"
                      selecionado={mesSelecionado} aoSelecionar={clicarMes} rotuloAcao="Ver só o mês" />
                  )}
                  {visao.tendencia === "receita" && (
                    <LinhaMensal dados={evolucao} chave="receitaPerdida" cor="var(--laranja)" nome="Receita perdida"
                      formatar={formatarMoeda} selecionado={mesSelecionado} aoSelecionar={clicarMes}
                      rotuloAcao="Ver só o mês" />
                  )}
                  {visao.tendencia === "taxa" && (filtroQueTiraTaxa(filtros)
                    ? <p className="placeholder">A taxa usa a base inteira: tire os filtros de cliente, tipo, tempo de casa, CSM, vendedor e persona.</p>
                    : <LinhaMensal dados={evolucao} chave="taxa" cor="var(--violeta)" nome="Taxa de churn"
                        formatar={(v) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
                        selecionado={mesSelecionado} aoSelecionar={clicarMes} rotuloAcao="Ver só o mês" />)}
                </div>
              </CartaoGrafico>
            </section>

            <section className="churn-secao" aria-labelledby="churn-titulo-perfil">
              <h2 className="churn-secao-titulo" id="churn-titulo-perfil">Perfil dos cancelamentos</h2>
              <p className="churn-secao-dica">Clique numa barra para filtrar a tela; clique de novo para tirar o filtro.</p>
              <div className="churn-perfil-grid">
                <CartaoGrafico titulo="Motivo" className="churn-grafico-destaque">
                  <BarrasHorizontais itens={porMotivo(semOProprio.motivo, motivos)} cor="var(--vermelho)" larguraRotulo={210}
                    selecionado={filtros.motivo} aoSelecionar={alternarFiltro("motivo")} rotuloAcao="Filtrar por motivo" />
                </CartaoGrafico>
                <CartaoGrafico titulo="Tempo de casa (meses)">
                  <BarrasVerticais itens={porTempoDeCasa(semOProprio.tempo)} cor="var(--vermelho)"
                    selecionado={filtros.tempo} aoSelecionar={alternarFiltro("tempo")}
                    rotuloAcao="Filtrar por tempo de casa" />
                </CartaoGrafico>
                <CartaoGrafico titulo="Tipo">
                  <BarrasHorizontais itens={contarPor(semOProprio.tipo, "tipo")} cor="var(--violeta)"
                    selecionado={filtros.tipo} aoSelecionar={alternarFiltro("tipo")} rotuloAcao="Filtrar por tipo" />
                </CartaoGrafico>
                <CartaoGrafico titulo="Persona">
                  <BarrasHorizontais itens={contarPor(semOProprio.persona, "persona")} cor="var(--turquesa)"
                    selecionado={filtros.persona} aoSelecionar={alternarFiltro("persona")} rotuloAcao="Filtrar por persona" />
                </CartaoGrafico>
                <CartaoGrafico
                  titulo="Por responsável"
                  acoes={<Segmentado rotulo="Responsável" opcoes={VISTAS_RESPONSAVEL} valor={visao.responsavel}
                    aoMudar={(responsavel) => setVisao((v) => ({ ...v, responsavel }))} />}
                  nota={filtros[outraVista] ? `Filtro ativo também em ${outraVista === "csm" ? "CSM" : "Comercial"}: ${filtros[outraVista]}.` : undefined}
                >
                  <BarrasHorizontais key={visao.responsavel}
                    itens={contarPor(semOProprio[visao.responsavel], visao.responsavel)}
                    cor={visao.responsavel === "csm" ? "var(--azul)" : "var(--laranja)"}
                    selecionado={filtros[visao.responsavel]} aoSelecionar={alternarFiltro(visao.responsavel)}
                    rotuloAcao={visao.responsavel === "csm" ? "Filtrar por CSM" : "Filtrar por vendedor"} />
                </CartaoGrafico>
              </div>
            </section>

            <div className="churn-grafico-card">
              <div className="churn-tabela-topo">
                <h3>Clientes cancelados</h3>
                <Botao papel="secondary" tamanho="sm" onClick={exportar} carregando={exportando}
                  disabled={!ordenados.length}>
                  Exportar Excel
                </Botao>
              </div>
              {erroExportar && <p className="feed-erro" role="alert">{erroExportar}</p>}
              <TabelaChurn registros={ordenados} motivos={motivos} hoje={hoje} ordem={visao.ordem}
                aoOrdenar={(ordem) => setVisao((v) => ({ ...v, ordem }))} />
            </div>
          </>
        )}
      </div>
    </>
  );
}
