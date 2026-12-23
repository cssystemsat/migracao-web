// --- CLIENTES EM IMPLANTAÇÃO ---
// Onboarding/Ongoing = sempre implantado (regra do backend, ver
// _garantir_implantado_por_fase em app.py) — o switch fica travado em "Sim".
// Só Ongoing trava o switch: em Onboarding a implantação corre em paralelo
// (trilha própria desde 2026-12-01).
const FASES_SEMPRE_IMPLANTADO = ["ongoing"];

// "Cliente implantado?" — salva na hora (endpoint próprio, com data/quem e
// histórico), sem depender do "Salvar edição" do formulário. Atualiza o
// objeto `cliente` com o que foi gravado e o devolve (o modal React lê).
async function salvarImplantadoCliente(cliente, implantado, recarregar = true) {
  try {
    const r = await fetch(`/api/clientes/${cliente.id}/implantado`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ implantado }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);
    } else {
      Object.assign(cliente, {
        implantado: data.implantado, implantado_em: data.implantado_em, implantado_por: data.implantado_por,
      });
      // Atualiza o que está por trás do modal (tag "Implantado" da Ficha).
      if (!recarregar) {
        // quem chamou recarrega depois
      } else if (fichaClienteAtual && fichaClienteAtual.implantacao && fichaClienteAtual.implantacao.id === cliente.id) {
        await carregarFichaCliente(fichaClienteAtual.implantacao.idcentral, fichaAbaAtual);
      } else {
        await carregarImplantacaoClientes();
      }
    }
  } catch (err) {
    alert(`Erro ao salvar: ${String(err)}`);
  }
  return cliente;
}

// Estado/Cidade do CLIENTE (não do decisor — corrigido em 2026-11-25, ver
// docs/HISTORICO_DECISOES.md): estados de uma lista fixa (carregada 1x);
// cidades por UF (API do IBGE pelo backend, com cache). Usados pelo modal
// de cadastro e pela ficha cadastral, ambos em React.
let estadosBrasilCache = null;
async function carregarEstadosBrasil() {
  if (estadosBrasilCache) return estadosBrasilCache;
  try {
    const r = await fetch("/api/localidades/estados");
    const data = await parseJsonResponse(r);
    estadosBrasilCache = data.ok ? data.estados.map((e) => ({ value: e.sigla, label: e.nome })) : [];
  } catch (err) {
    estadosBrasilCache = [];
  }
  return estadosBrasilCache;
}

const cacheMunicipiosPorUf = {};
// Lista de cidades da UF ([{value, label}], com cache). Falha = erro (quem
// chama decide o texto livre). Usada aqui e pela ficha cadastral em React.
async function municipiosDoEstado(uf) {
  if (!cacheMunicipiosPorUf[uf]) {
    const r = await fetch(`/api/localidades/municipios/${uf}`);
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "Falha ao carregar cidades.");
    cacheMunicipiosPorUf[uf] = data.municipios.map((nome) => ({ value: nome, label: nome }));
  }
  return cacheMunicipiosPorUf[uf];
}

let implantacaoClientesCache = [];
// Precisa bater com
// IMPLANTACAO_ETAPAS no app.py — são as colunas oficiais do Kanban de Implantação.
const IMPLANTACAO_ETAPA_LABELS = {
  "marco-1": "Marco 1 (7 dias)",
  "marco-2": "Marco 2 (21 dias)",
  "marco-3": "Marco 3 (60 dias)",
  "marco-4": "Marco 4 (120 dias)",
  "marco-5": "Marco 5 (180 dias)",
  // Fim dos marcos = fim do onboarding, NÃO da implantação (essa é só o
  // switch "Implantado"). Próximo passo é Ongoing, por enquanto manual.
  "concluido": "Marcos concluídos",
};
const IMPLANTACAO_ETAPAS_ORDEM = ["marco-1", "marco-2", "marco-3", "marco-4", "marco-5", "concluido"];

function clienteAtrasadoNoMarco(c) {
  return !clienteCancelado(c) && c.etapa !== "concluido" && marcoAtrasado(c.data_entrada, c.etapa, c.marcos_concluidos);
}

// Motivo do atraso — árvore de decisão do Playbook SSX (seção 17). As chaves
// batem com MOTIVOS_ATRASO do app.py.
const MOTIVOS_ATRASO = {
  nao_executa: { rotulo: "Não consegue executar", acao: "Reforçar orientação, prática e validação." },
  nao_entende: { rotulo: "Não entende o objetivo", acao: "Retomar contexto, dor e expectativa." },
  sem_estrutura: { rotulo: "Não possui estrutura", acao: "Registrar impedimento e acionar responsável." },
  nao_responde: { rotulo: "Não responde", acao: "Reengajar e avaliar risco de relacionamento." },
  problema_tecnico: { rotulo: "Problema técnico", acao: "Acionar área técnica com contexto e evidência." },
  expectativa: { rotulo: "Expectativa desalinhada", acao: "Revalidar o que foi prometido, possível e próximo passo." },
};

// Motivo só vale pro marco em que foi registrado — cliente que avançou (e
// atrasou de novo em outro marco) precisa de um motivo novo.
function motivoAtrasoAtual(c) {
  const m = c && c.motivo_atraso;
  return m && m.marco === c.etapa && MOTIVOS_ATRASO[m.motivo] ? m : null;
}

// "Implantação parada": nenhuma atividade (acontecimento na linha do tempo ou
// salvamento do checklist de marcos) há mais de N dias. Cliente novo sem
// nenhum registro conta a partir da data de entrada.
const DIAS_IMPLANTACAO_PARADA = 15;

function clienteParado(c) {
  if (!c || c.etapa === "concluido") return false;
  const dias = diasSemAtividade(c);
  return dias !== null && dias > DIAS_IMPLANTACAO_PARADA;
}

// Controle de Marcos (Kanban/Lista) é React desde 2026-12-21
// (frontend/src/telas/implantacao/). Daqui saíram o Kanban, a barra de
// números, a Lista e o modal "Implantados" (sem botão desde 2026-12-01). As
// regras de marco acima (atraso, parado, motivo) continuam aqui porque a Ficha
// usa; o React tem um espelho delas em telas/implantacao/marcos.ts.
//
// Recarregar o Controle (depois de salvar o modal de cliente, importar
// planilha, mexer na linha do tempo): pede à tela React, se estiver montada.
function carregarImplantacaoClientes() {
  if (typeof window.recarregarControleMarcos === "function") window.recarregarControleMarcos();
}

// A tela React (Controle de Marcos e Dashboard de Implantação) devolve a lista
// de /api/clientes: a Ficha e a busca global da topbar leem daqui.
function guardarImplantacaoClientesCache(lista) {
  implantacaoClientesCache = lista || [];
  buscaGlobalClientes = implantacaoClientesCache;
}

// Busca a lista enxuta de usuários ativos — filtrada pela carteira
// ("carteira=CS&fase=..." / "carteira=Comercial"), ou sem filtro (todos,
// ex.: responsável de tarefa). A Migração usa a área CS inteira ("area=CS").
// Listas de responsável pela carteira (2026-12-05): CS com carteira na fase
// (CSM = estagio do cliente; Implantador = implantacao); Comercial com
// carteira, sem fase. Ver usuarios_sql.listar_usuarios_opcoes.
function queryCsDaFase(fase) {
  return `carteira=CS&fase=${normalizarFase(fase)}`;
}
const QUERY_IMPLANTADOR = "carteira=CS&fase=implantacao";
const QUERY_CONSULTOR_COMERCIAL = "carteira=Comercial";

async function buscarUsuariosOpcoes(queryString) {
  try {
    const r = await fetch(`/api/app-usuarios/opcoes?${queryString}`);
    const data = await parseJsonResponse(r);
    return data.ok ? (data.usuarios || []) : [];
  } catch (err) {
    return [];
  }
}

// Modal "Adicionar/Editar cliente" em React desde 2026-12-22
// (frontend/src/telas/cadastro-cliente/). Mesmo nome e assinatura de antes:
// `opcoes.estagio` é a fase de vida já marcada ao CRIAR cliente, conforme a
// lista de onde veio o "+ Adicionar cliente" (ver abrirModalNovoCliente).
// A barra lateral (Implantação/Migração/Credenciais SSX) só aparece quando
// o contexto da engrenagem da Ficha é deste mesmo cliente.
function abrirModalImplantacaoCliente(cliente, opcoes = {}) {
  const contextoFichaValido = !!(fichaConfigContexto && cliente
    && fichaConfigContexto.implantacao.id === cliente.id);
  const props = {
    cliente: cliente || null,
    estagio: normalizarFase(cliente ? cliente.estagio : opcoes.estagio),
    perfilAdm: USUARIO_PERFIL_ATUAL === "adm",
    implantadoTravado: !!cliente && FASES_SEMPRE_IMPLANTADO.includes(cliente.estagio),
    lateral: contextoFichaValido ? lateralConfigFicha() : null,
    queries: { implantador: QUERY_IMPLANTADOR, comercial: QUERY_CONSULTOR_COMERCIAL, csDaFase: queryCsDaFase },
    acoes: {
      buscarUsuarios: buscarUsuariosOpcoes,
      carregarEstados: carregarEstadosBrasil,
      carregarMunicipios: municipiosDoEstado,
      salvarImplantado: async (implantado) => {
        const atual = { ...cliente };
        await salvarImplantadoCliente(atual, implantado);
        return { implantado: atual.implantado, implantado_em: atual.implantado_em, implantado_por: atual.implantado_por };
      },
      salvo: async (salvo, editandoId) => {
        // Cadastro salvo pelo modal vence um rascunho aberto na Ficha cadastral.
        window.cadastroFicha?.descartar(salvo.id);
        // Editando o cliente que a Ficha está mostrando: volta pra Ficha
        // atualizada (com o idcentral recém-salvo — um admin pode ter trocado).
        const clienteFichaAberta = fichaClienteAtual && fichaClienteAtual.implantacao
          && fichaClienteAtual.implantacao.id === editandoId;
        if (clienteFichaAberta) await carregarFichaCliente(salvo.idcentral);
        else await recarregarListaClientesTelaAtual();
      },
      trocarAba: (aba) => mostrarConfigFichaAba(aba),
      fechado: () => { fichaConfigContexto = null; },
    },
  };
  quandoIlhasReactProntas(() => window.abrirModalCadastroCliente(props));
}

// Criar cliente a partir de qualquer lista — a fase de vida já vem marcada
// de acordo com a lista (Implantação/Onboarding/Ongoing). Cliente criado em
// Onboarding/Ongoing nasce sem Implantação (tem_implantacao=false, decidido
// no backend) e fica fora dos KPIs de Implantação.
function abrirModalNovoCliente(estagio) {
  abrirModalImplantacaoCliente(null, { estagio });
}

// Depois de criar/editar pelo modal fora da Ficha: recarrega a lista da tela
// em que a pessoa está (antes era sempre a da Implantação).
async function recarregarListaClientesTelaAtual() {
  if (telaNavAtual === "clientes-crm") return carregarClientesCrm();
  if (telaNavAtual === "clientes-ongoing") return window.recarregarClientesFase?.();
  return carregarImplantacaoClientes();
}

// --- MARCOS DA IMPLANTAÇÃO (checklist, com prazo/atrasado) ---
// "concluido" fica de fora — é o estado derivado quando os 5 abaixo estão
// marcados, calculado no backend (PUT /api/clientes/<id>/marcos).
// Ids, prazos (dias desde a entrada) e nome/dono/janela de cada marco vêm do
// backend — fonte única em marcos_implantacao.py (injetado no index.html).
// O nome/dono só é usado na tela do cliente (modal de Marcos e Ficha) — o
// Kanban/dashboard continuam com IMPLANTACAO_ETAPA_LABELS ("Marco 1 (7 dias)").
const IMPLANTACAO_MARCOS = window.IMPLANTACAO_MARCOS_REGRAS.marcos;
const IMPLANTACAO_MARCO_PRAZOS = window.IMPLANTACAO_MARCOS_REGRAS.prazos;
const IMPLANTACAO_MARCOS_INFO = window.IMPLANTACAO_MARCOS_REGRAS.info;

function nomeCompletoMarco(marco) {
  const info = IMPLANTACAO_MARCOS_INFO[marco];
  if (!info) return IMPLANTACAO_ETAPA_LABELS[marco] || marco;
  return `${marco.replace("marco-", "Marco ")} · ${info.nome}`;
}

function marcoAtrasado(dataEntrada, marco, marcosConcluidos) {
  if ((marcosConcluidos || []).includes(marco)) return false;
  const dias = diasDesdeEntrada(dataEntrada);
  return dias !== null && dias > IMPLANTACAO_MARCO_PRAZOS[marco];
}

// Aba Onboarding da Ficha (checklist dos marcos): React desde 2026-12-21
// (frontend/src/telas/ficha/onboarding/).

// Importação de clientes por planilha: React desde 2026-12-22
// (frontend/src/telas/implantacao/ModalImportarClientes.tsx).

// A antiga "Linha do tempo" do cliente sem IdCentral saiu em 2026-12-22: o
// IdCentral é obrigatório, então todo cliente tem Ficha (docs/HISTORICO_DECISOES.md).

// Erro dentro de um nó (usado pela Ficha).
function mostrarErroEmNode(node, msg) {
  node.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  node.appendChild(p);
}

// --- ONBOARDING / ONGOING: lista de clientes por fase de vida ---
// A tela (Ongoing → Clientes em Ongoing) é React desde 2026-12-21
// (frontend/src/telas/clientes-fase/). Fica aqui só o cache da lista, que a
// Ficha usa para conhecer as abas antes da API (abasFichaConhecidas); a tela
// React preenche pela ponte window.guardarClientesFaseCache.
let clientesFaseCache = [];
function guardarClientesFaseCache(lista) {
  clientesFaseCache = lista || [];
}
