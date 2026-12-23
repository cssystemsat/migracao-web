// Entrada do build (static/dist/). Desde a rodada 2a (2026-12-23) a área de
// conteúdo é do React Router (roteador/rotas.tsx), montado no <main
// class="conteudo"> do index.html, com as mesmas URLs de antes. A casca
// (lateral, topbar, busca) ainda é o JS antigo (static/js/navegacao.js), que
// navega por window.navegarApp e é avisado de cada mudança por
// window.aoMudarRotaApp. Ficam aqui também as pontes dos modais que o JS
// antigo e as telas abrem (tarefas, flag, churn, Radar, transferir carteira).
//
// Cada tela é baixada só quando aberta (lazy). Este arquivo é type="module" e
// roda depois dos <script> comuns; por isso avisa com o evento
// "ilhas-react-prontas" quando as pontes já existem.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { definirRoteador, navegar, type OpcoesNavegar } from "./roteador/navegar";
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
    navegarApp?: (caminho: string, opcoes?: OpcoesNavegar) => void;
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

// Em toda página: o sininho da topbar e a presença (quem está online), que
// antes rodavam no usuarios.js e no equipe.js. Import dinâmico para este
// arquivo continuar mínimo.
const raizSininho = document.getElementById("notif-menu-raiz");
if (raizSininho) {
  void import("./telas/notificacoes/Notificacoes.montar").then(({ montarSininho }) => montarSininho(raizSininho));
}
void import("./presenca").then(({ iniciarPresenca }) => iniciarPresenca());

// Área de conteúdo: o roteador substitui o aviso "Tela React não carregada".
const conteudo = document.querySelector("main.conteudo");
if (conteudo) {
  const roteador = criarRoteador();
  definirRoteador(roteador);
  window.navegarApp = navegar;
  conteudo.replaceChildren();
  createRoot(conteudo).render(<StrictMode><RouterProvider router={roteador} /></StrictMode>);
}

window.ilhasReactProntas = true;
window.dispatchEvent(new Event("ilhas-react-prontas"));

export {};
