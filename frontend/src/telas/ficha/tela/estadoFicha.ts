// Estado da Ficha do cliente (rodada 1b, React desde 2026-12-23): o cliente
// aberto (resposta de /api/ficha), a aba, quais abas o cliente tem, o cache por
// IdCentral e os dados que chegam em segundo plano (chamados, NPS, URs, Health).
// Antes era o static/js/ficha.js (+ ficha-abas.js, urs.js, health.js).
// A URL é do React Router (rodada 2a): trocar de aba navega (roteador/navegar),
// e a rota (RotaFicha.tsx) chama carregarFicha/mostrarAba quando a URL muda.

import { useSyncExternalStore } from "react";
import { api, lerRespostaJson } from "../../../api";
import { estadoDaEntrada, navegar } from "../../../roteador/navegar";
import { definirTituloTela } from "../../../casca/estadoCasca";
import { flagApi } from "../../flags/api";
import { abrirOcorrenciaFlag } from "../../flags/detalhe/ponte";
import type { PeriodoUrs } from "../../evolucao-ficha/dados";
import type { Avaliacao, CrescimentoUrs, Health, Urs } from "../../visao-geral/tipos";
import type { ChamadoConcluido, FlagFicha } from "../historicoDados";
import { invalidarEventos } from "../registros";
import { podeSairChurn, descartarSeOutroCliente as descartarChurnDeOutroCliente } from "../churn/rascunhoChurn";
import { iniciarDescricao, type DescricaoSalva } from "../implantacao/descricao";
import { iniciarObjetivos, type Objetivo } from "../implantacao/objetivos";
import { conferirSaidaImplantacao, descartarRascunhosImplantacao } from "../implantacao/saidaImplantacao";
import { podeSairCadastro, descartarSeOutroCliente as descartarCadastroDeOutroCliente } from "../informacoes/cadastro";
import { podeSairMarcos, iniciarMarcos, type ClienteMarcosFicha } from "../onboarding/marcosFicha";
import type { SubAbaMigracao, MigracaoFicha as MigracaoAba } from "../migracao/AbaMigracao";
import type { ProjetoFicha, VisaoProjetos } from "../projetos/projetosFicha";
import { abrirModalNovoProjeto, type ClienteNovoProjeto } from "../projetos/ModalNovoProjeto";
import {
  ABA_PADRAO, ABA_POR_SEGMENTO, abaInicial, abasDoCliente, caminhoFicha, SEGMENTO_POR_ABA,
  type AbaFicha, type AbasDoCliente, type ClienteFicha,
} from "../dadosFicha";
import { irParaTela } from "../../../acoesApp";
import { churnMarcarNoCache, listasClientesConhecidas } from "../../../casca/listasClientes";
import { estadoNavegacao, informarAbaFicha } from "../../../casca/navegacao";
import { recarregar } from "../../../recargas";
import { dadosApp } from "../../../dadosApp";

export type Assinc<T> = T | null | "erro";

export type DadosFicha = {
  ok?: boolean;
  error?: string;
  idcentral: string;
  implantacao: ClienteFicha | null;
  migracao: (MigracaoAba & { nome?: string; idcentral?: string }) | null;
  migracoes?: MigracaoAba[];
  projetos?: ProjetoFicha[];
  credencial_configurada?: boolean;
  credencial_login?: string | null;
  documentos?: Record<string, never>;
};

export type ChamadosFicha = { abertos: unknown[]; concluidos: ChamadoConcluido[] };

export type EstadoFicha = {
  idcentral: string | null;
  dados: DadosFicha | null;
  erro: string | null;
  aba: AbaFicha;
  // Muda a cada mostrarAba: a aba é desenhada de novo do zero (como o JS fazia).
  montagem: number;
  abas: AbasDoCliente;
  chamados: { clienteId: number | null; valor: Assinc<ChamadosFicha>; erro: string | null };
  wootric: { clienteId: number | null; valor: Assinc<Avaliacao[]> };
  urs: { clienteId: number | null; atual: Assinc<Urs>; crescimento: Assinc<CrescimentoUrs>; periodo: PeriodoUrs };
  health: { clienteId: number | null; valor: Assinc<Health>; recarga: number };
  projetos: { clienteId: number | null; visao: VisaoProjetos; abertoId: number | null };
  migracaoSubAba: { clienteId: number | null; aba: SubAbaMigracao };
};

const INICIAL: EstadoFicha = {
  idcentral: null,
  dados: null,
  erro: null,
  aba: "geral",
  montagem: 0,
  abas: abasDoCliente(null, false),
  chamados: { clienteId: null, valor: null, erro: null },
  wootric: { clienteId: null, valor: null },
  urs: { clienteId: null, atual: null, crescimento: null, periodo: 30 },
  health: { clienteId: null, valor: null, recarga: 0 },
  projetos: { clienteId: null, visao: "ativos", abertoId: null },
  migracaoSubAba: { clienteId: null, aba: "ativa" },
};

let estado = INICIAL;
const ouvintes = new Set<() => void>();
function definir(novo: Partial<EstadoFicha>) {
  estado = { ...estado, ...novo };
  ouvintes.forEach((f) => f());
}
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const estadoFicha = () => estado;
export const useFicha = () => useSyncExternalStore(assinar, estadoFicha);

// Só para os testes.
export function zerarFicha() {
  estado = INICIAL;
  cache.clear();
  projetoPendente = null;
}

// Última resposta de /api/ficha por IdCentral: só para mostrar as abas certas
// antes do fetch novo responder (nunca é a fonte do conteúdo).
const cache = new Map<string, DadosFicha>();

// Projeto a abrir quando a aba Projetos montar: ?projeto= da URL (F5/link
// direto) ou clique num cartão do CRM → Projetos.
let projetoPendente: number | null = (() => {
  if (!/\/projetos\/?$/.test(window.location.pathname)) return null;
  return Number(new URLSearchParams(window.location.search).get("projeto")) || null;
})();

// --- URL -----------------------------------------------------------------------

export function rotaFichaDaUrl(caminho = window.location.pathname): { idcentral: string; sub: string } | null {
  const m = caminho.match(/^\/cliente\/([^/]+)(?:\/([^/]+))?$/);
  if (!m) return null;
  return { idcentral: decodeURIComponent(m[1]), sub: !m[2] ? ABA_PADRAO : (ABA_POR_SEGMENTO[m[2]] || "geral") };
}

// Estado das entradas que a própria Ficha cria no histórico: `interna` diz à
// rota que é troca de aba (não recarrega); a origem segue para o Voltar da casca.
function estadoInterno() {
  return { ...estadoDaEntrada(), origem: estadoNavegacao().origem, interna: true };
}

// Troca de aba vira uma entrada no histórico do navegador (ou substitui a atual).
export function atualizarUrlAba(aba: string, substituir: boolean) {
  const idcentral = estado.dados?.idcentral || estado.idcentral || rotaFichaDaUrl()?.idcentral;
  if (!idcentral) return;
  const caminho = caminhoFicha(idcentral, aba);
  if (window.location.pathname === caminho) return;
  navegar(caminho, { replace: substituir, state: estadoInterno() });
}

function sincronizarUrlProjeto() {
  if (estado.aba !== "projetos" || !estado.dados) return;
  const alvo = caminhoFicha(estado.dados.idcentral, "projetos") + (estado.projetos.abertoId ? `?projeto=${estado.projetos.abertoId}` : "");
  if (window.location.pathname + window.location.search !== alvo) navegar(alvo, { replace: true, state: estadoInterno() });
}

// --- Abas --------------------------------------------------------------------------

// Abas já conhecidas sem esperar a API: Ficha aberta antes, listas carregadas
// ou o que o servidor mandou na página. null = desconhecido.
export function abasConhecidas(idcentral: string): AbasDoCliente | null {
  const cacheado = cache.get(idcentral);
  if (cacheado?.implantacao) return abasDoCliente(cacheado.implantacao, (cacheado.migracoes || []).length > 0);
  for (const lista of listasClientesConhecidas() || []) {
    const c = (lista || []).find((x) => String(x.idcentral) === idcentral);
    if (c) return abasDoCliente(c as ClienteFicha, c.tem_migracoes === true);
  }
  const iniciais = dadosApp().fichaAbasIniciais;
  if (iniciais && String(iniciais.idcentral) === idcentral) return iniciais;
  return null;
}

// Rascunho não salvo (Onboarding, Implantação, Informações, Churn) pede confirmação.
// Ao sair do cliente, os da Implantação são conferidos em qualquer aba: o Voltar
// do navegador troca de aba sem perguntar e o rascunho continua guardado.
export function podeSair({ doCliente = false } = {}) {
  if (!estado.dados) return true;
  const implantacao = doCliente || estado.aba === "implantacao";
  if (implantacao && !conferirSaidaImplantacao(estado.dados.implantacao?.id)) return false;
  if (!podeSairDaAba()) return false;
  if (implantacao) descartarRascunhosImplantacao();
  return true;
}

function podeSairDaAba() {
  if (estado.aba === "marcos") return podeSairMarcos();
  if (estado.aba === "informacoes") return podeSairCadastro();
  if (estado.aba === "churn") return podeSairChurn();
  return true;
}

// O que cada aba precisa antes de desenhar (antes ficava no "montar" de cada uma).
function prepararAba(aba: AbaFicha) {
  const impl = estado.dados?.implantacao;
  if (!impl) return;
  if (aba === "implantacao") {
    iniciarDescricao(impl, descricaoSalva);
    iniciarObjetivos(impl as never, objetivosSalvos);
  }
  if (aba === "marcos") iniciarMarcos(impl as unknown as ClienteMarcosFicha);
  if (aba === "informacoes") descartarCadastroDeOutroCliente(impl.id);
  if (aba === "churn") descartarChurnDeOutroCliente(impl.id);
  if (aba === "migracao" && estado.migracaoSubAba.clienteId !== impl.id) {
    estado = { ...estado, migracaoSubAba: { clienteId: impl.id, aba: "ativa" } };
  }
  if (aba === "projetos") {
    let p = estado.projetos;
    if (p.clienteId !== impl.id) p = { clienteId: impl.id, visao: "ativos", abertoId: null };
    if (projetoPendente) { p = { ...p, abertoId: projetoPendente }; projetoPendente = null; }
    if (p.abertoId && !(estado.dados?.projetos || []).some((x) => x.id === p.abertoId)) p = { ...p, abertoId: null };
    estado = { ...estado, projetos: p };
    queueMicrotask(sincronizarUrlProjeto);
  }
}

export function mostrarAba(abaPedida: string, opcoes: { semHistorico?: boolean } = {}) {
  const aba = (SEGMENTO_POR_ABA[abaPedida as AbaFicha] ? abaPedida : "geral") as AbaFicha;
  estado = { ...estado, aba };
  prepararAba(aba);
  definir({ montagem: estado.montagem + 1 });
  atualizarUrlAba(aba, Boolean(opcoes.semHistorico));
}

// Clique numa aba: a mesma aba é redesenhada (menos Onboarding, que perderia
// o rascunho); trocar de aba confere o rascunho antes.
export function cliqueAba(aba: AbaFicha) {
  if (aba === estado.aba && aba === "marcos") return;
  if (aba !== estado.aba && !podeSair()) return;
  mostrarAba(aba);
}

// Troca pedida por dentro da Ficha (cabeçalho, Visão Geral).
export function irParaAba(aba: string) {
  if (estado.aba === aba || !podeSair()) return;
  mostrarAba(aba);
}

// --- Carregar ---------------------------------------------------------------------

let tokenCarga = 0;

function fecharPainelNotas() {
  window.dispatchEvent(new Event("ficha:fechar-anotacoes"));
}

function definirTitulo(dados: DadosFicha, idcentral: string) {
  const nome = dados.implantacao?.cliente || dados.migracao?.nome || idcentral;
  // Vale para todas as abas do cliente (prefixo /cliente/<id>).
  definirTituloTela(`${nome} (#${idcentral})`, `/cliente/${encodeURIComponent(idcentral)}`);
}

function guardarDados(resposta: DadosFicha, idcentral = resposta.idcentral) {
  const dados = { ...resposta, idcentral: String(resposta.idcentral ?? idcentral) };
  cache.set(dados.idcentral, dados);
  return { dados, abas: abasDoCliente(dados.implantacao, (dados.migracoes || []).length > 0) };
}

export async function carregarFicha(idcentralBruto: string | number, aba: string = estado.aba || "geral") {
  const idcentral = String(idcentralBruto);
  const token = ++tokenCarga;
  if (String(estado.idcentral ?? "") !== idcentral) fecharPainelNotas();
  // Lateral certa desde o primeiro quadro: abas conhecidas ou as opcionais escondidas.
  const previas = abasConhecidas(idcentral) || abasDoCliente(null, false);
  const abaPrevia = aba === ABA_PADRAO ? (previas.churn ? "churn" : "geral") : aba;
  const marcada = (previas[abaPrevia as keyof AbasDoCliente] === false ? "geral" : abaPrevia) as AbaFicha;
  definir({ idcentral, dados: null, erro: null, abas: previas, aba: SEGMENTO_POR_ABA[marcada] ? marcada : "geral" });
  try {
    const dados = await api<DadosFicha>(`/api/ficha/${encodeURIComponent(idcentral)}`);
    if (token !== tokenCarga) return;
    if (!dados.ok) {
      cache.delete(idcentral);
      definir({ erro: dados.error || "Cliente não encontrado.", abas: { ...estado.abas, migracao: false } });
      return;
    }
    if (dados.implantacao) invalidarEventos(dados.implantacao.id);
    definir(guardarDados(dados, idcentral));
    definirTitulo(dados, idcentral);
    const rota = rotaFichaDaUrl();
    const abaPedida = rota && rota.idcentral === idcentral ? rota.sub : aba;
    const abaFinal = abaInicial(abaPedida, estado.abas);
    // Segundo plano disparado antes de desenhar: os cartões já nascem em "Carregando...".
    const id = dados.implantacao?.id;
    if (id) {
      carregarChamados(id);
      carregarWootric(id);
      carregarUrs(id);
      carregarHealth(id);
    }
    mostrarAba(abaFinal, { semHistorico: abaFinal !== abaPedida });
  } catch (err) {
    if (token !== tokenCarga) return;
    definir({ erro: err instanceof Error ? err.message : String(err) });
  }
}

// --- Segundo plano (null = carregando, "erro" = falhou) ------------------------------

type RespostaOk = { ok: boolean; error?: string };

async function buscar<T>(url: string): Promise<T & RespostaOk> {
  return lerRespostaJson<T & RespostaOk>(await fetch(url, { credentials: "same-origin" }));
}

export async function carregarChamados(clienteId: number) {
  definir({ chamados: { clienteId, valor: null, erro: null } });
  let valor: Assinc<ChamadosFicha>;
  let erro: string | null = null;
  try {
    const data = await buscar<ChamadosFicha>(`/api/clientes/${clienteId}/chamados`);
    if (estado.chamados.clienteId !== clienteId) return;
    valor = data.ok ? { abertos: data.abertos, concluidos: data.concluidos } : "erro";
    if (!data.ok) erro = data.error || null;
    definir({ chamados: { clienteId, valor, erro } });
    if (data.ok) aoChegaremChamadosHealth(clienteId, data.abertos.length);
  } catch {
    if (estado.chamados.clienteId !== clienteId) return;
    definir({ chamados: { clienteId, valor: "erro", erro: "Não foi possível conectar ao servidor para buscar os chamados." } });
  }
}

export async function carregarWootric(clienteId: number) {
  definir({ wootric: { clienteId, valor: null } });
  try {
    const data = await buscar<{ avaliacoes: Avaliacao[] }>(`/api/clientes/${clienteId}/wootric`);
    if (estado.wootric.clienteId !== clienteId) return;
    definir({ wootric: { clienteId, valor: data.ok ? data.avaliacoes : "erro" } });
  } catch {
    if (estado.wootric.clienteId !== clienteId) return;
    definir({ wootric: { clienteId, valor: "erro" } });
  }
}

export async function carregarUrs(clienteId: number) {
  const periodo = estado.urs.periodo;
  definir({ urs: { clienteId, atual: null, crescimento: null, periodo } });
  try {
    const [ult, cresc] = await Promise.all([
      buscar<Urs>(`/api/clientes/${clienteId}/urs`),
      buscar<{ crescimento: CrescimentoUrs }>(`/api/clientes/${clienteId}/urs/crescimento?dias=${periodo}`),
    ]);
    if (estado.urs.clienteId !== clienteId) return;
    definir({ urs: { ...estado.urs, atual: ult.ok ? ult : "erro", crescimento: cresc.ok ? cresc.crescimento : "erro" } });
  } catch {
    if (estado.urs.clienteId !== clienteId) return;
    definir({ urs: { ...estado.urs, atual: "erro", crescimento: "erro" } });
  }
}

export async function trocarPeriodoUrs(dias: PeriodoUrs) {
  const clienteId = estado.urs.clienteId;
  definir({ urs: { ...estado.urs, periodo: dias, crescimento: null } });
  try {
    const r = await buscar<{ crescimento: CrescimentoUrs }>(`/api/clientes/${clienteId}/urs/crescimento?dias=${dias}`);
    if (estado.urs.clienteId !== clienteId || estado.urs.periodo !== dias) return;
    definir({ urs: { ...estado.urs, crescimento: r.ok ? r.crescimento : "erro" } });
  } catch {
    if (estado.urs.clienteId !== clienteId) return;
    definir({ urs: { ...estado.urs, crescimento: "erro" } });
  }
}

export async function carregarHealth(clienteId: number) {
  definir({ health: { ...estado.health, clienteId, valor: null } });
  let valor: Assinc<Health>;
  try {
    const data = await buscar<Health>(`/api/clientes/${clienteId}/health`);
    if (estado.health.clienteId !== clienteId) return;
    valor = data.ok ? data : "erro";
  } catch {
    if (estado.health.clienteId !== clienteId) return;
    valor = "erro";
  }
  // O GET grava o registro de hoje: o gráfico de evolução busca de novo.
  definir({ health: { clienteId, valor, recarga: estado.health.recarga + (valor !== "erro" ? 1 : 0) } });
}

// A contagem nova de chamados pode mudar o score: se mudou, busca de novo.
function aoChegaremChamadosHealth(clienteId: number, qtdAbertos: number) {
  const h = estado.health;
  if (h.clienteId !== clienteId || !h.valor || h.valor === "erro") return;
  const fator = (h.valor.fatores || []).find((f) => f.chave === "chamados") as { sem_dados: boolean; valor?: string } | undefined;
  const contados = fator && !fator.sem_dados ? parseInt(String(fator.valor), 10) : null;
  if (contados === qtdAbertos) return;
  carregarHealth(clienteId);
}

// --- Implantação --------------------------------------------------------------------

// Só guarda o que a aba já salvou e mostra (sem redesenhar), como o JS fazia.
function mudarImplantacao(mudanca: Partial<ClienteFicha>) {
  if (estado.dados?.implantacao) Object.assign(estado.dados.implantacao, mudanca);
}

function objetivosSalvos(lista: Objetivo[]) {
  mudarImplantacao({ objetivos_implantacao_detalhados: lista });
}

function descricaoSalva(clienteId: number, descricao: DescricaoSalva) {
  if (estado.dados?.implantacao?.id === clienteId) mudarImplantacao(descricao);
  invalidarEventos(clienteId);
}

export { objetivosSalvos };

// --- Projetos --------------------------------------------------------------------------

export async function recarregarProjetos(clienteId: number) {
  const data = await api<{ ok: boolean; error?: string; projetos?: ProjetoFicha[] }>(`/api/clientes/${clienteId}/projetos`);
  if (!data.ok) throw new Error(data.error || "Erro ao salvar.");
  const dados = estado.dados;
  if (!dados || dados.implantacao?.id !== clienteId) return;
  const projetos = data.projetos || [];
  const novo = { ...dados, projetos, implantacao: { ...dados.implantacao, projetos_ativos: projetos.filter((p) => p.ativo).length } };
  invalidarEventos(clienteId);
  definir(guardarDados(novo));
  if (estado.aba === "projetos") mostrarAba("projetos");
}

export function navegouProjetos({ visao, abertoId }: { visao: VisaoProjetos; abertoId: number | null }) {
  estado = { ...estado, projetos: { ...estado.projetos, visao, abertoId } };
  sincronizarUrlProjeto();
}

// "Novo projeto" (aba Projetos e menu Adicionar): ao criar, abre o projeto.
export function novoProjeto(cliente: ClienteNovoProjeto) {
  abrirModalNovoProjeto(cliente, async (projeto, c) => {
    if (estado.dados?.implantacao?.id !== c.id) return;
    estado = { ...estado, projetos: { ...estado.projetos, clienteId: c.id, abertoId: projeto.id } };
    await recarregarProjetos(c.id);
    if (estado.aba !== "projetos") mostrarAba("projetos");
  });
}

// Cartão do CRM → Projetos: abre a Ficha já no projeto.
export function abrirProjetoNaFicha(p: { id: number; cliente?: { idcentral?: string | null } | null }) {
  if (!p.cliente) return;
  projetoPendente = p.id;
  irParaTela("ficha", { idcentral: p.cliente.idcentral, origem: "projetos-crm", sub: "projetos" });
}

// --- Migração --------------------------------------------------------------------------

export function subAbaMigracaoMudou(aba: SubAbaMigracao) {
  estado = { ...estado, migracaoSubAba: { ...estado.migracaoSubAba, aba } };
}

// Recarrega a Ficha sem trocar de tela e volta para a aba Migração na sub-aba pedida.
export async function recarregarNaMigracao(idcentral: string, subAba: SubAbaMigracao) {
  const dados = await api<DadosFicha>(`/api/ficha/${encodeURIComponent(idcentral)}`);
  if (!dados.ok) return;
  estado = { ...estado, migracaoSubAba: { ...estado.migracaoSubAba, aba: subAba } };
  definir(guardarDados(dados, idcentral));
  mostrarAba("migracao");
}

export async function iniciarMigracao(cliente: { id: number; idcentral?: string | null; cliente?: string | null }) {
  if (!confirm(`Iniciar uma nova migração para "${cliente.cliente}"?`)) return;
  try {
    const data = await api<{ ok: boolean; error?: string }>(`/api/clientes/${cliente.id}/migracoes`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    });
    if (!data.ok) throw new Error(data.error || "falha desconhecida");
    await recarregarNaMigracao(String(cliente.idcentral), "ativa");
  } catch (err) {
    alert(`Erro ao iniciar migração: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// --- Flags e churn --------------------------------------------------------------------

// Flag aberta/encerrada/mudou de nível: rebusca só as flags.
export async function flagsAtualizar() {
  const atual = estado.dados;
  if (!atual?.implantacao) return;
  try {
    const { flags } = await flagApi(`/api/clientes/${atual.implantacao.id}/flags`) as unknown as { flags: FlagFicha[] };
    if (estado.dados !== atual) return;
    const aberta = flags.find((f) => f.aberta);
    cache.delete(atual.idcentral);
    definir({ dados: { ...atual, implantacao: { ...atual.implantacao, flags, flag: aberta ? aberta.flag : "" } } });
    if (estado.aba === "geral" || estado.aba === "historico") mostrarAba(estado.aba, { semHistorico: true });
  } catch {
    // Silencioso: a ação em si deu certo; o F5 mostra o estado novo.
  }
}

export function abrirTratativa(f: { id: number }) {
  abrirOcorrenciaFlag(f.id, { aoMudar: () => { flagsAtualizar(); } });
}

// Depois de registrar/editar (aba Churn) ou desfazer ("geral": a aba some).
export function recarregarAposChurn(aba = "churn") {
  const atual = estado.dados;
  if (!atual?.idcentral) return;
  cache.delete(atual.idcentral);
  if (aba !== estado.aba) atualizarUrlAba(aba, true);
  carregarFicha(atual.idcentral, aba);
}

export async function desfazerChurn(clienteId: number, nomeCliente: string, aoDesfazer?: () => void) {
  if (!confirm(`Desfazer o cancelamento de "${nomeCliente}"?\n\nO cliente volta a ser ativo. A flag encerrada como "virou churn" não reabre.`)) return;
  try {
    await flagApi(`/api/clientes/${clienteId}/churn`, "DELETE");
    churnMarcarNoCache(clienteId, false);
    aoDesfazer?.();
  } catch (e) {
    alert(e instanceof Error ? e.message : String(e));
  }
}

const telaVisivel = (id: string) => {
  const tela = document.getElementById(id);
  return !!tela && !tela.classList.contains("hidden");
};

// Leva para a aba Churn da Ficha do cliente (já aberta ou não).
export function irParaAbaChurn(idcentral: string | number | null | undefined) {
  if (!idcentral) return;
  if (telaVisivel("tela-ficha-cliente") && estado.dados && String(estado.dados.idcentral) === String(idcentral)) {
    if (estado.aba !== "churn" && !podeSair()) return;
    mostrarAba("churn");
    return;
  }
  irParaTela("ficha", { idcentral: String(idcentral), sub: "churn" });
}

// Churn vindo da flag (quadro de Flags ou Ficha): recarrega só a tela aberta.
export function aposChurnVindoDaFlag(clienteId: number) {
  if (telaVisivel("tela-flags-crm")) {
    void recarregar("quadro-flags");
    return;
  }
  if (telaVisivel("tela-ficha-cliente") && estado.dados?.implantacao?.id === clienteId) recarregarAposChurn();
}

// A casca usa a aba aberta para irParaTela("ficha") sem aba pedida.
informarAbaFicha(() => estado.aba);
