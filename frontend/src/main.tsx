// Entrada do build (static/dist/). Registra as telas React como funções
// globais window.montarTela<Nome>(container), que o roteador atual
// (static/js/navegacao.js, montarIlhaReact) chama ao abrir a tela.
//
// Este arquivo vai em toda página, então fica mínimo: o React e a tela só
// são baixados (import dinâmico) quando a tela é aberta. Ele é
// type="module" e roda depois dos <script> comuns; por isso avisa com o
// evento "ilhas-react-prontas" quando as funções já existem.

import type { OpcoesEvolucao } from "./telas/evolucao-ficha/SecaoEvolucao.montar";
import type { PropsVisaoGeral } from "./telas/visao-geral/tipos";
import type { OpcoesCentral } from "./tarefas/CentralTarefas";
import type { OpcoesModalTarefa } from "./tarefas/modais";
import type { OpcoesPainelTarefas } from "./tarefas/PainelTarefas";
import type { Tarefa } from "./tarefas/tipos";
import type { OpcoesChurn } from "./telas/churn/ModalRegistrarChurn";
import type { OpcoesNovaFlag } from "./telas/flags/nova/ModalNovaFlag";
import type { PropsConfiguracoes } from "./telas/configuracoes/TelaConfiguracoes";
import type { TipoConversor } from "./telas/ferramentas/conversores/configs";
import type { PropsCabecalho } from "./telas/ficha/Cabecalho";
import type { PropsHistorico } from "./telas/ficha/Historico";
import type { PropsImplantacao } from "./telas/ficha/implantacao/AbaImplantacao";
import type { PropsOnboarding } from "./telas/ficha/onboarding/AbaOnboarding";
import type { PropsMigracao } from "./telas/ficha/migracao/AbaMigracao";
import type { PropsProjetos } from "./telas/ficha/projetos/AbaProjetos";
import type { PropsFinanceiro } from "./telas/ficha/financeiro/AbaFinanceiro";
import type { PropsInformacoes } from "./telas/ficha/informacoes/AbaInformacoes";
import type { PropsChurn } from "./telas/ficha/churn/AbaChurn";
import type { PropsCadastroCliente } from "./telas/cadastro-cliente/ModalCadastroCliente";
import type { PropsConfigMigracao } from "./telas/config-ficha/ModalConfigMigracao";
import type { PropsCredencialFicha } from "./telas/config-ficha/ModalCredencialFicha";
import type { AoCriarProjeto, ClienteNovoProjeto } from "./telas/ficha/projetos/ModalNovoProjeto";
import type { ClienteAcontecimento, OpcoesAcontecimento } from "./telas/ficha/ModalAcontecimento";
import type { Evento } from "./telas/ficha/historicoDados";

type MontarTela = (container: Element) => Promise<void>;

declare global {
  interface Window {
    // true depois que este arquivo registrou tudo (o JS antigo usa para saber
    // se as funções abaixo já são as do React, já que algumas têm o mesmo
    // nome das antigas).
    ilhasReactProntas?: boolean;
    abrirModalTarefa?: (opcoes?: OpcoesModalTarefa) => Promise<void>;
    abrirDetalhesTarefa?: (tarefa: Tarefa | number | string, aoMudar?: () => void) => Promise<void>;
    abrirCentralTarefas?: (opcoes?: OpcoesCentral) => Promise<void>;
    montarPainelTarefas?: (container: Element, opcoes: OpcoesPainelTarefas) => Promise<void>;
    montarQuadroTarefas?: MontarTela;
    montarTelaChurn?: MontarTela;
    montarTelaDashboardCrm?: MontarTela;
    montarTelaNps?: MontarTela;
    montarTelaFlags?: MontarTela;
    montarTelaClientesCrm?: MontarTela;
    montarTelaProjetosCrm?: MontarTela;
    montarTelaControleMarcos?: MontarTela;
    montarTelaDashboardImplantacao?: MontarTela;
    montarTelaDashboardOnboarding?: MontarTela;
    montarTelaControleMigracao?: MontarTela;
    montarTelaDashboardMigracao?: MontarTela;
    montarTelaClientesOngoing?: MontarTela;
    montarTelaComandos?: MontarTela;
    montarTelaSyncPlanilha?: MontarTela;
    montarTelaQuebraString?: MontarTela;
    abrirValidadorPlanilha?: () => Promise<void>;
    montarTelaConversorPlanilha?: (container: Element, tipo: TipoConversor) => Promise<void>;
    limparConversorPlanilha?: (tipo: TipoConversor) => void;
    montarTelaConversorKml?: MontarTela;
    limparConversorKml?: () => void;
    montarTelaCentralImportacao?: MontarTela;
    montarTelaImportacaoConsulta?: MontarTela;
    montarTelaAtalhos?: MontarTela;
    montarTelaContatos?: MontarTela;
    montarTelaAppPersonalizado?: MontarTela;
    montarTelaMeuPainel?: MontarTela;
    montarTelaFeed?: MontarTela;
    montarTelaEquipe?: (container: Element, usuarioId?: string) => Promise<void>;
    montarTelaNotificacoes?: MontarTela;
    montarTelaMinhaConta?: MontarTela;
    montarTelaConfiguracoes?: (container: Element, props: PropsConfiguracoes) => Promise<void>;
    desmontarTelaConfiguracoes?: (container: Element) => Promise<void>;
    montarTelaDashboard?: MontarTela;
    montarSecaoEvolucao?: (container: Element, opcoes: OpcoesEvolucao) => Promise<void>;
    montarVisaoGeral?: (container: Element, props: PropsVisaoGeral) => Promise<void>;
    montarCabecalhoFicha?: (container: Element, props: PropsCabecalho | null) => Promise<void>;
    montarHistoricoFicha?: (container: Element, props: PropsHistorico) => Promise<void>;
    montarImplantacaoFicha?: (container: Element, props: PropsImplantacao) => Promise<void>;
    montarOnboardingFicha?: (container: Element, props: PropsOnboarding) => Promise<void>;
    montarMigracaoFicha?: (container: Element, props: PropsMigracao) => Promise<void>;
    montarProjetosFicha?: (container: Element, props: PropsProjetos) => Promise<void>;
    montarFinanceiroFicha?: (container: Element, props: PropsFinanceiro) => Promise<void>;
    montarInformacoesFicha?: (container: Element, props: PropsInformacoes) => Promise<void>;
    montarChurnFicha?: (container: Element, props: PropsChurn) => Promise<void>;
    montarAcoesFicha?: (container: Element) => Promise<void>;
    abrirModalCadastroCliente?: (props: PropsCadastroCliente) => Promise<void>;
    abrirModalConfigMigracao?: (props: PropsConfigMigracao) => Promise<void>;
    abrirModalCredencialFicha?: (props: PropsCredencialFicha) => Promise<void>;
    abrirModalNovoProjeto?: (cliente: ClienteNovoProjeto, aoCriar?: AoCriarProjeto) => Promise<void>;
    fecharModaisConfigFicha?: () => void;
    abrirModalAcontecimento?: (cliente: ClienteAcontecimento, evento?: Evento | null, opcoes?: OpcoesAcontecimento) => Promise<void>;
    abrirFormularioChurn?: (clienteId: number, opcoes?: OpcoesChurn) => Promise<void>;
    abrirOcorrenciaRadar?: (clienteId: number, ocorrenciaId: string, aoMudar?: () => void) => Promise<void>;
  }
}

window.montarTelaChurn = async (container) => {
  const { montarChurn } = await import("./telas/churn/TelaChurn.montar");
  montarChurn(container);
};

window.montarTelaDashboardCrm = async (container) => {
  const { montarDashboardCrm } = await import("./telas/dashboard-crm/TelaDashboardCrm.montar");
  montarDashboardCrm(container);
};

// CRM → Clientes.
window.montarTelaClientesCrm = async (container) => {
  const { montarClientesCrm } = await import("./telas/clientes-crm/TelaClientesCrm.montar");
  montarClientesCrm(container);
};

// CRM → Projetos.
window.montarTelaProjetosCrm = async (container) => {
  const { montarProjetosCrm } = await import("./telas/projetos-crm/TelaProjetosCrm.montar");
  montarProjetosCrm(container);
};

// Onboarding → Controle de Marcos, Dashboard de Implantação e Dashboard de
// Onboarding (frontend/src/telas/implantacao/).
window.montarTelaControleMarcos = async (container) => {
  const { montarControleMarcos } = await import("./telas/implantacao/ControleMarcos.montar");
  montarControleMarcos(container);
};
window.montarTelaDashboardImplantacao = async (container) => {
  const { montarDashboardImplantacao } = await import("./telas/implantacao/Dashboards.montar");
  montarDashboardImplantacao(container);
};
window.montarTelaDashboardOnboarding = async (container) => {
  const { montarDashboardOnboarding } = await import("./telas/implantacao/Dashboards.montar");
  montarDashboardOnboarding(container);
};

// Migração → Controle de Migração e Dashboard de Migração
// (frontend/src/telas/migracao/).
window.montarTelaControleMigracao = async (container) => {
  const { montarControleMigracao } = await import("./telas/migracao/Migracao.montar");
  montarControleMigracao(container);
};
window.montarTelaDashboardMigracao = async (container) => {
  const { montarDashboardMigracao } = await import("./telas/migracao/Migracao.montar");
  montarDashboardMigracao(container);
};

// Ferramentas → Envio de Comandos, Sincronizar Planilha e o modal do
// Validador de Planilha (frontend/src/telas/ferramentas/).
window.montarTelaComandos = async (container) => {
  const { montarComandos } = await import("./telas/ferramentas/Ferramentas.montar");
  montarComandos(container);
};
window.montarTelaSyncPlanilha = async (container) => {
  const { montarSyncPlanilha } = await import("./telas/ferramentas/Ferramentas.montar");
  montarSyncPlanilha(container);
};
window.montarTelaQuebraString = async (container) => {
  const { montarQuebraString } = await import("./telas/ferramentas/quebra-string/QuebraString.montar");
  montarQuebraString(container);
};
window.abrirValidadorPlanilha = async () => {
  const { abrirValidadorPlanilha } = await import("./telas/ferramentas/Validador");
  abrirValidadorPlanilha();
};

// Central de Importação → os 7 conversores de planilha
// (frontend/src/telas/ferramentas/conversores/). O card chama
// limparConversorPlanilha(tipo) antes de abrir: a versão nova faz o
// conversor começar limpo.
// O Conversor KML (telas/ferramentas/kml/) segue a mesma ideia, com a chave "kml".
const versaoConversor: Partial<Record<TipoConversor | "kml", number>> = {};
const limparConversor = (tipo: TipoConversor | "kml") => {
  versaoConversor[tipo] = (versaoConversor[tipo] || 0) + 1;
};
window.limparConversorPlanilha = limparConversor;
window.limparConversorKml = () => limparConversor("kml");
window.montarTelaConversorPlanilha = async (container, tipo) => {
  const { montarConversorPlanilha } = await import("./telas/ferramentas/conversores/Conversores.montar");
  montarConversorPlanilha(container, tipo, versaoConversor[tipo] || 0);
};
window.montarTelaConversorKml = async (container) => {
  const { montarConversorKml } = await import("./telas/ferramentas/conversores/Conversores.montar");
  montarConversorKml(container, versaoConversor.kml || 0);
};

// Central de Importação, Área de Importação e Consulta e Operações em massa
// (telas/ferramentas/importacao/). Os Atalhos começam limpos quando abertos
// pelo card (window.limparAtalhos), como os conversores.
let versaoAtalhos = 0;
window.limparAtalhos = () => { versaoAtalhos += 1; };
window.montarTelaCentralImportacao = async (container) => {
  const { montarCentralImportacao } = await import("./telas/ferramentas/importacao/Importacao.montar");
  montarCentralImportacao(container);
};
window.montarTelaImportacaoConsulta = async (container) => {
  const { montarImportacaoConsulta } = await import("./telas/ferramentas/importacao/Importacao.montar");
  montarImportacaoConsulta(container);
};
window.montarTelaAtalhos = async (container) => {
  const { montarAtalhos } = await import("./telas/ferramentas/importacao/Importacao.montar");
  montarAtalhos(container, versaoAtalhos);
};

// Ongoing → Clientes em Ongoing (lista da fase de vida).
window.montarTelaClientesOngoing = async (container) => {
  const { montarClientesFase } = await import("./telas/clientes-fase/TelaClientesFase.montar");
  montarClientesFase(container, "ongoing");
};

// CRM → NPS.
window.montarTelaNps = async (container) => {
  const { montarNps } = await import("./telas/nps/TelaNps.montar");
  montarNps(container);
};

// CRM → Flags (quadro de ocorrências).
window.montarTelaFlags = async (container) => {
  const { montarFlags } = await import("./telas/flags/TelaFlags.montar");
  montarFlags(container);
};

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

window.montarTelaContatos = async (container) => {
  const { montarContatos } = await import("./telas/contatos/TelaContatos.montar");
  montarContatos(container);
};

window.montarTelaAppPersonalizado = async (container) => {
  const { montarAppPersonalizado } = await import("./telas/app-personalizado/TelaAppPersonalizado.montar");
  montarAppPersonalizado(container);
};

// Meu painel: tela inicial ("/").
window.montarTelaMeuPainel = async (container) => {
  const { montarMeuPainel } = await import("./telas/meu-painel/TelaMeuPainel.montar");
  montarMeuPainel(container);
};

// Feed / Mural da equipe.
window.montarTelaFeed = async (container) => {
  const { montarFeed } = await import("./telas/feed/TelaFeed.montar");
  montarFeed(container);
};

// Equipe: grade por setor ou, com usuarioId, a página da pessoa.
window.montarTelaEquipe = async (container, usuarioId) => {
  const { montarEquipe } = await import("./telas/equipe/TelaEquipe.montar");
  montarEquipe(container, usuarioId);
};

// Página Notificações (/notificacoes).
// Transferir carteira (componente único; usado pelo JS antigo nas listas de
// clientes da fase e pela CRM → Clientes): abrirTransferirCarteira(opcoes).
window.abrirTransferirCarteira = (opcoes) => {
  void import("./telas/configuracoes/usuarios/TransferirCarteira").then((m) => m.abrirTransferirCarteira(opcoes));
};

// Minha conta (/minha-conta).
window.montarTelaMinhaConta = async (container) => {
  const { montarMinhaConta } = await import("./telas/minha-conta/TelaMinhaConta.montar");
  montarMinhaConta(container);
};

window.montarTelaNotificacoes = async (container) => {
  const { montarNotificacoes } = await import("./telas/notificacoes/Notificacoes.montar");
  montarNotificacoes(container);
};

// Configurações (painel, área e aba vêm do roteador, já validados).
window.montarTelaConfiguracoes = async (container, props) => {
  const { montarConfiguracoes } = await import("./telas/configuracoes/TelaConfiguracoes.montar");
  montarConfiguracoes(container, props);
};
window.desmontarTelaConfiguracoes = async (container) => {
  const { desmontarConfiguracoes } = await import("./telas/configuracoes/TelaConfiguracoes.montar");
  desmontarConfiguracoes(container);
};

// Dashboard inicial (indicadores, Modo TV e a coluna lateral com os painéis
// de contatos e URs em queda).
window.montarTelaDashboard = async (container) => {
  const { montarDashboard } = await import("./telas/dashboard/TelaDashboard.montar");
  montarDashboard(container);
};

// Seção "Evolução" da Visão Geral da Ficha (static/js/ficha.js).
window.montarSecaoEvolucao = async (container, opcoes) => {
  const { montarSecaoEvolucao } = await import("./telas/evolucao-ficha/SecaoEvolucao.montar");
  montarSecaoEvolucao(container, opcoes);
};

// Visão Geral da Ficha inteira (static/js/ficha.js, montarVisaoGeralReact).
window.montarVisaoGeral = async (container, props) => {
  const { montarVisaoGeral } = await import("./telas/visao-geral/VisaoGeral.montar");
  montarVisaoGeral(container, props);
};

// Ficha do cliente: cabeçalho e abas Histórico, Implantação, Onboarding, Migração, Projetos, Financeiro e Informações (static/js/ficha.js).
window.montarCabecalhoFicha = async (container, props) => {
  const { montarCabecalhoFicha } = await import("./telas/ficha/Ficha.montar");
  montarCabecalhoFicha(container, props);
};
window.montarHistoricoFicha = async (container, props) => {
  const { montarHistoricoFicha } = await import("./telas/ficha/Ficha.montar");
  montarHistoricoFicha(container, props);
};
window.montarImplantacaoFicha = async (container, props) => {
  const { montarImplantacaoFicha } = await import("./telas/ficha/Ficha.montar");
  montarImplantacaoFicha(container, props);
};
window.montarOnboardingFicha = async (container, props) => {
  const { montarOnboardingFicha } = await import("./telas/ficha/Ficha.montar");
  montarOnboardingFicha(container, props);
};
window.montarMigracaoFicha = async (container, props) => {
  const { montarMigracaoFicha } = await import("./telas/ficha/Ficha.montar");
  montarMigracaoFicha(container, props);
};
window.montarProjetosFicha = async (container, props) => {
  const { montarProjetosFicha } = await import("./telas/ficha/Ficha.montar");
  montarProjetosFicha(container, props);
};
window.montarFinanceiroFicha = async (container, props) => {
  const { montarFinanceiroFicha } = await import("./telas/ficha/Ficha.montar");
  montarFinanceiroFicha(container, props);
};
window.montarInformacoesFicha = async (container, props) => {
  const { montarInformacoesFicha } = await import("./telas/ficha/Ficha.montar");
  montarInformacoesFicha(container, props);
};
window.montarChurnFicha = async (container, props) => {
  const { montarChurnFicha } = await import("./telas/ficha/Ficha.montar");
  montarChurnFicha(container, props);
};
window.montarAcoesFicha = async (container) => {
  const { montarAcoesFicha } = await import("./telas/ficha/Ficha.montar");
  montarAcoesFicha(container);
};
// Modais de configuração do cliente, com a barra lateral da engrenagem da
// Ficha (Implantação / Migração / Credenciais SSX). Os props vêm do JS
// antigo: abrirModalImplantacaoCliente (implantacao.js),
// abrirConfigMigracaoCliente/abrirModalMigracao (migracao.js) e
// abrirModalFichaCredencial (ficha.js). fecharModaisConfigFicha fecha o que
// estiver aberto sem limpar o contexto (troca de painel pela barra).
const fecharesConfigFicha = new Set<() => void>();
window.abrirModalCadastroCliente = async (props) => {
  const modulo = await import("./telas/cadastro-cliente/ModalCadastroCliente");
  fecharesConfigFicha.add(modulo.fecharModalCadastroCliente);
  modulo.abrirModalCadastroCliente(props);
};
window.abrirModalConfigMigracao = async (props) => {
  const modulo = await import("./telas/config-ficha/ModalConfigMigracao");
  fecharesConfigFicha.add(modulo.fecharModalConfigMigracao);
  modulo.abrirModalConfigMigracao(props);
};
window.abrirModalCredencialFicha = async (props) => {
  const modulo = await import("./telas/config-ficha/ModalCredencialFicha");
  fecharesConfigFicha.add(modulo.fecharModalCredencialFicha);
  modulo.abrirModalCredencialFicha(props);
};

// "Novo projeto" pela Ficha (aba Projetos e menu Adicionar; ficha-abas.js).
window.abrirModalNovoProjeto = async (cliente, aoCriar) => {
  const { abrirModalNovoProjeto } = await import("./telas/ficha/projetos/ModalNovoProjeto");
  abrirModalNovoProjeto(cliente, aoCriar);
};
window.fecharModaisConfigFicha = () => fecharesConfigFicha.forEach((f) => f());
// Modal "Novo acontecimento" (Ficha e Linha do tempo da Implantação, pela
// função abrirModalFichaChatEvento do ficha.js).
window.abrirModalAcontecimento = async (cliente, evento, opcoes) => {
  const { abrirModalAcontecimento } = await import("./telas/ficha/ModalAcontecimento");
  abrirModalAcontecimento(cliente, evento, opcoes);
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
// Equipe → Quadro (kanban das tarefas públicas).
window.montarQuadroTarefas = async (container) => {
  const { montarQuadroTarefas } = await import("./tarefas/QuadroTarefas.montar");
  montarQuadroTarefas(container);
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

window.ilhasReactProntas = true;
window.dispatchEvent(new Event("ilhas-react-prontas"));

export {};
