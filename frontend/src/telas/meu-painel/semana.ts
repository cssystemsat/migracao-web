// Aba Semana do Meu painel (2026-12-14): regras puras. Entram só as minhas
// tarefas abertas (as que o front já carrega de /api/tarefas?apenas_minhas=1)
// e a nota de urgência de cada cliente (da /api/meu-painel/carteira).

import { diaDaSemana, somarDias } from "../../tarefas/datas";
import { diasAtePrazo } from "../../tarefas/status";
import type { Tarefa } from "../../tarefas/tipos";
import { pesoUrgencia } from "../../tarefas/urgencia";

export type GrupoCliente = {
  chave: string;            // "c<id>" ou "outros"
  clienteId: number | null; // null = sem cliente / outros clientes
  nome: string;
  idcentral: string;
  tarefas: Tarefa[];
};
export type Dia = { data: string; rotulo: string; grupos: GrupoCliente[]; total: number };
export type Semana = {
  // "Hoje" em dois blocos: atrasadas primeiro (todas, mesmo sem cliente),
  // depois as que vencem hoje.
  atrasadasGrupos: GrupoCliente[];
  venceHoje: GrupoCliente[];
  atrasadas: number;
  proximosDias: Dia[];        // amanhã + um por dia até domingo, só os que têm tarefa
  proximas: Dia[];            // depois de domingo, por dia
  semPrazo: GrupoCliente[];
};

export const ROTULO_OUTROS = "Sem cliente / outros clientes";
const SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const ddmm = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
export function rotuloDia(data: string, hoje: string) {
  if (data === somarDias(hoje, 1)) return "Amanhã";
  return `${SEMANA[diaDaSemana(data)]}, ${ddmm(data)}`;
}

// Domingo que fecha a semana de hoje (hoje sendo domingo, é hoje).
export function domingoDaSemana(hoje: string) {
  return somarDias(hoje, (7 - diaDaSemana(hoje)) % 7);
}

export function atrasoDias(t: Tarefa, hoje: string) {
  const d = diasAtePrazo(t.data_limite, hoje);
  return d !== null && d < 0 ? -d : 0;
}

// Agrupa por cliente. Ordem dos grupos (2026-12-14): quem tem tarefa
// atrasada primeiro; depois a tarefa mais urgente do grupo (urgente > alta >
// normal); depois o maior atraso; depois a nota de urgência da Carteira
// (maior primeiro); depois o nome; "Sem cliente / outros clientes" no fim.
// Dentro do grupo: atrasadas, depois urgência, depois prazo.
export function agruparPorCliente(tarefas: Tarefa[], carteira: Map<number, number>, hoje: string): GrupoCliente[] {
  const grupos = new Map<string, GrupoCliente>();
  for (const t of tarefas) {
    const daCarteira = t.cliente_id !== null && carteira.has(t.cliente_id);
    const chave = daCarteira ? `c${t.cliente_id}` : "outros";
    if (!grupos.has(chave)) {
      grupos.set(chave, daCarteira
        ? { chave, clienteId: t.cliente_id, nome: t.cliente_nome || `Cliente #${t.cliente_id}`, idcentral: t.idcentral, tarefas: [] }
        : { chave, clienteId: null, nome: ROTULO_OUTROS, idcentral: "", tarefas: [] });
    }
    grupos.get(chave)!.tarefas.push(t);
  }
  const atrasada = (t: Tarefa) => (atrasoDias(t, hoje) > 0 ? 0 : 1);
  const porPrazo = (a: Tarefa, b: Tarefa) => atrasada(a) - atrasada(b)
    || pesoUrgencia(a.urgencia) - pesoUrgencia(b.urgencia)
    || (a.data_limite || "9999").localeCompare(b.data_limite || "9999") || a.id - b.id;
  const lista = [...grupos.values()];
  lista.forEach((g) => g.tarefas.sort(porPrazo));
  const maiorAtraso = (g: GrupoCliente) => Math.max(0, ...g.tarefas.map((t) => atrasoDias(t, hoje)));
  const maisUrgente = (g: GrupoCliente) => Math.min(...g.tarefas.map((t) => pesoUrgencia(t.urgencia)));
  return lista.sort((a, b) => {
    if ((a.clienteId === null) !== (b.clienteId === null)) return a.clienteId === null ? 1 : -1;
    return Number(maiorAtraso(b) > 0) - Number(maiorAtraso(a) > 0)
      || maisUrgente(a) - maisUrgente(b)
      || maiorAtraso(b) - maiorAtraso(a)
      || (carteira.get(b.clienteId ?? -1) ?? 0) - (carteira.get(a.clienteId ?? -1) ?? 0)
      || a.nome.localeCompare(b.nome, "pt-BR");
  });
}

// carteira: cliente_id -> nota de urgência (só os clientes da minha carteira).
export function montarSemana(tarefas: Tarefa[], carteira: Map<number, number>, hoje: string): Semana {
  const abertas = tarefas.filter((t) => !t.concluida);
  const amanha = somarDias(hoje, 1);
  const domingo = domingoDaSemana(hoje);
  const fimDaSemana = domingo > amanha ? domingo : amanha;
  const doHoje: Tarefa[] = [];
  const semPrazo: Tarefa[] = [];
  const porDia = new Map<string, Tarefa[]>();
  for (const t of abertas) {
    if (!t.data_limite) { semPrazo.push(t); continue; }
    if (t.data_limite <= hoje) { doHoje.push(t); continue; }
    porDia.set(t.data_limite, [...(porDia.get(t.data_limite) ?? []), t]);
  }
  const dias = [...porDia.keys()].sort().map((data) => {
    const lista = porDia.get(data)!;
    return { data, rotulo: rotuloDia(data, hoje), grupos: agruparPorCliente(lista, carteira, hoje), total: lista.length };
  });
  return {
    atrasadasGrupos: agruparPorCliente(doHoje.filter((t) => t.data_limite < hoje), carteira, hoje),
    venceHoje: agruparPorCliente(doHoje.filter((t) => t.data_limite === hoje), carteira, hoje),
    atrasadas: doHoje.filter((t) => t.data_limite < hoje).length,
    proximosDias: dias.filter((d) => d.data <= fimDaSemana),
    proximas: dias.filter((d) => d.data > fimDaSemana),
    semPrazo: agruparPorCliente(semPrazo, carteira, hoje),
  };
}

// Aba do Meu painel, guardada no navegador. Padrão: Semana (pedido da
// usuária, 2026-12-14 — é a primeira aba e a que abre sem escolha salva).
export type Aba = "carteira" | "semana";
export const CHAVE_ABA = "meuPainel.aba";
export function lerAba(): Aba {
  try { return localStorage.getItem(CHAVE_ABA) === "carteira" ? "carteira" : "semana"; } catch { return "semana"; }
}
export function gravarAba(a: Aba) {
  try { localStorage.setItem(CHAVE_ABA, a); } catch { /* sem storage */ }
}
