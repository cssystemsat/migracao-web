import { useSyncExternalStore } from "react";
import { lerRespostaJson } from "../../../api";

// Regras e rascunho da ficha cadastral (aba Informações da Ficha; antes
// construirFichaCadastro e companhia no ficha.js). Um "Editar" põe a página
// toda em modo edição e "Salvar alterações" grava tudo de uma vez pelo mesmo
// PUT /api/clientes/<id> do modal de cadastro. O rascunho vive aqui, fora
// dos componentes: a aba é redesenhada por outros motivos (ex.: tarefa salva
// no cabeçalho) e o que foi digitado não pode sumir.

export type ValoresCadastro = Record<string, string>;

// Campos que contam no indicador "Cadastro" (todos opcionais; só informativo).
export const CAMPOS_COMPLETUDE: [string, string][] = [
  ["cliente", "Nome"], ["data_entrada", "Data de entrada"], ["persona", "Persona"],
  ["csm", "Responsável (CSM)"], ["vendedor", "Consultor Comercial"],
  ["decisor_nome", "Nome do Decisor"], ["decisor_whatsapp", "WhatsApp do Decisor"],
  ["valor_contrato", "Valor de contrato"], ["momento", "Momento do Cliente"],
  ["estado", "Estado"], ["cidade", "Cidade"],
];

// Endereço principal e de correspondência (mesmos nomes das colunas).
export const CAMPOS_ENDERECO = [
  "endereco_cep", "endereco_logradouro", "endereco_numero", "endereco_complemento", "endereco_bairro",
  "corresp_cep", "corresp_logradouro", "corresp_numero", "corresp_complemento", "corresp_bairro",
  "corresp_cidade", "corresp_estado",
];
export const CAMPOS_CORRESP = CAMPOS_ENDERECO.filter((k) => k.startsWith("corresp_"));

export function formatarCnpj(valor: string) {
  const d = String(valor || "").replace(/\D/g, "").slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

export function formatarCep(valor: string) {
  const d = String(valor || "").replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export const temCorrespondencia = (v: ValoresCadastro) => CAMPOS_CORRESP.some((k) => String(v[k] || "").trim());

export function completude(v: ValoresCadastro) {
  const faltando = CAMPOS_COMPLETUDE.filter(([chave]) => (chave === "valor_contrato" ? !Number(v[chave]) : !String(v[chave] || "").trim()));
  const total = CAMPOS_COMPLETUDE.length;
  return { feitos: total - faltando.length, total, faltando: faltando.map(([, rotulo]) => rotulo) };
}

// Mesmo payload do formulário do modal: o PUT espera o cadastro completo.
// Correspondência removida na edição = tudo vazio (apaga).
export function corpoSalvar(v: ValoresCadastro, correspAberto: boolean) {
  const t = (k: string) => String(v[k] || "").trim();
  return {
    idcentral: t("idcentral"),
    cliente: t("cliente"),
    data_entrada: v.data_entrada,
    objetivo: t("objetivo"),
    valor_contrato: v.valor_contrato,
    valor_unitario_ur: v.valor_unitario_ur,
    csm: t("csm"),
    implantador: t("implantador"),
    momento: v.momento,
    vendedor: t("vendedor"),
    persona: v.persona,
    decisor_nome: t("decisor_nome"),
    decisor_whatsapp: t("decisor_whatsapp"),
    estado: v.estado,
    cidade: t("cidade"),
    codigo_idcentral: t("codigo_idcentral"),
    base_ssx: t("base_ssx").toUpperCase(),
    estagio: v.estagio,
    cnpj: v.cnpj,
    ...Object.fromEntries(CAMPOS_ENDERECO.map((k) => [k, k.startsWith("corresp_") && !correspAberto ? "" : t(k)])),
  };
}

// --- Rascunho (store) ---

export type EstadoCadastro = {
  clienteId: number | null;
  valores: ValoresCadastro;
  original: ValoresCadastro;
  correspAberto: boolean;
  salvando: boolean;
};
const VAZIO: EstadoCadastro = { clienteId: null, valores: {}, original: {}, correspAberto: false, salvando: false };
let estado = VAZIO;
const ouvintes = new Set<() => void>();
function definir(novo: Partial<EstadoCadastro>) {
  estado = { ...estado, ...novo };
  ouvintes.forEach((f) => f());
}
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const estadoCadastro = () => estado;
export const useCadastro = () => useSyncExternalStore(assinar, estadoCadastro);

export const emEdicao = (clienteId: number) => estado.clienteId === clienteId;
export const alterado = () => estado.clienteId !== null && JSON.stringify(estado.valores) !== JSON.stringify(estado.original);

// Rascunho de outro cliente (a Ficha trocou) não vale.
export function descartarSeOutroCliente(clienteId: number) {
  if (estado.clienteId !== null && estado.clienteId !== clienteId) estado = VAZIO;
}

export function entrarEdicao(clienteId: number, valores: ValoresCadastro) {
  definir({ clienteId, valores: { ...valores }, original: { ...valores }, correspAberto: temCorrespondencia(valores), salvando: false });
}

export function cancelarEdicao() {
  if (estado.salvando) return;
  if (alterado() && !confirm("Descartar as alterações feitas na ficha cadastral?")) return;
  definir(VAZIO);
}

export function mudarCampos(mudancas: ValoresCadastro) {
  if (estado.clienteId === null) return;
  definir({ valores: { ...estado.valores, ...mudancas } });
}

export function abrirCorrespondencia(aberto: boolean) {
  if (estado.clienteId === null) return;
  definir({
    correspAberto: aberto,
    valores: aberto ? estado.valores : { ...estado.valores, ...Object.fromEntries(CAMPOS_CORRESP.map((k) => [k, ""])) },
  });
}

// Antes de sair da aba ou da Ficha (podeSairDaAbaFicha, ficha.js).
export function podeSairCadastro() {
  if (estado.clienteId === null) return true;
  if (estado.salvando) {
    alert("Aguarde o salvamento da ficha cadastral terminar.");
    return false;
  }
  if (alterado() && !confirm("Há alterações na ficha cadastral que ainda não foram salvas. Descartar?")) return false;
  definir(VAZIO);
  return true;
}

// Salva. "Implantado" tem endpoint próprio (grava data/quem e histórico):
// `aposSalvar` recebe o valor novo só se mudou (e a fase não é das que já
// são sempre implantadas) e recarrega a Ficha. Erro: continua editando.
export async function salvarCadastro(
  fasesSempreImplantado: readonly string[],
  aposSalvar: (idcentral: string, implantado: boolean | null) => Promise<void> | void,
) {
  const ed = estado;
  if (ed.clienteId === null || ed.salvando) return;
  const v = ed.valores;
  if (!String(v.idcentral || "").trim()) { alert("Informe o IdCentral do cliente."); return; }
  if (!alterado()) { definir(VAZIO); return; }
  definir({ salvando: true });
  try {
    const resp = await fetch(`/api/clientes/${ed.clienteId}`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpoSalvar(v, ed.correspAberto)),
    });
    const data = await lerRespostaJson<{ ok: boolean; error?: string; cliente?: { idcentral: string } }>(resp);
    if (!data.ok) {
      alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);
      definir({ salvando: false });
      return;
    }
    const mudouImplantado = v.implantado !== ed.original.implantado && !fasesSempreImplantado.includes(v.estagio);
    definir(VAZIO);
    await aposSalvar(data.cliente?.idcentral || String(v.idcentral).trim(), mudouImplantado ? v.implantado === "sim" : null);
  } catch (e) {
    alert(`Erro ao salvar: ${String(e instanceof Error ? e.message : e)}`);
    if (estado.clienteId === ed.clienteId) definir({ salvando: false });
  }
}

declare global {
  interface Window {
    cadastroFicha?: { podeSair: () => boolean; descartar: (clienteId: number) => void };
  }
}
// Pontes: sair da aba (shim confirmarDescartarFichaCadastro) e o modal de
// cadastro, que vence um rascunho aberto do mesmo cliente.
window.cadastroFicha = {
  podeSair: podeSairCadastro,
  descartar: (clienteId) => { if (estado.clienteId === clienteId) definir(VAZIO); },
};

export function zerarCadastro() { estado = VAZIO; }
