# Mapa da divisão do script.js

> Plano de quais seções do `static/script.js` vão para quais arquivos em
> `static/js/`, em que ordem e o que cuidar em cada passo. Decisões e
> motivos: `docs/HISTORICO_DECISOES.md` ("Divisão do script.js por
> assunto" e entradas seguintes). Estrutura atual:
> `docs/DOCUMENTACAO_TECNICA.md` → "Organização de pastas e scripts".

**Base deste mapa:** commit `b7aeb93` (05/12/2026). Os números de linha são
desse commit e mudam a cada movimentação; ao executar um passo, ache as
faixas pelos títulos `// ---` e pela coluna "Começa em" (primeira
declaração da faixa), não pelo número.

## Onde estamos

| Arquivo | Situação |
|---|---|
| `js/nucleo.js` | feito (helpers, painel de Saída, combobox, filtros, fase/responsável exibidos, `estado` e os helpers das pendências) |
| `js/navegacao.js` | feito (tema, sidebar, navegação principal, Voltar/breadcrumb, `irParaFicha`, busca global) |
| `js/crm.js` | feito (Dashboard CRM, Clientes, NPS, Flags, Churn, Projetos) |
| `js/dashboard.js` | feito (Dashboard inicial, Dashboard de Implantação e modais, dashboards de Implantação/Onboarding) |
| `js/implantacao.js` | feito (Clientes em Implantação, Kanban, Marcos, importação por planilha, linha do tempo, lista por fase) |
| `js/migracao.js` | feito (Clientes em Migração, modelos de rastreador, veículos, sincronização SSX, "+ Adicionar migração") |
| `js/equipe.js` | feito (menção, Feed, Equipe, Tarefas, Presença) |
| `js/usuarios.js` | feito (usuários, notificações, Configurações, Minha Conta) |
| `js/quebra-string.js`, `js/quebra-string-suntech.js` | feito (Quebra-String e protocolos) |
| `js/conversores/*.js` | feito (KML, clientes, veículos, rastreadores, SIM cards, colaboradores, UO, áreas) |
| `js/ferramentas.js` | feito (login SSX, importação, comandos, operações em massa, validador, sincronizar planilha) |
| `js/ficha.js`, `js/ficha-historico.js`, `js/ficha-abas.js` | feito (estrutura da Ficha, Histórico/Notas/Flag, abas Projetos/objetivos/Migração) |
| `js/inicio.js` | feito: o `script.js` virou `js/inicio.js` (partida do app); o toggle `.menu-cabecalho` foi para o `navegacao.js` (removido em 06/12/2026, era código morto) |

## Regra de carregamento

Ordem no `index.html`: `nucleo.js` → `navegacao.js` → arquivos de tela →
`script.js`.

- Código que roda ao carregar um arquivo (listener registrado no topo,
  `const x = el(...)`, objeto que referencia função, IIFE, chamada solta) só
  pode usar nomes de arquivos carregados **antes** dele. Dentro de função
  chamada depois (clique, `fetch`), pode usar qualquer arquivo.
- A partida do app (`rotaInicial` + `irParaTela` + `history.replaceState` +
  `atualizarSidebarVoltar()` + `atualizarStatus()`) fica **sempre no fim do
  `script.js`**. Hoje ela está dentro da seção "CREDENCIAL SSX DA FICHA"
  (31124–31146): quando a Ficha for movida, essas linhas ficam.
- Cada PR acrescenta a tag do arquivo novo logo antes do `script.js`. Por
  isso a ordem dos PRs abaixo é também a ordem final das tags.
- Nome no topo é único entre todos os arquivos (`let`/`const` repetido
  derruba o arquivo; `function` repetida vale a do arquivo carregado depois).

## Ordem dos PRs

Cada passo é só movimento, conferido com `git diff --color-moved`, parser
(nenhum código de carregamento usando arquivo posterior), testes e as telas
no servidor local.

| # | Arquivo(s) | Por que nesta posição |
|---|---|---|
| ✓ | `crm.js` | feito |
| ✓ | **Pendências** (seção abaixo; feito) | sem elas, `conversores/kml.js` quebraria (usa `estado` no carregamento) e os conversores dependeriam uns dos outros |
| ✓ | `dashboard.js` | feito |
| ✓ | `implantacao.js` | feito; precisa vir antes da Ficha (`ficha-historico` e `ficha-abas` usam constantes e elementos dele no carregamento) |
| ✓ | `migracao.js` | feito |
| ✓ | `equipe.js` | feito |
| ✓ | `usuarios.js` | feito |
| ✓ | `quebra-string.js` e `quebra-string-suntech.js` (feito) | o Suntech usa elementos e constantes do Quebra-String no carregamento, então vem depois |
| ✓ | `conversores/*.js` (8 arquivos; feito) | independentes entre si depois das pendências |
| ✓ | `ferramentas.js` | feito; depende dos 8 conversores no carregamento (`PREPARAR_FERRAMENTA_PARA_ABRIR`) |
| ✓ | `ficha.js`, `ficha-historico.js`, `ficha-abas.js` (feito) | por último: é o que mais depende dos outros e onde a Ficha concentra as seções mistas |

Ordem final das tags: `nucleo` → `navegacao` → `crm` → `dashboard` →
`implantacao` → `migracao` → `equipe` → `usuarios` → `quebra-string` →
`quebra-string-suntech` → `conversores/kml` → `clientes` → `veiculos` →
`rastreadores` → `simcards` → `colaboradores` → `uo` → `areas` →
`ferramentas` → `ficha` → `ficha-historico` → `ficha-abas` → `script.js`.

## Pontos que hoje violariam a regra

Nenhum: com as pendências feitas (`estado` no `nucleo.js`), a única
violação prevista deixou de existir. Era esta:

- `conversores/kml.js`, linha 6117: `limparConversor();` roda no
  carregamento e usa `estado`, que ficaria no `ferramentas.js` (carregado
  depois). Resolve com `estado` no `nucleo.js` (pendência 1).

Com as pendências feitas, nenhum arquivo usa no carregamento algo de
arquivo posterior. As dependências de ordem que sobram (todas respeitadas
pela ordem acima):

- `ferramentas.js` → os 8 conversores (`PREPARAR_FERRAMENTA_PARA_ABRIR`
  referencia `limparConversor`, `limparConvcli`, …).
- `ficha-historico.js` → `implantacao.js` (`IMPLANTACAO_SETOR_COR`,
  `EVENTO_TAG_COR`, `EVENTO_TAG_COR_PADRAO`).
- `ficha-abas.js` → `implantacao.js` (`overlayAdicionarObjetivo`,
  `formularioObjetivoPersonalizado` e outros elementos do modal "Adicionar
  objetivo").
- `quebra-string-suntech.js` → `quebra-string.js`.
- Partida do app no `script.js` → `ferramentas.js` (`atualizarStatus`) e
  `usuarios.js` (`configPainelAtual`, via `destinoVoltar`); ok porque o
  `script.js` é o último.

## Pendências de movimentação (feito)

Helpers genéricos que estavam dentro de seções de tela. Movidos só com
movimento (as faixas abaixo são do `b7aeb93`); o único acréscimo foi o
comentário acima do `estado`, em commit separado.

| Nome | Faixa (b7aeb93) | Está em | Usado por | Vai para |
|---|---|---|---|---|
| `estado` | 22–42 | início do arquivo | 11 arquivos (núcleo, conversor KML no carregamento, Ficha, CRM…) | `nucleo.js` |
| `clienteUsaMarcos` | 773–780 | KANBAN DE IMPLANTAÇÃO | dashboard, Ficha, Migração | `nucleo.js` |
| `clienteCancelado` | 782–787 | KANBAN DE IMPLANTAÇÃO | dashboard e `clienteAtrasadoNoMarco` | `nucleo.js` |
| `diasSemAtividade` | 816–823 | KANBAN DE IMPLANTAÇÃO | dashboard, Ficha | `nucleo.js` |
| `diasEntre` | 825–830 | KANBAN DE IMPLANTAÇÃO | dashboard, Migração, abas da Ficha | `nucleo.js` |
| `diasDesdeEntrada` | 24242–24254 | FICHA DO CLIENTE | 6 arquivos | `nucleo.js` |
| `CORES_SSX` | 5620–5635 | CONVERSOR KML | conversores de veículos e áreas, no carregamento | `nucleo.js` |
| `elConteudoPrincipal` | 6646–6653 | CONVERSOR DE CLIENTES | os 7 outros conversores, no carregamento | `nucleo.js` |
| `formatarDataBR`, `formatarHoraBR` | 13935–13946 | QUEBRA STRING | Quebra-String e Ficha | `nucleo.js` |
| `dataLocalIsoDe`, `horaLocalDe` | 27042–27056 | Notas (Histórico → Detalhado) | Ficha e `crm.js` | `nucleo.js` |
| `sidebarVoltar`, `destinoVoltar`, `atualizarSidebarVoltar` e os listeners do Voltar e do breadcrumb | 21829–21885 | "Flag na Ficha" | navegação de todas as telas | `navegacao.js` |
| `irParaFicha` | `crm.js` (seção NPS) | CRM → NPS | listas de Implantação, Migração, Ficha e CRM (11 linhas no `script.js`, 5 no `crm.js`) | `navegacao.js` |
| `NAV_BOTOES["projetos-crm"]…` | 21743 | "Flag na Ficha" | botão de Projetos na sidebar | `crm.js` |

Ficam onde estão, por não serem genéricos na prática:

- `formatarNumeroBR`, `formatarCoordenada`: só o Quebra-String usa.
- `clienteAtrasadoNoMarco`: usa `marcoAtrasado` (Marcos de Implantação);
  no `nucleo.js` ele dependeria de uma tela. Fica no `implantacao.js`, que
  carrega antes de quem o usa.
- `IMPLANTACAO_SETORES`, `EVENTO_TAG_*`, `IMPLANTACAO_MARCOS`,
  `nomeCompletoMarco`: regra de Implantação usada pela Ficha e pelo
  dashboard; ficam no `implantacao.js` (ordem já garante).

## Seções com título enganoso

Cortar pelo conteúdo, não pelo título:

| Seção | O que tem além do título | Para onde vai cada parte |
|---|---|---|
| "CRM: Churn" | depois de `carregarChurn`, os dashboards de Implantação/Onboarding (`carregarDashboardImplantacao`, `renderDashboardParados`, funil, flags, veículos) | Churn: `crm.js` (feito). Dashboards: hoje no fim de "ONBOARDING / ONGOING" (22705–23096) → `dashboard.js` |
| "CRM → Projetos" | depois do botão "Novo", ~1.590 linhas de objetivos de implantação, diagnóstico de prontidão, impedimentos, e-mail de boas-vindas e acessos da Ficha | Projetos: `crm.js` (feito). O resto: hoje dentro de "Painel lateral Notas" (28713–30299) → `ficha-abas.js` |
| "Painel lateral Notas da Ficha" (2.797 linhas) | painel de notas; composer/chat do Detalhado; slots e Visão geral da Ficha; aba Projetos da Ficha; objetivos/diagnóstico/impedimentos; e-mail e acessos | notas/Detalhado (27503–27940) → `ficha-historico.js`; slots/Visão geral/aba Implantação (27941–28115) → `ficha.js`; aba Projetos + objetivos + e-mail/acessos (28116–30299) → `ficha-abas.js` |
| "Flag na Ficha" | depois de 21741: botão de Projetos da sidebar, botões e cards de Ferramentas (`PREPARAR_FERRAMENTA_PARA_ABRIR`), Voltar e breadcrumb | flag: `ficha-historico.js`; Ferramentas (21745–21828): `ferramentas.js`; Voltar/breadcrumb e botão de Projetos: pendências |
| "SINCRONIZAR PLANILHA" | `popstate` (Voltar/Avançar do navegador), `podeSairDaAbaFicha` (Ficha) e `carregarDashboardNovo` (Dashboard inicial) | sincronização → `ferramentas.js` (feito); `popstate` → `navegacao.js` (feito); `podeSairDaAbaFicha` → `ficha.js`; `carregarDashboardNovo` → `dashboard.js` (feito) |
| "ONBOARDING / ONGOING" | os dashboards de Implantação/Onboarding (vieram da seção de Churn) | lista por fase → `implantacao.js`; dashboards → `dashboard.js` |
| "EQUIPE" | no fim (21447–21468), os cliques de Central CRC, logo e botões gerais da sidebar | Equipe: `equipe.js` (feito); cliques gerais: `navegacao.js` (feito) |
| "+ Adicionar migração" | depois do modal (`adicionar-migracao-fechar`): `marcarFichaAbaAtiva`, `atualizarUrlAbaFicha`, `mostrarFichaAba`, `abasFichaDoCliente`, `FICHA_ABAS_OPCIONAIS`, `rotuloAbaFicha`, `aplicarAbasFicha` | modal: `migracao.js` (feito); abas da Ficha (30782–30892): `ficha.js` |
| "Busca + filtro por status" (veículos) | a partir de `abrirModalImport`: modal de importação SSX, "usar como upload" de cada conversor, mapeamento automático e polling | filtros/comando por linha → `migracao.js`; importação → `ferramentas.js` |
| "CREDENCIAL SSX DA FICHA" | a partida do app (31124–31146) | credencial → `ficha.js`; partida fica no `script.js` |
| início do arquivo (sem título) | refs de DOM do modal de importação, toggle `.menu-cabecalho`, `estado`, login SSX | `estado` → `nucleo.js` (pendência); refs de importação e login SSX → `ferramentas.js`; toggle `.menu-cabecalho` (16–21) fica no `script.js` |

## O que sobra no `script.js` no fim (feito)

O toggle foi para o `navegacao.js` e a partida do app virou
`static/js/inicio.js`, carregado por último. O `static/script.js` não existe
mais.

~30 linhas: o toggle `.menu-cabecalho` (16–21) e a partida do app
(31124–31146).

## Arquivos

Nomes ajustados ao código em relação à proposta inicial: `equipe.js`
passaria de 3 mil linhas e foi dividido em `equipe.js` (Equipe, Feed,
menções, Tarefas, presença) e `usuarios.js` (administração de usuários,
carteira, notificações, configurações, Minha Conta); a Ficha (~7.500 linhas)
em `ficha.js`, `ficha-historico.js` e `ficha-abas.js`; o Quebra-String em
dois; os conversores, um arquivo por tipo em `static/js/conversores/`, como
os `conversor_<tipo>.py` do backend; todos os dashboards em `dashboard.js`.

### `dashboard.js` (~1120 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 390–545 | DASHBOARD | `STATUS_COR` | 156 |
| 22056–22629 | SINCRONIZAR PLANILHA (planilha de CS -> cadastro de cliente do app); Dashboard de Implantação (sub-tela do grupo Implantação) --- KPIs só d; MODAL "CLIENTES POR OBJETIVO" (drill-down do ranking do Dashboard de I; MODAL "IMPEDIMENTOS FILTRADOS" (drill-down de responsabilidade/categor | `carregarDashboardNovo` | 574 |
| 22705–23096 | ONBOARDING / ONGOING: lista de clientes por fase de vida | `carregarDashboardImplantacao` | 392 |

Pontos de carregamento: **1**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 22348: `[`

</details>

### `implantacao.js` (~2060 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 546–772 | CLIENTES EM IMPLANTAÇÃO; KANBAN DE IMPLANTAÇÃO (visual da tela de Marcos do painel de CS) | `overlayImplantacaoCliente` | 227 |
| 788–815 | KANBAN DE IMPLANTAÇÃO (visual da tela de Marcos do painel de CS) | `clienteAtrasadoNoMarco` | 28 |
| 831–2555 | KANBAN DE IMPLANTAÇÃO (visual da tela de Marcos do painel de CS); MODAL "IMPLANTADOS" (concluíram os 5 marcos); MARCOS DA IMPLANTAÇÃO (checklist, com prazo/atrasado); IMPORTAÇÃO DE CLIENTES POR PLANILHA (Implantação); LINHA DO TEMPO DO CLIENTE EM IMPLANTAÇÃO | `clienteParado` | 1725 |
| 22630–22704 | ONBOARDING / ONGOING: lista de clientes por fase de vida | `clientesFaseFiltrosPreparados` | 75 |

Pontos de carregamento: **19**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 620: `inputImplantacaoClienteImplantado.addEventListener("change", async () `
- 633: `el("implantacao-cliente-estado-wrap").appendChild(comboClienteEstado.w`
- 635: `comboClienteCidade.input.disabled = true;`
- 636: `el("implantacao-cliente-cidade-wrap").appendChild(comboClienteCidade.w`
- 688: `comboClienteEstado.aoSelecionar = (uf) => carregarMunicipiosDoEstado(u`
- 1103: `implantadosBusca.addEventListener("input", renderizarListaImplantados)`
- 1395: `inputImplantacaoClienteEstagio.addEventListener("change", () => {`
- 1532: `el("implantacao-cliente-modal-fechar").addEventListener("click", fecha`
- 1533: `el("btn-cancelar-implantacao-cliente").addEventListener("click", fecha`
- 1534: `implantacaoClienteSidebarConfig.querySelectorAll(".modal-sidebar-confi`
- 1563: `formImplantacaoCliente.addEventListener("submit", async (e) => {`
- 2138: `inputImplantacaoMarcoManual.addEventListener("change", () => {`
- 2146: `inputImplantacaoMarcoDataConclusao.addEventListener("change", () => {`
- 2154: `btnSalvarImplantacaoMarcos.addEventListener("click", async () => {`
- 2253: `inputImportarClientesArquivo.addEventListener("change", async () => {`
- 2277: `btnImportarClientesConfirmar.addEventListener("click", async () => {`
- 2339: `const EVENTO_TAG_COR = Object.fromEntries(EVENTO_TAGS);`
- 2349: `const EVENTO_TAGS_FILTRAVEIS = EVENTO_TAGS.filter(([nome]) => !EVENTO_`
- 2357: `const IMPLANTACAO_SETOR_COR = {`

</details>

### `migracao.js` (~1930 linhas) — feito

A faixa "+ Adicionar migração" do mapa original (30703–30892) ia até
`aplicarAbasFicha`; o modal termina em 30781 e o resto (abas da Ficha) foi
para a faixa do `ficha.js` (ver "Seções com título enganoso").

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 2556–4404 | CLIENTES EM MIGRAÇÃO; MODELOS DE RASTREADOR POR CLIENTE (padroniza o Comando pelo Equipament; VEÍCULOS DO CLIENTE EM MIGRAÇÃO; Contagem "Migrado/Total" por cliente, excluindo cancelados e veículos; SINCRONIZAÇÃO COM SSX + VERIFICAÇÃO DE COMUNICAÇÃO; Busca + filtro por status (ver STATUS_VEICULO_OPCOES) — filtra os dado | `overlayMigracao` | 1849 |
| 30703–30781 | "+ Adicionar migração" (Controle de Migração) | `overlayAdicionarMigracao` | 79 |

Pontos de carregamento: **13**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 3054: `migracaoSidebarConfig.querySelectorAll(".modal-sidebar-config-item").f`
- 3061: `btnCriarPlanilhaMigracao.addEventListener("click", async () => {`
- 3106: `btnLiberarLinkPlanilha.addEventListener("click", () => overlayLiberarP`
- 3107: `el("liberar-planilha-fechar").addEventListener("click", fecharLiberarP`
- 3108: `el("btn-liberar-planilha-nao").addEventListener("click", fecharLiberar`
- 3119: `formMigracao.addEventListener("submit", async (e) => {`
- 3268: `btnCancelarEdicaoMigracaoModelo.addEventListener("click", resetFormMig`
- 3270: `formMigracaoModelo.addEventListener("submit", async (e) => {`
- 4240: `btnVerificarComunicacaoSsx.addEventListener("click", async () => {`
- 4311: `inputVeiculosMigracaoBusca.addEventListener("input", () => {`
- 4324: `btnSelecionarTodosVeiculos.addEventListener("click", () => {`
- 4372: `btnEnviarSelecionados.addEventListener("click", async () => {`
- 30779: `inputAdicionarMigracaoBusca.addEventListener("input", renderListaAdici`

</details>

### `equipe.js` (~1690 linhas) — feito

Os listeners gerais da sidebar que fechavam a seção EQUIPE (21447–21468:
Central CRC, logo, Dashboard, Implantação, Migração, CRM, Ongoing, Churn,
NPS, Flags) foram para o `navegacao.js`.

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 20406–21446 | AUTOCOMPLETE DE @MENÇÃO (Feed: composer e comentário); FEED (publicações da equipe, estilo comunidade); EQUIPE (lista de funcionários + página de cada um) | `mentionUsuariosCache` | 1063 |
| 23097–23706 | TAREFAS (vinculadas a cliente, atribuídas a um app_usuario); Modal "Finalizar tarefa": Concluída ou Cancelada (+ descrição, obrigat; Modal de detalhes da tarefa (aberto ao clicar na linha, no hub de; Modal Nova/Editar Tarefa; QUADRO DE TAREFAS (Equipe) | `resultadoTarefa` | 610 |
| 31147–31188 | Presença (quem está online agora) — 2026-12-02 | `presencaPintar` | 42 |

Pontos de carregamento: **15**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 20568: `attachMentionAutocomplete(feedTexto);`
- 21088: `feedImagemInput.addEventListener("change", async () => {`
- 21093: `feedTexto.addEventListener("paste", (ev) => {`
- 21151: `feedComposer.addEventListener("submit", async (ev) => {`
- 21178: `feedTexto.addEventListener("keydown", (ev) => {`
- 21184: `feedMais.addEventListener("click", () => feedCarregar());`
- 21441: `el("equipe-busca").addEventListener("input", renderizarGradeEquipe);`
- 23247: `formTarefaFinalizar.querySelectorAll('input[name="tarefa-resultado"]')`
- 23251: `formTarefaFinalizar.addEventListener("submit", (e) => {`
- 23528: `el("quadro-tarefas-filtro-responsavel").appendChild(comboQuadroRespons`
- 23529: `el("quadro-tarefas-filtro-criador").appendChild(comboQuadroCriador.wra`
- 23530: `[comboQuadroResponsavel, comboQuadroCriador].forEach((combo) => {`
- 23703: `el("quadro-tarefas-filtro-area").addEventListener("change", renderizar`
- 23704: `el("quadro-tarefas-atualizar").addEventListener("click", carregarQuadr`
- 31187: `presencaIniciar();`

</details>

### `usuarios.js` (~1970 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 18434–20405 | USUÁRIOS DA FERRAMENTA (login próprio do app, não confundir com "Login; Carteira e supervisão (2026-12-05); Transferir carteira (2026-12-05, só admin); Adicionar usuários em massa (ex.: colar a lista inteira do Comercial); MENU DA ENGRENAGEM (perfil / usuários); NOTIFICAÇÕES (sininho); PÁGINA NOTIFICAÇÕES (/notificacoes); CONFIGURAÇÕES (admin) — sub-navegação local: Administração de Usuários; MINHA SENHA (troca a própria senha de acesso à ferramenta); MODAL DE EDIÇÃO DE "MINHA CONTA" (aberto pela engrenagem da tela); MINHA CONTA (dados pessoais + foto de perfil); CENTRAL DE TAREFAS (Minha Conta); AJUSTE DA FOTO DE PERFIL (arrastar + zoom, prévia em círculo) | `listaUsuarios` | 1972 |

Pontos de carregamento: **47**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 18504: `const ROTULO_FASE_EQUIPE = Object.fromEntries(EQUIPE_FASES.map((f) => `
- 18754: `el("transferir-tipo").addEventListener("change", transferirCarregarDes`
- 18755: `el("transferir-destino").addEventListener("change", transferirSimular)`
- 18872: `const usuarioSupervisao = criarGrupoFases(el("usuario-supervisiona"));`
- 18873: `const usuarioCarteiraFases = criarGrupoFases(el("usuario-carteira-fase`
- 18874: `const usuarioCarteira = ligarCarteiraUsuario({`
- 19127: `inputUsuarioSenha.addEventListener("input", () => { inputUsuarioSenha.`
- 19134: `el("usuario-modal-fechar").addEventListener("click", resetFormUsuario)`
- 19135: `overlayUsuario.addEventListener("keydown", (e) => { if (e.key === "Esc`
- 19168: `btnCancelarEdicaoUsuario.addEventListener("click", resetFormUsuario);`
- 19169: `montarSelectsAreaUsuario(inputUsuarioArea, inputUsuarioCargo);`
- 19170: `usuarioCarteira.atualizar();`
- 19179: `formNovoUsuario.addEventListener("submit", async (e) => {`
- 19240: `montarSelectsAreaUsuario(usuariosLoteArea, usuariosLoteCargo, { area: `
- 19241: `const usuariosLoteCarteira = ligarCarteiraUsuario({`
- 19248: `el("usuarios-lote-tem-carteira").checked = areaTemCarteira(usuariosLot`
- 19249: `usuariosLoteCarteira.atualizar();`
- 19262: `btnUsuariosLoteToggle.addEventListener("click", () => {`
- 19268: `overlayUsuariosLote.addEventListener("keydown", (e) => { if (e.key ===`
- 19270: `btnUsuariosLoteCriar.addEventListener("click", async () => {`
- 19318: `btnAppMenu.addEventListener("click", (e) => {`
- 19425: `btnNotificacoes.addEventListener("click", (e) => {`
- 19436: `btnNotifLerTodas.addEventListener("click", async (e) => {`
- 19444: `notifPolling();`
- 19445: `setInterval(notifPolling, NOTIF_POLL_INTERVALO_MS);`
- 19447: `btnNotifVerTodas.addEventListener("click", (e) => {`
- 19572: `btnNotifPaginaMais.addEventListener("click", () => carregarPaginaNotif`
- 19586: `if (btnConfiguracoes) {`
- 19622: `if (configNavAdmin) {`
- 19862: `botaoCriarObjetivoTemplate.addEventListener("click", () => {`
- 19867: `el("btn-fechar-objetivo-template").addEventListener("click", limparFor`
- 19868: `el("btn-cancelar-objetivo-template").addEventListener("click", limparF`
- 19876: `formObjetivoTemplate.addEventListener("submit", async (event) => {`
- 19933: `el("btn-minha-conta-senha").addEventListener("click", abrirMinhaSenha)`
- 19949: `formMinhaSenha.addEventListener("submit", async (e) => {`
- 20018: `el("minha-conta-cargo").textContent = CARGO_POR_PERFIL[USUARIO_PERFIL_`
- 20022: `el("topbar-usuario-cargo").textContent = CARGO_CURTO_POR_PERFIL[USUARI`
- 20206: `el("btn-central-tarefas").addEventListener("click", abrirCentralTarefa`
- 20208: `centralTarefasStatus.querySelectorAll("button").forEach((btn) => {`
- 20214: `centralTarefasResponsavel.addEventListener("change", renderizarCentral`
- 20215: `centralTarefasSoCriadas.addEventListener("change", renderizarCentralTa`
- 20302: `fotoCorteZoom.addEventListener("input", () => aplicarZoomFotoCorte(Num`
- 20304: `fotoCorteCanvas.addEventListener("wheel", (e) => {`
- 20316: `fotoCorteCanvas.addEventListener("pointerdown", (e) => {`
- 20321: `fotoCorteCanvas.addEventListener("pointermove", (e) => {`
- 20329: `["pointerup", "pointercancel"].forEach((ev) => fotoCorteCanvas.addEven`
- 20371: `formMinhaConta.addEventListener("submit", async (e) => {`

</details>

### `quebra-string.js` (~1760 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 13755–13934 | QUEBRA STRING (rastreadores) | `quebraStringInput` | 180 |
| 13947–15528 | QUEBRA STRING (rastreadores); J-R12 String; J-R12 Zip; J-R12 JSON; Suntech Normal (texto) | `GT06_TIPO_PACOTE` | 1582 |

Pontos de carregamento: **1**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 15291: `const ST_CONVERTER = {`

</details>

### `quebra-string-suntech.js` (~2410 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 15529–17938 | Suntech Zip (hex) | `parseSuntechZip` | 2410 |

Pontos de carregamento: **14**. Usam outro arquivo de tela:
- 17678: `quebraStringBytesView.addEventListener("click", (e) => ` → `quebraStringBytesView` (quebra-string.js)
- 17851: `renderQuebraStringResultado({});` → `quebraStringResultado` (quebra-string.js), `QUEBRA_STRING_PERFIS` (quebra-string.js), `QUEBRA_STRING_CAMPOS` (quebra-string.js), `quebraStringBytesView` (quebra-string.js) …
- 17855: `new ResizeObserver(() => {` → `quebraStringBytesView` (quebra-string.js)
- 17867: `quebraStringInput.addEventListener("input", atualizarBo` → `quebraStringInput` (quebra-string.js)
- 17907: `btnQuebraString.addEventListener("click", executarQuebr` → `btnQuebraString` (quebra-string.js)
- 17908: `quebraStringProtocoloSelect.addEventListener("change", ` → `quebraStringProtocoloSelect` (quebra-string.js)
- 17911: `btnQuebraStringDisponiveis.addEventListener("click", ()` → `btnQuebraStringDisponiveis` (quebra-string.js)
- 17915: `btnFecharQuebraStringDisponiveis.addEventListener("clic` → `btnFecharQuebraStringDisponiveis` (quebra-string.js)
- 17919: `overlayQuebraStringDisponiveis.addEventListener("click"` → `overlayQuebraStringDisponiveis` (quebra-string.js)
- 17932: `quebraStringInput.addEventListener("keydown", (e) => {` → `quebraStringInput` (quebra-string.js)

<details><summary>Lista dos pontos</summary>

- 16952: `MT_CAMPOS.alerta = MT_CAMPOS.relatorio;`
- 17087: `const TELTONIKA_IO_INFO = {`
- 17229: `for (const [zona, id] of Object.entries(TELTONIKA_GEOFENCE_ZONA_ID)) {`
- 17678: `quebraStringBytesView.addEventListener("click", (e) => {`
- 17851: `renderQuebraStringResultado({});`
- 17855: `new ResizeObserver(() => {`
- 17867: `quebraStringInput.addEventListener("input", atualizarBotoesQuebraStrin`
- 17870: `btnQuebraStringLimpar.addEventListener("click", () => {`
- 17907: `btnQuebraString.addEventListener("click", executarQuebraString);`
- 17908: `quebraStringProtocoloSelect.addEventListener("change", () => {`
- 17911: `btnQuebraStringDisponiveis.addEventListener("click", () => {`
- 17915: `btnFecharQuebraStringDisponiveis.addEventListener("click", () => {`
- 17919: `overlayQuebraStringDisponiveis.addEventListener("click", (e) => {`
- 17932: `quebraStringInput.addEventListener("keydown", (e) => {`

</details>

### `conversores/kml.js` (~1020 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 5583–5619 | CONVERSOR KML -> SSX (Áreas/Rotas) | `conversorInputArquivo` | 37 |
| 5636–6620 | CONVERSOR KML -> SSX (Áreas/Rotas); Estado da tela; Edição manual | `KML_CORES_VALIDAS` | 985 |

Pontos de carregamento: **8**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 5636: `const KML_CORES_VALIDAS = new Set(CORES_SSX.map((c) => String(c.codigo`
- 6117: `limparConversor();`
- 6119: `conversorInputArquivo.addEventListener("change", () => {`
- 6317: `btnConversorConverter.addEventListener("click", async () => {`
- 6582: `conversorEdicaoTamanho.addEventListener("change", () => {`
- 6586: `el("conversor-edicao-fechar-x").addEventListener("click", fecharEdicao`
- 6587: `el("btn-conversor-edicao-fechar").addEventListener("click", fecharEdic`
- 6588: `overlayConversorEdicao.addEventListener("click", (e) => {`

</details>

### `conversores/clientes.js` (~1030 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 6621–6652 | CONVERSOR DE CLIENTES -> SSX (inclui o comentário de `ajustarAlturaConvcliTabelaArea`, que ficou para trás nas pendências) | `convcliInputArquivo` | 32 |
| 6654–7649 | CONVERSOR DE CLIENTES -> SSX; EXCLUIR / ADICIONAR LINHA; VERIFICAR DUPLICIDADE NA SSX (opcional — exige login na API da SSX) | `ajustarAlturaConvcliTabelaArea` | 996 |

Pontos de carregamento: **8**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 6640: `const convcliTabelaElemento = convcliTabelaThead.closest("table");`
- 6660: `if (elConteudoPrincipal && window.ResizeObserver) {`
- 6663: `window.addEventListener("resize", ajustarAlturaConvcliTabelaArea);`
- 6732: `limparConvcli();`
- 6815: `convcliInputArquivo.addEventListener("change", async () => {`
- 6851: `btnConvcliMapear.addEventListener("click", async () => {`
- 7091: `convcliTamanhoPagina.addEventListener("change", () => { convcliPagina `
- 7342: `selectConvcliCredencial.addEventListener("change", () => {`

</details>

### `conversores/veiculos.js` (~1130 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 7650–8778 | CONVERSOR DE VEÍCULOS -> SSX; EXCLUIR / ADICIONAR LINHA (Conversor de Veículos); VERIFICAR DUPLICIDADE NA SSX (Conversor de Veículos, opcional) | `convveiInputArquivo` | 1129 |

Pontos de carregamento: **10**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 7668: `const convveiTabelaElemento = convveiTabelaThead.closest("table");`
- 7680: `if (elConteudoPrincipal && window.ResizeObserver) {`
- 7683: `window.addEventListener("resize", ajustarAlturaConvveiTabelaArea);`
- 7749: `limparConvvei();`
- 7829: `convveiInputArquivo.addEventListener("change", async () => {`
- 7863: `btnConvveiMapear.addEventListener("click", async () => {`
- 8110: `convveiTamanhoPagina.addEventListener("change", () => { convveiPagina `
- 8335: `ligarBtnConvveiPreencherTodas("btn-convvei-preencher-icone", "convvei-`
- 8363: `renderConvveiCorIconeMapaSwatches();`
- 8486: `selectConvveiCredencial.addEventListener("change", () => {`

</details>

### `conversores/rastreadores.js` (~1040 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 8779–9815 | CONVERSOR DE RASTREADORES -> SSX; EXCLUIR / ADICIONAR LINHA (Conversor de Rastreadores); VERIFICAR DUPLICIDADE NA SSX (Conversor de Rastreadores, opcional) | `convrstInputArquivo` | 1037 |

Pontos de carregamento: **11**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 8799: `const convrstTabelaElemento = convrstTabelaThead.closest("table");`
- 8809: `if (elConteudoPrincipal && window.ResizeObserver) {`
- 8812: `window.addEventListener("resize", ajustarAlturaConvrstTabelaArea);`
- 8882: `limparConvrst();`
- 8962: `convrstInputArquivo.addEventListener("change", async () => {`
- 8996: `btnConvrstMapear.addEventListener("click", async () => {`
- 9234: `convrstTamanhoPagina.addEventListener("change", () => { convrstPagina `
- 9437: `ligarBtnConvrstPreencherTodas("btn-convrst-preencher-template", "convr`
- 9438: `ligarBtnConvrstPreencherTodas("btn-convrst-preencher-status", "convrst`
- 9439: `ligarBtnConvrstPreencherTodas("btn-convrst-preencher-cliente", "convrs`
- 9532: `selectConvrstCredencial.addEventListener("change", () => {`

</details>

### `conversores/simcards.js` (~800 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 9816–10612 | CONVERSOR DE SIM CARDS -> SSX; EXCLUIR / ADICIONAR LINHA (Conversor de SIM Cards); VERIFICAR DUPLICIDADE NA SSX (Conversor de SIM Cards, opcional) | `convsimInputArquivo` | 797 |

Pontos de carregamento: **10**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 9834: `const convsimTabelaElemento = convsimTabelaThead.closest("table");`
- 9844: `if (elConteudoPrincipal && window.ResizeObserver) {`
- 9847: `window.addEventListener("resize", ajustarAlturaConvsimTabelaArea);`
- 9910: `limparConvsim();`
- 9985: `convsimInputArquivo.addEventListener("change", async () => {`
- 10017: `btnConvsimMapear.addEventListener("click", async () => {`
- 10248: `convsimTamanhoPagina.addEventListener("change", () => { convsimPagina `
- 10346: `ligarBtnConvsimPreencherTodas("btn-convsim-preencher-apn", "convsim-ap`
- 10347: `ligarBtnConvsimPreencherTodas("btn-convsim-preencher-corte", "convsim-`
- 10440: `selectConvsimCredencial.addEventListener("change", () => {`

</details>

### `conversores/colaboradores.js` (~820 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 10613–11429 | CONVERSOR DE COLABORADORES -> SSX; EXCLUIR / ADICIONAR LINHA (Conversor de Colaboradores); VERIFICAR DUPLICIDADE/REFERÊNCIAS NA SSX (Conversor de Colaboradores,  | `convcolInputArquivo` | 817 |

Pontos de carregamento: **11**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 10632: `const convcolTabelaElemento = convcolTabelaThead.closest("table");`
- 10642: `if (elConteudoPrincipal && window.ResizeObserver) {`
- 10645: `window.addEventListener("resize", ajustarAlturaConvcolTabelaArea);`
- 10708: `limparConvcol();`
- 10783: `convcolInputArquivo.addEventListener("change", async () => {`
- 10815: `btnConvcolMapear.addEventListener("click", async () => {`
- 11046: `convcolTamanhoPagina.addEventListener("change", () => { convcolPagina `
- 11162: `ligarBtnConvcolPreencherTodas("btn-convcol-preencher-cargo", "convcol-`
- 11163: `ligarBtnConvcolPreencherTodas("btn-convcol-preencher-perfil", "convcol`
- 11164: `ligarBtnConvcolPreencherTodas("btn-convcol-preencher-uo", "convcol-uo-`
- 11257: `selectConvcolCredencial.addEventListener("change", () => {`

</details>

### `conversores/uo.js` (~750 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 12036–12783 | CONVERSOR DE UNIDADES ORGANIZACIONAIS -> SSX; EXCLUIR / ADICIONAR LINHA (Conversor de Unidades Organizacionais); VERIFICAR DUPLICIDADE/REFERÊNCIAS NA SSX (Conversor de Unidades Organi | `convuoInputArquivo` | 748 |

Pontos de carregamento: **11**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 12055: `const convuoTabelaElemento = convuoTabelaThead.closest("table");`
- 12065: `if (elConteudoPrincipal && window.ResizeObserver) {`
- 12068: `window.addEventListener("resize", ajustarAlturaConvuoTabelaArea);`
- 12131: `limparConvuo();`
- 12206: `convuoInputArquivo.addEventListener("change", async () => {`
- 12238: `btnConvuoMapear.addEventListener("click", async () => {`
- 12469: `convuoTamanhoPagina.addEventListener("change", () => { convuoPagina = `
- 12559: `ligarBtnConvuoPreencherTodas("btn-convuo-preencher-tipo", "convuo-tipo`
- 12560: `ligarBtnConvuoPreencherTodas("btn-convuo-preencher-cliente", "convuo-c`
- 12561: `ligarBtnConvuoPreencherTodas("btn-convuo-preencher-pai", "convuo-pai-v`
- 12654: `selectConvuoCredencial.addEventListener("change", () => {`

</details>

### `conversores/areas.js` (~970 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 12784–13754 | CONVERSOR DE ÁREAS -> SSX; EXCLUIR / ADICIONAR LINHA (Conversor de Áreas); VERIFICAR REFERÊNCIAS NA SSX (Conversor de Áreas, opcional) | `convareInputArquivo` | 971 |

Pontos de carregamento: **11**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 12806: `const convareTabelaElemento = convareTabelaThead.closest("table");`
- 12816: `if (elConteudoPrincipal && window.ResizeObserver) {`
- 12819: `window.addEventListener("resize", ajustarAlturaConvareTabelaArea);`
- 12882: `limparConvare();`
- 12957: `convareInputArquivo.addEventListener("change", async () => {`
- 12989: `btnConvareMapear.addEventListener("click", async () => {`
- 13220: `convareTamanhoPagina.addEventListener("change", () => { convarePagina `
- 13321: `ligarBtnConvarePreencherTodas("btn-convare-preencher-categoria", "conv`
- 13322: `ligarBtnConvarePreencherTodas("btn-convare-preencher-grupo", "convare-`
- 13360: `renderConvareCorSwatches();`
- 13460: `selectConvareCredencial.addEventListener("change", () => {`

</details>

### `ferramentas.js` (~2850 linhas) — feito

No fim da seção SINCRONIZAR PLANILHA havia o `popstate` (Voltar/Avançar
do navegador, 22013–22038), que foi para o `navegacao.js`, e o comentário
de `podeSairDaAbaFicha` (22039), que foi para a faixa do `ficha.js`. A
faixa "Flag na Ficha" (`PREPARAR_FERRAMENTA_PARA_ABRIR`) termina em 21824:
as linhas seguintes eram o comentário do Voltar, já movido nas pendências.

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 1–15 | (início do arquivo) | `overlay` | 15 |
| 43–150 | (início do arquivo) | `extrairNomeBaseDeClaims` | 108 |
| 151–389 | LOGINS SALVOS | `overlayCred` | 239 |
| 4405–5039 | Busca + filtro por status (ver STATUS_VEICULO_OPCOES) — filtra os dado | `abrirModalImport` | 635 |
| 5040–5314 | ENVIO DE COMANDO (SMS Market) | `comandoModelo` | 275 |
| 5315–5582 | DELETAR VEÍCULOS EM MASSA; ASSOCIAR RASTREADORES EM MASSA | `overlayDeletarVeiculos` | 268 |
| 11430–12035 | OPERAÇÕES EM MASSA (Atalhos -> SSX); EXECUTAR EXCLUSÃO EM MASSA (Atalhos) | `atalhosSsxOk` | 606 |
| 17939–18433 | VALIDADOR DE PLANILHA DE IMPORTAÇÃO (Ferramentas Auxiliares); COMANDOS DE RASTREADORES (Ferramentas > Comandos) | `overlayValidador` | 495 |
| 21745–21824 | Flag na Ficha (fase 4, 2026-12-05) | `PREPARAR_FERRAMENTA_PARA_ABRIR` | 80 |
| 21886–22013 | SINCRONIZAR PLANILHA (planilha de CS -> cadastro de cliente do app) | `syncPlanilhaIdAtual` | 128 |

Pontos de carregamento: **31**. Usam outro arquivo de tela:
- 21745: `const PREPARAR_FERRAMENTA_PARA_ABRIR = {` → `limparConversor` (conversores/kml.js), `limparConvcli` (conversores/clientes.js), `limparConvvei` (conversores/veiculos.js), `limparConvrst` (conversores/rastreadores.js) …

<details><summary>Lista dos pontos</summary>

- 185: `selectCredencial.addEventListener("change", () => {`
- 300: `btnCancelarEdicaoCredencial.addEventListener("click", resetFormCredenc`
- 302: `formCredencial.addEventListener("submit", async (e) => {`
- 336: `if (btnGerenciarLogins) {`
- 346: `carregarCredenciais();`
- 4916: `inputArquivo.addEventListener("change", async () => {`
- 4995: `btnIniciarImport.addEventListener("click", async () => {`
- 5107: `popularSelect(comandoModelo, MODELOS_RASTREADOR, "Selecione o modelo..`
- 5109: `comandoModelo.addEventListener("change", () => {`
- 5288: `btnComandoEnviarMassa.addEventListener("click", async () => {`
- 5346: `deletarVeiculosInputArquivo.addEventListener("change", async () => {`
- 5421: `btnDeletarVeiculosIniciar.addEventListener("click", async () => {`
- 5480: `associarRastreadoresInputArquivo.addEventListener("change", async () =`
- 5555: `btnAssociarRastreadoresIniciar.addEventListener("click", async () => {`
- 11493: `limparAtalhos();`
- 11508: `selectAtalhosCredencial.addEventListener("change", () => {`
- 11952: `el("atalhos-excluir-fechar-x").addEventListener("click", fecharModalAt`
- 11953: `btnAtalhosExcluirCancelar.addEventListener("click", fecharModalAtalhos`
- 12004: `btnAtalhosExcluirConfirmar.addEventListener("click", async () => {`
- 18064: `validadorTipoSelect.addEventListener("change", () => {`
- 18068: `validadorInputArquivo.addEventListener("change", async () => {`
- 18149: `btnValidadorRodar.addEventListener("click", async () => {`
- 18317: `btnCancelarEdicaoComandoItem.addEventListener("click", resetFormComand`
- 18319: `formComandoItem.addEventListener("submit", async (e) => {`
- 18360: `btnComandosNovoModelo.addEventListener("click", () => {`
- 18367: `btnComandosRenomearModelo.addEventListener("click", () => {`
- 18376: `btnComandosModeloCancelar.addEventListener("click", resetFormComandosM`
- 18378: `formComandosModelo.addEventListener("submit", async (e) => {`
- 18403: `btnComandosExcluirModelo.addEventListener("click", async () => {`
- 18415: `comandosSelectModelo.addEventListener("change", () => {`
- 21745: `const PREPARAR_FERRAMENTA_PARA_ABRIR = {`

</details>

### `ficha.js` (~2870 linhas) — feito

Inclui as abas da Ficha que estavam depois do modal "+ Adicionar
migração" e o comentário de `podeSairDaAbaFicha`. A divisa com o
`ficha-historico.js` e com o `ficha-abas.js` foi corrigida para os
comentários de cabeçalho ficarem com suas declarações (`preencherSlotFicha`
começa em 27937; "Projetos do cliente" em 28109).

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 22039–22055 | SINCRONIZAR PLANILHA (planilha de CS -> cadastro de cliente do app; inclui o comentário de `podeSairDaAbaFicha`) | `podeSairDaAbaFicha` | 17 |
| 23707–24241 | FICHA DO CLIENTE (Fase 3a) | `fichaClienteAtual` | 535 |
| 24255–26063 | FICHA DO CLIENTE (Fase 3a); DOCUMENTOS DA FICHA (ficha de entrada assinada, contrato); FICHA CADASTRAL (sub-aba "Informações do Cliente" da Visão Geral) | `implantacaoAtrasada` | 1809 |
| 27937–28108 | Painel lateral "Notas" da Ficha (2026-12-04) | `preencherSlotFicha` (com o comentário dele) | 172 |
| 30782–31123 | "+ Adicionar migração" (só as abas da Ficha, depois do modal); Overflow da barra de abas: "Mais ▾" (etapa 6); CREDENCIAL SSX DA FICHA (edição, admin-only) | `marcarFichaAbaAtiva` | 342 |

Pontos de carregamento: **2**; todos usam só `nucleo.js`/`navegacao.js`/`crm.js` e o próprio arquivo.

<details><summary>Lista dos pontos</summary>

- 31097: `credencialSidebarConfig.querySelectorAll(".modal-sidebar-config-item")`
- 31101: `formFichaCredencial.addEventListener("submit", async (e) => {`

</details>

### `ficha-historico.js` (~2130 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 21469–21741 | Flag na Ficha (fase 4, 2026-12-05) | `FLAG_NIVEIS_ORDEM` | 273 |
| 26064–27041 | Aba Timeline (Histórico da Ficha); Aba Detalhado (Histórico da Ficha) — eventos em formato de chat; Notas (Histórico → Detalhado) | `fichaTimelineTagsExcluidas` | 978 |
| 27057–27936 | Notas (Histórico → Detalhado); Modal "Novo acontecimento" compartilhado pela Timeline e Detalhado; Histórico da Ficha (2026-12-04); Painel lateral "Notas" da Ficha (2026-12-04) | `ICONE_ACONTECIMENTO_SVG` | 880 |

Pontos de carregamento: **9**. Usam outro arquivo de tela:
- 27224: `el("ficha-chat-evento-setores").querySelectorAll("input` → `IMPLANTACAO_SETOR_COR` (implantacao.js)
- 27227: `el("ficha-chat-evento-tags").querySelectorAll("input").` → `EVENTO_TAG_COR` (implantacao.js), `EVENTO_TAG_COR_PADRAO` (implantacao.js)

<details><summary>Lista dos pontos</summary>

- 27219: `const fichaChatEventoTextoBotaoSalvar = btnSalvarFichaChatEvento.textC`
- 27224: `el("ficha-chat-evento-setores").querySelectorAll("input").forEach((inp`
- 27227: `el("ficha-chat-evento-tags").querySelectorAll("input").forEach((input)`
- 27274: `el("ficha-chat-evento-modal-fechar").addEventListener("click", fecharM`
- 27275: `el("ficha-chat-evento-cancelar").addEventListener("click", fecharModal`
- 27276: `overlayFichaChatEvento.addEventListener("keydown", (e) => {`
- 27280: `formFichaChatEvento.addEventListener("submit", async (e) => {`
- 27637: `el("painel-notas-fechar").addEventListener("click", fecharPainelNotas)`
- 27638: `el("painel-notas-fundo").addEventListener("click", fecharPainelNotas);`

</details>

### `ficha-abas.js` (~2590 linhas) — feito

| Faixa (b7aeb93) | Seção `// ---` | Começa em | Linhas |
|---|---|---|---|
| 28109–30702 | Painel lateral "Notas" da Ficha (2026-12-04); ABA MIGRAÇÃO DA FICHA: Ativa / Histórico (2026-11-26); Formulário de finalização | `PROJETO_STATUS_LABELS` (com o comentário "Projetos do cliente") | 2594 |

Pontos de carregamento: **11**. Usam outro arquivo de tela:
- 29893: `overlayAdicionarObjetivo.addEventListener("click", (eve` → `overlayAdicionarObjetivo` (implantacao.js)
- 29905: `botaoAplicarTemplatesAdicionarObjetivo.addEventListener` → `botaoAplicarTemplatesAdicionarObjetivo` (implantacao.js)
- 29945: `inputPrazoObjetivoPersonalizado.addEventListener("input` → `inputPrazoObjetivoPersonalizado` (implantacao.js)
- 29946: `formularioObjetivoPersonalizado.addEventListener("submi` → `formularioObjetivoPersonalizado` (implantacao.js)

<details><summary>Lista dos pontos</summary>

- 29892: `el("objetivo-adicionar-fechar").addEventListener("click", fecharModalA`
- 29893: `overlayAdicionarObjetivo.addEventListener("click", (event) => {`
- 29905: `botaoAplicarTemplatesAdicionarObjetivo.addEventListener("click", () =>`
- 29945: `inputPrazoObjetivoPersonalizado.addEventListener("input", atualizarPre`
- 29946: `formularioObjetivoPersonalizado.addEventListener("submit", (event) => `
- 30151: `inputEmailBoasVindasEmailCliente.addEventListener("input", () => {`
- 30160: `btnEmailBoasVindasCopiar.addEventListener("click", async () => {`
- 30658: `el("finalizar-migracao-fechar").addEventListener("click", fecharModalF`
- 30659: `el("finalizar-migracao-cancelar").addEventListener("click", fecharModa`
- 30660: `formFinalizarMigracao.querySelectorAll('input[name="finalizar-migracao`
- 30666: `formFinalizarMigracao.addEventListener("submit", async (e) => {`

</details>
