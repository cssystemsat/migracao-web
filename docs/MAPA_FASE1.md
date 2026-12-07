# Mapa da Fase 1 (restante): style.css, index.html e app.py

> Plano de como dividir o `static/style.css`, o `templates/index.html` e o
> `app.py`, no formato do `MAPA_DIVISAO_SCRIPT.md`. **Base:** commit
> `2daf4a0` (06/12/2026). Os números de linha são desse commit. Ordem de
> execução: CSS, depois HTML, depois Blueprints. Um assunto por commit, só
> movendo código.
>
> **Decisões da usuária (06/12/2026):** CSS pela opção A, com a comparação de
> estilo calculado feita também nos 3 perfis de usuário; sidebar e topbar vão
> para `templates/partes/`; mapas de HTML e Blueprints aprovados como estão.

## 1. style.css

### O que a análise mostrou

O `style.css` (5.852 linhas) está em **ordem cronológica**, não por assunto.
Os cabeçalhos são de fase ("FASE 1: nova navegação", "FASE 2: Kanban",
"FASE 3a: Ficha", "Feed", "Página Flags"…), e cada tela foi ganhando regras
ao longo do arquivo:

| Prefixo | Trechos separados no arquivo (linha onde cada um começa) |
|---|---|
| `.ficha-*` | 11: 3331, 3718, 3862, 3912, 4231, 4398, 4477, 4792, 5173, 5233, 5744 |
| `.convcli-*` | 4: 638, 1971, 2045, 3098 |
| `.churn-*` | 3: 3652, 5497, 5710 |
| `.feed-*`, `.kmarcos-*`, `.qs-*`, `.usuario-*` | 2 cada |

Classificando cada um dos 2.446 blocos de topo pelo uso dos nomes do seletor
(arquivos de `static/js/`, telas e modais do `index.html`, React), o arquivo
vira cerca de 400 trechos alternando entre assuntos. Os overrides do tema
escuro (`:root[data-theme="dark"] …`) ficam logo depois de cada regra clara.

### O conflito com o pedido

"Um arquivo por assunto" e "juntando os arquivos na ordem de carregamento,
o resultado é igual ao style.css original" **não cabem juntos**: a junção só
reproduz o original se cada arquivo for um trecho contínuo, e os assuntos
não estão contínuos. Há três saídas:

- **A (recomendada): agrupar por assunto, mudando a ordem das regras, com
  outra prova.** Em vez da junção idêntica:
  1. **Mesmas regras:** cada bloco do original aparece exatamente uma vez,
     com o texto idêntico, em algum arquivo (e nenhum bloco novo).
  2. **Conflitos de ordem, conferidos por script:** para cada par de regras
     cuja ordem relativa muda, se as duas declaram a mesma propriedade, têm a
     mesma especificidade e podem pegar o mesmo elemento, o par fica na ordem
     original (no mesmo arquivo ou em arquivos carregados na ordem certa). A
     lista desses pares vai no commit.
  3. **Mesmo visual, conferido no navegador:** antes e depois, `getComputedStyle`
     de todos os elementos de cada tela e de cada modal aberto, nos dois temas
     (inclui a Churn em React). Tem que dar idêntico. Mais capturas de tela da
     Churn nos dois temas, comparadas pixel a pixel.
- **B: manter a prova da junção idêntica.** Os arquivos viram trechos
  contínuos do original, ou seja, por época ("fase1-navegacao.css",
  "fase3a-ficha.css"…), não por assunto. A Ficha continuaria espalhada por
  vários arquivos.
- **C: misto.** Só os assuntos que já são quase contínuos (Feed, Equipe,
  Flags, Quebra-String, conversores) saem para arquivos próprios, com a prova
  da junção nos trechos contínuos; o resto fica num `base.css` grande.

### Arquivos (opção A, escolhida)

Mesmos nomes dos arquivos de `static/js/`, carregados na mesma ordem, com o
`base.css` primeiro:

`css/base.css` (fontes, variáveis, temas, tipografia, botões, modais,
formulários, tabelas, utilitários) → `navegacao.css` (sidebar, topbar, busca,
tema) → `crm.css` → `dashboard.css` → `implantacao.css` → `migracao.css` →
`equipe.css` → `usuarios.css` → `quebra-string.css` →
`quebra-string-suntech.css` → `conversores/*.css` (8) → `ferramentas.css` →
`ficha.css` → `ficha-historico.css` → `ficha-abas.css`.

Arquivo que ficar muito pequeno (ex.: `conversores/uo.css`) pode ir para o
`ferramentas.css`. O override escuro de cada regra vai junto com ela. O mapa
bloco a bloco (com a linha de origem de cada bloco) fica pronto depois da
escolha, porque depende dela.

## 2. index.html

Sem conflito. Cada tela e cada modal é um bloco contínuo, então o
`{% include %}` reproduz a página byte a byte.

- **Como fica idêntico:** o `{% include %}` fica na coluna 0, numa linha
  própria, e o arquivo incluído guarda a indentação original e termina sem a
  quebra de linha final (o Jinja do Flask já tira a última quebra do
  arquivo incluído, e a linha do include devolve ela). Os comentários `<!-- -->`
  logo antes de um bloco vão junto com ele.
- **Contexto:** o include enxerga as mesmas variáveis (`app_usuario_perfil`,
  `churn_motivos`, o `fase` do `{% for %}`), então os `{% if %}` por perfil
  continuam iguais.
- **Fica no index.html:** `<head>`, sidebar, topbar, os três `<script>` com
  dados (3332–3334), as tags dos scripts e o `vite_tags()`. Sidebar e
  topbar vão para `templates/partes/sidebar.html` e `partes/topbar.html`.
- **Prova:** renderizar `/` antes e depois para cada perfil (`adm`,
  `analista`, `visualizacao`) e comparar byte a byte. Mais o `login_app.html`
  e o `trocar_senha_app.html`, que não mudam.

### Telas e modais

| Linhas | Bloco | Arquivo |
|---|---|---|
| 276–300 | `tela-dashboard` | `telas/dashboard.html` |
| 302–448 | `tela-dashboard-implantacao` | `telas/dashboard-implantacao.html` |
| 450–516 | `tela-dashboard-crm` | `telas/dashboard-crm.html` |
| 518–567 | `tela-clientes-crm` | `telas/clientes-crm.html` |
| 571–579 | `tela-dashboard-migracao` | `telas/dashboard-migracao.html` |
| 581–583 | `tela-dashboard-onboarding` | `telas/dashboard-onboarding.html` |
| 585–593 | `tela-dashboard-ongoing` | `telas/dashboard-ongoing.html` |
| 596–624 | `tela-clientes-{{ fase }}` (dentro do `{% for %}`) | `telas/clientes-fase.html` |
| 628–670 | `tela-nps-crm` | `telas/nps-crm.html` |
| 672–697 | `tela-flags-crm` | `telas/flags-crm.html` |
| 702–770 | `tela-projetos-crm` | `telas/projetos-crm.html` |
| 772–778 | `tela-churn-crm` | `telas/churn-crm.html` |
| 780–2332 | `tela-ferramentas` | `telas/ferramentas.html` |
| 2334–2345 | `tela-saida-wrapper` | `telas/saida.html` |
| 2347–2405 | `tela-ficha-cliente` | `telas/ficha-cliente.html` |
| 2407–2442 | `tela-feed` | `telas/feed.html` |
| 2447–2463 | `tela-quadro-tarefas` | `telas/quadro-tarefas.html` |
| 2465–2502 | `tela-equipe` | `telas/equipe.html` |
| 2504–2520 | `tela-notificacoes` | `telas/notificacoes.html` |
| 2522–2560 | `tela-minha-conta` | `telas/minha-conta.html` |
| 2562–2621 | `tela-configuracoes` | `telas/configuracoes.html` |
| 2625–2662 | `overlay-objetivo-template` | `modais/objetivo-template.html` |
| 2664–2701 | `overlay` (Importação SSX) | `modais/importacao-ssx.html` |
| 2703–2730 | `overlay-deletar-veiculos` | `modais/deletar-veiculos.html` |
| 2732–2759 | `overlay-associar-rastreadores` | `modais/associar-rastreadores.html` |
| 2761–2782 | `overlay-credenciais` | `modais/credenciais.html` |
| 2788–2857 | `overlay-usuario` | `modais/usuario.html` |
| 2861–2885 | `overlay-transferir` | `modais/transferir.html` |
| 2888–2922 | `overlay-usuarios-lote` | `modais/usuarios-lote.html` |
| 2926–2988 | `overlay-flag` | `modais/flag.html` |
| 2990–2998 | `overlay-flag-lista` | `modais/flag-lista.html` |
| 3000–3021 | `overlay-flag-encerrar` | `modais/flag-encerrar.html` |
| 3026–3060 | `overlay-churn` | `modais/churn.html` |
| 3062–3085 | `overlay-flag-nova` | `modais/flag-nova.html` |
| 3087–3110 | `overlay-minha-senha` | `modais/minha-senha.html` |
| 3112–3174 | `overlay-minha-conta` | `modais/minha-conta.html` |
| 3176–3308 | `overlay-implantacao-cliente` | `modais/implantacao-cliente.html` |
| 3313–3331 | `marcos-pagina-reserva` (movido para a Ficha pelo JS) | `telas/ficha-marcos-reserva.html` |
| 3336–3352 | `overlay-importar-clientes` | `modais/importar-clientes.html` |
| 3354–3379 | `overlay-ficha-credencial` | `modais/ficha-credencial.html` |
| 3381–3396 | `overlay-implantacao-timeline` | `modais/implantacao-timeline.html` |
| 3398–3422 | `overlay-email-boas-vindas` | `modais/email-boas-vindas.html` |
| 3424–3435 | `overlay-implantados` | `modais/implantados.html` |
| 3437–3447 | `overlay-impedimentos-lista` | `modais/impedimentos-lista.html` |
| 3449–3459 | `overlay-objetivo-clientes` | `modais/objetivo-clientes.html` |
| 3469–3546 | `overlay-ficha-chat-evento` | `modais/ficha-chat-evento.html` |
| 3551–3561 | `overlay-ficha-tarefas-concluidas` | `modais/ficha-tarefas-concluidas.html` |
| 3565–3617 | `overlay-objetivo-adicionar` | `modais/objetivo-adicionar.html` |
| 3622–3649 | `overlay-central-tarefas` | `modais/central-tarefas.html` |
| 3651–3689 | `overlay-tarefa` | `modais/tarefa.html` |
| 3691–3736 | `overlay-tarefa-detalhes` | `modais/tarefa-detalhes.html` |
| 3738–3759 | `overlay-tarefa-finalizar` | `modais/tarefa-finalizar.html` |
| 3761–3860 | `overlay-migracao` | `modais/migracao.html` |
| 3866–3880 | `overlay-liberar-planilha` | `modais/liberar-planilha.html` |
| 3882–3902 | `overlay-veiculos-migracao` | `modais/veiculos-migracao.html` |
| 3907–3923 | `overlay-conversor-baixar-erro` | `modais/conversor-baixar-erro.html` |
| 3928–3944 | `overlay-convcli-baixar-erro` | `modais/convcli-baixar-erro.html` |
| 3946–3962 | `overlay-convcol-baixar-erro` | `modais/convcol-baixar-erro.html` |
| 3964–3987 | `overlay-atalhos-excluir` | `modais/atalhos-excluir.html` |
| 3992–4004 | `overlay-adicionar-migracao` | `modais/adicionar-migracao.html` |
| 4008–4020 | `overlay-escolher-cliente-projeto` | `modais/escolher-cliente-projeto.html` |
| 4025–4068 | `overlay-novo-projeto` | `modais/novo-projeto.html` |
| 4071–4106 | `overlay-finalizar-migracao` | `modais/finalizar-migracao.html` |
| 4108–4126 | `overlay-atalhos-login` | `modais/atalhos-login.html` |
| 4128–4146 | `overlay-convcol-login` | `modais/convcol-login.html` |
| 4152–4170 | `overlay-convcli-login` | `modais/convcli-login.html` |
| 4175–4191 | `overlay-convvei-baixar-erro` | `modais/convvei-baixar-erro.html` |
| 4198–4216 | `overlay-convvei-login` | `modais/convvei-login.html` |
| 4226–4249 | `overlay-convvei-templates` | `modais/convvei-templates.html` |
| 4259–4286 | `overlay-convcli-templates` | `modais/convcli-templates.html` |
| 4288–4304 | `overlay-convrst-baixar-erro` | `modais/convrst-baixar-erro.html` |
| 4308–4326 | `overlay-convrst-login` | `modais/convrst-login.html` |
| 4336–4359 | `overlay-convrst-templates` | `modais/convrst-templates.html` |
| 4361–4384 | `overlay-convare-categorias` | `modais/convare-categorias.html` |
| 4386–4402 | `overlay-convare-baixar-erro` | `modais/convare-baixar-erro.html` |
| 4406–4424 | `overlay-convare-login` | `modais/convare-login.html` |
| 4426–4442 | `overlay-convsim-baixar-erro` | `modais/convsim-baixar-erro.html` |
| 4446–4464 | `overlay-convsim-login` | `modais/convsim-login.html` |
| 4466–4484 | `overlay-convuo-login` | `modais/convuo-login.html` |
| 4486–4525 | `overlay-conversor-edicao` | `modais/conversor-edicao.html` |
| 4527–4548 | `overlay-quebra-string-disponiveis` | `modais/quebra-string-disponiveis.html` |
| 4550–4582 | `overlay-validador` | `modais/validador.html` |
| 4586–4606 | `overlay-foto-corte` | `modais/foto-corte.html` |

### Subtelas de Ferramentas

A tela de Ferramentas tem 1.550 linhas. Cada subtela vira um arquivo,
incluído por `telas/ferramentas.html`:

| Linhas | Bloco | Arquivo |
|---|---|---|
| 832–883 | `ferramentas-sub-importacao` | `telas/ferramentas/importacao.html` |
| 885–997 | `ferramentas-sub-comandos` | `telas/ferramentas/comandos.html` |
| 999–1012 | `ferramentas-sub-sync-planilha` | `telas/ferramentas/sync-planilha.html` |
| 1014–1064 | `ferramentas-sub-conversor-kml` | `telas/ferramentas/conversor-kml.html` |
| 1066–1190 | `ferramentas-sub-central-importacao` | `telas/ferramentas/central-importacao.html` |
| 1192–1358 | `ferramentas-sub-conversor-clientes` | `telas/ferramentas/conversor-clientes.html` |
| 1360–1531 | `ferramentas-sub-conversor-veiculos` | `telas/ferramentas/conversor-veiculos.html` |
| 1533–1672 | `ferramentas-sub-conversor-rastreadores` | `telas/ferramentas/conversor-rastreadores.html` |
| 1674–1797 | `ferramentas-sub-conversor-simcards` | `telas/ferramentas/conversor-simcards.html` |
| 1799–1805 | `ferramentas-sub-conversor-viagens` | `telas/ferramentas/conversor-viagens.html` |
| 1807–1813 | `ferramentas-sub-conversor-abastecimento` | `telas/ferramentas/conversor-abastecimento.html` |
| 1815–1893 | `ferramentas-sub-atalhos` | `telas/ferramentas/atalhos.html` |
| 1895–2042 | `ferramentas-sub-conversor-colaboradores` | `telas/ferramentas/conversor-colaboradores.html` |
| 2044–2153 | `ferramentas-sub-conversor-uo` | `telas/ferramentas/conversor-uo.html` |
| 2155–2288 | `ferramentas-sub-conversor-areas` | `telas/ferramentas/conversor-areas.html` |
| 2290–2331 | `ferramentas-sub-quebra-string` | `telas/ferramentas/quebra-string.html` |

## 3. app.py em Blueprints

### O que fica no app.py

Configuração, Firestore, o login (`/login-app`, `/trocar-senha`,
`/logout-app`, com os **mesmos nomes de endpoint**, então o
`exigir_login_app` não muda) e os hooks globais, **na mesma ordem de
hoje**: `exigir_login_app` → `_bloquear_escrita_em_projeto_encerrado` →
`_bloquear_escrita_em_migracao_encerrada`, mais o `after_request`
`_cache_api_invalidar`. Eles continuam como `@app.before_request` /
`@app.after_request`, valendo para todas as rotas (um
`@bp.before_request` valeria só para o Blueprint, o que mudaria o
comportamento). No fim do arquivo, o registro dos Blueprints.

### Funções compartilhadas

85 nomes de topo são usados fora da seção onde estão. Os Blueprints não
podem importar do `app.py` (import circular, e o `app` roda como
`__main__` no `run_local`, o que criaria duas cópias). Por isso as funções
usadas por mais de um Blueprint vão para módulos próprios, também só
movendo:

- `rotas/comum.py`: perfil e permissão (`requer_operador`, `_sou_admin`,
  `_posso_operar`), usuário atual (`_usuario_atual_nome`, `_usuario_autor`),
  cache da API (`_cache_api_obter`, `_CACHE_API`), `_notificar`,
  `_data_valida`, `FUSO_BR`, `_hoje_mm_dd`, `APP_VERSION`.
- `rotas/ssx.py`: o cliente da API SSX (`BASE_URL`, `PARAMS`,
  `requisicao_padrao`, `_token_para`, `LISTAGENS`, `UPLOADS`, `UPLOADS_LOCK`,
  `_ler_planilha_validador`), usado por Ferramentas, conversores e Migração.
- As constantes de Implantação (`IMPLANTACAO_ETAPAS`, `_MARCOS`,
  `_CHECKLIST_PADRAO`, `_sincronizar_eventos_*`…) ficam no
  `rotas/implantacao.py`, e quem usa importa de lá.

Não há `global` no `app.py`; o estado compartilhado (caches, `UPLOADS`) é
só mutado, então importar o mesmo objeto mantém o comportamento.

### Blueprints

| Arquivo | O que entra (linhas do `rotas_snapshot.txt`: 26 + 17 + 20 + 20 + 17 + 21 + 7 + 31 + 53 + 89 = 301, mais as 3 do login e a `static`) |
|---|---|
| `rotas/paginas.py` | as rotas que devolvem a página (`/`, `/implantacao`, `/crm/*`, `/ferramentas`, `/ferramentas/<sub>`, `/cliente/<idcentral>`, `/feed`, `/equipe`, `/configuracoes`, `/minha-conta`, `/notificacoes`, `/onboarding`, `/ongoing`, `/migracao` e dashboards): 26 |
| `rotas/usuarios.py` | `/api/app-usuarios/*`, `/api/app-usuario/*` (senha, perfil, foto), `/api/responsaveis-filtro`, `/api/clientes/transferir-responsavel`, `/api/notificacoes/*`: 17 |
| `rotas/equipe.py` | `/api/equipe/*`, `/api/presenca`, `/api/tarefas/*`, `/api/feed/*`: 20 |
| `rotas/clientes.py` | cadastro (`/api/clientes` GET/POST, PUT, DELETE), `/api/ficha/<idcentral>`, eventos, comentários, chamados, Wootric, documentos, `/api/localidades/*`: 20 |
| `rotas/implantacao.py` | marcos, descrição, motivo do atraso, objetivos e detalhados, `/api/objetivos-templates`, impedimentos, diagnóstico, implantado, importação por planilha (`/api/clientes/importar/*`): 17 |
| `rotas/crm.py` | `/api/flags/*` e flags do cliente, churn (`/api/churn/*`, churn do cliente), `/api/nps`, `/api/dashboard-crm`: 21 |
| `rotas/dashboard.py` | `/api/dashboard`, `/api/dashboard-implantacao/*`: 7 |
| `rotas/migracao.py` | projetos, migrações, modelos e veículos por migração, verificação de comunicação, `/api/migracao/clientes`, `PATCH` das contagens: 31 |
| `rotas/ferramentas.py` | sessão SSX (`/api/login`, `/api/logout`, `/api/logout-avulso`, `/api/status`, credencial da Ficha), `/api/credenciais`, catálogo (`/api/fabricantes`, `/api/modelos-rastreador`, `/api/parametros-comando`, `/api/modelos-comando`), `/api/list`, `/api/exportar-excel`, `/api/import/*`, `/api/validador/*`, `/api/atalhos/*`, `/api/comando/*`, `/api/deletar-veiculos/*`, `/api/associar-rastreadores/*`, `/api/clientes/sync-planilha/*`: 53 |
| `rotas/conversores/<kml, clientes, veiculos, rastreadores, simcards, areas, uo, colaboradores>.py` | `/api/conversor/*` (KML) e `/api/conversor-<tipo>/*`: 2 + 13 + 13 + 13 + 12 + 13 + 11 + 12 |

O corte segue a URL e o assunto, não o cabeçalho da seção: alguns cabeçalhos
não batem com o conteúdo (as rotas de página estão em "DEFINIÇÃO DE TIPOS
SSX"; o Dashboard de Implantação, em "Verificação de Comunicação SSX"; a
importação por planilha, em "Registro de churn").

### O que muda fora das rotas (necessário, não é comportamento)

- **Nomes de endpoint** ganham o prefixo do Blueprint (`index` →
  `paginas.index`). Mudam os `url_for("index")` do login (7) e o
  `url_for('foto_meu_perfil')` do `index.html` (→ `usuarios.foto_meu_perfil`).
  O `url_for('logout_app')` não muda.
- **`tests/rotas_snapshot.txt`:** a coluna do endpoint muda; URL e métodos
  não. A prova é um script que compara só URL + métodos (tem que dar
  idêntico) e depois regenera o snapshot.
- **Testes:** um teste chama `app._carregar_churn_registros()` direto; passa
  a chamar pelo módulo novo. Os `patch.object(app.clientes_sql, …)`
  continuam funcionando (o módulo `clientes_sql` é o mesmo objeto).
- **`scripts/dev/dev_offline_preview.py`** estava quebrado (usava
  `app.obter_ou_criar_cliente_migracao` e `app._criar_usuario_app`, que não
  existem mais) e nada o usava: foi apagado num commit separado.

### Ordem dos commits

`comum.py` e `ssx.py` primeiro (só os helpers, com o `app.py` importando
deles), depois um Blueprint por commit: `conversores/*` → `ferramentas` →
`migracao` → `implantacao` → `clientes` → `crm` → `dashboard` → `equipe` →
`usuarios` → `paginas`. A cada commit: `git diff --color-moved`, suíte
Python (com o teste de rotas comparando URL + métodos), teste de fumaça,
Vitest e o roteiro das telas daquele assunto.
