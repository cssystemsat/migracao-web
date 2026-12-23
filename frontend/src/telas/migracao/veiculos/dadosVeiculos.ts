import { api } from "../../../api";

// Dados e regras da tela de veículos da migração (antes no
// static/js/migracao.js). Lista paginada, filtrada e ordenada no servidor
// (listar_veiculos_pagina em migracoes_sql.py): a tela só guarda a página
// atual mais as linhas novas ainda não salvas.

export const STATUS_VEICULO = ["Aguardando", "Enviar", "Enviado", "Migrado", "Cancelado", "Sem rastreador"] as const;

export const CLASSE_STATUS: Record<string, string> = {
  Aguardando: "linha-status-aguardando",
  Enviar: "linha-status-enviar",
  Enviado: "linha-status-enviado",
  Migrado: "linha-status-migrado",
  Cancelado: "linha-status-cancelado",
  "Sem rastreador": "linha-status-sem-rastreador",
};

export const POR_PAGINA = 100;
export const CHAVE_LARGURAS = "larguraColunas_veiculosMigracao";

export type CampoTexto = "cliente" | "veiculo" | "equipamento" | "id_equipamento" | "apn" | "ls_apn" | "numero_linha" | "comando" | "ultima_comunicacao";
export const CAMPOS_TEXTO: CampoTexto[] = ["cliente", "veiculo", "equipamento", "id_equipamento", "apn", "ls_apn", "numero_linha", "comando", "ultima_comunicacao"];

export type Veiculo = Record<CampoTexto, string> & {
  id: number | string;
  status: string;
  migracao_confirmada_ssx?: boolean;
  migracao_confirmada_em?: string | null;
  cliente_ssx?: string | null;
};
// `chave`: identidade da linha na tela. Linha nova nasce "novo-N" e mantém a
// chave depois de salva (o id muda para o real), para não perder o foco.
export type Linha = Veiculo & { chave: string };

export type Resumo = { por_status: Record<string, number>; total: number; por_cliente: Record<string, { migrado: number; total: number }> };
export const RESUMO_VAZIO: Resumo = { por_status: {}, total: 0, por_cliente: {} };

export type Modelo = { modelo: string; porta?: string | null; comando_template?: string | null };

// Colunas da tabela: rótulo, campo de ordenação (null = não ordena) e se tem
// a caixa de filtro "contém" na segunda linha do cabeçalho (col_<campo>).
export const COLUNAS: { rotulo: string; campo: string | null; filtro: boolean }[] = [
  { rotulo: "", campo: null, filtro: false },
  { rotulo: "Status", campo: "status", filtro: false },
  { rotulo: "Comunicação SSX", campo: "migracao_confirmada_ssx", filtro: false },
  { rotulo: "Cliente", campo: "cliente", filtro: true },
  { rotulo: "Veículo", campo: "veiculo", filtro: true },
  { rotulo: "Equipamento", campo: "equipamento", filtro: true },
  { rotulo: "ID do equipamento", campo: "id_equipamento", filtro: true },
  { rotulo: "APN", campo: "apn", filtro: true },
  { rotulo: "L/S apn", campo: "ls_apn", filtro: true },
  { rotulo: "Número da linha", campo: "numero_linha", filtro: true },
  { rotulo: "Comando", campo: "comando", filtro: true },
  { rotulo: "Última comunicação", campo: "ultima_comunicacao", filtro: true },
  { rotulo: "Ações", campo: null, filtro: false },
];

export type Consulta = {
  pagina: number;
  busca: string;
  status: string; // "" = todos
  colunas: Record<string, string>;
  ordem: { campo: string; asc: boolean } | null; // null = ordem do servidor (cliente, veículo)
};
export const CONSULTA_INICIAL: Consulta = { pagina: 0, busca: "", status: "", colunas: {}, ordem: null };

export function parametrosConsulta(c: Consulta, tamanho = POR_PAGINA) {
  const p = new URLSearchParams({ pagina: String(c.pagina), tamanho: String(tamanho) });
  if (c.busca.trim()) p.set("busca", c.busca.trim());
  if (c.status) p.set("status", c.status);
  Object.entries(c.colunas).forEach(([campo, texto]) => { if (texto) p.set(`col_${campo}`, texto); });
  if (c.ordem) {
    p.set("ordenar_por", c.ordem.campo);
    p.set("ordem", c.ordem.asc ? "asc" : "desc");
  }
  return p.toString();
}

let contadorNovas = 0;
export function linhaEmBranco(): Linha {
  contadorNovas += 1;
  const chave = `novo-${contadorNovas}`;
  return {
    id: chave, chave, status: "Aguardando",
    cliente: "", veiculo: "", equipamento: "", id_equipamento: "", apn: "", ls_apn: "", numero_linha: "", comando: "", ultima_comunicacao: "",
  };
}

export const ehNova = (l: { id: number | string }) => String(l.id).startsWith("novo-");

export function comLinha(v: Veiculo, chave?: string): Linha {
  const linha = { ...v, chave: chave ?? String(v.id) } as Linha;
  CAMPOS_TEXTO.forEach((c) => { if (linha[c] == null) linha[c] = ""; });
  return linha;
}

const normalizar = (t?: string | null) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// Linhas novas nunca passam pelo servidor: filtra aqui por status e busca.
export function filtrarNovas(novas: Linha[], c: Consulta) {
  const busca = normalizar(c.busca);
  return novas.filter((l) => {
    if (c.status && l.status !== c.status) return false;
    return !busca || normalizar([l.cliente, l.veiculo, l.equipamento].join(" ")).includes(busca);
  });
}

// Comando do veículo a partir do modelo ({porta} vira a porta cadastrada).
export function resolverComandoModelo(template?: string | null, porta?: string | null) {
  return (template || "").replace("{porta}", porta || "");
}

export const classeChip = (status: string) => `chip-${status.toLowerCase().replace(/\s+/g, "-")}`;

type ResultadoEnvio = { ok: true; resposta: string } | { ok: false; error: string };

// SMS avulso pela SMS Market (POST /api/comando/enviar).
export async function enviarComando(numeroLinha: string, comando: string): Promise<ResultadoEnvio> {
  const numero = (numeroLinha || "").trim();
  const conteudo = (comando || "").trim();
  if (!numero) return { ok: false, error: "Sem número de linha cadastrado." };
  if (!conteudo) return { ok: false, error: "Comando vazio." };
  try {
    const data = await api<{ ok: boolean; error?: string; resposta?: string }>("/api/comando/enviar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ numero, conteudo, campaign_id: "Comando avulso - migração" }),
    });
    if (!data.ok) return { ok: false, error: data.error || "Falha ao enviar SMS." };
    return { ok: true, resposta: data.resposta || "" };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export type Job = { ok: boolean; error?: string; status: string; erro?: string; status_por_veiculo?: Record<string, string> };

// Espera o job em segundo plano terminar (status diferente de "rodando").
export async function esperarJob(url: string, { intervaloMs = 1200, limiteMs = 10 * 60 * 1000 } = {}): Promise<Job> {
  const inicio = Date.now();
  for (;;) {
    if (Date.now() - inicio >= limiteMs) {
      throw new Error("A consulta à SSX excedeu o tempo esperado. Tente novamente; se persistir, verifique a disponibilidade da SSX.");
    }
    const data = await api<Job>(url);
    if (!data.ok) throw new Error(data.error || "Job não encontrado.");
    if (data.status !== "rodando") return data;
    await new Promise((r) => setTimeout(r, intervaloMs));
  }
}
