// Regras da tela de Churn sem React: período, filtros, agrupamentos e taxa.
// Ficam aqui (funções puras) para serem testadas sem montar a tela.
// Regras da taxa: docs/PLANO_MIGRACAO_REACT.md, Fase 3.

import type { DefFiltro, OpcaoFiltro } from "../../componentes/tabela/filtros";
import { ordemDoTexto as ordemDoTextoGenerico, ordemParaTexto as ordemParaTextoGenerico, ordenarLinhas } from "../../componentes/tabela/ordenacao";

export const MESES_LABELS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
export const REGISTRADO_PELA_IMPORTACAO = "Importação da aba CHURNS";
export const NAO_INFORMADO = "Não informado";
// Cancelamento registrado pela Ficha sem um motivo da lista (vazio ou texto
// fora dela). Até 11/12/2026 chamava "Sem categoria"; o termo foi unificado
// com o "sem motivo" do aviso de pendências (link antigo é convertido).
export const SEM_MOTIVO = "Sem motivo";
const SEM_MOTIVO_ANTIGO = "Sem categoria";
// Categoria dos gráficos/filtros para campo vazio (tipo, persona, CSM,
// vendedor); como filtro, quer dizer "campo vazio".
export const SEM_VALOR = "Sem valor";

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

// Período = um intervalo de meses ("AAAA-MM", de/até inclusive) com um nome
// de atalho. Os atalhos são relativos a hoje (na URL vão pelo nome, então um
// link de "Últimos 3 meses" recalcula no dia em que for aberto); de/até
// escolhidos à mão = "personalizado" (fixo). de/até null = todo o histórico.
export type Atalho =
  | "mesAtual" | "ultimos3" | "ultimos6" | "ultimos12" | "esseAno" | "anoPassado" | "tudo" | "personalizado";

export type Periodo = { atalho: Atalho; de: string | null; ate: string | null };

export const ATALHOS: { valor: Exclude<Atalho, "personalizado">; rotulo: string }[] = [
  { valor: "mesAtual", rotulo: "Mês atual" },
  { valor: "ultimos3", rotulo: "Últimos 3 meses" },
  { valor: "ultimos6", rotulo: "Últimos 6 meses" },
  { valor: "ultimos12", rotulo: "Últimos 12 meses" },
  { valor: "esseAno", rotulo: "Esse ano" },
  { valor: "anoPassado", rotulo: "Ano passado" },
  { valor: "tudo", rotulo: "Tudo" },
];

export const ATALHO_PADRAO = "esseAno";
export const PERIODO_TUDO: Periodo = { atalho: "tudo", de: null, ate: null };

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

export function periodoDoAtalho(atalho: Exclude<Atalho, "personalizado">, hoje: Date): Periodo {
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth() + 1;
  const atual = mesIso(ano, mes);
  const ultimos = (n: number) => {
    const inicio = voltarMeses(ano, mes, n - 1);
    return { atalho, de: mesIso(inicio.ano, inicio.mes), ate: atual };
  };
  switch (atalho) {
    case "mesAtual": return { atalho, de: atual, ate: atual };
    case "ultimos3": return ultimos(3);
    case "ultimos6": return ultimos(6);
    case "ultimos12": return ultimos(12);
    // Até dezembro: saída prevista para o resto do ano aparece na tabela.
    case "esseAno": return { atalho, de: mesIso(ano, 1), ate: mesIso(ano, 12) };
    case "anoPassado": return { atalho, de: mesIso(ano - 1, 1), ate: mesIso(ano - 1, 12) };
    case "tudo": return PERIODO_TUDO;
  }
}

// Atalho que corresponde a um intervalo; nenhum = "personalizado".
export function atalhoDoIntervalo(de: string, ate: string, hoje: Date): Atalho {
  const achado = ATALHOS.find((a) => {
    if (a.valor === "tudo") return false;
    const p = periodoDoAtalho(a.valor, hoje);
    return p.de === de && p.ate === ate;
  });
  return achado ? achado.valor : "personalizado";
}

// Intervalo escolhido à mão: "de" depois de "até" troca de lugar.
export function periodoDoIntervalo(de: string, ate: string, hoje: Date): Periodo {
  const [a, b] = de <= ate ? [de, ate] : [ate, de];
  return { atalho: atalhoDoIntervalo(a, b, hoje), de: a, ate: b };
}

// Meses ("AAAA-MM") que o período cobre. `null` = todos (sem filtro de data).
export function mesesDoPeriodo(periodo: Periodo): string[] | null {
  if (!periodo.de || !periodo.ate) return null;
  const [anoIni, mesIni] = periodo.de.split("-").map(Number);
  const lista: string[] = [];
  for (let total = anoIni * 12 + mesIni - 1; ; total++) {
    const m = mesIso(Math.floor(total / 12), (total % 12) + 1);
    if (m > periodo.ate) break;
    lista.push(m);
  }
  return lista;
}

export function rotuloPeriodo(periodo: Periodo) {
  const atalho = ATALHOS.find((a) => a.valor === periodo.atalho);
  if (atalho) return atalho.rotulo;
  if (!periodo.de || !periodo.ate) return "Tudo";
  if (periodo.de === periodo.ate) return mesPorExtenso(periodo.de);
  return `${mesPorExtenso(periodo.de)} – ${mesPorExtenso(periodo.ate)}`;
}

// Filtros além do período. Para um filtro novo (ex.: clique no gráfico):
// acrescentar a chave no tipo e uma linha em CAMPOS_FILTRO — a linha de
// filtros ativos, a URL e a regra da taxa já leem daqui.
export type FiltrosCliente = {
  busca: string; csm: string; vendedor: string; persona: string; tipo: string; motivo: string; tempo: string;
  pendencia: string; // Pendencia ou "" (ver "Pendências de dados")
};

export const FILTROS_VAZIOS: FiltrosCliente = {
  busca: "", csm: "", vendedor: "", persona: "", tipo: "", motivo: "", tempo: "", pendencia: "",
};

// tiraTaxa: a base da taxa é a carteira inteira. Cliente, CSM, vendedor,
// persona, tipo e tempo de casa existem também no cliente ativo; o certo seria dividir pela
// base daquela parte, que a rota não separa — então sem taxa. Motivo só
// existe no cancelamento: a base inteira é o único denominador possível, e o
// resultado é a fatia da taxa total causada por aquele motivo.
// rotuloValor: como o valor aparece no chip de filtro ativo (padrão: o próprio).
// Pendência tira a taxa: é recorte de qualidade de dado, não de churn.
export const CAMPOS_FILTRO: {
  chave: keyof FiltrosCliente; rotulo: string; tiraTaxa: boolean; rotuloValor?: (v: string) => string;
}[] = [
  { chave: "busca", rotulo: "Cliente", tiraTaxa: true },
  { chave: "motivo", rotulo: "Motivo", tiraTaxa: false },
  { chave: "tipo", rotulo: "Fase", tiraTaxa: true },
  { chave: "tempo", rotulo: "Tempo de casa (meses)", tiraTaxa: true },
  { chave: "csm", rotulo: "CSM", tiraTaxa: true },
  { chave: "vendedor", rotulo: "Vendedor", tiraTaxa: true },
  { chave: "persona", rotulo: "Persona", tiraTaxa: true },
  { chave: "pendencia", rotulo: "Pendência", tiraTaxa: true,
    rotuloValor: (v) => ROTULOS_PENDENCIA[v as Pendencia] ?? v },
];

export function filtroQueTiraTaxa(f: FiltrosCliente) {
  return CAMPOS_FILTRO.some((c) => c.tiraTaxa && f[c.chave].trim());
}

export type FiltroAtivo = { chave: "periodo" | keyof FiltrosCliente; rotulo: string; valor: string };

// Só o que difere do padrão (Esse ano, sem filtro).
export function filtrosAtivos(periodo: Periodo, filtros: FiltrosCliente): FiltroAtivo[] {
  const lista: FiltroAtivo[] = [];
  if (periodo.atalho !== ATALHO_PADRAO) lista.push({ chave: "periodo", rotulo: "Período", valor: rotuloPeriodo(periodo) });
  CAMPOS_FILTRO.forEach((c) => {
    const valor = filtros[c.chave].trim();
    if (valor) lista.push({ chave: c.chave, rotulo: c.rotulo, valor: c.rotuloValor ? c.rotuloValor(valor) : valor });
  });
  return lista;
}

// URL (query string). Padrão = sem query. Atalho vai pelo nome (relativo);
// personalizado vai por de/até (fixo). Valor inválido = padrão.
const MES_VALIDO = /^\d{4}-(0[1-9]|1[0-2])$/;

// Estado de visualização (não é filtro: não entra nos filtros ativos nem na
// regra da taxa), também guardado na URL.
export type MedidaTendencia = "cancelamentos" | "receita" | "taxa";
export type Visao = { tendencia: MedidaTendencia; ordem: Ordem };
export const VISAO_PADRAO: Visao = { tendencia: "cancelamentos", ordem: { campo: "saida", sentido: "desc" } }; // = ORDEM_PADRAO (declarado abaixo)
const MEDIDAS: MedidaTendencia[] = ["cancelamentos", "receita", "taxa"];

export function filtrosParaUrl(periodo: Periodo, filtros: FiltrosCliente, visao: Visao = VISAO_PADRAO) {
  const q = new URLSearchParams();
  if (periodo.atalho === "personalizado" && periodo.de && periodo.ate) {
    q.set("de", periodo.de);
    q.set("ate", periodo.ate);
  } else if (periodo.atalho !== ATALHO_PADRAO) {
    q.set("periodo", periodo.atalho);
  }
  CAMPOS_FILTRO.forEach((c) => {
    const valor = filtros[c.chave].trim();
    if (valor) q.set(c.chave, valor);
  });
  if (visao.tendencia !== VISAO_PADRAO.tendencia) q.set("tendencia", visao.tendencia);
  if (ordemParaTexto(visao.ordem) !== ordemParaTexto(ORDEM_PADRAO)) q.set("ordem", ordemParaTexto(visao.ordem));
  const texto = q.toString();
  return texto ? `?${texto}` : "";
}

export function filtrosDaUrl(search: string, hoje: Date): { periodo: Periodo; filtros: FiltrosCliente; visao: Visao } {
  const q = new URLSearchParams(search);
  const filtros = { ...FILTROS_VAZIOS };
  CAMPOS_FILTRO.forEach((c) => {
    filtros[c.chave] = (q.get(c.chave) ?? "").trim();
  });
  if (filtros.motivo === SEM_MOTIVO_ANTIGO) filtros.motivo = SEM_MOTIVO; // link antigo
  const de = q.get("de") ?? "";
  const ate = q.get("ate") ?? "";
  const atalho = ATALHOS.find((a) => a.valor === q.get("periodo"));
  let periodo = periodoDoAtalho(ATALHO_PADRAO, hoje);
  if (MES_VALIDO.test(de) || MES_VALIDO.test(ate)) {
    const ini = MES_VALIDO.test(de) ? de : ate;
    const fim = MES_VALIDO.test(ate) ? ate : de;
    periodo = periodoDoIntervalo(ini, fim, hoje);
  } else if (atalho) {
    periodo = periodoDoAtalho(atalho.valor, hoje);
  }
  const tendencia = MEDIDAS.find((m) => m === q.get("tendencia")) ?? VISAO_PADRAO.tendencia;
  return { periodo, filtros, visao: { tendencia, ordem: ordemDoTexto(q.get("ordem")) } };
}

// Como cada filtro casa com um registro (valor já preenchido). É a mesma
// regra de sempre do filtrarRegistros, separada por chave para as
// definições de filtro da tabela (defsFiltroChurn) usarem.
export function casaFiltroChurn(motivos: string[]): Record<keyof FiltrosCliente, (r: RegistroChurn, valor: string) => boolean> {
  return {
    busca: (r, valor) => r.nome.toLowerCase().includes(valor.trim().toLowerCase()),
    csm: (r, valor) => bate(r.csm, valor),
    vendedor: (r, valor) => bate(r.vendedor, valor),
    persona: (r, valor) => bate(r.persona, valor),
    tipo: (r, valor) => bate(r.tipo, valor),
    motivo: (r, valor) => categoriaMotivo(r, motivos) === valor,
    tempo: (r, valor) => faixaDeTempo(r.meses_casa) === valor,
    pendencia: (r, valor) => temPendencia(r, motivos, valor),
  };
}

// CAMPOS_FILTRO no formato DefFiltro da tabela padrão. Escolha única
// (multiplo: false): o estado da Churn é um valor por filtro, ligado aos
// gráficos (selecionado), à taxa (tiraTaxa) e à URL (filtrosParaUrl).
export function defsFiltroChurn(motivos: string[]): Record<keyof FiltrosCliente, DefFiltro<RegistroChurn>> {
  const casa = casaFiltroChurn(motivos);
  return Object.fromEntries(CAMPOS_FILTRO.map((c) => [c.chave, {
    chave: c.chave, rotulo: c.rotulo, tipo: c.chave === "busca" ? "busca" : "select",
    casa: casa[c.chave], rotuloValor: c.rotuloValor, multiplo: false,
  } satisfies DefFiltro<RegistroChurn>])) as Record<keyof FiltrosCliente, DefFiltro<RegistroChurn>>;
}

export function filtrarRegistros(registros: RegistroChurn[], periodo: Periodo, filtros: FiltrosCliente, motivos: string[]) {
  const meses = mesesDoPeriodo(periodo);
  const noPeriodo = meses ? new Set(meses) : null;
  const casa = casaFiltroChurn(motivos);
  const ligados = CAMPOS_FILTRO.map((c) => c.chave)
    .filter((chave) => (chave === "busca" ? filtros.busca.trim() : filtros[chave]));
  return registros
    .filter((r) => {
      if (!r.data_saida_iso) return false;
      if (noPeriodo && !noPeriodo.has(r.data_saida_iso.slice(0, 7))) return false;
      return ligados.every((chave) => casa[chave](r, filtros[chave]));
    })
    .sort((a, b) => b.data_saida_iso.localeCompare(a.data_saida_iso));
}
// Valor do campo bate com o filtro (filtro vazio = tudo; SEM_VALOR = campo vazio).
function bate(valor: string, filtro: string) {
  if (!filtro) return true;
  return filtro === SEM_VALOR ? !valor : valor === filtro;
}

// Todos os filtros menos um: cada gráfico de dimensão (motivo, tipo…) ignora
// o próprio filtro, para continuar mostrando as outras barras e destacar a
// escolhida (filtro cruzado).
export function filtrarExceto(
  registros: RegistroChurn[], periodo: Periodo, filtros: FiltrosCliente, motivos: string[], chave: keyof FiltrosCliente,
) {
  return filtrarRegistros(registros, periodo, { ...filtros, [chave]: "" }, motivos);
}

// Clique num mês da tendência: o período vira só aquele mês.
export function periodoDoMes(mes: string, hoje: Date): Periodo {
  return periodoDoIntervalo(mes, mes, hoje);
}

export type OpcaoContada = { valor: string; rotulo: string };

function contarCampo(registros: RegistroChurn[], campo: "csm" | "vendedor" | "tipo" | "persona", selecionado: string) {
  const contagem = new Map<string, number>();
  registros.forEach((r) => {
    const chave = r[campo] || SEM_VALOR;
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  });
  if (selecionado && !contagem.has(selecionado)) contagem.set(selecionado, 0);
  return [...contagem].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
}

// Opções de um select com a contagem ao lado ("Ana (12)"), só de quem tem
// cancelamento nos registros dados (o período); quem está selecionado entra
// mesmo com zero, para o filtro não sumir sem aviso.
export function opcoesContadas(registros: RegistroChurn[], campo: "csm" | "vendedor" | "tipo" | "persona", selecionado: string): OpcaoContada[] {
  return contarCampo(registros, campo, selecionado).map(([valor, n]) => ({ valor, rotulo: `${valor} (${n})` }));
}

// Opções do funil das colunas da tabela (Motivo, CSM, Vendedor, Tempo de
// casa): as mesmas listas e contagens dos selects, com a contagem à parte.
export type ColunaFiltroChurn = "motivo" | "csm" | "vendedor" | "tempo";
export function opcoesFunilChurn(registros: RegistroChurn[], motivos: string[], filtros: FiltrosCliente): Record<ColunaFiltroChurn, OpcaoFiltro[]> {
  const motivo = porMotivo(registros, motivos);
  if (filtros.motivo && !motivo.some((i) => i.nome === filtros.motivo)) motivo.push({ nome: filtros.motivo, valor: 0 });
  const campo = (c: "csm" | "vendedor") => contarCampo(registros, c, filtros[c]).map(([valor, contagem]) => ({ valor, contagem }));
  return {
    motivo: motivo.map((i) => ({ valor: i.nome, contagem: i.valor })),
    csm: campo("csm"),
    vendedor: campo("vendedor"),
    tempo: porTempoDeCasa(registros).map((i) => ({ valor: i.nome, contagem: i.valor })),
  };
}
// Motivos: a lista inteira (mesmo com zero, como no gráfico) mais "Não
// informado"/"Sem motivo" só se houver, e o selecionado.
export function opcoesDeMotivo(registros: RegistroChurn[], motivos: string[], selecionado: string): OpcaoContada[] {
  const itens = porMotivo(registros, motivos);
  if (selecionado && !itens.some((i) => i.nome === selecionado)) itens.push({ nome: selecionado, valor: 0 });
  return itens.map((i) => ({ valor: i.nome, rotulo: `${i.nome} (${i.valor})` }));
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

export function faixaDeTempo(meses: number) {
  return FAIXAS_TEMPO.find(([, min, max]) => meses >= min && meses < max)?.[0] ?? "";
}

export function porTempoDeCasa(registros: RegistroChurn[]): Item[] {
  return FAIXAS_TEMPO.map(([nome, min, max]) => ({
    nome, valor: registros.filter((r) => r.meses_casa >= min && r.meses_casa < max).length,
  }));
}

// Fases na ordem do ciclo do cliente; as três aparecem sempre no gráfico
// (Implantação só existe nos registros feitos pela Ficha — os antigos da
// planilha só têm Onboarding/Ongoing).
export const FASES = ["Implantação", "Onboarding", "Ongoing"];

export function porFase(registros: RegistroChurn[]): Item[] {
  const contagem = contarPor(registros, "tipo");
  const fixas = FASES.map((nome) => ({ nome, valor: contagem.find((i) => i.nome === nome)?.valor ?? 0 }));
  return [...fixas, ...contagem.filter((i) => !FASES.includes(i.nome))];
}

export function contarPor(registros: RegistroChurn[], campo: "tipo" | "persona" | "vendedor" | "csm"): Item[] {
  const contagem = new Map<string, number>();
  registros.forEach((r) => {
    const chave = r[campo] || SEM_VALOR;
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  });
  return [...contagem].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
}

// Motivo para o gráfico: o da lista; vazio vindo da importação da planilha =
// "Não informado"; vazio registrado pela Ficha = "Sem motivo" (registro
// anterior à lista, esperando alguém escolher o motivo).
export function categoriaMotivo(r: RegistroChurn, motivos: string[]) {
  if (r.motivo_cancelamento && motivos.includes(r.motivo_cancelamento)) return r.motivo_cancelamento;
  return r.registrado_por === REGISTRADO_PELA_IMPORTACAO ? NAO_INFORMADO : SEM_MOTIVO;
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
  totalBoletos: number; // "Receita mensal perdida": soma do boleto mensal
  semBoleto: number; // boleto não informado (conta como 0 na soma)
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
    semBoleto: registros.filter((r) => r.boleto_valor == null).length,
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
// gráfico, marcado como parcial; sem mês fechado, a média fica null. Só sem os
// filtros que tiram a taxa (CAMPOS_FILTRO) e só com o período todo a partir do
// corte. Com filtro de motivo, é a fatia da taxa total causada por ele.
// `efetivados`: registros do período já sem as saídas futuras.
export function calcularTaxa(
  efetivados: RegistroChurn[], periodo: Periodo, filtros: FiltrosCliente, base: BaseMensal,
): Taxa {
  if (filtroQueTiraTaxa(filtros)) return { ok: false, motivo: "filtro" };
  const baseDoMes = new Map(base.meses.map((m) => [m.mes, m.base]));
  const meses = (mesesDoPeriodo(periodo) ?? base.meses.map((m) => m.mes)).filter((m) => m <= base.mes_atual);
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
  taxa: number | null; // %; null antes do corte ou com filtro que tira a taxa
  parcial: boolean;
};

// Evolução mês a mês: os meses do período até o mês atual; período curto
// (menos de 12 meses) ganha os meses anteriores para dar contexto, até 12.
export function evolucaoMensal(
  efetivadosSemPeriodo: RegistroChurn[], periodo: Periodo, filtros: FiltrosCliente, base: BaseMensal,
): PontoMes[] {
  const todos = base.meses.map((m) => m.mes);
  if (!todos.length) return [];
  let meses = (mesesDoPeriodo(periodo) ?? todos).filter((m) => m <= base.mes_atual);
  if (!meses.length) return [];
  if (meses.length < 12) {
    const fim = todos.indexOf(meses[meses.length - 1]);
    if (fim >= 0) meses = todos.slice(Math.max(0, fim - 11), fim + 1);
  }
  const baseDoMes = new Map(base.meses.map((m) => [m.mes, m.base]));
  const porMes = contarPorMes(efetivadosSemPeriodo);
  const comTaxa = !filtroQueTiraTaxa(filtros);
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

// --- Pendências de dados (aviso acima dos KPIs) ---------------------------
// Só os registros feitos pela Ficha entram no aviso: é o que dá para
// completar. Os importados da aba CHURNS são histórico (o motivo/boleto da
// maioria não se recupera) e ficam só no tooltip, ainda filtráveis.

export type Pendencia = "ficha" | "ficha-motivo" | "ficha-boleto" | "planilha";
export const ROTULOS_PENDENCIA: Record<Pendencia, string> = {
  ficha: "sem motivo ou boleto (Ficha)",
  "ficha-motivo": "sem motivo (Ficha)",
  "ficha-boleto": "sem boleto (Ficha)",
  planilha: "sem motivo ou boleto (antigos da planilha)",
};

export function importado(r: RegistroChurn) {
  return r.registrado_por === REGISTRADO_PELA_IMPORTACAO;
}

// O que falta no registro: motivo (não é um da lista) e/ou boleto (null;
// boleto 0 é valor informado).
export function faltaNoRegistro(r: RegistroChurn, motivos: string[]): ("motivo" | "boleto")[] {
  const falta: ("motivo" | "boleto")[] = [];
  if (!motivos.includes(categoriaMotivo(r, motivos))) falta.push("motivo");
  if (r.boleto_valor == null) falta.push("boleto");
  return falta;
}

export function temPendencia(r: RegistroChurn, motivos: string[], pendencia: string) {
  const falta = faltaNoRegistro(r, motivos);
  switch (pendencia) {
    case "ficha": return !importado(r) && falta.length > 0;
    case "ficha-motivo": return !importado(r) && falta.includes("motivo");
    case "ficha-boleto": return !importado(r) && falta.includes("boleto");
    case "planilha": return importado(r) && falta.length > 0;
    default: return true;
  }
}

export function pendencias(registros: RegistroChurn[], motivos: string[]) {
  const p = { fichaSemMotivo: 0, fichaSemBoleto: 0, ficha: 0, planilha: 0, planilhaSemMotivo: 0, planilhaSemBoleto: 0 };
  registros.forEach((r) => {
    const falta = faltaNoRegistro(r, motivos);
    if (!falta.length) return;
    if (importado(r)) {
      p.planilha++;
      if (falta.includes("motivo")) p.planilhaSemMotivo++;
      if (falta.includes("boleto")) p.planilhaSemBoleto++;
    } else {
      p.ficha++;
      if (falta.includes("motivo")) p.fichaSemMotivo++;
      if (falta.includes("boleto")) p.fichaSemBoleto++;
    }
  });
  return p;
}

// --- Comparação dos KPIs ---------------------------------------------------
// Contagens (cancelamentos, receita, tempo de casa) por DIA: o período vai
// só até hoje, e o anterior tem o mesmo número de meses, recuado, com o mesmo
// dia de corte (em 06/12, "Esse ano" = 01/01–06/12 contra 01/01–06/12 do ano
// anterior). A taxa compara a MÉDIA MENSAL (só meses fechados) de cada
// período, por mês inteiro — a fórmula da taxa não muda; "Mês atual" não tem
// mês fechado, então fica sem comparação de taxa.

export type IntervaloDias = { ini: string; fim: string }; // "AAAA-MM-DD", inclusive

function ultimoDia(ano: number, mes: number) {
  return new Date(ano, mes, 0).getDate();
}

function partes(dia: string) {
  const [a, m, d] = dia.split("-").map(Number);
  return { a, m, d };
}

function ehFimDoMes(dia: string) {
  const { a, m, d } = partes(dia);
  return d === ultimoDia(a, m);
}

// Recua (n negativo) ou avança n meses; dia que não existe vira o último do
// mês, e fim de mês continua fim de mês.
export function deslocarDia(dia: string, n: number) {
  const { a, m, d } = partes(dia);
  const alvo = voltarMeses(a, m, -n);
  const ult = ultimoDia(alvo.ano, alvo.mes);
  const novoDia = ehFimDoMes(dia) ? ult : Math.min(d, ult);
  return `${mesIso(alvo.ano, alvo.mes)}-${String(novoDia).padStart(2, "0")}`;
}

export function deslocarMes(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number);
  const alvo = voltarMeses(a, m, -n);
  return mesIso(alvo.ano, alvo.mes);
}

export function mesesNoPeriodo(periodo: Periodo) {
  return mesesDoPeriodo(periodo)?.length ?? 0;
}

// Período cortado em hoje; null = Tudo ou período todo no futuro.
export function intervaloEfetivo(periodo: Periodo, hoje: Date): IntervaloDias | null {
  if (!periodo.de || !periodo.ate) return null;
  const [a, m] = periodo.ate.split("-").map(Number);
  const fimDoPeriodo = `${periodo.ate}-${String(ultimoDia(a, m)).padStart(2, "0")}`;
  const ini = `${periodo.de}-01`;
  const fim = fimDoPeriodo < hojeIso(hoje) ? fimDoPeriodo : hojeIso(hoje);
  return ini <= fim ? { ini, fim } : null;
}

export type Comparacao = {
  tipo: "anterior" | "anoAnterior";
  intervalo: IntervaloDias; // contagens
  periodoMeses: Periodo; // taxa (meses inteiros)
  rotulo: string;
};

export function rotuloIntervalo(iv: IntervaloDias) {
  const curto = (dia: string) => {
    const { a, m } = partes(dia);
    return { mes: MESES_LABELS[m - 1].toLowerCase(), ano: String(a).slice(2) };
  };
  const mesesInteiros = iv.ini.endsWith("-01") && ehFimDoMes(iv.fim);
  const i = curto(iv.ini);
  const f = curto(iv.fim);
  if (mesesInteiros) {
    if (iv.ini.slice(0, 7) === iv.fim.slice(0, 7)) return `${i.mes}/${i.ano}`;
    return i.ano === f.ano ? `${i.mes}–${f.mes}/${f.ano}` : `${i.mes}/${i.ano}–${f.mes}/${f.ano}`;
  }
  const dm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
  return `${dm(iv.ini)}–${dm(iv.fim)}/${f.ano}`;
}

// Período anterior de mesmo tamanho e, quando o período tem menos de 12
// meses, o mesmo período do ano anterior (com 12 ou mais, seria o mesmo ou
// se sobreporia). "Tudo" não tem comparação.
export function comparacoesDoPeriodo(periodo: Periodo, hoje: Date): Comparacao[] {
  const ef = intervaloEfetivo(periodo, hoje);
  if (!ef || !periodo.de || !periodo.ate) return [];
  const n = mesesNoPeriodo(periodo);
  const montar = (tipo: Comparacao["tipo"], meses: number): Comparacao => {
    const intervalo = { ini: deslocarDia(ef.ini, -meses), fim: deslocarDia(ef.fim, -meses) };
    return {
      tipo,
      intervalo,
      periodoMeses: { atalho: "personalizado", de: deslocarMes(periodo.de!, -meses), ate: deslocarMes(periodo.ate!, -meses) },
      rotulo: rotuloIntervalo(intervalo),
    };
  };
  const lista = [montar("anterior", n)];
  if (n < 12) lista.push(montar("anoAnterior", 12));
  return lista;
}

export function filtrarPorDias(registros: RegistroChurn[], iv: IntervaloDias, filtros: FiltrosCliente, motivos: string[]) {
  return filtrarRegistros(registros, PERIODO_TUDO, filtros, motivos)
    .filter((r) => r.data_saida_iso >= iv.ini && r.data_saida_iso <= iv.fim);
}

// Média mensal da taxa (só meses fechados), pela mesma calcularTaxa. null =
// sem taxa (filtro, antes do corte, sem base) ou sem mês fechado.
export function mediaMensalDoPeriodo(
  registros: RegistroChurn[], periodoMeses: Periodo, filtros: FiltrosCliente, motivos: string[], base: BaseMensal, hoje: Date,
): { media: number | null; motivo?: "filtro" | "antes-do-corte" | "sem-base" | "sem-mes-fechado" } {
  const efetivados = filtrarRegistros(registros, periodoMeses, filtros, motivos).filter((r) => !saidaFutura(r, hoje));
  const t = calcularTaxa(efetivados, periodoMeses, filtros, base);
  if (!t.ok) return { media: null, motivo: t.motivo };
  return t.mediaMensal === null ? { media: null, motivo: "sem-mes-fechado" } : { media: t.mediaMensal };
}

export type Sentido = "piora" | "melhora" | "neutro" | "igual";
export type Variacao = { atual: number; anterior: number; diferenca: number; percentual: number | null; sentido: Sentido };

// subirE: "ruim" (churn: mais é pior) ou "neutro" (ex.: tempo de casa).
export function variacao(atual: number, anterior: number, subirE: "ruim" | "neutro"): Variacao {
  const diferenca = atual - anterior;
  const percentual = anterior ? diferenca / anterior : null;
  let sentido: Sentido = "igual";
  if (Math.abs(diferenca) > 1e-9) sentido = subirE === "neutro" ? "neutro" : diferenca > 0 ? "piora" : "melhora";
  return { atual, anterior, diferenca, percentual, sentido };
}

// --- Tabela de cancelamentos ----------------------------------------------
// Ordenação por coluna (estado de visualização, na URL como "ordem=campo-
// sentido"; padrão = saída, da mais recente: as previstas ficam no topo).

export type CampoOrdem = "cliente" | "saida" | "tempo" | "motivo" | "csm" | "vendedor" | "boleto";
export type Ordem = { campo: CampoOrdem; sentido: "asc" | "desc" };
export const ORDEM_PADRAO: Ordem = { campo: "saida", sentido: "desc" };
const CAMPOS_ORDEM: CampoOrdem[] = ["cliente", "saida", "tempo", "motivo", "csm", "vendedor", "boleto"];

export function ordemParaTexto(o: Ordem) {
  return ordemParaTextoGenerico(o);
}

export function ordemDoTexto(texto: string | null): Ordem {
  return ordemDoTextoGenerico(texto, CAMPOS_ORDEM, ORDEM_PADRAO);
}

// Valor de ordenação de cada coluna (usado aqui, no Excel, e na TabelaChurn).
// Vazio / sem boleto / sem motivo da lista = null (fim nos dois sentidos).
export function valoresDeOrdem(motivos: string[]): Record<CampoOrdem, (r: RegistroChurn) => string | number | null> {
  return {
    cliente: (r) => r.nome,
    saida: (r) => r.data_saida_iso || null,
    tempo: (r) => r.meses_casa,
    motivo: (r) => (motivos.includes(categoriaMotivo(r, motivos)) ? categoriaMotivo(r, motivos) : null),
    csm: (r) => r.csm || null,
    vendedor: (r) => r.vendedor || null,
    boleto: (r) => r.boleto_valor ?? null,
  };
}

// Empate = saída mais recente primeiro.
export const desempateChurn = (a: RegistroChurn, b: RegistroChurn) => b.data_saida_iso.localeCompare(a.data_saida_iso);

export function ordenarRegistros(registros: RegistroChurn[], ordem: Ordem, motivos: string[]) {
  const valores = valoresDeOrdem(motivos);
  return ordenarLinhas(registros, CAMPOS_ORDEM.map((id) => ({ id, valor: valores[id] })), ordem, desempateChurn);
}

// Nome do Excel com o período (e "_filtrado" se há filtro além do período).
export function nomeArquivoExcel(periodo: Periodo, filtrado: boolean) {
  const base = !periodo.de || !periodo.ate ? "churns_tudo"
    : periodo.de === periodo.ate ? `churns_${periodo.de}` : `churns_${periodo.de}_a_${periodo.ate}`;
  return `${base}${filtrado ? "_filtrado" : ""}.xlsx`;
}

// Textos livres do registro para a linha expansível (só os preenchidos).
export function detalhesDoRegistro(r: RegistroChurn): { rotulo: string; texto: string }[] {
  return ([
    ["Detalhe do motivo", r.motivo_detalhe ?? ""],
    ["Motivo Cliente", r.motivo_cliente],
    ["Motivo CSM", r.motivo_csm],
    ["Motivo Financeiro", r.motivo_financeiro],
    ["Motivo Comercial", r.motivo_comercial],
  ] as [string, string][])
    .filter(([, texto]) => texto && texto.trim())
    .map(([rotulo, texto]) => ({ rotulo, texto: texto.trim() }));
}
