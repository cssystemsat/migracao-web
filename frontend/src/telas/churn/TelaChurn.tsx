import { useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { Botao } from "../../componentes/Botao";
import { CartaoGrafico, CartaoKpi } from "../../componentes/Cartoes";
import { BarraFiltros, CampoFiltro, Chip, SelectFiltro } from "../../componentes/Filtros";
import { BarrasHorizontais, BarrasVerticais, LinhaMensal } from "../../componentes/Graficos";
import {
  calcularKpis, calcularTaxa, contarPor, evolucaoMensal, filtrarRegistros, formatarMoeda, formatarPercentual,
  inferirFaixa, MESES_LABELS, mesPorExtenso, periodoDaFaixa, porMotivo, porTempoDeCasa, rotuloPeriodo, saidaFutura,
  temFiltroDeCliente, TODOS_OS_MESES, type BaseMensal, type Faixa, type FiltrosCliente, type Periodo, type RegistroChurn,
} from "./dados";

// Página CRM → Churn em React (Fase 3 do docs/PLANO_MIGRACAO_REACT.md).
// Lê /api/churn (cancelamentos, só do banco) e /api/churn/base-mensal (base
// ativa no início de cada mês, para a taxa). Busca de novo toda vez que a
// tela monta. Clique numa linha abre a Ficha (window.irParaFicha).

declare global {
  interface Window {
    irParaFicha?: (idcentral: string) => void;
  }
}

type RespostaChurn = { ok: boolean; registros?: RegistroChurn[]; aviso?: string; motivos?: string[]; error?: string };
type RespostaBase = BaseMensal & { ok: boolean; error?: string };
type RespostaNomes = { ok: boolean; nomes?: string[] };

const FILTROS_VAZIOS: FiltrosCliente = { busca: "", csm: "", vendedor: "", persona: "" };

const FAIXAS: { valor: Faixa; rotulo: string }[] = [
  { valor: "", rotulo: "Seleção manual" },
  { valor: "currentMonth", rotulo: "Mês atual" },
  { valor: "last3Months", rotulo: "Últimos 3 meses" },
  { valor: "last6Months", rotulo: "Últimos 6 meses" },
  { valor: "thisYear", rotulo: "Esse ano" },
];

function distintos(valores: string[]) {
  return [...new Set(valores.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

function mensagemDeErro(e: unknown) {
  return e instanceof ErroApi || e instanceof Error ? e.message : String(e);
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
  const [nomesCs, setNomesCs] = useState<string[]>([]);
  const [nomesComercial, setNomesComercial] = useState<string[]>([]);
  const [periodo, setPeriodo] = useState<Periodo>(() => periodoDaFaixa("thisYear", hoje));
  const [filtros, setFiltros] = useState<FiltrosCliente>(FILTROS_VAZIOS);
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
    // Filtros de CSM e vendedor: quem tem carteira hoje e quem já foi
    // responsável (mesma rota das telas antigas).
    for (const [tipo, guardar] of [["cs", setNomesCs], ["comercial", setNomesComercial]] as const) {
      api<RespostaNomes>(`/api/responsaveis-filtro?tipo=${tipo}`)
        .then((d) => ativo && d.ok && guardar(d.nomes ?? []))
        .catch(() => undefined);
    }
    return () => {
      ativo = false;
    };
  }, []);

  const filtrados = useMemo(() => filtrarRegistros(registros, periodo, filtros, hoje), [registros, periodo, filtros, hoje]);
  const efetivados = useMemo(() => filtrados.filter((r) => !saidaFutura(r, hoje)), [filtrados, hoje]);
  const kpis = useMemo(() => calcularKpis(efetivados), [efetivados]);
  const taxa = useMemo(
    () => (base ? calcularTaxa(efetivados, periodo, filtros, base, hoje) : null),
    [efetivados, periodo, filtros, base, hoje],
  );
  const evolucao = useMemo(() => {
    if (!base) return [];
    const semPeriodo = filtrarRegistros(registros, { ...periodo, faixa: "", todosAnos: true }, filtros, hoje)
      .filter((r) => !saidaFutura(r, hoje));
    return evolucaoMensal(semPeriodo, periodo, filtros, base, hoje);
  }, [registros, periodo, filtros, base, hoje]);

  const anos = useMemo(() => {
    const lista = new Set(registros.filter((r) => r.data_saida_iso).map((r) => Number(r.data_saida_iso.slice(0, 4))));
    lista.add(periodo.ano);
    return [...lista].sort((a, b) => b - a);
  }, [registros, periodo.ano]);

  const mudarSelecaoManual = (meses: Set<number>, ano: number) =>
    setPeriodo({ faixa: inferirFaixa(meses, ano, false, hoje), meses, ano, todosAnos: false });

  const alternarMes = (mes: number) => {
    const todos = periodo.meses.size === 12;
    const meses = todos ? new Set([...TODOS_OS_MESES()].filter((m) => m !== mes)) : new Set(periodo.meses);
    if (!todos) {
      if (meses.has(mes)) meses.delete(mes);
      else meses.add(mes);
    }
    mudarSelecaoManual(meses, periodo.ano);
  };

  const mudarFiltro = (campo: keyof FiltrosCliente) => (valor: string) => setFiltros((f) => ({ ...f, [campo]: valor }));

  async function exportar() {
    setExportando(true);
    setErroExportar("");
    try {
      const resp = await fetch("/api/churn/exportar", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registros: filtrados }),
      });
      if (resp.redirected && new URL(resp.url).pathname === "/login-app") {
        throw new Error("Sua sessão expirou. Entre novamente e repita a operação.");
      }
      if (!resp.ok) throw new Error("Não foi possível gerar o Excel. Tente novamente em alguns segundos.");
      const url = URL.createObjectURL(await resp.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "churns.xlsx";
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

  const corte = base ? `${mesPorExtenso(base.corte)}${base.corte_confirmado ? "" : " (a confirmar)"}` : "";
  const rotuloTaxa = (() => {
    if (!base || !taxa) return { valor: "—", sub: carregando ? "" : "Base ativa indisponível." };
    if (taxa.ok) {
      return {
        valor: formatarPercentual(taxa.taxa),
        sub: `${taxa.cancelados} de ${taxa.base} na base`
          + (taxa.mediaMensal !== null ? ` · média mensal ${formatarPercentual(taxa.mediaMensal, 2)}` : "")
          + (taxa.parcial ? " · mês atual parcial, fora da média" : ""),
      };
    }
    if (taxa.motivo === "filtro") return { valor: "—", sub: "Só sem os filtros de cliente, CSM, vendedor e persona." };
    if (taxa.motivo === "antes-do-corte") return { valor: "—", sub: `Só a partir de ${corte}: antes, só a contagem.` };
    return { valor: "—", sub: "Sem base ativa no período." };
  })();

  const periodoTexto = rotuloPeriodo(periodo);
  const futuros = filtrados.length - efetivados.length;

  return (
    <>
      <BarraFiltros className="churn-topbar">
        <CampoFiltro rotulo="Período" className="churn-filtro-campo">
          <select
            value={periodo.faixa}
            onChange={(e) => {
              const faixa = e.target.value as Faixa;
              if (faixa) setPeriodo(periodoDaFaixa(faixa, hoje));
            }}
          >
            {FAIXAS.map((f) => (
              <option key={f.valor} value={f.valor}>{f.rotulo}</option>
            ))}
          </select>
        </CampoFiltro>
        <CampoFiltro rotulo="Mês" className="churn-filtro-campo churn-filtro-meses" comoLabel={false}>
          <div className="churn-chips filtro-chips">
            <Chip className="churn-chip" ativo={periodo.meses.size === 12 && !periodo.todosAnos}
              onClick={() => mudarSelecaoManual(TODOS_OS_MESES(), periodo.ano)}>Todos</Chip>
            {MESES_LABELS.map((rotulo, i) => (
              <Chip key={rotulo} className="churn-chip" ativo={periodo.meses.has(i + 1) && !periodo.todosAnos}
                onClick={() => alternarMes(i + 1)}>{rotulo}</Chip>
            ))}
          </div>
        </CampoFiltro>
        <CampoFiltro rotulo="Ano" className="churn-filtro-campo churn-filtro-ano" comoLabel={false}>
          <div className="churn-chips filtro-chips">
            <Chip className="churn-chip" ativo={periodo.todosAnos}
              onClick={() => (periodo.todosAnos
                ? mudarSelecaoManual(periodo.meses, periodo.ano)
                : setPeriodo({ ...periodo, faixa: "", todosAnos: true }))}>Todos</Chip>
            <select value={periodo.ano} disabled={periodo.todosAnos} aria-label="Ano"
              onChange={(e) => mudarSelecaoManual(periodo.meses, Number(e.target.value))}>
              {anos.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
        </CampoFiltro>
        <CampoFiltro rotulo="Cliente" className="churn-filtro-campo filtro-busca">
          <input type="search" placeholder="Buscar cliente..." value={filtros.busca}
            onChange={(e) => mudarFiltro("busca")(e.target.value)} />
        </CampoFiltro>
        <CampoFiltro rotulo="CSM" className="churn-filtro-campo">
          <SelectFiltro valor={filtros.csm} aoMudar={mudarFiltro("csm")} placeholder="Todos"
            opcoes={distintos([...registros.map((r) => r.csm), ...nomesCs])} />
        </CampoFiltro>
        <CampoFiltro rotulo="Vendedor" className="churn-filtro-campo">
          <SelectFiltro valor={filtros.vendedor} aoMudar={mudarFiltro("vendedor")} placeholder="Todos"
            opcoes={distintos([...registros.map((r) => r.vendedor), ...nomesComercial])} />
        </CampoFiltro>
        <CampoFiltro rotulo="Persona" className="churn-filtro-campo">
          <SelectFiltro valor={filtros.persona} aoMudar={mudarFiltro("persona")} placeholder="Todas"
            opcoes={distintos(registros.map((r) => r.persona))} />
        </CampoFiltro>
      </BarraFiltros>

      <div className="churn-conteudo">
        {erro && <p className="feed-erro" role="alert">{erro}</p>}
        {aviso && <p className="feed-erro" role="status">{aviso}</p>}
        {carregando && <p className="placeholder">Carregando cancelamentos…</p>}

        {!carregando && !erro && (
          <>
            {base && (
              <p className="churn-nota">
                Taxa de churn = cancelados ÷ base ativa no início do período. Calculada a partir de {corte}; antes,
                só a contagem.
                {base.sem_entrada > 0 && ` ${base.sem_entrada} cliente${base.sem_entrada > 1 ? "s" : ""} sem data de entrada conta${base.sem_entrada > 1 ? "m" : ""} na base desde sempre.`}
                {futuros > 0 && ` ${futuros} cancelamento${futuros > 1 ? "s" : ""} com saída futura aparece${futuros > 1 ? "m" : ""} na tabela, mas só conta${futuros > 1 ? "m" : ""} quando a data chegar.`}
              </p>
            )}

            <div className="churn-kpis">
              <CartaoKpi cor="var(--vermelho)" rotulo={`Cancelamentos · ${periodoTexto}`} valor={kpis.cancelamentos} />
              <CartaoKpi cor="var(--violeta)" rotulo="Taxa de churn" valor={rotuloTaxa.valor} sub={rotuloTaxa.sub} />
              <CartaoKpi cor="var(--azul)" rotulo="Média de tempo" valor={`${kpis.mediaTempo} meses`} />
              <CartaoKpi cor="var(--verde)" rotulo="Cliente mais antigo"
                valor={kpis.maisAntigo ? `${kpis.maisAntigo.meses_casa} meses` : "–"} sub={kpis.maisAntigo?.nome} />
              <CartaoKpi cor="var(--laranja)" rotulo="Valor total dos boletos" valor={formatarMoeda(kpis.totalBoletos)} />
            </div>

            <div className="churn-graficos-grid">
              <CartaoGrafico titulo="Cancelamentos mês a mês">
                <LinhaMensal dados={evolucao} chave="cancelamentos" cor="var(--vermelho)" nome="Cancelamentos" />
              </CartaoGrafico>
              <CartaoGrafico titulo="Receita perdida mês a mês (boletos)">
                <LinhaMensal dados={evolucao} chave="receitaPerdida" cor="var(--laranja)" nome="Receita perdida"
                  formatar={formatarMoeda} />
              </CartaoGrafico>
              <CartaoGrafico
                titulo="Taxa de churn mês a mês"
                nota={evolucao.some((p) => p.parcial) ? "O último mês está em andamento (parcial)." : undefined}
              >
                {temFiltroDeCliente(filtros)
                  ? <p className="placeholder">A taxa usa a base inteira: tire os filtros de cliente, CSM, vendedor e persona.</p>
                  : <LinhaMensal dados={evolucao} chave="taxa" cor="var(--violeta)" nome="Taxa de churn"
                      formatar={(v) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`} />}
              </CartaoGrafico>
            </div>

            <div className="churn-graficos-grid">
              <CartaoGrafico titulo="Cancelamento por motivo">
                <BarrasHorizontais itens={porMotivo(efetivados, motivos)} cor="var(--vermelho)" larguraRotulo={210} />
              </CartaoGrafico>
              <CartaoGrafico titulo="Cancelamento por tempo de casa (meses)">
                <BarrasVerticais itens={porTempoDeCasa(efetivados)} cor="var(--vermelho)" />
              </CartaoGrafico>
              <CartaoGrafico titulo="Cancelamento por tipo">
                <BarrasHorizontais itens={contarPor(efetivados, "tipo")} cor="var(--violeta)" />
              </CartaoGrafico>
              <CartaoGrafico titulo="Cancelamento por Persona">
                <BarrasHorizontais itens={contarPor(efetivados, "persona")} cor="var(--turquesa)" />
              </CartaoGrafico>
              <CartaoGrafico titulo="Cancelamento por Comercial">
                <BarrasHorizontais itens={contarPor(efetivados, "vendedor")} cor="var(--laranja)" />
              </CartaoGrafico>
              <CartaoGrafico titulo="Cancelamento por CSM">
                <BarrasHorizontais itens={contarPor(efetivados, "csm")} cor="var(--azul)" />
              </CartaoGrafico>
            </div>

            <div className="churn-grafico-card">
              <div className="churn-tabela-topo">
                <h3>Clientes cancelados</h3>
                <Botao papel="secondary" tamanho="sm" onClick={exportar} carregando={exportando}
                  disabled={!filtrados.length}>
                  Exportar Excel
                </Botao>
              </div>
              {erroExportar && <p className="feed-erro" role="alert">{erroExportar}</p>}
              <div className="crm-clientes-tabela-wrap">
                <table className="tabela-saida churn-tabela">
                  <thead>
                    <tr>
                      <th>Cliente</th><th>Tipo</th><th>Persona</th><th>Entrada</th><th>Saída</th>
                      <th>Tempo (meses)</th><th>Motivo</th><th>Motivo Cliente</th><th>Motivo CSM</th>
                      <th>Motivo Financeiro</th><th>Motivo Comercial</th><th>Boleto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.map((r) => (
                      <tr
                        key={r.id}
                        className="linha-clicavel"
                        tabIndex={0}
                        title="Abrir a Ficha do cliente"
                        onClick={() => window.irParaFicha?.(r.idcentral)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") window.irParaFicha?.(r.idcentral);
                        }}
                      >
                        <td>{r.nome}</td>
                        <td>{r.tipo || "—"}</td>
                        <td>{r.persona || "—"}</td>
                        <td>{r.data_entrada || "—"}</td>
                        <td>{r.data_saida || "—"}{saidaFutura(r, hoje) ? " (prevista)" : ""}</td>
                        <td>{r.meses_casa}</td>
                        <td>{r.motivo_cancelamento || "—"}</td>
                        <td>{r.motivo_cliente || "—"}</td>
                        <td>{r.motivo_csm || "—"}</td>
                        <td>{r.motivo_financeiro || "—"}</td>
                        <td>{r.motivo_comercial || "—"}</td>
                        <td>{r.boleto_valor ? formatarMoeda(r.boleto_valor) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filtrados.length && (
                  <p className="placeholder">Nenhum cancelamento encontrado para os filtros atuais.</p>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
