// Blocos do Dashboard de Onboarding (marcos): atrasados com motivo, parados,
// tempo nos marcos e funil. Calculados no navegador sobre GET /api/clientes,
// como no JS antigo (static/js/dashboard.js: renderDashboardAtrasados,
// renderDashboardParados, renderDashboardTempoMarcos, renderDashboardFunil).
// Funções puras, testadas em dadosDashboards.test.ts.

import {
  atrasadoNoMarco, clienteParado, clienteUsaMarcos, diasDeAtraso, diasEntre, diasSemAtividade, ETAPAS_ORDEM,
  motivoAtrasoAtual, regrasMarcos, type ClienteMarcos, type Etapa,
} from "./marcos";

export const SEM_MOTIVO = "Sem motivo registrado";

// Só quem usa os marcos e não está em churn.
export const clientesDoOnboarding = (lista: readonly ClienteMarcos[]) =>
  lista.filter((c) => !c.em_churn && clienteUsaMarcos(c));

// Atrasados, do maior atraso para o menor.
export function atrasados(lista: readonly ClienteMarcos[], hoje = new Date()) {
  return lista
    .filter((c) => atrasadoNoMarco(c, hoje))
    .map((c) => ({ c, dias: diasDeAtraso(c, hoje), motivo: motivoAtrasoAtual(c)?.rotulo ?? null }))
    .sort((a, b) => b.dias - a.dias);
}

// Onde a carteira está travando: quantos atrasados por motivo (maior primeiro).
export function resumoMotivos(lista: ReturnType<typeof atrasados>): [string, number][] {
  const porMotivo = new Map<string, number>();
  lista.forEach(({ motivo }) => {
    const chave = motivo ?? SEM_MOTIVO;
    porMotivo.set(chave, (porMotivo.get(chave) || 0) + 1);
  });
  return [...porMotivo.entries()].sort((a, b) => b[1] - a[1]);
}

// Sem atividade há mais de DIAS_PARADO dias, do mais parado para o menos.
export function parados(lista: readonly ClienteMarcos[], hoje = new Date()) {
  return lista
    .filter((c) => clienteParado(c, hoje))
    .map((c) => ({ c, dias: diasSemAtividade(c, hoje) || 0 }))
    .sort((a, b) => b.dias - a.dias);
}

const media = (arr: number[]) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null);

// TTV (entrada → Marco 2 / Quick Win) e tempo de cada marco (do fim do anterior,
// ou da entrada no Marco 1, até a conclusão). Meta = janela do marco no Plano.
export function tempoNosMarcos(lista: readonly ClienteMarcos[], hoje = new Date()) {
  const { marcos, prazos } = regrasMarcos();
  const ttv: number[] = [];
  const porMarco = Object.fromEntries(marcos.map((m) => [m, [] as number[]]));
  lista.forEach((c) => {
    const datas = c.marcos_concluidos_em || {};
    if (datas["marco-2"]) {
      const d = diasEntre(c.data_entrada, datas["marco-2"], hoje);
      if (d !== null && d >= 0) ttv.push(d);
    }
    marcos.forEach((m, i) => {
      if (!datas[m]) return;
      const inicio = i === 0 ? c.data_entrada : datas[marcos[i - 1]];
      const d = inicio ? diasEntre(inicio, datas[m], hoje) : null;
      if (d !== null && d >= 0) porMarco[m].push(d);
    });
  });
  return {
    ttv: { media: media(ttv), qtd: ttv.length },
    marcos: marcos.map((m, i) => ({
      marco: m,
      media: media(porMarco[m]),
      qtd: porMarco[m].length,
      meta: prazos[m] - (i === 0 ? 0 : prazos[marcos[i - 1]]),
    })),
    semDados: !ttv.length && marcos.every((m) => !porMarco[m].length),
  };
}

// Funil: quantos clientes em cada etapa (etapa desconhecida conta como Marco 1).
export function funil(lista: readonly ClienteMarcos[]) {
  const contagem = Object.fromEntries(ETAPAS_ORDEM.map((e) => [e, 0])) as Record<Etapa, number>;
  lista.forEach((c) => {
    const e = ETAPAS_ORDEM.includes(c.etapa as Etapa) ? (c.etapa as Etapa) : "marco-1";
    contagem[e] += 1;
  });
  return contagem;
}

// Cores do funil: um tom só, do claro ao escuro, na ordem dos marcos (misturado
// ao fundo do painel, então vale nos dois temas). Verde é só "concluídos".
const tomMarco = (pct: number) => `color-mix(in srgb, var(--azul) ${pct}%, var(--painel))`;
export const COR_ETAPA: Record<Etapa, string> = {
  "marco-1": tomMarco(30),
  "marco-2": tomMarco(47),
  "marco-3": tomMarco(64),
  "marco-4": tomMarco(82),
  "marco-5": tomMarco(100),
  concluido: "var(--verde)",
};
