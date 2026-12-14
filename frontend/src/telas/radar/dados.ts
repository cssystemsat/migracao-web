import { api, ErroApi } from "../../api";
import type { DadosRadar, Ocorrencia, SituacaoRadar } from "./tipos";

// Uma busca por cliente de cada vez: o card da Visão Geral e as tags do
// cabeçalho pedem os mesmos dados ao abrir a Ficha.
const emAndamento = new Map<number, Promise<DadosRadar>>();

export function carregarRadar(clienteId: number): Promise<DadosRadar> {
  const atual = emAndamento.get(clienteId);
  if (atual) return atual;
  const promessa = api<DadosRadar & { ok: boolean; error?: string }>(`/api/clientes/${clienteId}/radar`)
    .then((r) => {
      if (!r.ok) throw new ErroApi(r.error || "Não foi possível carregar o Radar.", 0);
      return r;
    })
    .finally(() => emAndamento.delete(clienteId));
  emAndamento.set(clienteId, promessa);
  return promessa;
}

export type RespostaEnvio = DadosRadar & { ok: boolean; error?: string; pendente?: boolean };

export async function enviarAtualizacao(
  clienteId: number, ocorrenciaId: string, corpo: { descricao?: string; id_externo?: string },
): Promise<RespostaEnvio> {
  return api<RespostaEnvio>(
    `/api/clientes/${clienteId}/radar/ocorrencias/${encodeURIComponent(ocorrenciaId)}/atualizacoes`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) },
  );
}

// Tags do cabeçalho: enquanto o Radar disser suspenso / risco de churn em
// algum cliente do IdCentral. Somem sozinhas quando o Radar encerrar.
export function tagsDaSituacao(situacoes: { situacao: SituacaoRadar }[]): { chave: string; texto: string }[] {
  const tags = [];
  if (situacoes.some((s) => s.situacao?.suspenso)) tags.push({ chave: "suspenso", texto: "Suspenso no treinamento" });
  if (situacoes.some((s) => s.situacao?.riscoChurn)) tags.push({ chave: "risco", texto: "Risco de churn (Treinamento)" });
  return tags;
}

// "2026-12-10" (data sem horário, Brasília) ou ISO UTC -> "10/12/2026".
export function dataBr(valor?: string | null): string {
  if (!valor) return "";
  const soData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (soData) return `${soData[3]}/${soData[2]}/${soData[1]}`;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? valor : d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export function dataHoraBr(valor?: string | null): string {
  if (!valor) return "";
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return valor;
  return d.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export function dataDaOcorrencia(o: Ocorrencia): string {
  return dataBr(o.dataOcorrencia || o.criadaEm);
}

// Atualizações em ordem cronológica (linha do tempo).
export function atualizacoesEmOrdem(o: Ocorrencia) {
  return [...(o.atualizacoes || [])].sort((a, b) => String(a.em || "").localeCompare(String(b.em || "")));
}

// O card só aparece com ocorrências, ou com a integração configurada e o
// Código IdCentral preenchido (decisão do pedido, 2026-12-14).
export function cardVisivel(d: DadosRadar): boolean {
  return d.ocorrencias.length > 0 || (d.configurado && d.tem_codigo);
}
