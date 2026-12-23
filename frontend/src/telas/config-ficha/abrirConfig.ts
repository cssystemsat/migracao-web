// Pontos de entrada dos modais de configuração do cliente (React desde
// 2026-12-23; antes no static/js/ficha.js, implantacao.js e migracao.js):
// cadastro do cliente, configuração da migração e credencial SSX. Pela
// engrenagem da Ficha os três ganham a mesma barra lateral e trocar de painel
// fecha o atual e abre o outro (o contexto da engrenagem fica aqui).

import { api } from "../../api";
import { abrirModalCadastroCliente, fecharModalCadastroCliente, type ClienteCadastro, type EstadoImplantado } from "../cadastro-cliente/ModalCadastroCliente";
import { descartarCadastro } from "../ficha/informacoes/cadastro";
import type { Opcao } from "../ficha/informacoes/Campos";
import {
  FASES_SEMPRE_IMPLANTADO, normalizarFase, QUERY_CONSULTOR_COMERCIAL, QUERY_IMPLANTADOR, queryCsDaFase,
} from "../ficha/dadosFicha";
import { carregarFicha, estadoFicha, mostrarAba } from "../ficha/tela/estadoFicha";
import type { AbaConfigFicha, LateralConfigFicha } from "./BarraConfigFicha";
import { abrirModalConfigMigracao, fecharModalConfigMigracao, type MigracaoConfig } from "./ModalConfigMigracao";
import { abrirModalCredencialFicha, fecharModalCredencialFicha } from "./ModalCredencialFicha";

type ClienteConfig = ClienteCadastro & { id: number; idcentral?: string | null; cliente?: string | null; estagio?: string | null; tem_implantacao?: boolean };
type MigracaoCliente = MigracaoConfig & { id: number };

declare global {
  interface Window {
    // JS antigo (implantacao.js): recarregar a lista da tela aberta.
    recarregarListaClientesTelaAtual?: () => Promise<void> | void;
    carregarImplantacaoClientes?: () => void;
    recarregarControleMigracao?: () => void;
  }
}

const perfilAdm = () => (document.body.dataset.usuarioPerfil || "adm") === "adm";

// --- Listas dos campos -----------------------------------------------------------

export async function buscarUsuariosOpcoes(query: string): Promise<{ nome: string }[]> {
  try {
    const data = await api<{ ok: boolean; usuarios?: { nome: string }[] }>(`/api/app-usuarios/opcoes?${query}`);
    return data.ok ? data.usuarios || [] : [];
  } catch {
    return [];
  }
}

let estados: Opcao[] | null = null;
export async function carregarEstadosBrasil(): Promise<Opcao[]> {
  if (estados) return estados;
  try {
    const data = await api<{ ok: boolean; estados: { sigla: string; nome: string }[] }>("/api/localidades/estados");
    estados = data.ok ? data.estados.map((e) => ({ value: e.sigla, label: e.nome })) : [];
  } catch {
    estados = [];
  }
  return estados;
}

const municipios: Record<string, Opcao[]> = {};
// Falha = erro (quem chama decide o texto livre).
export async function municipiosDoEstado(uf: string): Promise<Opcao[]> {
  if (!municipios[uf]) {
    const data = await api<{ ok: boolean; error?: string; municipios: string[] }>(`/api/localidades/municipios/${uf}`);
    if (!data.ok) throw new Error(data.error || "Falha ao carregar cidades.");
    municipios[uf] = data.municipios.map((nome) => ({ value: nome, label: nome }));
  }
  return municipios[uf];
}

// --- Contexto da engrenagem ----------------------------------------------------------

let contexto: { implantacao: ClienteConfig; migracao: MigracaoCliente | null } | null = null;

export function fecharModaisConfigFicha() {
  fecharModalCadastroCliente();
  fecharModalConfigMigracao();
  fecharModalCredencialFicha();
}

const fechado = () => { contexto = null; };

// Implantação só para quem tem; Migração só com uma migração; Credenciais sempre.
export function lateralConfigFicha(): LateralConfigFicha | null {
  if (!contexto) return null;
  return { temImplantacao: contexto.implantacao.tem_implantacao !== false, temMigracao: !!contexto.migracao };
}

const lateralSe = (valido: boolean) => (valido ? lateralConfigFicha() : null);

// Engrenagem da Ficha. Cliente sem Implantação abre em Migração ou Credenciais.
export function abrirConfigFicha(implantacao: ClienteConfig | null, migracao: MigracaoCliente | null) {
  if (!implantacao) return;
  contexto = { implantacao, migracao };
  mostrarConfigFichaAba(implantacao.tem_implantacao !== false ? "implantacao" : (migracao ? "migracao" : "credenciais"));
}

export function mostrarConfigFichaAba(aba: AbaConfigFicha) {
  if (!contexto) return;
  const { implantacao, migracao } = contexto;
  fecharModaisConfigFicha();
  if (aba === "implantacao") abrirModalImplantacaoCliente(implantacao);
  else if (aba === "migracao") { if (migracao) abrirConfigMigracaoCliente(implantacao, migracao); }
  else abrirModalFichaCredencial(String(implantacao.idcentral), estadoFicha().dados?.credencial_login || "");
}

const fichaMostra = (clienteId: number) => estadoFicha().dados?.implantacao?.id === clienteId;

// --- Cadastro do cliente ---------------------------------------------------------------

// "Cliente implantado?" salva na hora (com data/quem) e atualiza `cliente`.
export async function salvarImplantadoCliente<T extends { id: number } & Partial<EstadoImplantado>>(cliente: T, implantado: boolean, recarregar = true): Promise<T> {
  try {
    const data = await api<{ ok: boolean; error?: string } & EstadoImplantado>(`/api/clientes/${cliente.id}/implantado`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ implantado }),
    });
    if (!data.ok) {
      alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);
    } else {
      Object.assign(cliente, { implantado: data.implantado, implantado_em: data.implantado_em, implantado_por: data.implantado_por });
      const ficha = estadoFicha().dados;
      if (!recarregar) {
        // quem chamou recarrega depois
      } else if (ficha?.implantacao && fichaMostra(cliente.id)) {
        await carregarFicha(ficha.implantacao.idcentral || ficha.idcentral, estadoFicha().aba);
      } else {
        window.carregarImplantacaoClientes?.();
      }
    }
  } catch (err) {
    alert(`Erro ao salvar: ${err instanceof Error ? err.message : String(err)}`);
  }
  return cliente;
}

// Modal "Adicionar/Editar cliente". `opcoes.estagio`: fase já marcada ao criar.
export function abrirModalImplantacaoCliente(cliente: ClienteConfig | null, opcoes: { estagio?: string } = {}) {
  const valido = !!(contexto && cliente && contexto.implantacao.id === cliente.id);
  abrirModalCadastroCliente({
    cliente,
    estagio: normalizarFase(cliente ? cliente.estagio : opcoes.estagio),
    perfilAdm: perfilAdm(),
    implantadoTravado: !!cliente && FASES_SEMPRE_IMPLANTADO.includes(cliente.estagio || ""),
    lateral: lateralSe(valido),
    queries: { implantador: QUERY_IMPLANTADOR, comercial: QUERY_CONSULTOR_COMERCIAL, csDaFase: queryCsDaFase },
    acoes: {
      buscarUsuarios: buscarUsuariosOpcoes,
      carregarEstados: carregarEstadosBrasil,
      carregarMunicipios: municipiosDoEstado,
      salvarImplantado: async (implantado) => {
        const atual = { ...(cliente as ClienteConfig) };
        await salvarImplantadoCliente(atual, implantado);
        return { implantado: atual.implantado, implantado_em: atual.implantado_em, implantado_por: atual.implantado_por };
      },
      salvo: async (salvo, editandoId) => {
        // Cadastro salvo pelo modal vence um rascunho aberto na ficha cadastral.
        descartarCadastro(salvo.id);
        // Editando o cliente que a Ficha mostra: volta com o IdCentral recém-salvo.
        if (editandoId !== null && fichaMostra(editandoId)) await carregarFicha(salvo.idcentral);
        else await window.recarregarListaClientesTelaAtual?.();
      },
      trocarAba: mostrarConfigFichaAba,
      fechado,
    },
  });
}

export function abrirModalNovoCliente(estagio?: string) {
  abrirModalImplantacaoCliente(null, { estagio });
}

// --- Migração ---------------------------------------------------------------------------

function abrirModalMigracao(titulo: string, baseUrl: string, migracao: MigracaoConfig, lateral: LateralConfigFicha | null,
  salvo: () => Promise<void> | void, planilhaCriada: () => Promise<void> | void) {
  abrirModalConfigMigracao({
    titulo, baseUrl, migracao, lateral, perfilAdm: perfilAdm(),
    acoes: { buscarUsuarios: buscarUsuariosOpcoes, salvo, planilhaCriada, trocarAba: mostrarConfigFichaAba, fechado },
  });
}

// Engrenagem do Controle de Migração.
export function abrirModalMigracaoControle(c: MigracaoConfig & { nome?: string | null; cliente_id?: number | string | null; migracao_id?: number | string | null }) {
  const recarregar = () => window.recarregarControleMigracao?.();
  abrirModalMigracao(c.nome || "", `/api/clientes/${c.cliente_id}/migracoes/${c.migracao_id}`, c, null, recarregar, recarregar);
}

// Pela Ficha: engrenagem (com a barra lateral) e "Informações da migração".
export function abrirConfigMigracaoCliente(implantacao: ClienteConfig, migracao: MigracaoCliente) {
  const valido = !!(contexto && contexto.implantacao.id === implantacao.id);
  abrirModalMigracao(
    `${implantacao.cliente} — Configurações de Migração`,
    `/api/clientes/${implantacao.id}/migracoes/${migracao.id}`,
    migracao,
    lateralSe(valido),
    async () => {
      const idcentral = estadoFicha().dados?.idcentral;
      if (idcentral) {
        await carregarFicha(idcentral);
        mostrarAba("migracao");
      }
    },
    // O backend já gravou o link da planilha nova: atualiza a Ficha (e o contexto) ou o Controle.
    async () => {
      if (contexto) {
        await carregarFicha(String(contexto.implantacao.idcentral));
        const nova = estadoFicha().dados?.migracao;
        if (contexto && nova) contexto.migracao = nova as MigracaoCliente;
      } else {
        window.recarregarControleMigracao?.();
      }
    },
  );
}

// --- Credencial SSX -------------------------------------------------------------------------

export function abrirModalFichaCredencial(idcentral: string, loginAtual: string) {
  const valido = !!(contexto && String(contexto.implantacao.idcentral) === String(idcentral));
  abrirModalCredencialFicha({
    idcentral,
    loginAtual: loginAtual || "",
    lateral: lateralSe(valido),
    acoes: { salvo: () => carregarFicha(idcentral), trocarAba: mostrarConfigFichaAba, fechado },
  });
}
