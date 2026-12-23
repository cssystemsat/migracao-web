// --- CLIENTES EM MIGRAÇÃO ---
// Colunas do Kanban de Migração (2026-12-14) — precisa bater com
// migracao_etapas.py e com ETAPAS_MIGRACAO (telas/config-ficha/ModalConfigMigracao.tsx). A etapa muda só
// arrastando o card (POST .../etapa); "Paralisada" pede o motivo. Os rótulos
// antigos ficam no mapa só pra exibir migração encerrada no Histórico.
const MIGRACAO_ETAPA_LABELS = {
  analise: "Análise / Coleta de Dados",
  aguardando_comandos: "Aguardando envio de Comandos",
  comando_enviado: "Comando enviado",
  conferencia: "Conferência e Reenvio",
  paralisada: "Paralisada",
  importacao: "Importação",
  comandos: "Envio de Comandos",
  concluido: "Validação / Concluído",
};
const MIGRACAO_ETAPAS_ORDEM = ["analise", "aguardando_comandos", "comando_enviado", "conferencia", "paralisada"];
const MIGRACAO_ETAPA_PARALISADA = "paralisada";

// Controle de Migração e Dashboard de Migração: React desde 2026-12-21
// (frontend/src/telas/migracao/) — Kanban, lista, paralisar, adicionar,
// cancelar, empresa fora do CRM e o dashboard. A tela de veículos (com o
// envio de comandos e a verificação de comunicação na SSX) é React desde
// 2026-12-23 (frontend/src/telas/migracao/veiculos/). Aqui ficam os rótulos
// de etapa que a Ficha usa e os pontos de entrada do modal de configuração
// (engrenagem; window.abrirModalMigracao).

// Depois de salvar a configuração ou criar a planilha fora da Ficha: a tela
// React busca a lista de novo (ponte window.recarregarControleMigracao).
function carregarClientesMigracao() {
  if (typeof window.recarregarControleMigracao === "function") window.recarregarControleMigracao();
}

// "Configurações de Migração" em React desde 2026-12-22
// (frontend/src/telas/config-ficha/ModalConfigMigracao.tsx): campos da
// migração ativa, link da planilha (criar/liberar) e modelos de rastreador.
// Os dois pontos de entrada continuam aqui, com os nomes de antes, só
// montando os props.

// Engrenagem do Controle de Migração (window.abrirModalMigracao, React).
// Toda migração da lista é "unificada" (pendurada num cliente): a coleção
// antiga de migração solta foi descontinuada.
function abrirModalMigracao(cliente) {
  abrirModalMigracaoReact({
    titulo: cliente.nome,
    baseUrl: `/api/clientes/${cliente.cliente_id}/migracoes/${cliente.migracao_id}`,
    migracao: cliente,
    lateral: null,
    salvo: () => carregarClientesMigracao(),
    planilhaCriada: () => carregarClientesMigracao(),
  });
}

// Pela Ficha: engrenagem (com a barra lateral) e "Informações da migração"
// da aba Migração.
function abrirConfigMigracaoCliente(implantacao, migracao) {
  const contextoFichaValido = !!(fichaConfigContexto && fichaConfigContexto.implantacao.id === implantacao.id);
  abrirModalMigracaoReact({
    titulo: `${implantacao.cliente} — Configurações de Migração`,
    baseUrl: `/api/clientes/${implantacao.id}/migracoes/${migracao.id}`,
    migracao,
    lateral: contextoFichaValido ? lateralConfigFicha() : null,
    salvo: async () => {
      if (fichaClienteAtual && fichaClienteAtual.idcentral) {
        await carregarFichaCliente(fichaClienteAtual.idcentral);
        mostrarFichaAba("migracao");
      }
    },
    // O backend já gravou o link da planilha nova: atualiza a Ficha (e o
    // contexto da engrenagem) ou o Controle.
    planilhaCriada: async () => {
      if (fichaConfigContexto && fichaConfigContexto.implantacao) {
        await carregarFichaCliente(fichaConfigContexto.implantacao.idcentral);
        if (fichaClienteAtual && fichaClienteAtual.migracao) fichaConfigContexto.migracao = fichaClienteAtual.migracao;
      } else {
        await carregarClientesMigracao();
      }
    },
  });
}

function abrirModalMigracaoReact({ titulo, baseUrl, migracao, lateral, salvo, planilhaCriada }) {
  const props = {
    titulo, baseUrl, migracao, lateral,
    perfilAdm: USUARIO_PERFIL_ATUAL === "adm",
    acoes: {
      buscarUsuarios: buscarUsuariosOpcoes,
      salvo, planilhaCriada,
      trocarAba: (aba) => mostrarConfigFichaAba(aba),
      fechado: () => { fichaConfigContexto = null; },
    },
  };
  quandoIlhasReactProntas(() => window.abrirModalConfigMigracao(props));
}
