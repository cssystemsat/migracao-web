import { useSyncExternalStore } from "react";
import { lerRespostaJson } from "../../../api";
import { invalidarEventos } from "../registros";

// Diagnóstico de Implantação: o que está salvo e o rascunho do cliente aberto.
// O rascunho vive fora do componente, como o da descrição (descricao.ts), e a
// saída da aba/cliente é conferida em saidaImplantacao.ts. Nota e classificação
// vêm prontas do servidor (diagnostico_sql.py).

export type Resposta = "sim" | "nao" | "";
type Pergunta = { campo: string; pergunta: string; sim: string; nao: string };

export const PERGUNTAS: Pergunta[] = [
  { campo: "possui_equipamentos", pergunta: "Possui equipamentos?", sim: "Equipamentos", nao: "Sem equipamentos" },
  { campo: "possui_chips", pergunta: "Possui chips/SIM cards?", sim: "Chips", nao: "Sem chips" },
  { campo: "possui_operacao_definida", pergunta: "Possui operação definida?", sim: "Operação definida", nao: "Operação não definida" },
  { campo: "possui_clientes_proprios", pergunta: "Possui clientes para iniciar?", sim: "Clientes para iniciar", nao: "Sem clientes para iniciar" },
  { campo: "equipe_disponivel_treinamento", pergunta: "Possui equipe disponível para treinamento?", sim: "Equipe para treinar", nao: "Sem equipe para treinar" },
  { campo: "estrutura_para_operar", pergunta: "Já possui estrutura para começar a operar?", sim: "Estrutura para operar", nao: "Sem estrutura para operar" },
];

const CLASSIFICACOES: Record<string, string> = {
  pronto: "Pronto para iniciar",
  parcial: "Parcialmente preparado",
  nao_preparado: "Não preparado para iniciar",
  incompleto: "Avaliação incompleta",
  nao_avaliado: "Não avaliado",
};

export type Diagnostico = {
  classificacao: string;
  nota?: number | null;
  observacoes?: string | null;
  atualizado_em?: string | null; // ISO em UTC
  atualizado_por?: string | null;
  [campo: string]: unknown;
};
export type Rascunho = { respostas: Record<string, Resposta>; observacoes: string };

export const respostaDe = (valor: unknown): Resposta => (valor === true ? "sim" : valor === false ? "nao" : "");
const respostasDe = (d: Diagnostico) => Object.fromEntries(PERGUNTAS.map(({ campo }) => [campo, respostaDe(d[campo])]));
export const textoRespondidas = (respostas: Record<string, Resposta>) =>
  `${PERGUNTAS.filter(({ campo }) => respostas[campo]).length} de ${PERGUNTAS.length} respondidas`;

export const rotuloClassificacao = (d: Diagnostico) => CLASSIFICACOES[d.classificacao] || d.classificacao;
// Sem as 6 respostas não há nota: mostra quantas já foram dadas.
export const textoNota = (d: Diagnostico) =>
  (d.nota != null ? `${d.nota.toFixed(1).replace(".", ",")}/10` : textoRespondidas(respostasDe(d)));
// Campo "Score de implantação" do topo da aba.
export function textoResumoDiagnostico(d: Diagnostico) {
  if (d.classificacao === "nao_avaliado") return rotuloClassificacao(d);
  return `${d.nota != null ? "Nota " : ""}${textoNota(d)} — ${rotuloClassificacao(d)}`;
}

type Estado = {
  clienteId: number | null;
  carga: "carregando" | "erro" | "ok";
  salvo: Diagnostico;
  // null = leitura; preenchido = edição aberta.
  rascunho: Rascunho | null;
  salvando: boolean;
  erro: string; // do carregamento ou do salvamento, conforme a carga
};
const VAZIO: Estado = {
  clienteId: null, carga: "carregando", salvo: { classificacao: "nao_avaliado" }, rascunho: null, salvando: false, erro: "",
};

let estado = VAZIO;
let pedido = 0;
const ouvintes = new Set<() => void>();
function definir(novo: Partial<Estado>) {
  estado = { ...estado, ...novo };
  ouvintes.forEach((f) => f());
}
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const estadoDiagnostico = () => estado;
export const useDiagnostico = () => useSyncExternalStore(assinar, estadoDiagnostico);

const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));
type RespostaApi = { ok: boolean; error?: string; diagnostico: Diagnostico };

// Chamado a cada montagem da aba. Com edição aberta no mesmo cliente não busca
// de novo: o rascunho continua de onde parou.
export function iniciarDiagnostico(clienteId: number) {
  if (estado.clienteId === clienteId && estado.rascunho) return;
  void carregarDiagnostico(clienteId);
}

export async function carregarDiagnostico(clienteId: number) {
  const atual = ++pedido;
  definir({ ...VAZIO, clienteId });
  try {
    const resp = await fetch(`/api/clientes/${clienteId}/diagnostico-prontidao`, { credentials: "same-origin" });
    const data = await lerRespostaJson<RespostaApi>(resp);
    if (!data.ok) throw new Error(data.error || "falha desconhecida");
    if (atual === pedido) definir({ carga: "ok", salvo: data.diagnostico });
  } catch (e) {
    if (atual === pedido) definir({ carga: "erro", erro: `Não foi possível carregar o diagnóstico: ${mensagem(e)}` });
  }
}

const versaoSalva = (): Rascunho => ({ respostas: respostasDe(estado.salvo), observacoes: estado.salvo.observacoes || "" });

export function diagnosticoAlterado(e: Estado = estado) {
  const r = e.rascunho;
  return r !== null && (r.observacoes.trim() !== (e.salvo.observacoes || "").trim()
    || PERGUNTAS.some(({ campo }) => r.respostas[campo] !== respostaDe(e.salvo[campo])));
}

export function editarDiagnostico() {
  if (estado.carga === "ok") definir({ rascunho: versaoSalva(), erro: "" });
}

export function responder(campo: string, resposta: Resposta) {
  const r = estado.rascunho;
  if (r) definir({ rascunho: { ...r, respostas: { ...r.respostas, [campo]: resposta } } });
}

export function mudarObservacoes(observacoes: string) {
  if (estado.rascunho) definir({ rascunho: { ...estado.rascunho, observacoes } });
}

export function descartarDiagnostico() {
  if (estado.rascunho) definir({ rascunho: null, erro: "" });
}

export function cancelarDiagnostico() {
  if (estado.salvando) return;
  if (diagnosticoAlterado() && !confirm("Descartar as alterações feitas no diagnóstico de implantação?")) return;
  descartarDiagnostico();
}

// Erro: a edição continua aberta, com as respostas e a mensagem no card.
export async function salvarDiagnostico() {
  const { clienteId, rascunho } = estado;
  if (clienteId === null || !rascunho || estado.salvando) return;
  if (!diagnosticoAlterado()) { descartarDiagnostico(); return; }
  definir({ salvando: true, erro: "" });
  try {
    const corpo: Record<string, unknown> = { observacoes: rascunho.observacoes.trim() };
    PERGUNTAS.forEach(({ campo }) => {
      const r = rascunho.respostas[campo];
      corpo[campo] = r ? r === "sim" : null;
    });
    const resp = await fetch(`/api/clientes/${clienteId}/diagnostico-prontidao`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    const data = await lerRespostaJson<RespostaApi>(resp);
    if (!data.ok) throw new Error(data.error || "falha desconhecida");
    invalidarEventos(clienteId);
    if (estado.clienteId === clienteId) definir({ salvo: data.diagnostico, rascunho: null, salvando: false });
  } catch (e) {
    if (estado.clienteId === clienteId) definir({ salvando: false, erro: `Não foi possível salvar: ${mensagem(e)}` });
  }
}

// Só para os testes.
export function zerarDiagnostico() {
  pedido += 1;
  estado = VAZIO;
}
