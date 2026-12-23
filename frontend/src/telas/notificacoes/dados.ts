import { api } from "../../api";
import { abrirDetalhesTarefa, abrirOcorrenciaFlag, irParaFicha, irParaTela } from "../../acoesApp";
import { definirValorInicial } from "../../roteador/valoresIniciais";

// Notificações (sininho da topbar + página /notificacoes). React desde
// 2026-12-17; antes em static/js/usuarios.js. Sem pop-up (decisão da
// usuária): só o contador de não lidas no sininho e a lista. Atualiza por
// polling, nunca em tempo real. Rotas em rotas/usuarios.py.

export type Notificacao = {
  id: number;
  tipo: string;
  texto: string;
  lida: boolean;
  criado_em: string;
  entidade_tipo?: string | null;
  entidade_id?: string | number | null;
};

export type RespostaNotificacoes = {
  ok: boolean;
  error?: string;
  notificacoes?: Notificacao[];
  total_nao_lidas?: number;
  tem_mais?: boolean;
};

export type FiltroNotificacoes = "todas" | "nao_lidas";

// O sininho mostra só as mais recentes; o resto fica na página, que carrega
// LIMITE_PAGINA por vez ("Carregar mais" por cursor antes_de_id).
export const LIMITE_SININHO = 10;
export const LIMITE_PAGINA = 30;

declare global {
  interface Window {
    // feedPostParaFocar: declarado em telas/feed/TelaFeed.montar.tsx.
  }
}

export function buscarNotificacoes({ limite, filtro = "todas", antesDeId }: {
  limite: number; filtro?: FiltroNotificacoes; antesDeId?: number;
}) {
  const params = new URLSearchParams({ limite: String(limite) });
  if (filtro === "nao_lidas") params.set("somente_nao_lidas", "1");
  if (antesDeId) params.set("antes_de_id", String(antesDeId));
  return api<RespostaNotificacoes>(`/api/notificacoes?${params.toString()}`);
}

export const marcarLida = (id: number) => fetch(`/api/notificacoes/${encodeURIComponent(id)}/ler`, { method: "POST" });
export const marcarTodasLidas = () => fetch("/api/notificacoes/ler-todas", { method: "POST" });

export function formatarQuando(iso: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// "Hoje", "Ontem" ou "segunda-feira, 14 de dezembro" (com o ano se não for o atual).
export function rotuloDia(iso: string, hoje = new Date()) {
  const data = new Date(iso);
  const ontem = new Date(hoje);
  ontem.setDate(hoje.getDate() - 1);
  const mesmoDia = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (mesmoDia(data, hoje)) return "Hoje";
  if (mesmoDia(data, ontem)) return "Ontem";
  return data.toLocaleDateString("pt-BR", {
    weekday: "long", day: "2-digit", month: "long",
    year: data.getFullYear() === hoje.getFullYear() ? undefined : "numeric",
  });
}

// Grupos consecutivos por dia, na ordem em que vieram (mais recente primeiro).
export function agruparPorDia(itens: Notificacao[], hoje = new Date()) {
  const grupos: { rotulo: string; itens: Notificacao[] }[] = [];
  itens.forEach((n) => {
    const rotulo = rotuloDia(n.criado_em, hoje);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.rotulo === rotulo) ultimo.itens.push(n);
    else grupos.push({ rotulo, itens: [n] });
  });
  return grupos;
}

const TELA_POR_ENTIDADE: Record<string, string> = { tarefa: "minha-conta", post: "feed" };

// Leva ao que a notificação fala. Quem chama já marcou como lida.
export async function abrirAlvo(n: Notificacao) {
  const id = n.entidade_id;
  if (n.entidade_tipo === "post" && id) {
    // Direto na publicação (não só na tela do Feed), com os comentários
    // abertos quando o motivo foi comentário/menção.
    definirValorInicial("focoFeed", { postId: Number(id), abrirComentarios: n.tipo === "comentario" || n.tipo === "mencao" });
    irParaTela("feed");
    return;
  }
  if (n.entidade_tipo === "flag" && id) {
    abrirOcorrenciaFlag(Number(id));
    return;
  }
  // Tarefa abre no modal de detalhes; se não existe mais, o próprio modal
  // avisa e abre a Central.
  if (n.entidade_tipo === "tarefa" && id) {
    void abrirDetalhesTarefa(Number(id));
    return;
  }
  // Cliente (NPS, avisos do Radar): a Ficha abre pelo IdCentral.
  if (n.entidade_tipo === "cliente" && id) {
    try {
      const dados = await api<{ ok: boolean; idcentral?: string }>(`/api/clientes/${encodeURIComponent(id)}/identificacao`);
      if (dados.ok && dados.idcentral) {
        irParaFicha(dados.idcentral);
        return;
      }
    } catch {
      // cai no padrão abaixo
    }
  }
  const tela = TELA_POR_ENTIDADE[n.entidade_tipo || ""];
  if (tela) irParaTela(tela);
}
