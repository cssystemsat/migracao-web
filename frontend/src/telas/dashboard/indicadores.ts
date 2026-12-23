import { COLUNAS as COLUNAS_FLAGS } from "../flags/dados";

// Dados do Dashboard inicial (antes static/js/dashboard.js). Os seis cards
// vêm prontos de /api/dashboard/indicadores (indicadores_dashboard.py): número
// grande + meta + variação, linha de evolução com a meta tracejada e
// mini-indicadores. A cor só marca bom/ruim (variação) e se bate a meta.

export type PontoSerie = { rotulo: string; valor: number | null };
export type SubIndicador = { rotulo: string; valor: number | null; unidade?: string; variacao?: number | null; melhor?: string; lista?: string };
export type LinhaLista = {
  cliente?: string; idcentral?: string; aberta_em?: string | null; dias?: number | null;
  responsavel?: string | null; status?: string | null; problema?: string | null;
};
export type CardIndicador = {
  chave: string;
  titulo: string;
  meta?: { valor?: number | null; texto?: string } | null;
  status?: string;
  erro?: string;
  valor?: number | null;
  unidade: string;
  complemento?: string;
  variacao?: number | null;
  variacao_titulo?: string;
  melhor?: string; // "menor" = cair é bom
  lista?: string;
  listas?: Record<string, LinhaLista[]>;
  serie?: PontoSerie[];
  forma?: string; // "degraus": contagem que só muda em evento
  subs?: SubIndicador[];
  detalhe?: string;
};

const NUM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export function numero(valor: number | null | undefined) {
  return valor === null || valor === undefined ? "–" : NUM.format(valor);
}

export function textoVariacao(variacao: number) {
  return `${variacao > 0 ? "+" : ""}${NUM.format(variacao)}%`;
}

// "bom"/"ruim" pela direção que é melhor para o indicador; 0 não pinta.
export function classeVariacao(variacao: number, melhor?: string) {
  if (variacao === 0) return "";
  return (variacao > 0) === (melhor !== "menor") ? "bom" : "ruim";
}

export const sufixoUnidade = (unidade?: string) => (!unidade ? "" : unidade === "%" ? "%" : ` ${unidade}`);

// Curva suave (Catmull-Rom → Bézier) por trechos contínuos; null quebra a linha.
export function caminhoSuave(pontos: ([number, number] | null)[]) {
  let d = "";
  let trecho: [number, number][] = [];
  const fechar = () => {
    if (!trecho.length) return;
    d += `M${trecho[0][0]},${trecho[0][1]}`;
    for (let i = 0; i < trecho.length - 1; i += 1) {
      const p0 = trecho[i - 1] || trecho[i];
      const p1 = trecho[i];
      const p2 = trecho[i + 1];
      const p3 = trecho[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
    }
    trecho = [];
  };
  pontos.forEach((p) => { if (p) trecho.push(p); else fechar(); });
  fechar();
  return d;
}

export const GRAFICO = { W: 300, H: 90, PAD: 8 };

// Escala do gráfico de evolução: eixo começa no zero quando o menor valor é
// menos da metade do maior; a meta entra no intervalo.
export function escalaGrafico(card: CardIndicador) {
  const { W, H, PAD } = GRAFICO;
  const serie = card.serie || [];
  const degraus = card.forma === "degraus";
  const valores = serie.map((p) => p.valor).filter((v): v is number => v !== null && v !== undefined);
  if (!valores.length) return null;
  const meta = card.meta && card.meta.valor !== null && card.meta.valor !== undefined ? Number(card.meta.valor) : null;
  let min = Math.min(...valores, ...(meta !== null ? [meta] : []));
  let max = Math.max(...valores, ...(meta !== null ? [meta] : []));
  if (min > 0 && min < max * 0.5) min = 0;
  if (max === min) { max += 1; min = Math.max(0, min - 1); }
  // Degraus: cada ponto vale até o próximo e o último vai até a borda ("agora").
  const x = degraus
    ? (i: number) => PAD + (i * (W - PAD * 2)) / serie.length
    : (i: number) => (serie.length === 1 ? W / 2 : PAD + (i * (W - PAD * 2)) / (serie.length - 1));
  const y = (v: number) => H - PAD - ((v - min) / (max - min)) * (H - PAD * 2);
  const caminho = degraus
    ? serie.map((p, i) => `${i ? `H${x(i)} V` : `M${x(0)},`}${y(p.valor ?? 0)}`).join(" ") + ` H${W - PAD}`
    : caminhoSuave(serie.map((p, i) => (p.valor === null || p.valor === undefined ? null : [x(i), y(p.valor)])));
  // Ponto mais perto de uma posição (no sistema do viewBox).
  const indice = (rel: number) => {
    const i = degraus
      ? Math.floor(((rel - PAD) / (W - PAD * 2)) * serie.length)
      : Math.round(((rel - PAD) / (W - PAD * 2)) * (serie.length - 1));
    return Math.max(0, Math.min(serie.length - 1, serie.length === 1 ? 0 : i));
  };
  return { serie, degraus, min, max, meta, x, y, caminho, indice };
}

export const ROTULO_LISTA_FLAG: Record<string, string> = { red: "Red flags", yellow: "Yellow flags", black: "Black flags" };

export function rotuloStatusFlag(status?: string | null) {
  return COLUNAS_FLAGS.find((c) => c.chave === status)?.rotulo || status || "";
}

export function dataSimples(iso?: string | null) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || "";
}

// --- Cards de baixo ----------------------------------------------------------

export const STATUS_VEICULO_ORDEM = ["Aguardando", "Enviado", "Migrado", "Enviar", "Cancelado"];
export const STATUS_VEICULO_COR: Record<string, string> = {
  Aguardando: "var(--azul)",
  Enviado: "var(--amarelo)",
  Migrado: "var(--verde)",
  Enviar: "var(--vermelho)",
  Cancelado: "var(--cinza-500)",
};

export type ClienteDashboard = {
  estagio?: string | null; tem_implantacao?: boolean; implantado?: boolean;
  implantador?: string | null; csm?: string | null; flag?: string | null; em_churn?: boolean; churn?: boolean;
};

const emImplantacao = (c: ClienteDashboard) => c.tem_implantacao !== false && !c.implantado;
const cancelado = (c: ClienteDashboard) => !!(c.em_churn || c.churn);

// Carteira = mesma regra de contatos_sql.responsaveis_do_cliente: em
// implantação, Implantador e CS; nas outras fases, só o CS (por nome).
export function naCarteira(c: ClienteDashboard, nome: string) {
  const implantacao = c.estagio !== "ongoing" && emImplantacao(c);
  const candidatos = implantacao ? [c.implantador, c.csm] : [c.csm];
  return candidatos.some((n) => (n || "").trim() === nome);
}

export const FLAGS_RESUMO = [
  { flag: "Black Flag", classe: "tag-flag-black" },
  { flag: "Red Flag", classe: "tag-flag-red" },
  { flag: "Yellow Flag", classe: "tag-flag-yellow" },
];

// Flags dos clientes ativos da carteira de `nome`.
export function contarFlagsCarteira(clientes: ClienteDashboard[], nome: string) {
  const contagem: Record<string, number> = { "Yellow Flag": 0, "Red Flag": 0, "Black Flag": 0 };
  clientes.forEach((c) => {
    if (cancelado(c) || !naCarteira(c, nome)) return;
    if (c.flag && contagem[c.flag] !== undefined) contagem[c.flag] += 1;
  });
  return contagem;
}
