import { useSyncExternalStore } from "react";
import { lerRespostaJson } from "../../../api";

// Descrição da implantação (resumo do kickoff): a versão salva e o rascunho do
// cliente aberto. O rascunho vive aqui, fora do componente, como o dos
// objetivos: a aba é redesenhada por outros motivos e o que foi digitado não
// pode sumir. A saída da aba/cliente é conferida em saidaImplantacao.ts.

export const LIMITE_DESCRICAO = 4000;

export type ClienteDescricao = {
  id: number;
  descricao_implantacao?: string | null;
  descricao_implantacao_por?: string | null;
  descricao_implantacao_em?: string | null; // AAAA-MM-DD, dia em Brasília
};
export type DescricaoSalva = Required<Omit<ClienteDescricao, "id">>;

type Estado = {
  clienteId: number | null;
  salva: { texto: string; por: string; em: string };
  // null = leitura; texto = edição aberta.
  rascunho: string | null;
  salvando: boolean;
  erro: string;
};
const VAZIO: Estado = { clienteId: null, salva: { texto: "", por: "", em: "" }, rascunho: null, salvando: false, erro: "" };

let estado = VAZIO;
let aoSalvarExterno: ((clienteId: number, d: DescricaoSalva) => void) | null = null;
const ouvintes = new Set<() => void>();
function definir(novo: Partial<Estado>) {
  estado = { ...estado, ...novo };
  ouvintes.forEach((f) => f());
}
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const estadoDescricao = () => estado;
export const useDescricao = () => useSyncExternalStore(assinar, estadoDescricao);

const versaoSalva = (c: Partial<ClienteDescricao>) => ({
  texto: (c.descricao_implantacao || "").replace(/\r\n?/g, "\n"),
  por: c.descricao_implantacao_por || "",
  em: c.descricao_implantacao_em || "",
});

// Espaço nas pontas não conta: o servidor corta.
export const descricaoAlterada = (e: Estado = estado) => e.rascunho !== null && e.rascunho.trim() !== e.salva.texto.trim();

// Chamado a cada montagem da aba. Cliente diferente zera o rascunho; no mesmo
// cliente só a versão salva é atualizada (e a edição ainda sem mudança).
export function iniciarDescricao(cliente: ClienteDescricao, aoSalvar?: (clienteId: number, d: DescricaoSalva) => void) {
  aoSalvarExterno = aoSalvar ?? null;
  const salva = versaoSalva(cliente);
  if (estado.clienteId !== cliente.id) definir({ ...VAZIO, clienteId: cliente.id, salva });
  else definir({ salva, rascunho: estado.rascunho === null || descricaoAlterada() ? estado.rascunho : salva.texto });
}

export function editarDescricao() {
  definir({ rascunho: estado.salva.texto, erro: "" });
}

export function mudarDescricao(texto: string) {
  definir({ rascunho: texto });
}

export function descartarDescricao() {
  definir({ rascunho: null, erro: "" });
}

export function cancelarDescricao() {
  if (estado.salvando) return;
  if (descricaoAlterada() && !confirm("Descartar as alterações feitas na descrição da implantação?")) return;
  descartarDescricao();
}

// Erro: a edição continua aberta, com o texto e a mensagem no card.
export async function salvarDescricao() {
  const { clienteId, rascunho } = estado;
  if (clienteId === null || rascunho === null || estado.salvando) return;
  if (!descricaoAlterada()) { descartarDescricao(); return; }
  definir({ salvando: true, erro: "" });
  try {
    const resp = await fetch(`/api/clientes/${clienteId}/descricao-implantacao`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ descricao_implantacao: rascunho.trim() }),
    });
    const data = await lerRespostaJson<{ ok: boolean; error?: string } & DescricaoSalva>(resp);
    if (!data.ok) throw new Error(data.error || "falha desconhecida");
    if (estado.clienteId !== clienteId) return;
    const { descricao_implantacao, descricao_implantacao_por, descricao_implantacao_em } = data;
    aoSalvarExterno?.(clienteId, { descricao_implantacao, descricao_implantacao_por, descricao_implantacao_em });
    definir({ salva: versaoSalva(data), rascunho: null, salvando: false });
  } catch (e) {
    if (estado.clienteId !== clienteId) return;
    definir({ salvando: false, erro: `Não foi possível salvar: ${e instanceof Error ? e.message : String(e)}` });
  }
}

// Só para os testes.
export function zerarDescricao() {
  estado = VAZIO;
  aoSalvarExterno = null;
}
