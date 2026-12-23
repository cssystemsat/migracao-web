// Navegação do app pela casca (rodada 2b; antes static/js/navegacao.js).
// irParaTela / irParaFicha / abrirCaminhoApp / irParaPerfilEquipe calculam a
// URL e pedem ao React Router; continuam no window porque as telas chamam
// por lá (viram imports na rodada 3). Guarda também de onde a Ficha foi
// aberta: é o item destacado na lateral e o destino do breadcrumb
// "Clientes" e do Voltar. A origem vai no state da entrada do histórico, para
// sobreviver ao Voltar/Avançar do navegador.
import { useSyncExternalStore } from "react";
import { ABA_PADRAO, ABAS_FICHA, type AbaFicha } from "../telas/ficha/dadosFicha";
import { navegar } from "../roteador/navegar";
import { caminhoDaTela, resolverCaminho, type OpcoesTela, type RotaCasca } from "./telas";
import { TELAS_DA_LATERAL } from "./itensLateral";

declare global {
  interface Window {
    irParaTela?: (tela: string, opcoes?: unknown) => void;
    abrirCaminhoApp?: (caminho: string) => void;
    irParaPerfilEquipe?: (usuarioId: string) => void;
    origemFichaAtual?: () => string | undefined;
    fichaReact?: { aba: () => AbaFicha };
    contatosFiltrosIniciais?: { responsavel?: string; grupo?: string; status?: string } | null;
  }
}

// Ficha aberta por link direto (sem tela anterior no app) conta como vinda
// de CRM → Clientes.
export const FICHA_ORIGEM_PADRAO = "clientes-crm";

type Estado = { rota: RotaCasca; origem: string; origemBusca: string };
let estado: Estado = { rota: { tela: "" }, origem: FICHA_ORIGEM_PADRAO, origemBusca: "" };
const ouvintes = new Set<() => void>();

function definir(novo: Partial<Estado>) {
  estado = { ...estado, ...novo };
  ouvintes.forEach((f) => f());
}

export const estadoNavegacao = () => estado;
export function reiniciarNavegacaoParaTeste() {
  estado = { rota: { tela: "" }, origem: FICHA_ORIGEM_PADRAO, origemBusca: "" };
}
export function useNavegacao() {
  return useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, estadoNavegacao);
}

// Tela destacada na lateral: na Ficha, a lista de onde ela foi aberta.
export function telaDestacada(e: Estado = estado) {
  if (e.rota.tela !== "ficha") return e.rota.tela;
  return TELAS_DA_LATERAL.has(e.origem) ? e.origem : FICHA_ORIGEM_PADRAO;
}

type Origem = { origem?: string; origemBusca?: string };

// A casca acompanha a URL (chamado pela Casca a cada navegação).
export function rotaMudou(caminho: string, dadosEntrada: unknown) {
  const rota = resolverCaminho(caminho);
  const dados = (dadosEntrada && typeof dadosEntrada === "object" ? dadosEntrada : {}) as Origem;
  const novo: Partial<Estado> = { rota };
  if (rota.tela === "ficha") {
    if (dados.origem) novo.origem = dados.origem;
    if (typeof dados.origemBusca === "string") novo.origemBusca = dados.origemBusca;
  }
  definir(novo);
}

export type OpcoesIrParaTela = OpcoesTela & Origem & { filtros?: Window["contatosFiltrosIniciais"]; semHistorico?: boolean };

export function irParaTela(tela: string, opcoes: OpcoesIrParaTela = {}) {
  const { tela: destino, caminho } = caminhoDaTela(tela, opcoes, window.fichaReact?.aba());
  let estadoEntrada: Origem | null = null;
  if (destino === "ficha") {
    const origem = opcoes.origem || estado.origem || FICHA_ORIGEM_PADRAO;
    const origemBusca = typeof opcoes.origemBusca === "string" ? opcoes.origemBusca : estado.origemBusca;
    definir({ origem, origemBusca });
    estadoEntrada = { origem, origemBusca };
  }
  // Contatos: filtros iniciais vêm do card do Dashboard ("ver todos"); a rota lê e limpa.
  if (destino === "contatos-crm") window.contatosFiltrosIniciais = opcoes.filtros || null;
  // A mesma URL de novo (clique no item da tela aberta) reabre a tela do zero.
  navegar(caminho, { replace: !!opcoes.semHistorico, state: estadoEntrada });
}

// Origem = a tela de onde veio (item da lateral ou Minha conta); de outra
// Ficha, mantém a origem dela; sem tela conhecida, CRM → Clientes.
function origemAtual(): Origem {
  const tela = estado.rota.tela;
  if (tela === "ficha") return { origem: estado.origem, origemBusca: estado.origemBusca };
  const origem = TELAS_DA_LATERAL.has(tela) || tela === "minha-conta" ? tela : FICHA_ORIGEM_PADRAO;
  return { origem, origemBusca: window.location.search };
}

// `aba` (opcional, uma das abas da Ficha): abre a Ficha direto nela.
export function irParaFicha(idcentral: string | number | null | undefined, aba: string = ABA_PADRAO) {
  if (!idcentral) return;
  const sub = (ABAS_FICHA as readonly string[]).includes(aba) ? aba : ABA_PADRAO;
  irParaTela("ficha", { idcentral: String(idcentral), sub, ...origemAtual() });
}

// Abre uma tela a partir de um caminho ("/cliente/123/churn", "/crm/flags"):
// usado pelas telas que só conhecem a URL (ações do Meu painel, Churn).
export function abrirCaminhoApp(caminho: string) {
  const r = resolverCaminho(caminho);
  if (r.tela === "ficha") {
    irParaTela("ficha", { idcentral: r.idcentral, sub: r.sub, ...origemAtual() });
    return;
  }
  irParaTela(r.tela, { sub: r.sub, sub2: r.sub2, sub3: r.sub3, usuarioId: r.usuarioId });
}

export function irParaPerfilEquipe(usuarioId: string | number | null | undefined) {
  if (usuarioId) irParaTela("equipe", { usuarioId });
}

window.irParaTela = (tela, opcoes) => irParaTela(tela, (opcoes || {}) as OpcoesIrParaTela);
window.irParaFicha = (idcentral: string, aba?: string) => irParaFicha(idcentral, aba);
window.abrirCaminhoApp = abrirCaminhoApp;
window.irParaPerfilEquipe = irParaPerfilEquipe;
// A Ficha grava a origem nas entradas de troca de aba.
window.origemFichaAtual = () => estado.origem;
