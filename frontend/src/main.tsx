// Entrada do build (static/dist/). O app inteiro é React desde a rodada 2b
// (2026-12-23): a casca (lateral, topbar, busca, casca/) e a área de
// conteúdo (React Router, roteador/rotas.tsx), montados no #app-casca do
// index.html, com as mesmas URLs de antes. Ficam aqui também as pontes do
// window que as telas ainda usam (navegação, listas de clientes, modais de
// tarefa, flag, churn, Radar, transferir carteira): viram imports na rodada 3.
//
// Cada tela é baixada só quando aberta (lazy). Este arquivo é type="module" e
// roda depois do nucleo.js; avisa com o evento "ilhas-react-prontas" quando
// as pontes já existem.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import "./casca/navegacao";
import "./casca/listasClientes";
import "./casca/tema";
import { definirRoteador } from "./roteador/navegar";
import { criarRoteador } from "./roteador/rotas";
import { limparFerramenta } from "./roteador/versoesFerramentas";
import type { OpcoesCentral } from "./tarefas/CentralTarefas";
import type { OpcoesModalTarefa } from "./tarefas/modais";
import type { OpcoesPainelTarefas } from "./tarefas/PainelTarefas";
import type { Tarefa } from "./tarefas/tipos";
import type { OpcoesChurn } from "./telas/churn/ModalRegistrarChurn";
import type { OpcoesNovaFlag } from "./telas/flags/nova/ModalNovaFlag";
import type { TipoConversor } from "./telas/ferramentas/conversores/configs";

declare global {
  interface Window {
    // true depois que este arquivo registrou tudo (o JS antigo usa para saber
    // se as funções abaixo já são as do React, já que algumas têm o mesmo
    // nome das antigas).
    ilhasReactProntas?: boolean;
    atualizarStatus?: () => Promise<void>;
    abrirModalTarefa?: (opcoes?: OpcoesModalTarefa) => Promise<void>;
    abrirDetalhesTarefa?: (tarefa: Tarefa | number | string, aoMudar?: () => void) => Promise<void>;
    abrirCentralTarefas?: (opcoes?: OpcoesCentral) => Promise<void>;
    montarPainelTarefas?: (container: Element, opcoes: OpcoesPainelTarefas) => Promise<void>;
    limparConversorPlanilha?: (tipo: TipoConversor) => void;
    limparConversorKml?: () => void;
    abrirFormularioChurn?: (clienteId: number, opcoes?: OpcoesChurn) => Promise<void>;
    abrirOcorrenciaRadar?: (clienteId: number, ocorrenciaId: string, aoMudar?: () => void) => Promise<void>;
  }
}

// Conversores e Operações em massa começam limpos quando abertos pelo menu ou
// pelos cards da Central (roteador/versoesFerramentas.ts).
window.limparConversorPlanilha = (tipo) => limparFerramenta(tipo);
window.limparConversorKml = () => limparFerramenta("kml");
window.limparAtalhos = () => limparFerramenta("atalhos");

// Detalhe da flag (componente único: quadro, Ficha, Meu painel, sininho).
// Substituiu a função de mesmo nome do static/js/crm.js; mesma assinatura:
// abrirOcorrenciaFlag(flagId, { aoMudar? }).
window.abrirOcorrenciaFlag = async (flagId, opcoes) => {
  const { abrirOcorrenciaFlag } = await import("./telas/flags/detalhe/ponte");
  await abrirOcorrenciaFlag(flagId, opcoes);
};

// Encerrar flag e registrar churn (substituíram as funções de mesmo nome do
// crm.js; mesmas assinaturas): abrirEncerrarFlag(flag, aoEncerrar?) e
// abrirFormularioChurn(clienteId, { aoSalvar?, somenteSeAtivo? }).
window.abrirEncerrarFlag = async (flag, aoEncerrar) => {
  const { abrirEncerrarFlag } = await import("./telas/flags/encerrar/ModalEncerrar");
  abrirEncerrarFlag(flag, aoEncerrar);
};
// Nova flag: abrirNovaFlag({ cliente?, aoCriar? }).
window.abrirNovaFlag = async (opcoes?: OpcoesNovaFlag) => {
  const { abrirNovaFlag } = await import("./telas/flags/nova/ModalNovaFlag");
  abrirNovaFlag(opcoes);
};
window.abrirFormularioChurn = async (clienteId, opcoes) => {
  const { abrirFormularioChurn } = await import("./telas/churn/ModalRegistrarChurn");
  await abrirFormularioChurn(clienteId, opcoes);
};

// Transferir carteira (componente único; usado pelo JS antigo nas listas de
// clientes da fase e pela CRM → Clientes): abrirTransferirCarteira(opcoes).
window.abrirTransferirCarteira = (opcoes) => {
  void import("./telas/configuracoes/usuarios/TransferirCarteira").then((m) => m.abrirTransferirCarteira(opcoes));
};

// Módulo de tarefas (frontend/src/tarefas/). Substituiu as funções de mesmo
// nome do equipe.js (apagadas); o JS antigo chama window.abrirModalTarefa etc.
// Mesma assinatura de antes: abrirModalTarefa({ tarefa?, clienteId?, aoSalvar? }).
const ponteTarefas = () => import("./tarefas/ponte");
window.abrirModalTarefa = async (opcoes) => (await ponteTarefas()).ponteAbrirModalTarefa(opcoes);
window.abrirDetalhesTarefa = async (tarefa, aoMudar) => (await ponteTarefas()).ponteAbrirDetalhesTarefa(tarefa, aoMudar);
// abrirCentralTarefas({ visao?, status?, clienteId?, clienteNome?, pessoaId?, pessoaNome? })
window.abrirCentralTarefas = async (opcoes) => (await ponteTarefas()).ponteAbrirCentralTarefas(opcoes);
// Painel compacto (Minha Conta, perfil da Equipe, Ficha só com Migração).
window.montarPainelTarefas = async (container, opcoes) => {
  const { montarPainelTarefas } = await import("./tarefas/PainelTarefas.montar");
  montarPainelTarefas(container, opcoes);
};
// Histórico → Detalhado da Ficha (telas/ficha/Chat.tsx): "Ver e comentar"
// numa ocorrência do Radar.
window.abrirOcorrenciaRadar = async (clienteId, ocorrenciaId, aoMudar) => {
  const { abrirOcorrenciaRadar } = await import("./telas/radar/ponte");
  abrirOcorrenciaRadar(clienteId, ocorrenciaId, aoMudar);
};

// Em toda página: a presença (quem está online). O sininho é da topbar.
void import("./presenca").then(({ iniciarPresenca }) => iniciarPresenca());
// Sessão avulsa da SSX (nucleo.js): estado inicial pelo /api/status.
void window.atualizarStatus?.();

// O app: a casca e o roteador substituem o aviso "Tela React não carregada".
// data-ilha-react: a ordenação automática de tabelas antigas (nucleo.js) não
// mexe nas tabelas do React.
const raiz = document.getElementById("app-casca");
if (raiz) {
  const roteador = criarRoteador();
  definirRoteador(roteador);
  raiz.replaceChildren();
  raiz.setAttribute("data-ilha-react", "");
  createRoot(raiz).render(<StrictMode><RouterProvider router={roteador} /></StrictMode>);
}

window.ilhasReactProntas = true;
window.dispatchEvent(new Event("ilhas-react-prontas"));

export {};
