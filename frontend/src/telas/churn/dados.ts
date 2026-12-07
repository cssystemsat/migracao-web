// Regras da tela de Churn sem React: período, filtros, agrupamentos e taxa.
// Ficam aqui (funções puras) para serem testadas sem montar a tela.
// Regras da taxa: docs/PLANO_MIGRACAO_REACT.md, Fase 3.

export const MESES_LABELS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
export const REGISTRADO_PELA_IMPORTACAO = "Importação da aba CHURNS";
export const NAO_INFORMADO = "Não informado";
export const SEM_CATEGORIA = "Sem categoria";

export type RegistroChurn = {
  id: string;
  cliente_id?: number;
  idcentral: string;
  nome: string;
  tipo: string;
  persona: string;
  data_entrada: string;
  data_saida: string;
  data_saida_iso: string;
  meses_casa: number;
  csm: string;
  vendedor: string;
  motivo_cancelamento: string;
  motivo_detalhe?: string;
  motivo_cliente: string;
  motivo_csm: string;
  motivo_financeiro: string;
  motivo_comercial: string;
  boleto_valor: number | null;
  registrado_por?: string;
};

export type BaseMensal = {
  meses: { mes: string; base: number }[];
  sem_entrada: number;
  corte: string;
  corte_confirmado: boolean;
  mes_atual: string;
};

export type Faixa = "" | "currentMonth" | "last3Months" | "last6Months" | "thisYear";

export type Periodo = {
  faixa: Faixa;
  meses: Set<number>; // 1..12, usado na seleção manual
  ano: number;
  todosAnos: boolean;
};

export type FiltrosCliente = { busca: string; csm: string; vendedor: string; persona: string };

export const TODOS_OS_MESES = () => new Set(MESES_LABELS.map((_, i) => i + 1));

export function mesIso(ano: number, mes: number) {
  return `${ano}-${String(mes).padStart(2, "0")}`;
}

export function hojeIso(hoje: Date) {
  return `${mesIso(hoje.getFullYear(), hoje.getMonth() + 1)}-${String(hoje.getDate()).padStart(2, "0")}`;
}

function voltarMeses(ano: number, mes: number, n: number) {
  const total = ano * 12 + (mes - 1) - n;
  return { ano: Math.floor(total / 12), mes: (total % 12) + 1 };
}

export function periodoDaFaixa(faixa: Exclude<Faixa, "">, hoje: Date): Periodo {
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth() + 1;
  if (faixa === "currentMonth") return { faixa, meses: new Set([mes]), ano, todosAnos: false };
  if (faixa === "thisYear") return { faixa, meses: TODOS_OS_MESES(), ano, todosAnos: false };
  const n = faixa === "last3Months" ? 3 : 6;
  // Os meses no ano atual (os chips mostram um ano só); os do ano anterior
  // entram pelo mesesDoPeriodo.
  const meses = new Set<number>();
  for (let i = 0; i < n; i++) {
    const m = voltarMeses(ano, mes, i);
    if (m.ano === ano) meses.add(m.mes);
  }
  return { faixa, meses, ano, todosAnos: false };
}

// Meses ("AAAA-MM") que o período cobre. `null` = todos (sem filtro de data).
export function mesesDoPeriodo(periodo: Periodo, hoje: Date): string[] | null {
  if (periodo.todosAnos) return null;
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth() + 1;
  if (periodo.faixa === "last3Months" || periodo.faixa === "last6Months") {
    const n = periodo.faixa === "last3Months" ? 3 : 6;
    const lista: string[] = [];
    for (let i = n - 1; i >= 0; i--) {
      const m = voltarMeses(ano, mes, i);
      lista.push(mesIso(m.ano, m.mes));
    }
    return lista;
  }
  return [...periodo.meses].sort((a, b) => a - b).map((m) => mesIso(periodo.ano, m));
}

// Faixa que corresponde a uma seleção manual (para o select "Período").
export function inferirFaixa(meses: Set<number>, ano: number, todosAnos: boolean, hoje: Date): Faixa {
  if (todosAnos || ano !== hoje.getFullYear()) return "";
  if (meses.size === 12) return "thisYear";
  const mesAtual = hoje.getMonth() + 1;
  if (meses.size === 1 && meses.has(mesAtual)) return "currentMonth";
  for (const faixa of ["last3Months", "last6Months"] as const) {
    const esperado = periodoDaFaixa(faixa, hoje).meses;
    if (esperado.size === meses.size && [...esperado].every((m) => meses.has(m))) return faixa;
  }
  return "";
}

export function rotuloPeriodo(periodo: Periodo) {
  const rotulos: Record<string, string> = {
    currentMonth: "Mês atual", last3Months: "Últimos 3 meses", last6Months: "Últimos 6 meses", thisYear: "Esse ano",
  };
  if (periodo.faixa) return rotulos[periodo.faixa];
  if (periodo.todosAnos) return "Todos os anos";
  if (periodo.meses.size === 12) return `Todos os meses de ${periodo.ano}`;
  if (periodo.meses.size === 1) return `${MESES_LABELS[[...periodo.meses][0] - 1]} de ${periodo.ano}`;
  return `${periodo.meses.size} meses de ${periodo.ano}`;
}

export function temFiltroDeCliente(f: FiltrosCliente) {
  return Boolean(f.busca.trim() || f.csm || f.vendedor || f.persona);
}

export function filtrarRegistros(registros: RegistroChurn[], periodo: Periodo, filtros: FiltrosCliente, hoje: Date) {
  const meses = mesesDoPeriodo(periodo, hoje);
  const noPeriodo = meses ? new Set(meses) : null;
  const busca = filtros.busca.trim().toLowerCase();
  return registros
    .filter((r) => {
      if (!r.data_saida_iso) return false;
      if (noPeriodo && !noPeriodo.has(r.data_saida_iso.slice(0, 7))) return false;
      if (busca && !r.nome.toLowerCase().includes(busca)) return false;
      if (filtros.csm && r.csm !== filtros.csm) return false;
      if (filtros.vendedor && r.vendedor !== filtros.vendedor) return false;
      if (filtros.persona && r.persona !== filtros.persona) return false;
      return true;
    })
    .sort((a, b) => b.data_saida_iso.localeCompare(a.data_saida_iso));
}

// "Cancelamento anunciado": saída depois de hoje. Aparece na tabela, mas só
// conta (KPIs, gráficos, taxa) quando a data chegar.
export function saidaFutura(r: RegistroChurn, hoje: Date) {
  return r.data_saida_iso > hojeIso(hoje);
}

export type Item = { nome: string; valor: number };

export const FAIXAS_TEMPO: [string, number, number][] = [
  ["0–3", 0, 3], ["3–6", 3, 6], ["6–12", 6, 12], ["12–24", 12, 24], ["24+", 24, Infinity],
];

export function porTempoDeCasa(registros: RegistroChurn[]): Item[] {
  return FAIXAS_TEMPO.map(([nome, min, max]) => ({
    nome, valor: registros.filter((r) => r.meses_casa >= min && r.meses_casa < max).length,
  }));
}

export function contarPor(registros: RegistroChurn[], campo: "tipo" | "persona" | "vendedor" | "csm"): Item[] {
  const contagem = new Map<string, number>();
  registros.forEach((r) => {
    const chave = r[campo] || "Sem valor";
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  });
  return [...contagem].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
}

// Motivo para o gráfico: o da lista; vazio vindo da importação da planilha =
// "Não informado"; vazio registrado pela Ficha = "Sem categoria" (registro
// anterior à lista, esperando alguém escolher o motivo).
export function categoriaMotivo(r: RegistroChurn, motivos: string[]) {
  if (r.motivo_cancelamento && motivos.includes(r.motivo_cancelamento)) return r.motivo_cancelamento;
  return r.registrado_por === REGISTRADO_PELA_IMPORTACAO ? NAO_INFORMADO : SEM_CATEGORIA;
}

export function porMotivo(registros: RegistroChurn[], motivos: string[]): Item[] {
  const contagem = new Map<string, number>(motivos.map((m) => [m, 0]));
  registros.forEach((r) => {
    const c = categoriaMotivo(r, motivos);
    contagem.set(c, (contagem.get(c) ?? 0) + 1);
  });
  return [...contagem]
    .filter(([nome, valor]) => valor > 0 || motivos.includes(nome))
    .map(([nome, valor]) => ({ nome, valor }))
    .sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, "pt-BR"));
}

export type Kpis = {
  cancelamentos: number;
  mediaTempo: number;
  maisAntigo: RegistroChurn | null;
  totalBoletos: number;
};

export function calcularKpis(registros: RegistroChurn[]): Kpis {
  const mediaTempo = registros.length
    ? Math.round(registros.reduce((s, r) => s + r.meses_casa, 0) / registros.length)
    : 0;
  const maisAntigo = registros.reduce<RegistroChurn | null>(
    (maior, r) => (!maior || r.meses_casa > maior.meses_casa ? r : maior), null);
  return {
    cancelamentos: registros.length,
    mediaTempo,
    maisAntigo,
    totalBoletos: registros.reduce((s, r) => s + (r.boleto_valor ?? 0), 0),
  };
}

export type Taxa =
  | { ok: true; taxa: number; mediaMensal: number | null; base: number; cancelados: number; parcial: boolean }
  | { ok: false; motivo: "filtro" | "antes-do-corte" | "sem-base" };

function contarPorMes(registros: RegistroChurn[]) {
  const porMes = new Map<string, RegistroChurn[]>();
  registros.forEach((r) => {
    const mes = r.data_saida_iso.slice(0, 7);
    porMes.set(mes, [...(porMes.get(mes) ?? []), r]);
  });
  return porMes;
}

// Taxa do período = cancelados no período ÷ base no início do período, com a
// média das taxas mensais ao lado. A média é só dos meses fechados: o mês
// atual (em andamento) fica fora dela, mas entra na taxa do período e no
// gráfico, marcado como parcial; sem mês fechado, a média fica null. Só sem filtro de cliente (a base é a
// carteira inteira) e só com o período todo a partir do corte.
// `efetivados`: registros do período já sem as saídas futuras.
export function calcularTaxa(
  efetivados: RegistroChurn[], periodo: Periodo, filtros: FiltrosCliente, base: BaseMensal, hoje: Date,
): Taxa {
  if (temFiltroDeCliente(filtros)) return { ok: false, motivo: "filtro" };
  const baseDoMes = new Map(base.meses.map((m) => [m.mes, m.base]));
  const meses = (mesesDoPeriodo(periodo, hoje) ?? base.meses.map((m) => m.mes)).filter((m) => m <= base.mes_atual);
  if (!meses.length) return { ok: false, motivo: "sem-base" };
  if (meses[0] < base.corte) return { ok: false, motivo: "antes-do-corte" };
  const baseInicio = baseDoMes.get(meses[0]) ?? 0;
  if (!baseInicio) return { ok: false, motivo: "sem-base" };
  const porMes = contarPorMes(efetivados);
  const taxasMensais = meses
    .filter((m) => m !== base.mes_atual)
    .map((m) => (porMes.get(m)?.length ?? 0) / (baseDoMes.get(m) || baseInicio));
  const cancelados = meses.reduce((s, m) => s + (porMes.get(m)?.length ?? 0), 0);
  return {
    ok: true,
    taxa: cancelados / baseInicio,
    mediaMensal: taxasMensais.length ? taxasMensais.reduce((s, t) => s + t, 0) / taxasMensais.length : null,
    base: baseInicio,
    cancelados,
    parcial: meses.includes(base.mes_atual),
  };
}

export type PontoMes = {
  mes: string;
  rotulo: string;
  cancelamentos: number;
  receitaPerdida: number;
  taxa: number | null; // %; null antes do corte ou com filtro de cliente
  parcial: boolean;
};

// Evolução mês a mês: os meses do período até o mês atual; período curto
// (menos de 12 meses) ganha os meses anteriores para dar contexto, até 12.
export function evolucaoMensal(
  efetivadosSemPeriodo: RegistroChurn[], periodo: Periodo, filtros: FiltrosCliente, base: BaseMensal, hoje: Date,
): PontoMes[] {
  const todos = base.meses.map((m) => m.mes);
  if (!todos.length) return [];
  let meses = (mesesDoPeriodo(periodo, hoje) ?? todos).filter((m) => m <= base.mes_atual);
  if (!meses.length) return [];
  if (meses.length < 12) {
    const fim = todos.indexOf(meses[meses.length - 1]);
    if (fim >= 0) meses = todos.slice(Math.max(0, fim - 11), fim + 1);
  }
  const baseDoMes = new Map(base.meses.map((m) => [m.mes, m.base]));
  const porMes = contarPorMes(efetivadosSemPeriodo);
  const comTaxa = !temFiltroDeCliente(filtros);
  return meses.map((mes) => {
    const doMes = porMes.get(mes) ?? [];
    const b = baseDoMes.get(mes) ?? 0;
    const [ano, m] = mes.split("-");
    return {
      mes,
      rotulo: `${MESES_LABELS[Number(m) - 1]}/${ano.slice(2)}`,
      cancelamentos: doMes.length,
      receitaPerdida: doMes.reduce((s, r) => s + (r.boleto_valor ?? 0), 0),
      taxa: comTaxa && mes >= base.corte && b ? (doMes.length / b) * 100 : null,
      parcial: mes === base.mes_atual,
    };
  });
}

export function mesPorExtenso(mes: string) {
  const [ano, m] = mes.split("-");
  return `${MESES_LABELS[Number(m) - 1].toLowerCase()}/${ano}`;
}

export const formatarMoeda = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const formatarPercentual = (v: number, casas = 1) =>
  `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
