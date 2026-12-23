// Ações que uma tela pede a outra parte do app (rodada 3b; antes pontes do
// window): abrir a Ficha ou outra tela e abrir os modais compartilhados
// (flag, churn, tarefa, Radar, transferir carteira). Os modais são baixados
// só quando abertos (import dinâmico).
//
// Nos testes este módulo inteiro vira funções vazias (testes/setup.ts), como
// quando a ponte não existia: cada teste importa a função e confere a chamada
// ou põe uma implementação com vi.mocked(...).mockImplementation.
import type { FlagDetalhe } from "./telas/flags/detalhe/tipos";
import type { FlagPonte } from "./telas/flags/dados";
import type { OpcoesNovaFlag } from "./telas/flags/nova/ModalNovaFlag";
import type { OpcoesChurn } from "./telas/churn/ModalRegistrarChurn";
import type { OpcoesTransferir } from "./telas/configuracoes/usuarios/TransferirCarteira";
import type { OpcoesCentral } from "./tarefas/CentralTarefas";
import type { OpcoesModalTarefa } from "./tarefas/modais";
import type { Tarefa } from "./tarefas/tipos";
import type { TipoConversor } from "./telas/ferramentas/conversores/configs";
import * as navegacao from "./casca/navegacao";
import { definirValorInicial } from "./roteador/valoresIniciais";
import { limparFerramenta } from "./roteador/versoesFerramentas";
import { aplicarTema as aplicarTemaCasca } from "./casca/tema";

// --- Navegação (casca/navegacao.ts) -----------------------------------------

export const irParaTela = (tela: string, opcoes?: navegacao.OpcoesIrParaTela) => navegacao.irParaTela(tela, opcoes);
// `aba` (opcional, uma das abas da Ficha): abre a Ficha direto nela.
export const irParaFicha = (idcentral: string | number | null | undefined, aba?: string) => navegacao.irParaFicha(idcentral, aba);
// Abre pela URL ("/cliente/123/churn", "/crm/flags").
export const abrirCaminhoApp = (caminho: string) => navegacao.abrirCaminhoApp(caminho);
export const irParaPerfilEquipe = (usuarioId: string | number | null | undefined) => navegacao.irParaPerfilEquipe(usuarioId);

// Cliques do Dashboard CRM abrem CRM → Clientes filtrada. O que não vier
// limpa o filtro; `estagio` vazio = todas as etapas. O estado vai no filtro
// próprio de Estado (não na busca livre, que casava nome de cliente).
export type FiltroDashboardCrm = { uf?: string; estagio?: string; csm?: string; vendedor?: string };
export function abrirClientesCrmFiltrados({ uf = "", estagio = "", csm = "", vendedor = "" }: FiltroDashboardCrm = {}) {
  definirValorInicial("clientesCrm", { busca: "", etapa: estagio || "", estado: uf, csm, vendedor });
  navegacao.irParaTela("clientes-crm");
}

// Conversores e Operações em massa começam limpos quando abertos pelo menu ou
// pelos cards da Central (roteador/versoesFerramentas.ts).
export const limparConversorPlanilha = (tipo: TipoConversor) => limparFerramenta(tipo);
export const limparConversorKml = () => limparFerramenta("kml");
export const limparAtalhos = () => limparFerramenta("atalhos");

// Tema (o "Modo noturno" do Dashboard mexe no mesmo da topbar).
export const aplicarTema = (escuro: boolean) => aplicarTemaCasca(escuro);

// --- Modais compartilhados --------------------------------------------------

// Detalhe da flag (quadro, Ficha, Meu painel, sininho).
export async function abrirOcorrenciaFlag(flagId: number, opcoes?: { aoMudar?: (flag: FlagDetalhe) => void }) {
  const m = await import("./telas/flags/detalhe/ponte");
  await m.abrirOcorrenciaFlag(flagId, opcoes);
}

export async function abrirEncerrarFlag(flag: FlagPonte, aoEncerrar?: (flag: FlagDetalhe) => void) {
  const m = await import("./telas/flags/encerrar/ModalEncerrar");
  m.abrirEncerrarFlag(flag, aoEncerrar);
}

export async function abrirNovaFlag(opcoes?: OpcoesNovaFlag) {
  const m = await import("./telas/flags/nova/ModalNovaFlag");
  m.abrirNovaFlag(opcoes);
}

// Registrar churn: abrirFormularioChurn(clienteId, { aoSalvar?, somenteSeAtivo? }).
export async function abrirFormularioChurn(clienteId: number, opcoes?: OpcoesChurn) {
  const m = await import("./telas/churn/ModalRegistrarChurn");
  await m.abrirFormularioChurn(clienteId, opcoes);
}

// Transferir carteira (listas da fase e CRM → Clientes).
export async function abrirTransferirCarteira(opcoes: OpcoesTransferir) {
  const m = await import("./telas/configuracoes/usuarios/TransferirCarteira");
  m.abrirTransferirCarteira(opcoes);
}

// Tarefas (frontend/src/tarefas/): abrirModalTarefa({ tarefa?, clienteId?, aoSalvar? }).
export async function abrirModalTarefa(opcoes?: OpcoesModalTarefa) {
  (await import("./tarefas/acoes")).abrirModalTarefa(opcoes);
}
export async function abrirDetalhesTarefa(tarefa: Tarefa | number | string, aoMudar?: () => void) {
  await (await import("./tarefas/acoes")).abrirDetalhesTarefa(tarefa, aoMudar);
}
// abrirCentralTarefas({ visao?, status?, clienteId?, clienteNome?, pessoaId?, pessoaNome? })
export async function abrirCentralTarefas(opcoes?: OpcoesCentral) {
  (await import("./tarefas/acoes")).abrirCentralTarefas(opcoes);
}

// Histórico → Detalhado da Ficha: "Ver e comentar" numa ocorrência do Radar.
export async function abrirOcorrenciaRadar(clienteId: number, ocorrenciaId: string, aoMudar?: () => void) {
  const m = await import("./telas/radar/ponte");
  m.abrirOcorrenciaRadar(clienteId, ocorrenciaId, aoMudar);
}
