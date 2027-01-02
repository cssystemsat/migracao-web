# Documentação Técnica

> Arquitetura, stack e padrões técnicos. Ver `DOCUMENTACAO_CENTRAL_PROJETO.md`
> para o propósito do sistema e `docs/DOCUMENTACAO_FUNCIONAL.md` para as
> regras de negócio por módulo.

## Stack

- **Backend**: Python + Flask. O `app.py` tem configuração, login e os
  hooks globais; as rotas ficam em Blueprints por assunto em `rotas/` (ver
  "Organização de pastas e scripts"). Módulos
  auxiliares por responsabilidade (`conversor_*.py`, `validador_importacao/`,
  `auditoria.py`, `db_sql.py`, `planilha_migracao.py`, `conversorkml.py`).
- **Frontend**: uma única SPA server-rendered — `templates/index.html`
  (seções por `id`, mostradas/escondidas via JS) + os arquivos de
  `static/js/` (JavaScript puro, sem framework, sem build; ver
  "Organização de pastas e scripts"). Migração gradual para React em
  TypeScript, uma tela por vez (decisão "Organização do código e migração
  gradual para React" no `HISTORICO_DECISOES.md`): as telas React ficam em
  `frontend/`. Desde 23/12/2026 o app inteiro é React: a área de conteúdo
  é do React Router (`frontend/src/roteador/`, rodada 2a), com as mesmas
  URLs, e a casca (lateral, topbar, busca global, menu do usuário) também
  (`frontend/src/casca/`, rodada 2b). Desde a rodada 3 não há mais JS
  antigo: `static/js/` ficou vazio (ver "Telas React (frontend/)" abaixo).
- Existe um componente Angular isolado (`standalone-kml-converter/`) fora
  deste padrão — não faz parte do fluxo normal da aplicação, não acoplar
  funcionalidades novas a ele sem necessidade.
- **Deploy de produção**: Render, serviço nativo Python, via `gunicorn`
  (Start Command `gunicorn app:app`). O Build Command também gera o build
  do frontend React (ver "Telas React (frontend/)").
- **Configuração do gunicorn: `gunicorn.conf.py`** na raiz (lido
  automaticamente pelo gunicorn a partir da pasta de trabalho; o Start
  Command continua sem flags). `worker_class="gthread"`, **`workers=1`**,
  `threads=8`, `timeout=120`. Com 8 threads uma requisição lenta (chamada à
  SSX, tela pesada) não segura as outras nem o polling dos jobs. Precedência
  do gunicorn: arquivo < `GUNICORN_CMD_ARGS` < flags do Start Command — não
  definir `GUNICORN_CMD_ARGS` nem flags no Render, senão o arquivo é
  ignorado nesses pontos. `WEB_CONCURRENCY` não muda nada (o arquivo fixa
  `workers`). O gunicorn não roda no Windows: localmente o servidor de dev
  segue igual; o modelo "1 processo, N threads" foi testado com waitress
  (ver HISTORICO_DECISOES, 2026-12-09 "gunicorn gthread").
- **Pool do banco** (`db_sql.py`): `pool_pre_ping=True` e
  `pool_recycle=300`; pool padrão do SQLAlchemy (5 + 10 de folga) basta para
  8 threads mais as threads dos jobs.
- **Código compartilhado entre threads**: cliente Google (Sheets/Drive) é um
  por thread (`threading.local` em `planilha_migracao.py` — o httplib2 não é
  thread-safe); estado global em memória sempre atrás de lock.

## Dados: dois bancos, dois papéis diferentes

- **Firestore** (`firebase-admin`) é a fonte principal de dados hoje:
  clientes, tarefas, credenciais, usuários da ferramenta (`app_usuarios`),
  feed, modelos de rastreador/comando, etc.
- **Banco relacional** (Postgres em produção / SQLite local em dev, via
  SQLAlchemy + Alembic — `models.py`, `db_sql.py`) roda **em paralelo**, só
  para:
  - `log_auditoria` + `log_auditoria_mudanca`: log de auditoria imutável.
  - `historico_cliente`: timeline curada do cliente. Só as linhas de
    tarefa (`tipo="tarefa"`) são lidas por uma tela:
    `GET /api/clientes/<id>/historico-tarefas` (`tarefas_sql.
    listar_historico_cliente`, só leitura) filtra pelos títulos de
    `MOMENTOS_HISTORICO_TAREFA` (criada, concluída, cancelada, reaberta,
    vinculada, desvinculada), devolve o título atual da tarefa (ou o
    `log_auditoria.entidade_nome`, se excluída, com `tarefa_existe=false`)
    e `criado_em` ISO em UTC, mais `pode_abrir` por item (tarefa vinculada
    a este cliente, pública, ou a pessoa da sessão criou/é responsável). Consumida pelo Histórico > Detalhado da
    Ficha (`sinteticosTarefas` em `frontend/src/telas/ficha/historicoDados.ts`).
    Concluir/cancelar grava a descrição/motivo em `descricao`; trocar o
    cliente na edição grava "Desvinculada do cliente" sob o antigo e
    "Vinculada ao cliente" sob o novo (`_registrar_troca_de_cliente`,
    `rotas/equipe.py`). Os títulos são a chave da leitura: renomear um
    deles exige migrar as linhas antigas.
  - `objetivo_templates` / `objetivo_template_itens` e
    `cliente_objetivos` / `cliente_objetivo_itens`: modelos globais e cópias
    independentes por cliente. A revisão Alembic
    `0a9ef9c2b741` cria as tabelas e migra os objetivos JSON antigos para
    objetivos sem sub-atividades, mantendo a coluna legada intacta.
  - `usuarios`: modelo já pronto para os logins da ferramenta, mas **ainda
    não ativo** — `app.py` continua lendo/escrevendo login em
    `app_usuarios` no Firestore até o Postgres do servidor da empresa
    existir em produção (hoje produção é só Render, sem Postgres
    provisionado lá).
- `cliente_projetos` / `cliente_projeto_etapas` (2026-12, revisão
  `b7e3d1f9a2c4`): projetos do cliente (N por cliente, FK `clientes.id`
  CASCADE) e suas etapas (FK do projeto, CASCADE). Acesso em
  `projetos_sql.py`; regras nas rotas `/api/projetos` e
  `/api/clientes/<id>/projetos...` (`rotas/migracao.py`). Progresso, prazo vencido e
  sem movimentação são calculados na hora (nunca gravados);
  `atualizado_em` é carimbado em qualquer mudança do projeto ou das
  etapas. Escrita em projeto encerrado é barrada num `before_request`
  (`_bloquear_escrita_em_projeto_encerrado`, mesmo estilo da trava da
  migração), exceto `/reabrir` e o DELETE do projeto (só adm).
  Rastro: `registrar_acao(entidade_tipo="projeto")`, com o título legível
  em `log_auditoria.metadados["titulo"]` (parâmetro `metadados` de
  `registrar_acao`), lido por `GET .../projetos/<pid>/historico`; marcos
  em `cliente_eventos` (setor CS, `origem_tipo="projeto"`).
  `historico_cliente` também recebe a linha de projeto, mas nenhuma tela
  a lê.
- Os IDs entre os dois bancos (`cliente_id`, `usuario_id`, `tarefa_id`) são
  referências soltas (string), não FK de verdade — FK real só existe dentro
  do próprio banco relacional.
- Arquivo anexado (foto de perfil, documentos do cliente) fica em base64 numa
  **tabela própria** (`usuario_foto`, `cliente_documentos`, `feed_post_imagens`, `flag_anexos`), nunca como coluna
  na tabela principal (`usuarios`, `clientes`) — assim listar/buscar o
  registro principal não carrega o blob, só quem busca o anexo em si paga
  esse custo. FK de verdade (`ON DELETE CASCADE`) liga o anexo ao registro
  principal.
- `DATABASE_URL` não definida → cai para SQLite local (`local_dev.db`), sem
  exigir infraestrutura para rodar/testar localmente.

## Objetivos de Implantação

- `objetivos_sql.py` consulta templates com seus itens ordenados e consulta
  objetivos apenas para o cliente aberto na Ficha; a listagem geral de
  clientes não carrega as tabelas de sub-atividades.
- A criação a partir de template grava uma cópia dos textos e ordem no
  objetivo do cliente. A FK de origem é apenas referência, com `ON DELETE
  SET NULL`; remover ou editar o template não altera cópias já existentes.
- `feito` do objetivo é derivado das sub-atividades quando há etapas. Para
  objetivos sem etapas, `feito` permanece editável, compatível com os
  objetivos antigos.
- `GET /api/objetivos-templates` lista modelos para usuários autenticados;
  criar, editar e excluir exige perfil `adm` também no backend. A edição de
  objetivos da implantação exige perfil operacional (não `visualizacao`).
- O downgrade da revisão `0a9ef9c2b741` é bloqueado intencionalmente: o JSON
  legado não representa a hierarquia sem perda de dados.
- **Objetivo universal "IMPLANTAÇÃO"** (`ObjetivoTemplate.universal`/
  `ClienteObjetivo.universal`, migração `44240710c2b8`): só um template pode
  ter `universal=True` (seed da migração, protegido contra exclusão em
  `objetivos_sql.excluir_template`). Cópia automática pro cliente em
  `clientes_sql.criar_cliente` (depois do commit da criação do cliente, numa
  segunda transação — não é atômico com a criação do cliente, mesmo padrão
  de `registrar_acao` já usado no resto do projeto) via
  `objetivos_sql.criar_objetivo_universal_para_cliente`, idempotente. Só
  clientes criados depois dessa migração recebem — sem backfill retroativo
  (decisão explícita, ver `docs/HISTORICO_DECISOES.md`).
- **Impedimentos** (`impedimentos_sql.py`, tabela `cliente_objetivo_impedimentos`,
  migração `b4fe5b856939`): CRUD sem exclusão (só edita/resolve/reabre).
  `prazo_ajustado_dias` é calculado em `objetivos_sql._objetivo_dict` a
  partir dos impedimentos pré-carregados em lote por
  `impedimentos_sql.listar_impedimentos_por_objetivos` (evita N+1 query em
  `listar_objetivos`); a mescla de intervalos sobrepostos está em
  `impedimentos_sql.dias_impedimento_objetivo`. Rotas em `rotas/implantacao.py`:
  `/api/clientes/<id>/objetivos/<id>/impedimentos` (listar/criar) e
  `/api/impedimentos/<id>` (`PUT` editar, `/resolver`, `/reabrir`).

- **Jornada de ativação**: `cliente_ativacao` existiu por um dia e foi
  removida (migração `24e683c0ce3a`, tabela nunca teve dados reais) — as
  métricas viraram sub-atividades do checklist do objetivo universal (ver
  `docs/DOCUMENTACAO_FUNCIONAL.md` e `docs/HISTORICO_DECISOES.md`).
  `objetivos_sql.atualizar_checklist_universal_ativacao()` fez a correção
  pontual (rename + 2 itens novos) no template e em todo `ClienteObjetivo`
  universal já existente — idempotente, não precisa rodar de novo.

- **Diagnóstico de prontidão** (`diagnostico_sql.py`, tabela
  `cliente_diagnostico_prontidao`, migração `3c1f3fccee31`): 1:1 com
  `Cliente`, campos booleanos nullable (`None` = não avaliado, diferente de
  `False`). Classificação (`pronto`/`parcial`/`nao_preparado`/`incompleto`/
  `nao_avaliado`) e nota (só com as 6 respostas) calculadas em `diagnostico_sql._classificar`, nunca
  persistidas. Rota única `GET/PUT /api/clientes/<id>/diagnostico-prontidao`;
  `salvar` devolve também as mudanças para a auditoria e não grava se nada
  mudou. Na Ficha: `DiagnosticoImplantacao.tsx` + `diagnostico.ts`.

- **Churn do cliente** (`cliente_churn`, migração `f1c7d3a9e204`): 1:1 com
  `clientes` (`ON DELETE CASCADE`); sem linha = cliente ativo. Guarda só o
  que é do cancelamento (data de saída "AAAA-MM-DD", tipo, 4 motivos,
  `boleto_valor`, quem registrou e quando); o resto vem do Cliente.
  `clientes_sql._filtro_ativo()` é o filtro único de "cliente ativo" usado
  nas contagens e listas; contagens históricas (tempo médio de implantação,
  implantações iniciadas no período) não usam. `listar_clientes` devolve
  `em_churn` pras telas de lista esconderem. `listar_churns` devolve as
  linhas no mesmo formato de `_linha_churn_para_dict` (planilha), e
  `/api/churn` junta as duas fontes.

- **Comentários do Histórico → Detalhado** (`cliente_comentarios`,
  migração `a7d2e5c9f318`, funções em `cliente_eventos_sql.py`): tabela
  própria, separada de `cliente_eventos` (acontecimentos), pra que nenhum
  consumidor de `/api/clientes/<id>/eventos` (Timeline, abas por setor,
  `recalcular_ultima_acao`) precise filtrar
  comentário. Rotas `GET/POST /api/clientes/<id>/comentarios` e
  `DELETE /api/clientes/<id>/comentarios/<cid>` (POST/DELETE com
  `requer_operador`; excluir só autor ou `adm`). Autor vem da sessão;
  `criado_em` é UTC e sai com offset (`+00:00`) pro navegador converter.
  No front, `renderFichaChat` aceita comentários opcionais e intercala com
  os acontecimentos (no mesmo dia, acontecimentos primeiro).
  - **Nota → acontecimento (2026-12-15, migração `c3a7e5d1f9b2`):**
    colunas `evento_id` (FK `cliente_eventos.id`, `ON DELETE SET NULL`,
    `UNIQUE uq_cliente_comentarios_evento_id`), `editado_em`, `editado_por`.
    `listar_comentarios` não devolve nota com `evento_id`; `listar_eventos`
    acrescenta `nota_id`, `nota_autor_nome`, `nota_autor_id`,
    `nota_criado_em` (e `origem_tipo`). Rotas (todas `requer_operador`,
    404 se a nota/evento não for do cliente):
    `PUT .../comentarios/<cid>` (autor ou `adm`),
    `POST .../comentarios/<cid>/transformar` (mesmos campos de
    `_dados_implantacao_evento`; cria o evento e liga a nota na mesma
    sessão, `with_for_update`; já ligada ou corrida no UNIQUE = 409) e
    `POST .../eventos/<eid>/voltar-nota` (descrição vira texto se
    preenchida; apaga o evento e recalcula a última ação na mesma sessão —
    `_recalcular_ultima_acao(sessao, id)`). `excluir_evento` solta o
    vínculo explicitamente (além do `SET NULL`). `cliente_eventos.registrado_em`
    (migração `d5b9f2a7c3e1`, default `_agora`, nulo nos antigos) sai em
    `/eventos`; o front usa em `horaOrdemEventoChat`.
  - **Front (React desde 2026-12-21, ver "Ficha do cliente" em "Telas
    React"):** funções puras (eventos sintéticos, filtro por
    tipo/setor/tag/período, painel Hoje/7 dias, agrupamento de
    atendimentos, leitura do texto do Radar, estado dos filtros por
    cliente, layout da Timeline) em `frontend/src/telas/ficha/historicoDados.ts`;
    testes em `historicoDados.test.ts`. Notas e acontecimentos ficam no
    store `registros.ts`; mudança passa por `registrosMudaram(clienteId)`
    (no JS antigo, o shim `fichaRegistrosMudaram`), que recarrega e avisa
    painel, contador, Detalhado e Timeline.

## Autenticação (duas camadas, não confundir)

1. **Login da ferramenta** (`app_usuarios`/`usuarios`): quem pode usar este
   sistema internamente, com perfil (`adm`/`analista`/`visualizacao`), que
   é o que controla permissão, e três colunas separadas: `area`, `subarea`
   (opcional) e `cargo` (só informativo por enquanto). Os valores válidos
   ficam em `AREAS_USUARIO` (área → subáreas) e `CARGOS_USUARIO` no
   `rotas/comum.py` (chegam ao frontend por `dadosApp().equipeRegras`). A validação passa por
   `_ler_area_subarea_cargo`: valor antigo fora da lista é mantido enquanto
   ninguém o troca, e subárea que não pertence à área é descartada.
   **Carteira e supervisão (2026-12-05):** `usuarios.tem_carteira` +
   `usuario_carteira_fases(usuario_id, fase)` e
   `usuario_supervisao_fases(usuario_id, fase)` (PK composta, CHECK na
   fase). Fases = `usuarios_sql.FASES_EQUIPE` (implantacao, onboarding,
   ongoing). Regras em `usuarios_sql.validar_atribuicoes`: só CS e
   Comercial têm carteira; só CS tem fases e supervisão; CS com carteira
   precisa de ≥1 fase. Lista de responsável por carteira:
   `/api/app-usuarios/opcoes?carteira=CS&fase=<fase>` ou `?carteira=Comercial`.
   Filtros por responsável: `/api/responsaveis-filtro?tipo=cs|comercial`
   (`usuarios_sql.nomes_responsaveis_filtro`) = ativos com carteira da área
   + `csm_nome`/`implantador_nome` ou `vendedor_nome` de todos os clientes
   + valores de/para da auditoria de cliente (`log_auditoria_mudanca`,
   campos csm/implantador/vendedor). No front, `popularFiltroResponsaveis`.
   `subarea` removida (migração `f6b2d8e4a1c7`); supervisão só pra área CS
   com cargo `Supervisor` (`usuarios_sql.CARGO_SUPERVISOR`).
   **Perfis de acesso por aba (2026-12-09, etapa 1):** ver seção própria
   "Perfis de acesso por aba". O `perfil` continua controlando as ações.
2. **Credencial SSX do cliente**: sessão/login na plataforma de rastreamento
   real (`BASE_URL = https://integration.systemsatx.com.br`), usada para
   autenticar operações (importação, consulta, comando) em nome de uma
   central específica.

## Integrações externas

- **API da SSX** (`BASE_URL`) — importação de cadastros, consultas,
  autenticação em nome do cliente.
- **Verificação de comunicação na Migração** — as listas de unidades
  monitoradas/desatualizadas são cruzadas pelo `IdTracker` (`Tracker` na
  resposta da SSX), diretamente com `id_equipamento` da ficha, sem usar
  `TrackerIntegrationCode` nem placa. Veículos sem `id_equipamento` não são
  correspondidos ou confirmados; confirmações históricas desses registros
  também são limpas ao recalcular a lista. Cada lista é consultada uma vez por
  verificação.
- **Timeouts de consultas SSX em migrações grandes** — Vehicle/List,
  Tracker/ListTrackerModel e as duas listas de comunicação usam timeout de
  leitura de 120 segundos e uma repetição em falha de rede ou gateway
  transitório (502/503/504). Outros endpoints mantêm o timeout padrão de 20
  segundos. A tela informa que a operação pode levar alguns minutos, limita o
  polling a 10 minutos e os jobs registram erros inesperados para não ficarem
  presos em `rodando`.
- **Sincronização de veículos SSX** — consulta `Vehicle/List` e
  `Tracker/ListTrackerModel`; resolve `IdModelTracker` para `TrackerModel` e
  grava o nome retornado no campo local `equipamento`. Para veículos sem
  código de integração, usa a placa como último critério para casar registros
  já existentes. Prévia e resultado ficam em `migracao_ssx_sync_jobs` por até
  sete dias, em vez de depender da memória do processo; aplicar a prévia e
  marcá-la como aplicada ocorre na mesma transação e é idempotente. A tela
  limita a 50 detalhes de cada tipo, mantendo os totais completos.
- **Planilha de veículos** — a listagem não recalcula nem grava a migração
  durante um GET. A interface mantém os dados para busca/filtros, mas monta
  somente 100 linhas por página para evitar milhares de controles no DOM.
- **Contagem da Migração** — `migracoes_sql.normalizar_status_veiculo`
  define `Sem rastreador` quando `id_equipamento` está vazio (e retorna para
  `Aguardando` ao preencher o ID, exceto quando o status é `Cancelado`).
  `Sem rastreador` e `Cancelado` são excluídos dos totais e percentuais; as
  linhas permanecem armazenadas e disponíveis na tabela.
- **SMS Market** — envio de comando em massa aos rastreadores.
- **API externa (saída)** (`rotas/api_externa.py`) — outros sistemas
  internos da Systemsat leem o cadastro de clientes deste sistema. Somente
  leitura, sem sessão de usuário, autenticada por chave
  (`Authorization: Bearer <chave>` ou `X-API-Key: <chave>`). Uma chave
  ativa por sistema consumidor; o nome aparece no log de cada chamada.
  Duas origens de chave, **as duas valem**:
  - **Banco** (tabela `api_chaves`, `api_chaves_sql.py`, desde 2026-12-09):
    criadas e revogadas em Configurações → Integrações → API → Chaves. É o
    caminho definitivo.
  - **Variável `API_EXTERNA_CHAVES`** (`nome:chave,nome2:chave2`): só na
    transição, até as chaves dela serem recriadas na tela. Depois, a
    variável é apagada no Render.

  A API fica **ligada se houver pelo menos uma chave ativa** em qualquer das
  duas origens; sem nenhuma, responde 503. Se o mesmo nome existir no banco e
  na variável, as duas chaves funcionam (a tela avisa) até o par sair da
  variável. Endpoints (v1):
  - `GET /api/externa/v1/clientes` — clientes ativos, ordenados por nome.
    Filtros opcionais: `fase=implantacao|onboarding|ongoing` e
    `incluir_churn=1`.
  - `GET /api/externa/v1/clientes/<idcentral>` — um cliente, inclusive
    cancelado (`em_churn: true`).

  Campos do contrato: constante `clientes_sql.CAMPOS_API_EXTERNA` (campo,
  tipo, descrição, extrator) — **fonte única**: a API monta a resposta a
  partir dela e o painel de documentação lista dela. Hoje: id, idcentral,
  codigo_idcentral, base_ssx, nome, cnpj, estado, cidade, data_entrada,
  fase, fase_rotulo, tem_implantacao, implantado, implantado_em, csm,
  implantador, vendedor, em_churn, ultima_atualizacao. O contrato é
  separado do `_cliente_para_dict` interno de propósito: mudar a tela não
  pode quebrar quem consome. Campo novo só se acrescenta; renomear ou
  remover exige `/v2`. Ficam fora: valores financeiros, contato do decisor,
  dados crus da planilha de CS e marcos.

  Segurança: chave comparada com `hmac.compare_digest` (contra todas as
  chaves, sem sair no primeiro acerto; no banco, compara o SHA-256 recebido
  com o de cada chave ativa); o log registra método, caminho (sem query
  string), o NOME do sistema e a origem (banco/variável), nunca a chave; mensagens de erro não
  ecoam a chave recebida; resposta com `Cache-Control: no-store`.
  `app.exigir_login_app` libera do login só o prefixo exato `/api/externa/`
  (`api_externa.PREFIXO`); a proteção é o `before_request` do blueprint.
  Por isso **nenhuma rota interna pode morar nesse prefixo** — há teste que
  falha se uma rota de outro blueprint aparecer lá. Método diferente de GET
  dá 405 (o Flask responde antes do `before_request`, sem tocar no banco).
  Cliente em churn buscado pelo ID Central aparece mesmo sem
  `incluir_churn` (com `em_churn: true`); na lista, só com `incluir_churn=1`.

  Painel (blueprint `api_externa_painel`, com login e só admin, fora do
  prefixo; tela em Configurações → Integrações → API, abas
  `/configuracoes/integracoes/api/documentacao` e `/chaves`, em
  `static/js/config-integracoes.js`; `/api` sem aba redireciona para
  Documentação):
  - `GET /api/admin/api-externa` — `ligada`, `sistemas` (só NOMES, banco +
    variável, sem repetir), `base`, `fases` e `campos`.
  - `GET /api/admin/api-externa/chaves` — chaves do banco (ativas e
    revogadas) e da variável (`origem: "variavel"`, `id: null`, sem
    revogar). Cada item: nome, prefixo, quem criou e quando, último uso,
    revogação, e os avisos `tambem_na_variavel`/`tambem_no_banco`. Nunca
    devolve chave nem hash.
  - `POST /api/admin/api-externa/chaves` `{"nome"}` — 201 com `chave` (a
    ÚNICA resposta que contém a chave) e `item`; 400 nome vazio/longo
    (máx. 60); 409 já existe chave ATIVA com esse nome (sem diferenciar
    maiúsculas e espaços nas pontas).
  - `POST /api/admin/api-externa/chaves/<id>/revogar` — vale na próxima
    chamada da API (a autenticação lê o banco a cada requisição, sem cache).

  **Tabela `api_chaves`** (migração `b5d9e2a7c4f1`): `nome`, `nome_norm`,
  `hash_chave` (SHA-256 hex, único), `prefixo` (6 primeiros caracteres),
  criação (quando/quem), revogação (quando/quem, NULL = ativa),
  `ultimo_uso_em`. A chave nunca é gravada. Índice único parcial
  `uq_api_chaves_nome_ativa` em `nome_norm` só para as ativas (revogadas
  com o mesmo nome continuam na tabela, para o histórico). Gerada com
  `secrets.token_urlsafe(32)`. **Último uso:** gravado no máximo a cada 5
  minutos por chave — pula se o valor lido já é recente, e o UPDATE é
  condicional (`ultimo_uso_em <= agora - 5 min`), então vários workers não
  gravam juntos. Falha ao gravar o último uso não derruba a chamada.
  Criar e revogar entram no `log_auditoria` (`entidade_tipo="api_chave"`,
  ações `criar`/`revogar`, prefixo nos metadados).

  **Ordem do deploy desta mudança (com migração):** 1) aplicar a migração
  em produção (`... em_producao alembic upgrade head` → confere com
  `alembic current` = `b5d9e2a7c4f1`); 2) só então publicar o código (push
  na `main`). A migração só CRIA uma tabela, então o código antigo continua
  funcionando com ela já criada. O inverso quebra: código novo sem a tabela
  dá erro em toda chamada da API e na aba Chaves. (Em 2026-12-05 uma
  migração que APAGAVA coluna aplicada antes do código derrubou o app no
  ar — por isso a regra geral é: migração que só acrescenta vai antes do
  código; migração que remove vai depois, ou em outro deploy.)
- **API de Integrações do ssxdesk** (`ssxdesk_api.py`) — chamados de suporte
  do cliente, buscados pelo IdCentral (bloco "Chamados abertos" na Visão
  Geral da Ficha + sub-aba Suporte do Histórico). Chave fixa
  (`SSXDESK_API_KEY`, Bearer token), gerada em
  desk.systemsat.com.br/settings — não por usuário. Carregado pelo front em
  segundo plano, DEPOIS da Ficha já estar renderizada (rota
  `/api/clientes/<id>/chamados`): uma falha ou lentidão dessa API externa
  nunca pode atrasar a abertura da Ficha. IdCentral não é um filtro direto
  da API nem é único do lado do ssxdesk (duas empresas podem compartilhar o
  mesmo IdCentral) — o módulo resolve isso buscando todas as empresas
  (`GET /companies`, cacheado 10 min em processo) e casando pelo IdCentral
  antes de buscar os chamados (`GET /tickets?companyId=...`).
- **API REST da Wootric** (`wootric_api.py` + `wootric_sql.py`) — avaliações
  de NPS do cliente (bloco "Avaliações NPS" na Visão Geral da Ficha +
  eventos sintéticos de setor "NPS" na Timeline/Detalhado do Histórico, ver
  `sinteticosWootric` em `frontend/src/telas/ficha/historicoDados.ts`). Autenticação OAuth
  `client_credentials` (`WOOTRIC_CLIENT_ID`/`WOOTRIC_CLIENT_SECRET`, token
  Bearer cacheado em processo, ~2h de validade).

  **Persistido em tabela própria** (`wootric_avaliacoes`, ver models.py) —
  a Ficha NUNCA chama a API da Wootric na hora de abrir a tela
  (`/api/clientes/<id>/wootric` só lê do Postgres, instantâneo); quem
  alimenta a tabela é uma sincronização incremental que roda em thread de
  fundo, disparada (sem bloquear) toda vez que alguém abre uma Ficha, no
  máximo 1x a cada 5 min por worker do gunicorn (ver
  `_disparar_sync_wootric_em_segundo_plano`/`sincronizar_avaliacoes_wootric`
  em `rotas/comum.py`). Isso substituiu uma abordagem anterior que consultava a
  Wootric ao vivo a cada Ficha aberta (varredura de `/v1/end_users`,
  7-8s mesmo com cache) — ver `docs/HISTORICO_DECISOES.md`.

  IdCentral: nesta conta Wootric (confirmado consultando a API diretamente —
  mesma conta usada pelo projeto irmão `kanban_dashboard_dev`), o end_user
  NÃO tem `external_id` preenchido — o IdCentral vem no final do e-mail do
  end_user (ex. `"(SSX) contato@dominio.com - 997"`), igual ao mecanismo de
  `centralIdFromEmail` em `kanban_dashboard_dev` (`server/wootric.ts`). Esse
  código bate com `Cliente.codigo_idcentral` (mesmo fallback
  `codigo_idcentral` → `idcentral` da integração ssxdesk), não
  necessariamente com `Cliente.idcentral`.

  Sincronização via `GET /v1/responses` — diferente de `/v1/end_users`, essa
  rota já devolve o end_user (com e-mail) embutido em cada resposta, então
  não precisa varrer toda a base de end_users pra achar o IdCentral de cada
  avaliação. Incremental com cursor (`created[gte]`, timestamp da avaliação
  mais recente já salva, com 5 min de folga): cada rodada normal busca só
  o que mudou, rápido, nunca esbarra em limite de paginação. **Carga
  inicial** (tabela vazia): sem cursor, busca em ordem **decrescente**
  (mais recentes primeiro) até o teto documentado de 30 páginas/1500
  respostas da API — ordem importa aqui: a primeira versão trazia em ordem
  crescente (mais antigas primeiro) e, numa conta com anos de histórico,
  nunca chegava nas avaliações recentes dentro do teto de 1500 (bug real,
  corrigido antes de ir pra produção — ver `docs/HISTORICO_DECISOES.md`).
  **Limitação que continua existindo:** histórico mais antigo que as 1500
  respostas mais recentes da conta inteira nunca é importado — resolver de
  verdade exigiria paginação por outro eixo (ex. por end_user) ou backfill
  manual; não é um problema no dia a dia porque a sincronização incremental
  mantém tudo que importa (o que é recente) sempre em dia.
- **Notificações do sininho** (`notificacoes_sql.py`, tabela `notificacoes`,
  migração `f3a7c9d2b6e1`) — sem pop-up, só contador + painel (decisão do
  usuário, ver `docs/HISTORICO_DECISOES.md`). Frontend faz polling a cada
  60s em `/api/notificacoes` (mesmo padrão de polling de status já usado
  pelos jobs longos do projeto); sem WebSocket/SSE, decisão deliberada pra
  não introduzir infra nova num app interno sem necessidade de tempo real.

  Disparo é sempre síncrono no ponto de origem do evento (`_notificar` em
  `rotas/comum.py`), exceto dois tipos gerados por job periódico em thread de fundo —
  mesmo padrão de throttle/lock de `_disparar_sync_wootric_em_segundo_plano`,
  disparado a cada `GET /api/notificacoes`:
  - `verificar_prazos_tarefas` (limiares em `_PRAZO_TAREFAS_LIMIARES`: 3
    dias, 1 dia, no dia, e atrasada) — dedup por `notificacoes_sql.ja_existe`
    antes de criar, pra não duplicar a cada rodada do job.
  - NPS novo: dentro da própria `sincronizar_avaliacoes_wootric` (ver acima),
    usa `clientes_sql.buscar_cliente_por_idcentral_wootric` (tenta
    `codigo_idcentral` antes de `idcentral`, mesmo fallback da consulta à
    Wootric) pra achar o `responsavel_usuario_id` (CSM) a notificar.

  `_notificar`/`notificacoes_sql.criar_notificacao` nunca notifica quem
  gerou o próprio evento (`usuario_id == origem_usuario_id`). Sem
  UniqueConstraint na tabela — "comentario"/"curtida"/"mencao" podem se
  repetir legitimamente pra mesma entidade; só os tipos de job periódico
  precisam de dedup, feito em código (ver docstring de `models.Notificacao`).

  @ menção no Feed usa autocomplete no frontend (`MenuMencao` em
  `frontend/src/mencao.tsx`, reaproveita `/api/app-usuarios/opcoes`) — a publicação manda
  os ids escolhidos em `mencionados`, backend só valida que cada id existe
  (`_feed_notificar_mencionados`). Na exibição, o `@nome` vira link
  pra `/equipe/<id>` reconhecendo o texto contra a mesma lista de
  `/api/app-usuarios/opcoes` (`partesComMencoes` em
  `frontend/src/telas/feed/dados.ts`, desde 2026-12-10) — a menção não
  é gravada no banco, então nome renomeado/excluído volta a ser texto comum. Não é parse de texto livre por `@nome` de
  propósito (ambiguidade/erro de digitação não notificaria ninguém).
- **Radar — sistema do Treinamento** (`radar_api.py` + `radar_sql.py` +
  `rotas/radar.py`, 2026-12-14). API de integrações em
  `https://radar.systemsat.com.br/api/integracoes/v1` (documentação em JSON
  num `GET` nessa URL, sem chave). Decisões em HISTORICO_DECISOES
  ("Integração com o Radar").
  - **Configuração:** `RADAR_API_URL` (padrão acima), `RADAR_API_CHAVE`
    (permissões `ocorrencias:ler` e `ocorrencias:atualizar`) e
    `RADAR_WEBHOOK_SEGREDO`. Sem chave = integração desligada (a Ficha não
    chama o Radar; card some se não houver ocorrências copiadas). Sem
    segredo = webhook responde 503. Lidas a cada chamada (não no import).
  - **Cliente HTTP** (`radar_api.py`): timeout 10 s, `Authorization:
    Bearer`, nunca loga a chave. Erro `{"erro": {"codigo", "mensagem"}}`
    vira `RadarErro(status, codigo)`. 429: espera o `Retry-After` uma vez
    (teto 30 s) e desiste; 503: uma nova tentativa. Limite do Radar: 300
    req/min por chave.
  - **Vínculo:** o `idCentral` do Radar é numérico e corresponde ao
    `Cliente.codigo_idcentral`; `clientes_sql.buscar_cliente_por_codigo_central`
    tenta `codigo_idcentral` e depois `idcentral` (a Wootric usa a mesma
    função). Nunca cria cliente: sem correspondência = "sem vínculo". Pra
    consultar o Radar a partir de um cliente, só o Código IdCentral (o
    `idcentral` é o nome SSX_, que o Radar não conhece) — vazio, não chama.
  - **Webhook** `POST /api/integracoes/radar/webhook`, liberado do login em
    `app.exigir_login_app` só por esse caminho exato
    (`rotas.radar.WEBHOOK_PATH`). Lê o corpo bruto (`request.get_data()`)
    antes de qualquer parse e confere `X-Radar-Assinatura: t=<s>,v1=<hex>`
    (HMAC-SHA256 de `"<t>.<corpo>"`, `hmac.compare_digest`, recusa
    `|agora − t| > 300 s`) → 401 sem gravar nada. Responde rápido: só
    gravações no banco, nada de chamar o Radar ou outra API.
  - **Processamento** (`radar_sql.processar_evento`, o mesmo pro webhook e
    pra recuperação): log em `radar_eventos` (número do `evt_<n>` único =
    deduplicação; status `processado | ignorado | sem_vinculo | erro`);
    atualiza `radar_clientes` (última situação, só sobrescreve se o
    `atualizadoEm` for mais novo — eventos chegam fora de ordem); nos 4
    tipos de aviso cria um `ClienteEvento` (setor "Treinamento",
    `origem_tipo="radar_evento"`, `origem_id=<número>`, tag "Treinamento" ou
    "Risco de cancelamento", `data` = dia do `criadoEm` em Brasília) e as
    notificações (`radar_suspenso`, `radar_suspensao_encerrada`,
    `radar_risco_churn`, `radar_risco_churn_encerrado`, entidade "cliente")
    na mesma transação. O cliente vinculado é buscado ANTES de abrir a
    sessão de escrita (sessão aninhada na mesma conexão quebra no SQLite).
    Falha = evento gravado com "erro" e resposta 500 (o Radar reenvia); no
    reenvio o que está com "erro" é reprocessado. Entrega repetida responde
    200 com `status: "duplicado"`. `recalcular_ultima_acao` ignora
    `origem_tipo="radar_evento"`.
  - **Recuperação** (`recuperar_eventos`): `GET /eventos?depois=<maior
    número gravado>` em laço pelo cursor `proximo`, cada evento pelo mesmo
    processamento (origem "recuperacao"). O Radar guarda 30 dias. Comando
    `flask radar-recuperar-eventos`; disparo automático em thread
    (`disparar_recuperacao_em_segundo_plano`, no máximo a cada 15 min por
    processo) ao abrir a Ficha (`/radar`) e o Meu painel (`/fila`); manual
    pelo painel de Integrações (job `radar_recuperar_eventos`, `jobs_sql`).
  - **Ocorrências:** cópia local em `radar_ocorrencias` (JSON completo, com
    as atualizações). A Ficha lê só do banco (`GET /api/clientes/<id>/radar`,
    mesmo princípio da Wootric); a rota dispara em segundo plano
    `sincronizar_ocorrencias_cliente` (throttle de 5 min por cliente e por
    processo): `/centrais/{id}` + `/centrais/{id}/ocorrencias?desde=<maior
    atualizada_em_radar guardada>` com `limite=500` em páginas. Dados novos
    aparecem na próxima abertura da Ficha.
  - **Registrar atualização** (`POST /api/clientes/<id>/radar/ocorrencias/
    <oid>/atualizacoes`, `{descricao}` até 2000 ou `{id_externo}` pra tentar
    de novo): mesma permissão de quem opera (`_posso_operar`, perfil
    visualização não). Grava `radar_atualizacoes_enviadas` com
    `id_externo = crc-<uuid>` e faz commit ANTES de enviar; o Radar devolve
    201 (criada) ou 200 (`criada: false`, id já existia — nada muda).
    Sucesso: marca `enviada_em` e guarda a ocorrência devolvida. Falha: guarda
    `erro` e responde 502 (fica pendente, "Tentar de novo" reusa o mesmo
    `id_externo`). Vai pra auditoria (`registrar_acao`, acao
    `radar_atualizacao`).
  - **Painel** (`GET /api/admin/radar`, área `config-integracoes`): chave e
    segredo configurados?, URL do webhook, último evento, contagem por
    status em 14 dias e IdCentral sem vínculo (de `radar_clientes` sem
    `cliente_id`, conferindo de novo contra o cadastro).
  - **Frontend:** `frontend/src/telas/radar/` — `CardRadar` (Visão Geral),
    `ModalOcorrencias`, `TagsRadar` (cabeçalho da Ficha, usado direto pelo
    `telas/ficha/Cabecalho.tsx`) e `PainelRadar`
    (ponte `window.montarPainelRadar(container)`). No Histórico → Detalhado
    (`sinteticosRadar` em `telas/ficha/historicoDados.ts`) as ocorrências
    viram itens de leitura `sintetico-radar-<id>` (externos: fora de
    "Acontecimentos" e da Timeline); "Ver e comentar" chama
    `window.abrirOcorrenciaRadar(clienteId, ocorrenciaId, aoMudar)`
    (`telas/radar/ponte.tsx`), que abre o modal só dessa ocorrência e avisa
    o Detalhado pra recarregar. Card e tags dividem a
    mesma busca (`carregarRadar`, uma por cliente de cada vez).
- **Google Sheets/Drive API** (`planilha_migracao.py`) — geração/leitura da
  planilha de migração por cliente. Reusa a mesma credencial de service
  account do Firebase (`FIREBASE_CREDENTIALS_JSON`), só com escopo próprio.
  Módulo independente: não importa nada de `app.py`, para não criar import
  circular quando `app.py` vier a importar este módulo.

## Padrão dos Conversores

Cada tipo de cadastro (`clientes`, `veiculos`, `rastreadores`, `simcards`,
`areas`, `uo`) tem:

- Um módulo `conversor_<tipo>.py` com a lógica de transformação/validação.
- Um conjunto padronizado de rotas
  `/api/conversor-<tipo>/{campos,upload,mapear,usar-como-upload,editar,
  excluir-linha,adicionar-linha,limpar-vazias,transformar,validar,
  verificar-duplicidade,exportar}`.
- Um módulo de regras em `validador_importacao/tipo_<tipo>.py`, reutilizado
  pelo Validador de Planilha de Importação.

Ao criar um novo conversor (ex.: quando Viagens/Abastecimento/Colaboradores
saírem de "em construção"), seguir este mesmo padrão de rotas e separação de
responsabilidade — é o que mantém os conversores consistentes entre si (ver
princípio 6 da Documentação Central: interface consistente, sem reinventar
fluxo a cada tela nova).

## Jobs longos / timeout do Render

Importações e envios em massa (comando, exportação) rodam em **thread de
fundo com polling de status** (`/api/.../status/<job_id>`), em vez de manter
a requisição HTTP aberta — evita timeout da plataforma de deploy em
operações demoradas.

**Estado no banco (2026-12-09).** O status dos jobs e os arquivos entre
`/upload` e `/executar` ficam no Postgres, não mais em dicionários em memória
de cada processo (que sumiam num restart/deploy e quebravam o polling com
mais de um worker do gunicorn). Migração `c7e2a9f4d1b8`.

- **Tabela `jobs`** (`models.Job`, funções em `jobs_sql.py`): id (uuid hex),
  tipo, status (`rodando` | `concluido` | `erro` | `interrompido`), total,
  atual, sucessos, erros, logs (JSONB), resultado (JSONB: saldo,
  status_por_veiculo, resumo...), erro, usuario_id, criado_em,
  atualizado_em, concluido_em. Índice em (status, atualizado_em). Tipos hoje:
  `import`, `atalhos_exclusao`, `comando_massa`, `deletar_veiculos`,
  `associar_rastreadores`, `verificar_comunicacao_ssx`, `importacao_urs`.
- **Disparo:** `jobs_sql.criar_job(tipo, total, usuario_id)` +
  `jobs_sql.iniciar_job_em_thread(job_id, func, *args)` — roda
  `func(job_id, *args)` numa thread daemon com uma thread de heartbeat a cada
  30 s (`JOB_HEARTBEAT_SEGUNDOS`); exceção inesperada vai para o log do app e
  marca o job como `erro`. A thread nunca usa `session`: token e auth da SMS
  Market são resolvidos na requisição e passados como argumento — **nunca
  gravados em tabela**.
- **Andamento em lote:** `jobs_sql.ProgressoJob` grava no máximo a cada 1 s
  ou 20 itens, e sempre no fim (`finalizar(resultado)`).
- **Logs limitados:** todos os erros + as últimas 500 mensagens comuns por
  job. Cada entrada é `{"i": posição, "m": texto, "e": true se erro}`. No
  Postgres o append é `logs || novos` (não regrava a lista); a cada 100
  comuns além do limite, uma gravação descarta as mais antigas (SQL com
  `WITH ORDINALITY`). No SQLite (servidor local/testes) é ler-somar-gravar.
  As URs não logam linha a linha: só o resumo no fim.
- **Interrompido:** `jobs_sql.buscar` marca como `interrompido` um job
  `rodando` sem atualização há mais de 2 min (`JOB_INTERROMPIDO_APOS_SEGUNDOS`),
  com a mensagem "O servidor reiniciou durante a operação...". Os logs
  gravados até ali ficam. Toda escrita de andamento só vale com status
  `rodando`: se a thread ainda estiver viva, ela para (`JobEncerrado`).
- **Limpeza:** jobs com mais de 30 dias saem ao criar um job novo (no máximo
  1x por hora por processo).
- **Rotas de status:** mesmas URLs e mesmo JSON de antes
  (`rotas.comum.resposta_status_job`): status, atual, total, sucessos, erros,
  logs (lista de textos), `erro` quando houver e os campos de `resultado` no
  topo; 404 se o job é de outro tipo. `?logs_desde=N` (opcional) devolve só
  os logs de posição >= N; `logs_total` diz a próxima posição. A rota de URs
  mantém o formato próprio (`inicio`, `fim`, `resumo`, erro em `error`).
- **Front:** os pollings das Ferramentas usam o `acompanharJob` de
  `frontend/src/telas/ferramentas/jobs.ts` (logs_desde, para em
  `concluido`/`erro`/`interrompido`), com o `useJobMassa` de
  `importacao/Progresso.tsx` para barra e log (deixa a mensagem de erro no
  fim do log). `migracao.js` e `urs.js` tratam
  `interrompido` como erro.
- **Uploads temporários** (`models.UploadTemporario`, `uploads_sql.py`):
  id, tipo, conteudo (bytea: arquivo original) ou dados (JSON já extraído),
  usuario_id, criado_em. `consumir` lê e apaga (uso único, só o mesmo
  usuário); `ler` não apaga (validador). Tudo com mais de 1 h sai na limpeza
  feita a cada `guardar` e não é devolvido mesmo antes dela. Tipos: `import`
  (arquivo do modal de importação ou DataFrame vindo do "Importar via API"
  dos Conversores — `rotas.ssx.guardar_df_para_importacao`), `validador`,
  `comando_massa`, `deletar_veiculos`, `associar_rastreadores`,
  `import_clientes` (prévia da importação de clientes).
- A prévia da sincronização com a planilha (tipo `sync_planilha`, uso
  único) e a conversão KML (tipo `kml`, lida com `ler` porque o download
  se repete por parte/formato) também ficam em `uploads_temporarios`
  (2026-12-09), serializadas com pickle (os itens têm set/date; os bytes são
  gerados e lidos só pelo servidor, nunca vindos de upload).
- **PENDÊNCIA QUE BLOQUEIA AUMENTAR OS WORKERS DO GUNICORN:** ainda fica em
  memória de cada processo o estado dos 7 Conversores
  (`CONVERSOR_*_UPLOADS`, `rotas/conversores/estado.py`: limpa o que estiver
  parado há mais de 3h a cada planilha nova; todo acesso, a edição inclusive,
  dentro do lock de cada conversor). Com mais de um worker, a requisição
  seguinte pode cair noutro processo e não achar a planilha. **Não aumentar
  `workers`** em `gunicorn.conf.py` até esse estado também ir para o banco
  — a concorrência vem das threads.

## Ambiente de desenvolvimento local

- `scripts/dev/run_local.py` sobe o app com o banco de **produção**; só roda
  pelo atalho `scripts.dev.em_producao` (ver "Ambiente local" abaixo).
- `app.config["TEMPLATES_AUTO_RELOAD"] = True` — template é relido do disco
  a cada mudança, para não exigir reiniciar o servidor a cada ajuste de
  tela em dev.

## Scripts de migração de dados (uso único, não rotineiro)

- `scripts/migracoes_unicas/migrar_clientes.py` — copia `implantacao_clientes` para `clientes`
  (cópia aditiva, idempotente, não apaga a coleção antiga).
- `scripts/migracoes_unicas/migrar_migracao_para_clientes.py` — move `migracao_clientes` para dentro
  de `clientes/<id>/migracoes/<id>`.
- `scripts/migracoes_unicas/migrar_usuarios_para_postgres.py` — migra login de `app_usuarios`
  (Firestore) para `usuarios` (Postgres). **Não rodar em produção** até o
  Postgres do servidor da empresa existir.
- `scripts/migracoes_unicas/limpar_migracao_orfa.py` — **ação destrutiva real**: apaga da coleção
  antiga `migracao_clientes` os registros sem `idcentral` correspondente em
  `clientes`. Só atinge órfãos; nunca roda sem conferência prévia.

Esses scripts documentam fases de uma reestruturação de dados já aplicada
(ver `docs/HISTORICO_DECISOES.md`) — não são parte do fluxo normal da
aplicação.

## Organização de pastas e scripts

- Raiz: `app.py`, `models.py`, `db_sql.py` e os módulos que o app importa
  (`*_sql.py`, `conversor_*.py`, integrações `ssx*`, `wootric*`).
- `app.py`: configuração do Flask, login (`/login-app`, `/trocar-senha`,
  `/logout-app`), os hooks globais (`exigir_login_app` →
  `_bloquear_escrita_em_projeto_encerrado` →
  `_bloquear_escrita_em_migracao_encerrada`, mais o `after_request`
  `_cache_api_invalidar`) e o registro dos Blueprints. Os hooks são
  `@app.before_request`/`@app.after_request` de propósito: valem para todas
  as rotas, inclusive as dos Blueprints (um `@bp.before_request` valeria só
  para o próprio Blueprint).
- `rotas/` — as rotas, um Blueprint por assunto (07/12/2026; mapa e provas
  em `docs/MAPA_FASE1.md`, decisão em "app.py em Blueprints" no
  `HISTORICO_DECISOES.md`): `paginas` (rotas que devolvem a página),
  `usuarios`, `equipe`, `clientes`, `implantacao`, `crm`, `dashboard`,
  `migracao`, `ferramentas` e `conversores/<tipo>` (um por conversor de
  planilha). Peças usadas por mais de um assunto ficam em `rotas/comum.py`
  (Firestore, perfil e permissão, usuário atual, cache da API,
  notificações, listas de valores) e `rotas/ssx.py` (cliente da API SSX);
  as constantes de Implantação usadas fora dela ficam em
  `rotas/implantacao.py`. Regras:
  - Blueprint nunca importa do `app.py` (import circular; e no `run_local`
    o app roda como módulo à parte). Importa de `rotas.comum`,
    `rotas.ssx` ou de outro Blueprint, sem ciclo.
  - O endpoint ganha o prefixo do Blueprint: `url_for("paginas.index")`,
    `url_for('usuarios.foto_meu_perfil')`. Os do login não têm prefixo.
  - Teste que troca uma função com `patch.object` precisa trocar no módulo
    onde a rota procura o nome (ex.: `patch.object(rotas.crm,
    "registrar_acao")`), não no `app`.
  - Rota nova: entra no Blueprint do assunto; depois rodar
    `python -m scripts.dev.snapshot_rotas` (ver `tests/rotas_snapshot.txt`).
- `scripts/` — ferramentas rodadas à mão, **sempre a partir da raiz** com
  `python -m scripts.<nome>` (assim os imports de `db_sql`/`models`
  funcionam):
  - `scripts/backup_postgres.py`, `scripts/sincronizar_municipios_ibge.py`
    — manutenção recorrente.
  - `scripts/dev/` — servidor local e modo offline.
  - `scripts/migracoes_unicas/` — scripts de uso único (inclui
    `zerar_dados_cliente.py`, destrutivo).
- `backups/` — gerado localmente pelos scripts; **não vai pro git** (contém
  dados de cliente).
- CSS em `static/css/`, dividido por assunto a partir do antigo
  `static/style.css` (06/12/2026; plano e prova em `docs/MAPA_FASE1.md`,
  decisão em "Divisão do style.css por assunto" no `HISTORICO_DECISOES.md`).
  Os três templates carregam a mesma lista, em `templates/partes/estilos.html`,
  nesta ordem: `base.css` (fontes, variáveis e temas, elementos, botões,
  modais, tabelas, formulários, combobox, switch e outros componentes) →
  `acesso.css` (login e troca de senha) → um arquivo por assunto, com o
  nome do JS correspondente (`navegacao`, `crm`, `dashboard`, `implantacao`,
  `migracao`, `equipe`, `usuarios`, `quebra-string`, `quebra-string-suntech`,
  `conversores/kml`, `ferramentas` — que inclui os conversores de planilha,
  que dividem o mesmo visual —, `ficha`, `ficha-historico`, `ficha-abas`) →
  `ajustes-gerais.css` por último (barra de filtros padrão e ajustes gerais
  escritos para vencer o estilo próprio de cada tela). Dentro de cada
  arquivo a ordem das regras é a do original. **Regra nova:** vai para o
  arquivo do assunto; se for genérica mas precisar vencer regra de tela,
  vai para o `ajustes-gerais.css`. Cuidado ao mover regra entre arquivos:
  a ordem de carregamento decide empate de especificidade.
- HTML: `templates/index.html` é só o esqueleto (`<head>`, `<body>`,
  dados para o JS e as tags de script) e junta as partes com
  `{% include %}` na coluna 0 (assim a página renderizada fica idêntica):
  `templates/partes/estilos.html` (`sidebar.html` e `topbar.html` saíram
  em 23/12/2026, rodada 2b: a casca é React, montada no `#app-casca`) e
  `templates/modais/<modal>.html` (um por `overlay-…`, com o nome sem o
  prefixo). O include enxerga as mesmas variáveis (perfil), então os
  `{% if %}` por perfil continuam dentro de cada arquivo. As telas não têm
  mais template: `templates/telas/` saiu em 23/12/2026 (rodada 2a). O
  `<body>` tem só o `<div id="app-casca">` (com o aviso de build ausente,
  trocado pelo React) e os dados injetados para o frontend, entre eles
  `dadosApp().casca` (usuário, grupos visíveis da lateral, versão, link de
  sair, logos). O `#app-casca` tem `display: contents` (`base.css`): a
  lateral, a topbar e o `.app-body` continuam na grade do `<body>`. O
  login do usuário vai em `data-usuario-login` no `<body>` (Minha conta).
- Frontend: o JavaScript em `static/js/`, dividido por assunto a partir do antigo
  `static/script.js` (ver "Divisão do script.js por assunto" e as entradas
  seguintes no `HISTORICO_DECISOES.md`; o registro de cada passo e das
  faixas está em `docs/MAPA_DIVISAO_SCRIPT.md`):
  - **`static/js/` vazio desde 23/12/2026 (rodada 3):** o `nucleo.js` foi
    **apagado**. O que ainda valia foi para o React: colar data
    (hoje em `componentes/CampoCalendario.tsx`), a sessão avulsa
    da SSX em `telas/ferramentas/importacao/sessaoSsx.ts`. A ordenação
    automática de tabelas saiu (todas as tabelas são React). As
    descrições abaixo contam como eram os arquivos.
  - `static/js/nucleo.js` — base usada por todas as telas: `el`,
    `escalaUi`, `parseJsonResponse`, `USUARIO_PERFIL_ATUAL`/
    `USUARIO_ID_ATUAL`, ícone da engrenagem, colar data em
    `input[type=date]`; `criarComboboxPesquisavel`; `formatarMoedaBRL`/`formatarDataBRSimples`;
    barra de filtros padrão; fase e responsável exibidos do cliente
    (`CRM_ESTAGIO_ORDEM`, `CRM_ESTAGIO_LABELS`, `normalizarFase`,
    `emImplantacao`, `chaveFaseExibida`, `faseExibida`,
    `responsavelExibido`); `normalizarBusca` (minúsculo e sem acento) e
    `criarCampoFiltroLista` (campo "Filtrar" das barras de
    Implantação/Migração); `estado` (só a sessão avulsa da SSX:
    `autenticado` e `idcentralAutenticado`, com as pontes
    `aplicarEstadoAuth`/`window.lerEstadoAuth`, que disparam o evento
    `ssx-auth` para o React, e `atualizarStatus`, chamado na partida do app
    — não pendurar estado novo de tela nele); situação do
    cliente (`clienteUsaMarcos`, `clienteCancelado`, `diasSemAtividade`,
    `diasEntre`, `diasDesdeEntrada`); datas (`formatarDataBR`,
    `formatarHoraBR`, `dataLocalIsoDe`, `horaLocalDe`). Da rodada 2b à 3
    foi o único arquivo de `static/js/`. As cores do manual SSX
    (`CORES_SSX`) ficam no React (`conversores/dados.ts`).
  - **Casca em React desde 23/12/2026 (rodada 2b):** `navegacao.js`,
    `crm.js`, `implantacao.js`, `usuarios.js`, `ferramentas.js` e
    `inicio.js` foram **apagados** (ver "Casca (lateral, topbar)" em
    "Telas React"). As descrições abaixo contam como eram.
  - `static/js/navegacao.js` — tema escuro (`aplicarTema`), sidebar
    minimizável e grupos da sidebar, a casca da navegação (`NAV_BOTOES`,
    `resolverCaminho`, `CAMINHO_POR_TELA`, título/breadcrumb da topbar,
    Voltar da sidebar e clique na raiz do breadcrumb), busca global da
    topbar e os cliques de Central CRC, logo e botões gerais da sidebar.
    Desde a rodada 2a (23/12/2026) quem desenha as telas é o React Router:
    `irParaTela(tela, opcoes)` só calcula a URL (mesmas regras de
    permissão) e chama `window.navegarApp`; `irParaFicha` e
    `window.abrirCaminhoApp` repassam a ele. A cada mudança de URL
    (inclusive Voltar/Avançar, que o roteador trata) o roteador chama
    `aplicarRotaNaCasca` (`window.aoMudarRotaApp`), que acerta lateral,
    título, Voltar, a lateral de Configurações e a limpeza da sessão avulsa
    da SSX. A origem da Ficha vai no `state` da entrada do histórico; o
    Voltar da lateral usa o `idx` do React Router. Saíram `TELAS_NAV`,
    `montarIlhaReact`, `ILHAS_REACT_POR_SUB` e o `popstate`. O toggle
    `.menu-cabecalho` segue sem uso (ver histórico). Botões de uma área só
    ficam no arquivo da área (Projetos no `crm.js`). Feed, Equipe e Quadro
    de tarefas ficam aqui desde que o `equipe.js` foi apagado (2026-12-17),
    junto com a ponte `irParaPerfilEquipe(id)` usada pelo Feed e pela Equipe
    (React); o conteúdo do Quadro é React, montado pelo roteador com
    `window.montarQuadroTarefas`). As telas e o início do app usam esses nomes
    no carregamento, por isso este arquivo vem antes delas.
  - `static/js/crm.js` — telas do CRM: Dashboard CRM (com o mapa por
    estado), as pontes da CRM → Clientes (a tabela é React desde
    2026-12-17), os componentes de flag (modal da
    ocorrência, encerrar, nova flag, retirar do quadro; o quadro de Flags
    em si é React desde 2026-12-16), formulário de churn/cancelamento (usado também pela Ficha e pelo
    "Virou churn"), a ponte
    `abrirProjetoDoCrm` e o clique do botão Projetos da sidebar (a página
    CRM → Projetos é React desde 2026-12-17). Desde 23/12/2026 (rodada 1b,
    Ficha em React) sobrou só o cache da lista da CRM → Clientes
    (`crmClientesCache`, `guardarClientesCrmCache`, `carregarClientesCrm`),
    a ponte `abrirClientesCrmFiltrados` e o clique de Projetos da sidebar.
    Os componentes de flag, churn e `desfazerChurn` são React importados
    direto.
  - `static/js/dashboard.js` — **apagado em 2026-12-23**: o Dashboard
    inicial (indicadores, Modo TV, flags da carteira, veículos por status,
    coluna lateral e a lista dos KPIs) é React em
    `frontend/src/telas/dashboard/` (ver "Telas React"). Os dashboards de
    Implantação, Onboarding e CRM já eram React.
  - `static/js/implantacao.js` — **desde 23/12/2026 (rodada 1b)** só os
    caches das listas de clientes (Controle de Marcos e Onboarding/Ongoing:
    `carregarImplantacaoClientes`, `guardarImplantacaoClientesCache`,
    `guardarClientesFaseCache`, `recarregarListaClientesTelaAtual`,
    `churnMarcarNoCache`) e `window.listasClientesConhecidas` (a Ficha abre
    com as abas certas sem esperar a API). O resto foi para
    `frontend/src/telas/config-ficha/abrirConfig.ts` e
    `frontend/src/telas/ficha/dadosFicha.ts`. Antes: a ponte do modal do cliente (`abrirModalImplantacaoCliente` monta os
    props do modal React, `frontend/src/telas/cadastro-cliente/`, desde
    22/12/2026), estados/municípios (`carregarEstadosBrasil`,
    `municipiosDoEstado`), "implantado" (`salvarImplantadoCliente`), listas
    de usuários (`buscarUsuariosOpcoes`, `popularSelectUsuariosPorArea`,
    ainda usado pelo `migracao.js`), regras dos marcos
    (`IMPLANTACAO_MARCOS*`, `nomeCompletoMarco`, `marcoAtrasado`; o
    checklist da aba Onboarding da Ficha é React desde 21/12/2026), regras de atraso/parado usadas pela
    Ficha (`clienteAtrasadoNoMarco`, `motivoAtrasoAtual`, `clienteParado`),
    e o cache da lista de clientes por fase (Ongoing). A importação de
    clientes por planilha é React desde 22/12/2026
    (`frontend/src/telas/implantacao/ModalImportarClientes.tsx`); a antiga
    linha do tempo do cliente sem IdCentral saiu no mesmo dia. O Controle de Marcos (kanban e lista) é
    React desde 21/12/2026.
    Também as regras de Implantação usadas pela Ficha e pelos dashboards
    (`IMPLANTACAO_MARCOS`, `clienteAtrasadoNoMarco`); por isso carrega antes da Ficha.
  - `static/js/migracao.js` — **apagado em 23/12/2026** (rodada 1b): a
    engrenagem da migração está em `config-ficha/abrirConfig.ts`. Antes, o que a Ficha também usava: os rótulos de
    etapa (`MIGRACAO_ETAPA_LABELS`) e as pontes do modal de configuração
    da migração (`abrirModalMigracao`, `abrirConfigMigracaoCliente`; o
    modal é React desde 22/12/2026, `frontend/src/telas/config-ficha/`).
    A tela de veículos (edição, envio de comandos, verificação de
    comunicação na SSX) é React desde 23/12/2026, em
    `frontend/src/telas/migracao/veiculos/`. O Controle de
    Migração (Kanban/lista, paralisar, adicionar, cancelar, empresa fora do
    CRM) e o Dashboard de Migração são React desde 21/12/2026 (ver "Telas
    React").
  - `static/js/equipe.js` — **apagado em 2026-12-17**: @menção, Presença,
    Equipe e as pontes do Feed foram para o React (ver "Equipe,
    Notificações, @menção e presença" na seção do frontend React).
  - `static/js/usuarios.js` — sobrou pouco (2026-12-17): menu da
    engrenagem do topbar, `mostrarConfigPainel` (sidebar de Configurações
    + montagem da tela React), item "Minha conta" do menu, cargo curto do
    topbar e `selecaoTransferencia` (seleção de clientes nas listas da
    fase, que abre `window.abrirTransferirCarteira`). Usuários, Templates,
    Integrações, Contatos ativos, Health Score, Últimas atualizações e
    Minha conta são React (ver "Configurações e Minha conta" na seção do
    frontend React). A partida do app usa `configPainelAtual` (via
    `destinoVoltar`).
  - `static/js/perfis-acesso.js`, `config-integracoes.js` e
    `contatos.js` — **apagados em 2026-12-17** (React).
  - `static/js/config-integracoes.js` — Configurações → Integrações: tela
    de escolha e áreas (urs | bases-sem-cliente | api, ver
    `CONFIG_INTEGRACOES_SUBABAS`) e o painel de documentação da API
    externa. `subAreaConfigValida` (navegacao.js) valida a área de
    Templates e de Integrações em `/configuracoes/<painel>/<área>`.
  - `static/js/quebra-string.js` e `quebra-string-suntech.js` — **apagados
    em 21/12/2026**: o Quebra-String é React (ver "Telas React").
  - `static/js/conversores/` — **vazia desde 21/12/2026**: o Conversor KML
    e os 7 conversores de planilha são React (ver "Telas React").
  - `static/js/ferramentas.js` — só os itens de Ferramentas da sidebar
    (`PREPARAR_FERRAMENTA_PARA_ABRIR`, que limpa conversor/Atalhos ao abrir
    pelo menu). A tela (cards e sub-telas) é rota React desde 23/12/2026
    (`frontend/src/roteador/TelaFerramentas.tsx`); Viagens e Abastecimento
    ainda são só o aviso "Em construção".
  - **Ficha do Cliente em React desde 23/12/2026 (rodada 1b):**
    `frontend/src/telas/ficha/tela/`. `estadoFicha.ts` é o store (cliente
    aberto, cache por IdCentral, aba, abas do cliente, cargas em segundo
    plano de chamados/Wootric/URs/Health, visão da aba Projetos, sub-aba da
    Migração) com `carregarFicha`, `irParaAba`, `podeSair` (rascunhos de
    descrição, objetivos, marcos, cadastro e churn) e as ações que mexem na Ficha toda.
    `TelaFicha.tsx` desenha cabeçalho, barra de abas (`BarraAbasFicha.tsx`,
    com o "Mais ▾" medido por ResizeObserver) e a aba aberta, montando os
    props com `dadosFicha.ts`. `ModalListaFlags.tsx` substituiu o overlay
    `#overlay-flag-lista`. A entrada é `window.abrirTelaFicha(idcentral,
    aba)` (`TelaFicha.montar.tsx`, monta uma vez em `#tela-ficha-cliente`,
    que agora é uma `<section>` vazia); o `navegacao.js` chama por
    `quandoIlhasReactProntas`. Para o roteador antigo a Ficha expõe
    `window.fichaReact` (`podeSair`, `idcentral`, `aba`, `mostrarAba`); os
    shims `podeSairDaAbaFicha`, `idcentralFichaAberta`, `fecharPainelNotas`
    e `nomeCurtoEtapaBusca` ficaram no `navegacao.js` até a rodada 2a. Os
    stores das abas não ficam mais em `window` (`churnFicha`,
    `objetivosFicha`, `marcosFicha`, `registrosFicha`, `cadastroFicha`
    saíram): quem precisa importa. A engrenagem (contexto e barra lateral
    dos três modais, credencial SSX, "implantado", estados/municípios,
    usuários por área, novo cliente, engrenagem do Controle de Migração)
    está em `frontend/src/telas/config-ficha/abrirConfig.ts`. Apagados:
    `ficha.js`, `ficha-abas.js`, `urs.js`, `health.js`, `migracao.js`,
    `templates/modais/flag-lista.html` e as pontes
    `window.montar*Ficha`/`montarVisaoGeral`/`montarSecaoEvolucao`. As
    descrições abaixo e nas seções de cada aba contam como era até então.
  - `static/js/ficha.js` — **apagado em 23/12/2026.** Era a estrutura da Ficha do Cliente: abrir
    (`carregarFichaCliente`/`fichaClienteAtual`), abas (`mostrarFichaAba`,
    `podeSairDaAbaFicha`, overflow "Mais ▾"), Visão geral e seus slots
    (a da ficha sem cadastro, só Migração, ainda é JS) e o modal da
    credencial SSX. A ficha cadastral (aba Informações) é React desde
    21/12/2026: aqui ficam `propsInformacoesReact`/
    `montarInformacoesFichaReact` e o shim `confirmarDescartarFichaCadastro`. O cabeçalho e o Histórico são React desde 21/12/2026: aqui
    ficam só os props e as ações (`propsCabecalhoReact`,
    `montarCabecalhoFichaReact`, `montarHistoricoFichaReact`), os
    utilitários de flag (`fichaFlagAberta`, `fichaFlagsAtualizar`,
    `fichaAbrirTratativa`, `abrirListaFlagsFicha`) e os shims com os nomes
    antigos (`fichaRegistrosMudaram`, `invalidarCacheFichaTimeline`,
    `abrirModalFichaChatEvento`, `fecharPainelNotas`), que repassam ao
    React. `ficha-historico.js` e `ficha-historico-dados.js` foram apagados.
  - `frontend/src/telas/ficha/dadosFicha.ts` (23/12/2026, rodada 1a da
    parte estrutural) — as mesmas regras do `ficha.js` em funções puras e
    testadas: dados do cabeçalho (`dadosCabecalho`), da Visão Geral
    (`flagVisaoGeral`, `contatosVisaoGeral`, `marcosVisaoGeral`,
    `migracaoVisaoGeral`, `dadosCadastraisVisaoGeral`,
    `indicadoresVisaoGeral`), das Informações (`valoresCadastro`,
    `leituraCadastro`, `contatosInformacoes`, `csDaFase`), da Implantação
    (`resumoImplantacao`) e das abas (`abasDoCliente`, `abaInicial`,
    `caminhoFicha`, `ABA_POR_SEGMENTO`). Recebem `hoje` para os testes.
    Usado pela `TelaFicha` desde a rodada 1b (o `ficha.js` saiu). Na Ficha o
    cancelamento é `churn || em_churn` (`clienteCancelado` daqui), diferente
    do `implantacao/marcos.ts`, que só vê `em_churn` das listas.
  - A aba Churn da Ficha é React desde 22/12/2026
    (`frontend/src/telas/ficha/churn/`: `AbaChurn.tsx` desenha;
    `rascunhoChurn.ts` guarda o rascunho da edição fora do componente,
    salva pelo `PUT /api/clientes/<id>/churn` e exporta `podeSairChurn`).
    A `TelaFicha` monta e passa as ações que mexem na Ficha toda
    (recarregar, `desfazerChurn`, abrir a flag de origem). A
    lista de motivos vem do `GET /api/clientes/<id>/churn` (o `<select>` do
    modal antigo, de onde o JS lia, não existia mais). CSS continua em
    `static/css/ficha-churn.css`. `static/js/ficha-churn.js` foi apagado.
  - `static/js/ficha-abas.js` — **apagado em 23/12/2026** (estado em
    `ficha/tela/estadoFicha.ts`). Era o estado que sobrou das abas Projetos (visão, projeto aberto, `requisicaoProjeto`,
    recarregar depois de uma escrita) e Migração (sub-aba aberta, iniciar
    migração, recarregar a Ficha na aba). O desenho das abas Implantação,
    Migração e Projetos é React desde 21/12/2026
    (`frontend/src/telas/ficha/implantacao/`, `.../migracao/` e
    `.../projetos/`). A aba Ações é React desde 22/12/2026
    (`frontend/src/telas/ficha/acoes/`); saiu
    `templates/modais/email-boas-vindas.html`. Desde 23/12/2026 são três
    arquivos: `mensagens.ts` (lista `MENSAGENS`, textos, marcadores e links,
    só funções puras), `ModalMensagem.tsx` (modal único, rodapé conforme o
    canal) e `AbaAcoes.tsx` (percorre a lista). Mensagem nova = um item em
    `MENSAGENS`. O link da pesquisa de CSAT é a constante `LINK_CSAT`. Um
    envio pelo Google entra como mais uma ação no rodapé do modal.
    **Meus templates** (23/12/2026): tabela `mensagem_templates` (migração
    `b8e4c2d7f1a9`, `usuario_id` → `usuarios`, CASCADE), regras em
    `mensagem_templates_sql.py`, rotas em `rotas/mensagem_templates.py`
    (`GET`/`POST /api/mensagem-templates`, `PUT`/`DELETE .../<id>`). O dono
    vem da sessão; template de outro = 404, inclusive para admin;
    `visualizacao` = 403; nome repetido = 409. No front: `meusTemplates.ts`
    (busca e gravação), `ModalMeuTemplate.tsx` (formulário) e, em
    `mensagens.ts`, `abrirTemplate` (template no formato do `ModalMensagem`)
    e `mensagemComoTemplate`. Mensagem padrão com `semTemplate` não pode ser
    copiada. O "⋯" é `componentes/MenuMais.tsx`. Testes:
    `tests/test_mensagem_templates.py` e `MeusTemplates.test.tsx`.
  - `static/js/inicio.js` — a partida do app: acerta a casca com a URL
    (`aplicarRotaNaCasca`) antes do React carregar e chama
    `atualizarStatus()`. A tela inicial é do React Router. Carregado por
    último; nada mais entra aqui.
  - Carregamento desde a rodada 3: no fim do `<body>` do `index.html`, só
    o build React (`{{ vite_tags() }}`, `type="module"`). Não entra arquivo
    em `static/js/`: código novo é React. Na rodada 2b eram o
    `js/nucleo.js` e o build; antes, nesta ordem,
    `js/nucleo.js`, `js/navegacao.js`, arquivos de tela (`js/crm.js`,
    `js/implantacao.js`, `js/usuarios.js`, `js/ferramentas.js`) e
    `js/inicio.js`, todos no mesmo escopo global.
  - **Regra da ordem:** código que roda ao carregar o arquivo (listener
    registrado no topo, `const x = el(...)`, IIFE, chamada solta) só pode
    usar nomes de arquivos carregados **antes**. Dentro de função chamada
    depois (clique, resposta de `fetch`), pode usar qualquer arquivo — ex.:
    `irParaTela` no `navegacao.js` chama `recarregarListaClientesTelaAtual`,
    que está no `implantacao.js`.
  - **Nome no topo é único entre todos os arquivos:** `let`/`const`
    repetido em outro arquivo derruba o arquivo inteiro (SyntaxError);
    `function` repetida não dá erro, a do arquivo carregado depois vence
    em silêncio.
- Telas React (`frontend/`): ver "Telas React (frontend/)" abaixo.
- Fluxo de trabalho em dupla (branches, commits, migrações): ver
  `CONTRIBUTING.md`.

## Observações de infraestrutura

- **Endereço de produção (Render):** https://migracao-web.onrender.com —
  o deploy sai sozinho a cada push na `main`. A API externa fica em
  https://migracao-web.onrender.com/api/externa/v1. Para confirmar que a
  versão nova já está no ar sem login, baixar um arquivo de
  `/static/js/` que a mudança alterou e procurar um trecho novo.
- `FIREBASE_CREDENTIALS_JSON` é obrigatória (conteúdo da service account,
  via variável de ambiente — não arquivo), tanto local quanto em produção.
- `SSXDESK_API_KEY` é opcional: sem ela, o bloco de chamados da Ficha
  simplesmente mostra "não foi possível carregar" (ver `ssxdesk_api.py`) —
  não derruba o resto do app.
- `API_EXTERNA_CHAVES` é opcional e **só de transição**: as chaves dela
  continuam valendo ao lado das criadas na aba Chaves. Quando todos os
  sistemas estiverem com chave da tela, apagar a variável no Render. Sem
  chave ativa em nenhuma das duas origens, a API externa responde 503.
- `RADAR_API_URL`/`RADAR_API_CHAVE`/`RADAR_WEBHOOK_SEGREDO` (2026-12-14)
  são opcionais: sem chave a integração com o Radar fica desligada; sem
  segredo o webhook responde 503. Ver "Radar — sistema do Treinamento".
- `WOOTRIC_CLIENT_ID`/`WOOTRIC_CLIENT_SECRET` são opcionais, mesmo padrão:
  sem elas, o bloco "Avaliações NPS" da Ficha mostra "não foi possível
  carregar" (ver `wootric_api.py`) — não derruba o resto do app.
- Versões de `google-cloud-firestore`, `google-api-core`, `grpcio`,
  `google-auth` e `protobuf` estão **fixadas deliberadamente** em
  `requirements.txt` — uma atualização automática dessas libs já quebrou
  produção com erro "Invalid database id (default)". Não atualizar essas
  libs sem testar a aplicação de ponta a ponta.

## Sistema de design (2026-12-23)

Especificação visual única do CRM, com modo claro (`:root`) e escuro
(`:root[data-theme="dark"]`). Tudo sai das variáveis no topo de
`static/css/base.css`; regra nova usa a variável, nunca a cor direta.

As cores moram nas variáveis `--crm-*`. Os nomes antigos (`--cinza-*`,
`--painel`, `--superficie`, `--brand*`, `--danger*`...) são apelidos delas.

| Neutros (Slate) | Claro | Escuro | Apelido |
|---|---|---|---|
| `--crm-bg` | `#FFFFFF` | `#0B1320` | `--fundo-pagina` |
| `--crm-surface` | `#F8FAFC` | `#0F1828` | `--card` (cards, KPIs) |
| `--crm-header` | `#F8FAFC` | `#131F33` | `--superficie` |
| `--crm-panel` | `#FFFFFF` | `#142033` | `--painel-conectado` |
| `--crm-surface-muted` | `#F1F5F9` | `#0B1320` | `--rebaixado` |
| `--crm-surface-hover` | `#E2E8F0` | `#111C2E` | `--aba-hover` |
| `--crm-pill-active` | `#FFFFFF` | `#1C2B42` | `--pill-ativo` |
| `--crm-border` / `-strong` | `#E2E8F0` / `#CBD5E1` | `#1E293B` / `#334155` | `--cinza-200` / `-300` |
| `--crm-text` / `-secondary` / `-muted` | `#0F172A` / `#475569` / `#64748B` | `#F1F5F9` / `#CBD5E1` / `#94A3B8` | `--cinza-900` / `-700` / `-500` |

`--painel` (modais, campos, lateral) é `#FFFFFF` no claro e `#0F1828` no
escuro. Texto `-muted` só sobre branco ou `#F8FAFC`; sobre cinza, usar
`-secondary`.

| Significado | Quando usar |
|---|---|
| `--crm-marca-*` (teal) | ação principal, aba ativa, seleção, filtro ligado, foco |
| `--crm-info-*` (azul) | link e aviso informativo; nunca seleção |
| `--crm-sucesso-*` (verde) | no prazo, concluído, melhora |
| `--crm-atencao-*` (âmbar) | pendência, yellow flag; une amarelo e laranja |
| `--crm-perigo-*` (vermelho) | erro, atraso, red flag, ação destrutiva |
| `--crm-migracao-*` (violeta) | só o módulo e a etapa de Migração |

Cada um tem `-bg`, `-border` e `-text` (selo e aviso usam os três juntos),
`-solid` (botão, barra, ponto) e `-ink` (texto sobre o `-solid`). A marca tem
ainda `-accent`, para filete e ícone. No claro, branco sobre `sucesso-solid`
(3,3:1) ou `atencao-solid` (3,2:1) não atinge 4,5:1: se houver texto em cima,
o fundo é o `-text`.

**Fora do padrão, de propósito:** login, séries de gráfico (`--azul`,
`--violeta`, `--mig-serie-*`, `.fase-*`), avatares (`--avatar`), etiquetas do
Histórico, verde do WhatsApp, black flag e as 13 cores de ícone dos
conversores.

- Alturas: `--btn-h` 36px, `--btn-h-sm` 28px, `--btn-h-lg` 44px,
  `--btn-h-icon` 32px. São px de CSS: na tela aparecem em 90%
  (`--ui-zoom`).
- Raios: `--radius`/`--btn-radius` 8px (controles), `--radius-lg` 12px
  (cards e painéis), 999px (switch, chip, contador).
- Transição: `--transicao` (150ms). Código e IDs: `--fonte-mono`
  (JetBrains Mono, em `static/fonts/`).

## Componentes de abas (2026-12-01; dois estilos desde 2026-12-16)
Dois componentes React (`frontend/src/componentes/Abas.tsx`). As versões do
JS antigo (`construirAbasNavegador`/`construirAbasSimples` no `ficha.js`)
saíram em 2026-12-21, quando ficaram sem uso. A barra de módulos da Ficha
é React desde 23/12/2026 (`ficha/tela/BarraAbasFicha.tsx`), com as mesmas
classes do HTML fixo que existia em `templates/telas/ficha-cliente.html`.
Não criar barra de abas à mão — mudança de visual vai no componente e vale
para todos.

- **Navegador / fichário:** `<AbasNavegador>`; classes `.ficha-subabas-navegador`/`.ficha-subaba`
  (`ficha.css`). Altura 36px, texto 12px e ícone 17px, 4px entre abas, inativas em cinza com borda,
  ativa branca "colada" no painel com filete superior de 2px em `--crm-marca-accent`,
  foco por teclado em teal suave, contador em pílula âmbar. **Onde:** Ficha
  do cliente (abas de módulo e as subabas de dentro dela) e as que já o
  usavam (área API de Configurações).
- **Simples / sublinhadas:** `<AbasSimples>`; classes `.abas-simples`/`.aba-simples` (`base.css`).
  24px entre abas, sublinhado de 2px em `--crm-marca-accent` na ativa, ícone na cor da
  marca, contador em pílula (teal na ativa). **Onde:** telas CRM → NPS
  (Notas | Indicadores) e Contatos (Lista | Cobertura de Base).
- **Parâmetros:** `abas` = `{valor, rotulo, icone?, contador?, desabilitada?}`, mais
  `valor`, `aoMudar`, `rotulo` (aria-label) e `idPainel` (aria-controls). No
  React, setas/Home/End trocam de aba (pulando a desabilitada) e só a ativa
  entra no Tab.
- **Tag de status:** sempre `<Tag>` (`frontend/src/componentes/Tag.tsx`, CSS
  em `static/css/tag.css`, 2026-12-28), com o tom e o texto vindos de
  `frontend/src/statusTag.ts` (`<Tag {...tagDaFlag(f.nivel)} />`). Tons:
  neutro, info, marca, sucesso, atencao, perigo e critico (só Black Flag). `solido` só
  com perigo, para cliente cancelado. `aoClicar` transforma em botão. Fora do
  React, as mesmas classes (`tag tag--pequeno tag--perigo`). Migradas: só as
  flags da Ficha, de Flags e do Meu painel; as outras telas ainda têm as
  classes antigas. Filtro clicável é o `Chip`, não a Tag. Texto de flag montado no
  Python usa `flags_sql.NIVEL_PARA_CAMPO_CLIENTE`, com os mesmos nomes.
- **Alternador (segmentado):** sempre `<Segmentado>`
  (`frontend/src/componentes/Segmentado.tsx`), com `icone`, `contador`, `cor` e
  `pequeno` opcionais. Histórico, Projetos, Anotações, NPS, App
  Personalizado e Visão geral tinham o seu à mão até 2026-12-23.
- O `Segmentado comoAbas` fica para alternâncias pequenas dentro de um
  cartão (ex.: mapa do Dashboard CRM).

## Componente de botões (2026-12-02)

Padrão único vindo do Stitch (projeto 2870052751203256181, tela "Sistema
Unificado de Botões — Systemsat CRM"). Definido no topo de
`static/css/base.css` (bloco "Sistema Unificado de Botões"). Todo botão novo
usa **um papel + modificadores**, nunca classe de cor avulsa.

O "+" dos botões de adicionar/criar é o `<IconeMais />` (`Botao.tsx`), nunca
um "+" digitado no texto (padrão confirmado por Duda em 2026-12-23).

| Papel | Quando usar |
|---|---|
| `.btn-primary` | Faz/conclui (Salvar, Enviar, Importar). **1 por tela ou modal.** Teal `--brand`. |
| `.btn-secondary` | Navega/auxilia/desiste (Fechar, Cancelar, Limpar). Branco com borda. |
| `.btn-danger` | Destrutiva (Excluir). Vermelho. |
| `.btn-danger-outline` | Destrutiva leve ou "seguir mesmo assim" (Remover documento, Baixar tudo mesmo assim). |
| `.btn-ghost` | Ações discretas repetidas em listas/cards. |
| `.btn-add-inline` | "+ Adicionar …" dentro de listas/detalhes. O "+ Adicionar" principal de uma tela é `.btn-primary` com ícone. |
| `.btn-add-icon` | Adicionar só com ícone (usar com `.btn-icon`). |

Modificadores: `.btn-sm` (28px), padrão 36px, `.btn-lg` (44px), `.btn-icon` 32px
(quadrado), `.btn-block` (largura total — login e modais estreitos). Todos os
papéis já trazem a base (Inter 13px, raio 8px, `width: auto`, `margin: 0`,
estados de hover/foco/clique/desabilitado); `.carregando` mostra cursor de
espera.

Escala centralizada em variáveis no `:root` (`--btn-h`, `--btn-h-sm`,
`--btn-h-lg`, `--btn-px*`, `--btn-fs*`, `--btn-radius`, `--btn-icone`).
Padrão de 36px desde 2026-12-23 (antes 32px; ver "Sistema de design"), a
mesma altura dos campos e filtros da plataforma — mudar a escala é só mexer
nessas variáveis, nunca em regra de contexto.

- Botão direto dentro de `<form>`/`.modal-body` ganha `margin-top: 13px`
  automático; dentro de `<td>` fica compacto (28px).
- Removidas: `.btn-aviso-risco`, `.btn-aviso-erro-cancelar`,
  `.btn-adicionar-linha`, `.btn-adicionar-inline`, `.btn-documento-remover`.
- Ainda existem estilos de contexto antigos (`.xxx .btn-primary { padding… }`)
  que só ajustam tamanho; podem ser trocados por `.btn-sm` aos poucos.

## Base dos campos de texto (2026-12-05)

Topo de `static/css/base.css`: uma regra-base de elemento para `input` de texto
(text/search/date/tel/number/email/password), `select` e `textarea` — borda
`--cinza-300`, raio 8px, fonte 0.8rem herdada do app (`font-family: inherit`),
fundo `--painel`. `input`/`select` têm 36px de altura (`--btn-h`); `textarea` tem altura
livre (mín. 64px, redimensiona só na vertical). Campo novo não precisa de CSS
próprio para ter o visual padrão; regra de contexto só para o que for
realmente diferente (ex.: composer de comentário sem borda).

## Componente de barra de filtros (2026-12-23)

Filtro de página é componente: `frontend/src/componentes/Filtros.tsx` e
`PeriodoFiltro.tsx`, com o visual no bloco "Barra de filtros" de
`static/css/ajustes-gerais.css`. A tela só declara os filtros; não escreve
CSS de filtro nem controla destaque, contador, chips ou "Limpar filtros".

```tsx
<BarraFiltros acoes={<button className="btn-primary">…</button>}>
  <BuscaFiltro rotulo="Buscar" valor={busca} aoMudar={setBusca} placeholder="Nome" />
  <SelectFiltro rotulo="CS" valor={cs} aoMudar={setCs} opcoes={opcoes} placeholder="Todos" />
  <SwitchFiltro rotulo="Acompanhamento" texto="Só as que acompanho" ligado={so} aoMudar={setSo} />
  <PeriodoFiltro valor={atalho} atalhos={ATALHOS} padrao="esseAno" … de={<CampoCalendario modo="mes" …/>} ate={<CampoCalendario modo="mes" …/>} />
  <CampoFiltro rotulo="Visualização"><Segmentado …/></CampoFiltro>
</BarraFiltros>
```

- **Estrutura:** título "Filtros" + contador à esquerda; "Limpar filtros" e as
  `acoes` da tela (contagem, atualizar, adicionar) à direita; embaixo, o card
  com os campos e, com 1+ filtro ativo, a linha de chips removíveis.
- **Rótulo sempre em cima** do campo; controles de 36px; o select tem a
  largura do texto escolhido, sem "...".
- **Filtro ativo** = valor diferente do padrão (`placeholder`, ou `padrao`
  quando não há opção vazia, ex.: Semana em Contatos). Cada filtro avisa a
  barra por contexto; `CampoFiltro` com controle próprio (Combobox, chips)
  entra na conta quando recebe `ativo` e `aoLimpar`. Kanban/Lista não é filtro.
- **Limpar filtros** chama o `aoMudar` de cada filtro ativo, um por vez.
- **Filtros fora da barra** (Churn, clique nos gráficos): a tela passa
  `ativos={{ itens, aoRemover, aoLimpar }}`.
- **Busca:** "/" foca o campo (não vale digitando em outro campo nem com
  modal por cima); × limpa.
- O select é o nativo do navegador: a lista aberta segue o sistema.
- **Usam:** Clientes, Clientes por fase, Contatos, Flags, NPS, Projetos,
  Churn, Equipe, Quadro e Central de tarefas, Notificações, App
  Personalizado, controles e Dashboard de Implantação, Controle de Migração e
  Veículos. Fora: funil de coluna, filtros do Histórico da Ficha e as faixas
  do Meu painel.

## Campo de data (2026-12-23)

Toda data usa `CampoCalendario` (`frontend/src/componentes/CampoCalendario.tsx`),
nunca `<input type="date">`: clicar abre o calendário, e dá para digitar
("05/12/2026", "05122026") ou colar. `modo="mes"` mostra meses ("12/2026",
"dez 2026"). Só avisa a tela com a data completa; texto inválido ou fora de
`min`/`max` volta ao valor anterior. O calendário abre em `popover`, por cima
de modais. Visual em `static/css/ajustes-gerais.css`.

## Escala de espaçamento (2026-12-02)

Variáveis no `:root` do `static/css/base.css`: `--esp-1` 4px · `--esp-2` 8px ·
`--esp-3` 12px · `--esp-4` 16px · `--esp-5` 24px · `--esp-6` 32px.

- 4 = rótulo ↔ campo · 8 = itens lado a lado (botões, chips) ·
  12 = entre campos/grupos · 16 = entre blocos (barra de filtros → tabela,
  Kanban, lista) · 24/32 = entre seções.
- Regra nova usa só essas variáveis. Valores soltos antigos (10/11/13px)
  vão sendo trocados conforme cada tela for revisada.
- Barra de filtros dentro de um painel com moldura (Flags, Churn, Central
  de tarefas) fica sem margem própria — o padding do painel dá o respiro.

## Escala geral da interface (2026-12-05)

O sistema inteiro aparece como se o navegador estivesse em 90% de zoom:
`html { zoom: var(--ui-zoom) }` com `--ui-zoom: 0.9` no `static/css/base.css`. Para
mudar a escala, alterar só essa variável.

- Com `zoom`, `vh`/`vw` também encolhem. Toda medida da tela no CSS é
  escrita como `calc(100vh / var(--ui-zoom))`, para continuar ocupando a
  tela inteira. Regra nova com `vh`/`vw` segue o mesmo formato.
- No JS, `getBoundingClientRect` e `clientX/Y` vêm na escala da tela. Antes
  de usar esses valores como px de CSS (posicionar, definir largura),
  dividir por `escalaUi()`. Razões entre duas medidas da tela (ex.: corte da
  foto) não precisam.
- Os breakpoints de `@media` continuam medindo a janela real, sem o zoom.

## Flags do cliente (2026-12-05)

- Tabelas `flags` (ocorrência), `flag_eventos`, `flag_acompanhantes`
  (models.py). Uma aberta por cliente (índice único parcial
  `uq_flags_cliente_aberta`).
- **Toda escrita de flag passa por `flags_sql.py`** (`abrir`,
  `mudar_nivel`, `mudar_status`, `editar_detalhes`,
  `corrigir_data_abertura`, `adicionar_nota`, `registrar_notificacao`,
  `definir_acompanhantes`, `encerrar`, ganchos `ao_registrar_churn` /
  `ao_desfazer_churn`). Ele mantém `clientes.flag` sincronizado na mesma
  transação — não gravar `clientes.flag` em nenhum outro lugar.
- Erros de regra levantam `flags_sql.FlagErro` (mensagem pronta pra tela).
- **Status / colunas (2026-12-10):** `flags_sql.STATUS_ABERTA` = `nova`,
  `plano`, `tratativa`, `comercial`, `coordenacao_cs`, `futuro_churn` (+
  `resolvida`, só encerrada). Espelhados em `FLAGS_COLUNAS` (`js/crm.js`) e
  `FLAG_ROTULO_STATUS` (`rotas/crm.py`). `escalonar`/`fora_setor` saíram:
  a migração `e5b1c9d3a7f4` (só dados) levou as abertas para `tratativa`
  com evento `mudou_status` (autor "Sistema") e corrigiu
  `clientes.flag_status`; os rótulos antigos ficam só para exibir eventos
  antigos (`FLAGS_STATUS_ANTIGOS`). Status aberto que não é coluna cai em
  Em tratativa no quadro (`FLAGS_COLUNA_RESERVA`).
- **Resolvida no quadro:** `listar_quadro` traz as encerradas nos últimos
  `DIAS_RESOLVIDA_NO_QUADRO` = 7 dias; `GET /api/flags` devolve
  `dias_resolvida` para o cabeçalho da coluna. A Ficha usa
  `listar_do_cliente`, sem corte: nenhuma flag é apagada.
- **Retirar do quadro (2026-12-10):** coluna `flags.retirada_quadro_em`
  (migração `f7c2d4e8b6a1`, só adiciona; aplicar antes do deploy).
  `flags_sql.retirar_do_quadro` (só encerrada; idempotente; evento
  `retirada_quadro`) via `POST /api/flags/<id>/retirar-quadro`;
  `listar_quadro` exclui as retiradas. Front: `flagsRetirarDoQuadro` no
  `crm.js` (botão `.flags-card-retirar` no cartão e `#flag-retirar-quadro`
  no modal).
- Supervisor por fase: `flags_sql.sugerir_acompanhantes(estagio)` lê
  `usuario_supervisao_fases` (usuários ativos) — independente da carteira.
- Timeline e Detalhado da Ficha mostram a flag como eventos SINTÉTICOS
  (`sinteticosFlags` em `frontend/src/telas/ficha/historicoDados.ts`), montados de
  `implantacao.flags[].eventos` (`listar_do_cliente` já traz os eventos).
  Timeline: só marcos (abertura, mudou_nivel, encerramento); Detalhado:
  todos. Nada é gravado em `cliente_eventos` — fonte única é `flag_eventos`.
- Churn → flag: `clientes_sql.registrar_churn`/`remover_churn` aceitam
  `autor` (tupla id, nome) e acionam `flags_sql.ao_registrar_churn`/
  `ao_desfazer_churn` passando a própria sessão (`_sessao`). `abrir` recusa
  cliente com `cliente_churn`.
- Notificar: `POST /api/flags/<id>/notificar` `{usuario_ids, mensagem}` →
  `flags_sql.registrar_notificacao` + `_notificar(..., "flag",
  entidade_tipo="flag", entidade_id=<flag id>)`. `_notificar` ganhou
  `complemento` (texto entre o título e a mensagem). O sininho trata
  `entidade_tipo == "flag"` abrindo `abrirOcorrenciaFlag`.

## Ambiente local (2026-12-05)

- **Padrão: isolado da produção.** `.venv/Scripts/python.exe -m scripts.dev.servidor_local`
  → http://127.0.0.1:5052 (admin / admin123; exemplos: `<login>` / 123456).
  SQLite em `%LOCALAPPDATA%\migracao-web-teste\local.db` (o script força essa
  URL e aborta se não for esse arquivo), Firestore
  fake (`scripts/dev/firestore_fake.py`), SSX Desk/Wootric desligados.
  `--recriar` apaga e recria com exemplos (CS, Comercial, Suporte,
  Treinamento, um CS inativo; clientes em implantação, onboarding e ongoing).
  Banco novo nasce do `models.py` + `alembic stamp head` (migrações antigas
  usam ALTER COLUMN, que o SQLite não tem); banco existente roda `upgrade`.
- **Dois arquivos de ambiente (desde 2026-12-06), decididos por `ambiente.py`:**
  `.env` é o local (padrão: SQLite local, chave de criptografia local, SSX
  Desk e Wootric vazios) e `.env.producao` é a produção, lida só com
  `MIGRACAO_AMBIENTE=producao`. `db_sql.py`, `criptografia.py` e
  `migrations/env.py` chamam `ambiente.carregar()`. No Render nenhum dos dois
  existe. Detalhes e exemplos: `CONTRIBUTING.md`, seção 8.
- **Migração no local:** `.venv/Scripts/python.exe -m alembic upgrade head`
  (usa o `.env`; o `servidor_local` também sobe as migrações sozinho ao
  iniciar).
- **Produção (só quando for preciso), um comando por vez:**
  `.venv/Scripts/python.exe -m scripts.dev.em_producao <módulo> [args]`.
  Mostra o banco (sem senha) e pede que se digite `PRODUCAO`; sem isso,
  cancela. Só a leitura do Alembic (`current`, `history`, `heads`, `show`,
  `check`) roda sem a pergunta.
  - **Migração em produção:** `... em_producao alembic upgrade head`.
    Antes da pergunta, `upgrade`/`downgrade`/`stamp` conferem se as
    migrações locais são exatamente as da `origin/main`
    (`scripts/dev/checar_migracoes.py`) e cancelam se não forem.
  - **Qual migração está lá:** `... em_producao alembic current`.
  - **App gravando em produção** (http://127.0.0.1:5000):
    `... em_producao scripts.dev.run_local` (sem o atalho o `run_local` se
    recusa a rodar).
- **Banco sempre à vista:** o `alembic` e os scripts de `scripts/`
  escrevem `Banco: LOCAL (…)` ou `Banco: PRODUÇÃO (…)` antes de rodar
  (`ambiente.anunciar_banco`, chamado no `migrations/env.py` e no
  `db_sql.py` quando o processo é um script).
- **Frontend React (`frontend/`)**, com Node 22 (o mesmo do Render,
  `NODE_VERSION`). Uma vez: `cd frontend && npm ci`.
  - **Só usar as telas React (sem mexer nelas):** `cd frontend && npm run
    build` gera `static/dist/`; o Flask (qualquer um dos dois acima) já
    carrega. Sem build o sistema funciona igual, só as telas React mostram
    o aviso "Tela React não carregada".
  - **Desenvolvendo tela React:** dois terminais.
    1. Flask apontando para o Vite:
       `VITE_DEV_SERVER=http://localhost:5173 .venv/Scripts/python.exe -m scripts.dev.servidor_local`
       (no PowerShell: `$env:VITE_DEV_SERVER="http://localhost:5173"` antes).
    2. Vite: `cd frontend && npm run dev`.
    Abrir **http://localhost:5173** (não a 5052). O Vite serve o código das
    telas React e repassa para o Flask (proxy) todo o resto: páginas,
    `/static` e `/api`. Página e API ficam na mesma origem, então o login
    funciona normal, e a tela React recarrega sozinha ao salvar. Outro
    Flask: `FLASK_URL=http://127.0.0.1:5000 npm run dev`.
  - **Testes:** `cd frontend && npm test` (Vitest + Testing Library) e
    `npm run typecheck`. A suíte Python não depende do Node. No Windows, se
    a pasta chega com a letra do disco minúscula (`c:\...`, como o VS Code
    abre), o `vite.config.ts` reinicia o Vitest uma vez com `C:\...`: sem
    isso ele carregava duas cópias de si mesmo e todos os testes falhavam
    com "Vitest failed to find the current suite" (2026-12-22).

## Meu painel (2026-12-08)

- **Código:** `meu_painel_sql.py` (fila "Fazer hoje"), `rotas/meu_painel.py`
  (`GET /api/meu-painel/fila` → `{itens, primeiro_nome, hoje}`), tela React
  `frontend/src/telas/meu-painel/` (`window.montarTelaMeuPainel`, container
  `#meu-painel-raiz`, tela `meu-painel` no roteador), `static/css/meu-painel.css`.
- **Fontes:** cada uma é `fonte_<nome>(sessao, usuario, hoje) -> [item]`,
  registrada em `FONTES`; fonte nova = função + uma linha. Limites em
  constantes no topo (`FLAG_DIAS_URGENTE = 7`). Item: `tipo, nivel, origem,
  cliente_id, cliente_nome, idcentral, texto, dias, rotulo_tempo,
  acao_label, acao_url, ref_id`.
- **Sem tabela nova:** usa `tarefas` (prazo = `data_limite`), `flags`,
  `cliente_churn` e `clientes`. Concluir usa `POST /api/tarefas/<id>/concluir`.
- **Minha carteira (2026-12-14):** `GET /api/meu-painel/carteira` →
  `{clientes: [linha], outras_tarefas: [ids], contadores, hoje, primeiro_nome}`
  (`meu_painel_sql.carteira`). Uma leitura por fonte para a lista toda:
  reaproveita `contatos_sql.item_contato` (mesmo item da tela de contatos,
  usado pelo `BotaoContato`), `_ultimos_contatos`, `_adiamentos_ativos`,
  `_medicoes_urs_por_cliente`, e `health_sql.ultimos_scores` /
  `faixa_de_cor`. Pesos da urgência em constantes `PESO_*` no topo da seção
  (`urgencia_carteira`, com a regra da Black Flag). Front: `TelaMeuPainel.tsx`
  (contadores, busca, ordem), `LinhaCarteira.tsx`, regras puras em
  `dados.ts`; ordem guardada em `localStorage["meuPainel.ordem"]`.
- **Adicionar rápido:** formulário curto `frontend/src/tarefas/TarefaRapida.tsx`
  (cria por `criarTarefa`, `publica: false`). Sem uso em tela desde
  2026-12-15: o `BotaoTarefaRapida` da Ficha (e `window.montarTarefaRapidaFicha`)
  foi removido junto com o "+ Tarefa" do cabeçalho. "mais opções" passa
  `rascunho: {titulo, data_limite}` para o `TarefaFormModal`. Datas do
  prazo em `frontend/src/tarefas/datas.ts`; mudar só o prazo:
  `acoes.mudarPrazo` + `MenuPrazo.tsx` (PUT sem `publica`).
- **Rotas de tela:** `/` = Meu painel (`TELA_INICIAL` em navegacao.js);
  Dashboard em `/dashboard` (rota nova em rotas/paginas.py). Ponte para o
  React abrir telas por URL: `window.abrirCaminhoApp(caminho)`.
- **Dados de exemplo (local):** `python -m scripts.dev.exemplos_meu_painel`.

## Componente de tabela (2026-12-11)

Padrão único de tabela do sistema. Começou pelo React; nesta etapa só a
CRM → Churn usa. As telas antigas continuam com `table.tabela-saida` até
migrarem.

**Tipos de tabela** (definem o que a tela monta em volta da `<Tabela>`):

- **A — Lista:** ordenação + filtros + contagem + filtros ativos. Ex.: Churn.
- **B — Resultado/edição:** só ordenação; paginação e edição que a tela já
  tem ficam como estão (conversores, credenciais).
- **C — Resumo:** só o visual (tabela curta, sem ordenação nem filtros).

**Paginação** (2026-12-14, `componentes/tabela/Paginacao.tsx`): prop
`paginacao` da `<Tabela>`, **desligada por padrão**. Controlada: quem usa
guarda `pagina` e `porPagina` e volta para a página 1 quando muda filtro,
busca ou ordem. A Tabela ordena todas as linhas e só então corta a página;
rodapé com "Mostrar: 10 | 20 | 40 | 100", "1–10 de N <rotuloItens>" e
anterior / números / próxima. Primeiro uso: Minha carteira (Meu painel).

Linha clicável, ação e detalhe expansível são **recursos opcionais** do
componente, não tipos: qualquer tipo pode usar.

**Visual do cabeçalho (2026-12-15, ajustado com a usuária):** cores em
tokens no `:root` de `static/css/base.css`, com variante em
`:root[data-theme="dark"]`: `--tabela-cab-fundo`, `--tabela-cab-borda`,
`--tabela-cab-texto`, `--tabela-cab-icone`, `--tabela-cab-ativo` (coluna
ordenada e seta ativa) e `--tabela-col-divisao` (divisão leve entre
colunas). Fundo **opaco** porque o cabeçalho é sticky. Cabeçalho de 44px,
Inter 600 13px, padding lateral de 16px em `th` e `td`. Moldura com borda e
cantos de 8px nas duas famílias (`.tabela-moldura` na `<Tabela>`;
`border-collapse: separate` + radius na `table.tabela-saida`). Em
`th.th-ordenavel`/`th.th-com-funil` o respiro fica no
`.th-ordenavel-conteudo`; o botão do título não estica, então o funil fica
logo depois da seta.

**Regra: toda tabela tem ordenação (2026-12-15).**
- React: usar a `<Tabela>` com `ordem`/`aoOrdenar` e `valor` em cada coluna
  (nada de `<table>` solta em tela React). A seta vem do
  `CabecalhoOrdenavel` (SVG: ⌃⌄ parada, ↑/↓ na ordenada).
- Desde a rodada 3 (23/12/2026) não há mais tabela antiga: a ordenação
  automática abaixo saiu com o `nucleo.js`. Duas `<table>` soltas em modal
  (credenciais da migração, que é um formulário, e o resultado da
  importação de clientes) ficaram sem ordenação; se precisarem, viram
  `<Tabela>`. Como era:
- Tabelas antigas (JS puro): a seta é sempre a de `aplicarSetaOrdenacao(th,
  direcao)` (`static/js/nucleo.js`), igual à do React. Tabela antiga sem
  ordenação própria é ordenada **automaticamente** pelo `nucleo.js`
  (`prepararOrdenacaoAutomatica`): um MutationObserver marca os títulos,
  ordena o `tbody` pelo texto (número, moeda, data dd/mm/aaaa; vazio no
  fim; linha de detalhe com colspan anda junto) e reaplica a ordem quando
  a tela redesenha. Ficam de fora tabelas dentro de ilha React
  (`[data-ilha-react]`, marcado em `frontend/src/ilhas.tsx`) e as com
  `data-sem-ordem`.

**Onde fica cada filtro:** filtro que vale para a tela inteira fica no topo
da tela (`BarraFiltros`, fora da tabela); filtro que vale
só para a tabela fica em `ferramentas` ou no funil da coluna. Na Churn os
filtros filtram KPIs, gráficos e tabela, então ficam no topo e só a contagem
vai em `ferramentas`. Desde a Etapa 2, o funil das colunas da Churn grava no
mesmo estado de filtros da tela (KPIs e gráficos acompanham) e o filtro
aplicado aparece nos chips da `BarraFiltros` (prop `ativos`).

**Filtros da tabela — `src/componentes/tabela/filtros.ts` (2026-12-11):**

- `DefFiltro<T>`: `chave` (também o parâmetro da URL), `rotulo`, `tipo`
  (`"busca"` | `"select"`), `opcoes?` (lista `{valor, rotulo?, contagem?}`
  ou função das linhas), `valorDaLinha?` (gera as opções com contagem e
  `(vazio)` quando não há `opcoes`), `casa?(linha, valor)` (padrão: busca
  procura em `valorDaLinha` sem acento e sem maiúscula; select compara),
  `rotuloValor?` (chip de filtro ativo), `placeholder?` (busca da barra) e
  `multiplo?` (select: padrão true).
- Estado = `ValoresFiltro` (`Record<chave, string[]>`). Vários valores do
  mesmo filtro = OU; filtros diferentes = E. `VALOR_VAZIO` = "(vazio)"
  casa com campo vazio.
- `useFiltrosTabela(defs, {url?})` → `valores`, `mudar(chave, valor|valores)`,
  `limpar(chave?)`, `definir(valores)`, `ativos` (`ItemFiltroAtivo[]`, para a prop `ativos` da `BarraFiltros`)
  e `filtrar(linhas)`. Com `url: true` lê a query ao montar e regrava com
  `replaceState` só os parâmetros dos filtros, **um parâmetro por valor**
  (`?csm=Ana&csm=Pedro`, lido com `getAll`). Funções puras exportadas:
  `filtrarLinhas` (com `exceto`), `opcoesDoFiltro`, `filtrosAtivosDe`,
  `valoresDaUrl`, `valoresParaUrl`.
- `<BarraFiltrosTabela defs valores mudar linhas>` (em `Filtros.tsx`): monta
  a barra com `CampoFiltro`/`SelectFiltro`; busca vira campo de texto;
  select de vários valores acrescenta e mostra cada valor como chip.
- **Funil por coluna:** `Coluna<T>.filtro` + prop `filtros={{valores,
  aoMudar, linhas?}}` da `<Tabela>` (controlado, como a ordem; a tabela não
  filtra as linhas, quem usa filtra). `FunilColuna` (`tabela/FunilColuna.tsx`)
  vai no `extra` do cabeçalho: botão `aria-label="Filtrar <coluna>"` com
  `aria-expanded`, preenchido em `--brand` quando filtrado. O painel
  (`role="dialog"`) abre em **portal** no `body`, com `position: fixed`
  ancorado no `<th>` (a moldura não corta), e tem busca, caixas com a
  contagem, Limpar e Aplicar. Em escolha única são opções de rádio: clicar
  aplica e fecha, sem Aplicar. Fecha com Esc e clique fora (o foco volta ao
  funil), com a rolagem da página (rolar dentro do painel não fecha) e com
  o redimensionamento. Contagens: `opcoes` da definição, ou contadas em
  `filtros.linhas` (padrão: as linhas da tabela). CSS: `.tabela-funil`,
  `.tabela-funil-painel` e afins em `base.css`.
- **Churn:** `CAMPOS_FILTRO` cabe no tipo — `defsFiltroChurn(motivos)` deriva
  as definições dele (escolha única) e `casaFiltroChurn(motivos)` tem a
  regra de cada chave, a mesma que o `filtrarRegistros` usa. Estado, URL
  (`filtrosParaUrl`), filtros ativos, taxa e gráficos continuam na
  `TelaChurn` (sem `useFiltrosTabela`, para não haver dois escritores na
  query). Motivo, CSM, Vendedor e Tempo de casa estão no funil, com as
  contagens de `opcoesFunilChurn` (período, como os selects antigos);
  Cliente, Fase, Persona e Pendência ficam na barra.
- **Contatos (Etapa 3, 2026-12-11):** a Lista usa `useFiltrosTabela` (sem
  URL): Busca e Status em `BarraFiltrosTabela` dentro de `ferramentas`
  (com os chips na própria barra), Responsável e Grupo no funil com vários
  valores (contagem cruzada: clientes ativos com os outros filtros). Valores
  iniciais (usuário logado, `filtrosIniciais` do painel, clique na
  Supervisão) entram por `definir`, que troca vários filtros de uma vez.
  Ordem com `useOrdemLocal("contatosOrdem", …, ordemTabelaDoLegado)`.
  `ordemDoPainel` (`telas/contatos/dados.ts`) faz o painel do Dashboard ler
  os dois formatos da chave. "atraso" é uma ordem sem coluna: a `<Tabela>`
  não acha a coluna e usa só o `desempate` (dias ÷ prazo, depois nome).
  `SwitchOrdem` ganhou `marcado` (null = nenhum botão marcado) e
  `LinkAdiados` ganhou `filtrarResponsaveis` (busca todos e filtra no
  cliente). A Supervisão é tipo C, com `linhaTotal`.

**React — `src/componentes/Tabela.tsx`** (genérico em `T`):

- `Coluna<T>`: `id`, `rotulo`, `valor?` (ordena e, sem `celula`, exibe; vazio
  vira "—"), `celula?`, `num?` (à direita), `className?`, `ordenavel?`
  (padrão: tem `valor`), `sentidoInicial?` (datas e valores começam em `desc`).
- Props: `linhas`, `colunas`, `chave`; `ordem` + `aoOrdenar` (controlado: quem
  usa guarda a ordem; sem `aoOrdenar` o cabeçalho não ordena); `desempate`;
  `aoClicarLinha` + `tituloLinha` (linha com `tabIndex=0`, Enter abre);
  `detalhe` + `rotuloDetalhe` (coluna ▸/▾ com `aria-expanded`/`aria-controls`
  e linha `tr.tabela-detalhe`); `acao` (última coluna; clique/teclas não
  chegam à linha); `ferramentas` (bloco no topo da moldura: barra de filtros,
  filtros ativos e contagem); `contagem` (`aria-live="polite"`); `vazio`;
  `densa`; `className`; `idBase` (prefixo dos ids do detalhe); `linhaTotal`
  (`tr.total` no fim, fora da ordenação, só com linhas); `selecao`
  (`{marcados, aoAlternar, rotulo?, desabilitada?}`, controlada: checkbox na
  1ª coluna, `th.th-selecao`/`td.td-selecao` de `usuarios.css`; a célula
  inteira alterna e o clique não chega à linha; 2026-12-17, CRM → Clientes.
  Desde 21/12: `desabilitada(linha)` desliga o checkbox e o 3º argumento de
  `aoAlternar` diz se veio com Shift, para quem quer marcar intervalo, como
  os Atalhos).
- Cabeçalho: `CabecalhoOrdenavel` (`th[aria-sort]` + botão). O conteúdo do
  `th` é um flex: botão (`flex: 1`) + `extra?` à direita, reservado para o
  funil de filtro por coluna (Etapa 2).
- Ordenação: `src/componentes/tabela/ordenacao.ts` — `ordenarLinhas(linhas,
  colunas, ordem, desempate)`: texto sem acento com `localeCompare` pt-BR,
  número pela diferença, `null`/`""` no fim nos dois sentidos.
  `ordemParaTexto`/`ordemDoTexto(texto, idsValidos, padrao)` no formato
  `campo-sentido` (o sentido é o que vem depois do último hífen).
- Onde guardar a ordem: `useOrdemNaUrl(param, padrao, idsValidos)` (link
  compartilhado traz a mesma ordem; `replaceState`) ou
  `useOrdemLocal(chave, padrao, idsValidos?, legado?)` (preferência pessoal;
  `legado` converte um valor salvo no formato antigo). A Churn **não** usa o
  hook: a ordem vai na URL pelo fluxo único da tela (`filtrosParaUrl`), para
  não haver dois escritores na mesma query.

**CSS — `static/css/base.css`, seção "Tabela padrão":** `.tabela-moldura`
(sem overflow no desktop, para o cabeçalho sticky grudar no topo da página;
rola na horizontal abaixo de 900px), `.tabela-ferramentas`, `table.tabela`
(sem borda vertical, `thead th` sticky e discreto, `.num`, hover,
`tr.linha-clicavel` com `:focus-visible`, `tr.tabela-detalhe`, `tr.total`),
`.tabela-col-expandir`, `.tabela-col-acao`, `.tabela-expandir`,
`th.th-ordenavel` + `.th-ordenavel-conteudo` + `.th-ordenavel-botao` (sem o
estilo do navegador) + `.th-ordenavel-seta` + `.th-ordenavel-extra`,
`.tabela-contagem`, `.tabela-vazio`, `.selo` com `.selo-info`/`-alerta`/
`-neutro`, variante `.tabela-densa`. Tema escuro nas cores que não vêm só
de variável (hover, selos).

## Telas React (frontend/) (2026-12-06)

- **Estrutura:** `frontend/` com `package.json` próprio (Vite + React +
  TypeScript + React Router 7). `src/main.tsx` é a entrada; `src/api.ts`
  tem o fetch único; `src/roteador/` tem as rotas (rodada 2a);
  `src/ilhas.tsx` monta as raízes React fora do roteador (sininho, modais
  avulsos); `src/telas/<tela>/` tem cada tela e seus testes
  (`*.test.ts(x)`); `src/componentes/` tem os componentes base.
- **Roteador (desde 23/12/2026, rodada 2a):** `src/roteador/rotas.tsx` tem
  a tabela de rotas (`createBrowserRouter`), com as mesmas URLs de antes.
  Cada tela é carregada só quando aberta (`lazy`) e desenhada dentro de uma
  `<section>` com os mesmos ids e classes dos antigos
  `templates/telas/*.html` (o CSS depende deles). A tela é desmontada ao
  sair e remontada a cada navegação (`key` da entrada, como o antigo
  `key={Date.now()}`), menos a Ficha (`telas/ficha/tela/RotaFicha.tsx`:
  troca de aba só mostra a aba; vir de fora recarrega; sair do cliente com
  alteração não salva pergunta, por `useBlocker`) e Ferramentas
  (`TelaFerramentas.tsx`: sub-tela já aberta fica montada, escondida,
  enquanto se está em Ferramentas, para não perder um conversor). Aba não
  liberada e URL desconhecida caem em `/` (`Navigate replace`);
  Configurações valida painel/área/aba (`regras.ts`, `resolverConfig`).
  Quem não é componente navega por `navegar()` (`navegar.ts`). Valores
  iniciais de uma tela (filtros da CRM → Clientes e de Contatos, post do
  Feed a focar) passam por `roteador/valoresIniciais.ts`
  (`definirValorInicial`); a rota lê uma vez e limpa. As descrições
  de "montar"/`montarIlhaReact` nas seções de cada tela abaixo contam como
  era antes da rodada 2a.
- **Sem pontes no `window` desde a rodada 3b (23/12/2026).** As menções a
  `window.abrir*`, `window.recarregar*`, `window.guardar*Cache` etc. nas
  seções de cada tela abaixo contam como era antes. Hoje:
  - `src/acoesApp.ts`: o que uma tela pede a outra (navegar, abrir os
    modais de flag/churn/tarefa/radar/transferir carteira, limpar
    ferramentas, aplicar tema). Os modais carregam por import dinâmico,
    como antes.
  - `src/recargas.ts`: "recarregue a lista aberta". A tela registra a
    própria recarga com `useRecarga(chave, fn)` enquanto está montada
    (`clientes-crm`, `clientes-fase`, `controle-marcos`,
    `controle-migracao`, `quadro-flags`, `lateral-dashboard`); quem salva
    chama `recarregar(chave)`, que não faz nada se a tela estiver fechada.
  - `casca/listasClientes.ts`: as listas já carregadas (busca global e
    abas da Ficha) por import (`guardar*Cache`, `listasClientesConhecidas`).
  - `casca/navegacao.ts`: a Ficha informa a aba aberta por
    `informarAbaFicha`.
  - `src/dadosApp.ts`: os dados que o servidor injeta vêm num bloco só,
    `<script id="dados-app" type="application/json">` no `index.html`
    (`casca`, `permissoesCatalogo`, `abasLiberadas`, `configPode`,
    `equipeRegras`, `implantacaoMarcosRegras`, `checklistMarcosPadrao`,
    `fichaAbasIniciais`), lido uma vez por `dadosApp()`. Os `data-*` do
    `<body>` continuam: o CSS usa `body[data-usuario-perfil]`. No Python,
    `tests/test_perfis_acesso.dados_injetados(html, chave)` lê o bloco.
  - Testes: `src/testes/setup.ts` troca o `acoesApp` inteiro por `vi.fn()`
    (cada teste confere a chamada com `vi.mocked(irParaFicha)` e afins; o
    estado é zerado depois de cada teste) e zera o `dadosApp`; o teste
    põe dados com `definirDadosApp({...})`.
- **Casca (lateral, topbar) desde 23/12/2026, rodada 2b:**
  `src/casca/`. `Casca.tsx` é o elemento raiz das rotas: desenha
  `Lateral`, `Topbar` e `div.app-body > main.conteudo` (com o `Outlet`) e,
  a cada mudança de URL, atualiza o store da navegação (`rotaMudou`),
  liga o layout compacto de Implantação/Migração (`tela-lista-compacta`
  no `<body>`), fecha o painel de anotações ao sair da Ficha e encerra a
  sessão avulsa da SSX ao sair da Importação e Consulta
  (`/api/logout-avulso`). Módulos:
  - `telas.ts` — funções puras: tela ↔ URL (`CAMINHO_POR_TELA`,
    `resolverCaminho`, `caminhoDaTela`, com as regras de permissão de
    `roteador/regras.ts`), títulos da topbar e destino do Voltar.
  - `navegacao.ts` — store `{rota, origem, origemBusca}` e
    `irParaTela`/`irParaFicha`/`abrirCaminhoApp`/`irParaPerfilEquipe`
    (também no `window`). A origem da Ficha (lista de onde ela foi aberta:
    item destacado e breadcrumb "Clientes") vai no `state` da entrada do
    histórico; link direto conta como CRM → Clientes.
  - `itensLateral.ts` — itens e grupos da lateral (ids `nav-*`,
    `sidebar-grupo-*`), cada um com a aba do perfil de acesso; e os
    painéis da lateral de Configurações.
  - `Lateral.tsx` — recolher (guardado em `localStorage.sidebar_state`),
    grupos (começam fechados; na Ficha abre o da origem), Voltar (página
    anterior pelo `idx` do histórico ou o destino da tela), lateral de
    Configurações, versão.
  - `Topbar.tsx` — Central CRC, breadcrumb e título, `BuscaGlobal.tsx`
    (Ctrl+K, lista de clientes carregada uma vez no primeiro foco), tema,
    sininho e menu do usuário (Minha conta, tema, Configurações se
    `CONFIG_PODE.inicio`, Sair).
  - `estadoCasca.ts` — `dadosApp().casca` e o que as telas mudam na casca:
    `definirTituloTela(texto, prefixo)` (Ficha e Equipe) e
    `definirUsuarioNaCasca` (Minha conta).
  - `listasClientes.ts` — caches das listas de clientes (busca global,
    Controle de Marcos, CRM → Clientes, Onboarding/Ongoing) com as pontes
    `window.guardar*Cache`, `listasClientesConhecidas`,
    `recarregarListaClientesTelaAtual`, `churnMarcarNoCache` e
    `abrirClientesCrmFiltrados`.
  - `tema.ts` — `aplicarTema` (`localStorage.tema`), também no `window`
    para o "Modo noturno" do Dashboard.
- **Telas React no ar:** CRM → Churn (`src/telas/churn/`, desde
  06/12/2026). `dados.ts` tem as regras puras (período, filtros,
  agrupamentos, taxa) e `TelaChurn.tsx` a tela. O roteador chama
  `montarIlhaReact("Churn", "churn-raiz")` em `irParaTela`; o container
  `#churn-raiz` fica dentro da `<section id="tela-churn-crm">`. Cada
  abertura remonta a tela (`key` nova), então os dados vêm de novo.
  CRM → Dashboard CRM (`src/telas/dashboard-crm/`, desde 07/12/2026):
  `dados.ts` tem a fase exibida (Em implantação sai de Onboarding), os
  rankings (top 8; `por_csm_fase` para o de CS, sem a chave "Sem CS
  definido"/"Sem comercial definido", que vira aviso), o ticket médio, o
  top 6 de estados com o resto, o resumo do mapa (total, UF com mais clientes, bolhas
  com tamanho `20 + round(qtd/maior * 22)`) e os pontos das UFs no
  `static/br.svg` (viewBox 1000x912, sincronia manual com o SVG). Lê
  `GET /api/dashboard-crm`; container `#dashboard-crm-raiz`, roteador
  `montarIlhaReact("DashboardCrm", "dashboard-crm-raiz")`. A aba do mapa
  (Geral por padrão) é lembrada entre aberturas, como na versão antiga.
  CRM → NPS (`src/telas/nps/`, desde 16/12/2026): `dados.ts` tem as regras
  puras (categoria pela nota, responsável exibido igual ao
  `responsavelExibido` do `nucleo.js`, filtro, métricas recalculadas com
  filtro, variação dos cartões); lê `GET /api/nps?dias=N` e os nomes de
  `GET /api/responsaveis-filtro?tipo=cs`. Container `#nps-raiz`, roteador
  `montarIlhaReact("Nps", "nps-raiz")`. Período e filtros ficam num
  objeto do módulo (`estadoGuardado`) e sobrevivem às remontagens. Aba
  Dashboard em `DashboardNps.tsx`: rankings por cliente calculados no
  navegador sobre as avaliações do período; evolução mensal e "Nunca
  avaliaram" de `GET /api/nps/dashboard` (`wootric_sql.dashboard_nps`,
  últimos 12 meses no horário de Brasília e clientes ativos por
  `filtros_sql.cliente_ativo`), buscada uma vez por abertura da tela.
  CRM → Flags (`src/telas/flags/`, desde 16/12/2026): só o QUADRO.
  `dados.ts` tem colunas (espelho do `FLAGS_COLUNAS` do `crm.js`, que o
  modal ainda usa), filtros, coluna de cada flag e ordenação; lê
  `GET /api/flags` e muda status com `PUT /api/flags/<id>/status`
  (arrastar e soltar nativo do HTML). Monta direto na
  `<section id="tela-flags-crm">` (como o Quadro de tarefas), para o CSS
  `#tela-flags-crm > .flags-topo/.flags-board` valer. O DETALHE da flag
  também é React (`src/telas/flags/detalhe/`, 16/12/2026): `ponte.tsx`
  expõe `window.abrirOcorrenciaFlag(id, {aoMudar})` com a assinatura da
  função antiga, então quadro, Ficha (Histórico, aba Churn), Meu painel e
  sininho chamam igual; busca a flag antes de abrir (erro → `alert`),
  monta numa raiz própria no `<body>` e fecha a anterior se houver.
  `anexos.ts` tem tipos aceitos e a redução de imagem; `regras.ts`, os
  títulos da linha do tempo (a cópia `FLAG_EVENTO_TITULO` do `crm.js`
  saiu em 23/12/2026; o Histórico usa a do `historicoDados.ts`). O visualizador de imagem pega o Esc na captura
  pra não fechar o detalhe junto. ENCERRAR (`src/telas/flags/encerrar/`) e
  o REGISTRO DE CHURN (`src/telas/churn/ModalRegistrarChurn.tsx`) também
  são React: `window.abrirEncerrarFlag(flag, aoEncerrar)` e
  `window.abrirFormularioChurn(clienteId, {aoSalvar, somenteSeAtivo})`, com
  as assinaturas antigas; os motivos do churn vêm do
  `GET /api/clientes/<id>/churn` (`motivos`). Cada modal avulso abre numa
  raiz própria no `<body>` (`abrirAvulso`, `src/ilhas.tsx`), então o de
  cima sempre fica por cima e o Esc fecha só ele. Pontes do JS antigo que
  esses modais chamam: `irParaAbaChurn`, `churnMarcarNoCache`,
  `aposChurnVindoDaFlag`. NOVA FLAG (`src/telas/flags/nova/`):
  `window.abrirNovaFlag({cliente?, aoCriar?})`, cliente escolhido no
  `Combobox` (clientes de `GET /api/clientes` fora os em churn) e
  acompanhantes sugeridos marcados ao escolher. Lista de pessoas e cache
  compartilhados em `src/telas/flags/pessoas.tsx`. Id de usuário é TEXTO
  (hex do uuid), não número. Seguem no JS antigo só `desfazerChurn` e
  `flagsRetirarDoQuadro(flag)` (devolve true se retirou). `Modal` foca o campo com `data-autofoco`, se houver. Enquanto
  montada, a tela registra `window.recarregarQuadroFlags`, que o
  `aposChurnVindoDaFlag` chama. Nomes dos filtros de responsável:
  `src/responsaveis.ts` (`buscarNomesResponsaveis`, compartilhado com a NPS).
  CRM → Clientes (`src/telas/clientes-crm/`, desde 17/12/2026): `dados.ts`
  tem fase/responsável exibidos (espelho de `chaveFaseExibida`/
  `responsavelExibido` do `nucleo.js`), boleto da planilha e o filtro; lê
  `GET /api/clientes` (fora os em churn) e os nomes de
  `GET /api/responsaveis-filtro`. Container `#clientes-crm-raiz`; o
  roteador monta com `montarIlhaReact("ClientesCrm", …)` a cada entrada.
  Filtros num objeto do módulo (`filtrosGuardados`). Pontes:
  `abrirClientesCrmFiltrados` (Dashboard CRM) grava
  `window.clientesCrmFiltrosIniciais` e navega; a tela registra
  `window.recarregarClientesCrm` (o `carregarClientesCrm` do `crm.js` chama
  depois de salvar o modal de cliente, mantendo os filtros) e devolve a
  lista por `window.guardarClientesCrmCache` (`abasFichaConhecidas`). Ficam
  no JS antigo: `abrirModalNovoCliente(estagio)` e
  `abrirTransferirCarteira({tipo, clienteIds, aoConcluir})`. Perfil vem de
  `body[data-usuario-perfil]` (admin = `adm`, padrão igual ao `nucleo.js`).
  CRM → Projetos (`src/telas/projetos-crm/`, desde 17/12/2026): `dados.ts`
  tem filtro, KPIs e a lista do "escolher cliente" (fase e responsável vêm
  do `clientes-crm/dados.ts`); lê `GET /api/projetos`. Container
  `#projetos-crm-raiz` dentro da `<section class="churn-panel">`. O cartão
  (`CardProjeto.tsx`) é o mesmo da aba Projetos da Ficha (sem `cliente`,
  mostra só prazo, placas e progresso). O "escolher cliente"
  é React (`ModalEscolherCliente.tsx`, o HTML
  `modais/escolher-cliente-projeto.html` saiu); depois dele, pontes do
  `abrirModalNovoProjeto(cliente, aoCriar)` (React desde 23/12/2026,
  `src/telas/ficha/projetos/ModalNovoProjeto.tsx`; a Ficha abre pela
  ponte `window.abrirModalNovoProjeto`, via `novoProjetoNaFicha` do
  `ficha-abas.js`) e `window.abrirProjetoDoCrm(projeto)` (marca
  `fichaProjetoPendente` e abre a Ficha na aba Projetos). Estado vazio:
  `src/componentes/EstadoVazio.tsx` (classes `.ficha-historico-vazio*`,
  compartilhado com a NPS).
- **Gráfico de rosca e linha de meta (2026-12-16):** `Rosca` (fatias com
  cor por variável CSS, legenda com contagem e %, classes
  `.grafico-rosca-*` em `crm.css`) e, em `LinhaMensal`, `referencia`
  (linha tracejada com rótulo) e `dominio` (eixo Y fixo, 5 marcas).
  Desde 2027-01-02, também `simples` (reta, sem eixo Y, valor em cada ponto),
  `faixa` (meses destacados ao fundo) e `detalhe` (frase do balão). Sem elas,
  nada muda em Churn e NPS.
- **Gráficos com seleção (2026-12-11):** `BarrasHorizontais`,
  `BarrasVerticais` e `LinhaMensal` aceitam `selecionado`, `aoSelecionar` e
  `rotuloAcao`. Com `aoSelecionar`, cada barra/ponto é um `<g role="button"
  aria-pressed data-chave>` (barra pelo `shape`, ponto pelo `dot` do
  Recharts), com roving tabindex (um item por gráfico no Tab) e sem a
  `accessibilityLayer` do Recharts (senão seriam duas paradas). Cuidados com
  o Recharts 3: ele recria os elementos quando o array de dados muda de
  identidade e quando redesenha as camadas de z-index (portal). Por isso os
  dados ficam estáveis pelo conteúdo (`useEstavel`), o "✓" vem do
  `valueAccessor` do rótulo (`rotuloDoValor`) e um `MutationObserver`
  devolve o foco ao item de mesmo `data-chave` quando o focado sai do DOM.
  `CartaoGrafico` ganhou `acoes` (à direita do título) e `className`.
  Testes: `src/testes/setup.ts` faz o `.recharts-responsive-container`
  "medir" 800px × a altura da prop (o jsdom não faz layout), então os
  gráficos desenham nos testes. Os rótulos de valor só aparecem no fim da
  animação, que o jsdom não roda.
- **Filtros na URL (Churn, 2026-12-11):** a tela lê a query string ao montar
  e regrava com `history.replaceState` (300 ms depois da última mudança,
  só se a URL ainda for a da tela). Regras puras em `telas/churn/dados.ts`
  (`filtrosDaUrl`/`filtrosParaUrl`); filtro novo = uma linha em
  `CAMPOS_FILTRO` (entra na URL, na linha de ativos e na regra da taxa).
  A casca (`casca/navegacao.ts`) guarda a query da origem da Ficha
  (`origemBusca`, também no `state` da entrada do histórico) e
  `irParaTela(tela, { busca })` a recoloca ao voltar.
- **Componentes base (`src/componentes/`)**, só os que a
  Churn usa, com as classes de `static/css/`: `Botao` (papéis do sistema
  unificado de botões), `BarraFiltros`/`CampoFiltro`/`Chip`/`SelectFiltro`
  (componente `.filtros`; `SelectFiltro` aceita `{valor, rotulo}`),
  chips de filtro ativo (`.filtros-ativos`, dentro da `BarraFiltros`),
  `Segmentado` (`.segmentado`; `comoAbas` = tablist com setas, senão
  alternância com `aria-pressed`), `Dica` (ⓘ com balão `.dica`: abre no
  clique/teclado, Esc e clique fora fecham, `aria-describedby`),
  `LinhaVariacao` (`Variacao.tsx`: seta, ±, %, "vs …", classes
  `.variacao-piora/-melhora/-neutro` e `aria-label` por extenso),
  `CabecalhoOrdenavel` (`<th>` com botão, `aria-sort`, ▲▼↕; classes
  `.th-ordenavel*`), `TabelaChurn` (em `telas/churn/`: linha expansível,
  selos `.selo-churn-prevista/-pendente/-historico`; a ordem vem de
  `ordenarRegistros` em `dados.ts` e fica na URL em `Visao.ordem`),
  `Indicador` com `info` (o ⓘ) e `children` (linhas abaixo do valor),
  `CartaoGrafico` (`.churn-grafico-card`) e `Graficos.tsx` (Recharts: `BarrasHorizontais`,
  `BarrasVerticais`, `LinhaMensal`; uma série por gráfico, sem eixo duplo,
  cores e textos por variável CSS, então o tema escuro funciona sozinho).
  `Painel.tsx`: `BarraDistribuicao` (partes de um total, `.status-*`),
  `BarrasRanking` (comparar itens), `LegendaFases` e `AvisoPainel` (`.painel-*`
  no `dashboard.css`; a cor vem de `--fase-cor`, definida por classe
  `.fase-<chave>` no CSS do assunto, ex.: `crm.css`) e `StatTile`
  (`.stat-tile`), que é só dos Conversores e do Validador. O mapa fica
  cinza por `filter` no `<img>` do `br.svg` (sem cópia do SVG).
  `/api/dashboard-crm` ganhou `por_csm_fase` = `{nome: {implantacao,
  onboarding, ongoing}}`, com o nome do responsável exibido (implantador em
  implantação, como `responsavelExibido`); as chaves antigas não mudaram.
- **Padrão dos dashboards das áreas (`src/componentes/Dashboard.tsx`,
  2026-12-28):** `PaginaDashboard` > `GradeIndicadores` com `Indicador` >
  `GradePaineis` com `Card` (`sub` = linha embaixo do título). Dentro do
  `Card`: `Metricas`, `TabelaPainel`, `BarraDistribuicao` ou `BarrasRanking`.
  Cards de KPI (2027-01-02): `Indicador` não clica; `IndicadorClicavel` recebe
  `aoClicar` e, se filtra a tela, `selecionado`. Opções: `tom`, `fundo`,
  `tamanho="grande"`, `rotuloAoLado`, `info`, `complemento`, `barra`, `children`.
  Medidas em `--kpi-*` (`base.css`), CSS `.dash-indicador*`. O número é o botão e
  cobre o cartão, então links dentro não viram botão dentro de botão.
  CSS `.dash-*` no `dashboard.css`. Dashboard novo de área usa só essas peças;
  as `.kpi-*` são do Dashboard inicial e do Modo TV.
- **Card padrão (`src/componentes/Card.tsx`, 2026-12-09):** `Card`
  (`section.cartao`: `.cartao-topo` com título + `.cartao-contador`,
  `.cartao-direita`, `.cartao-acoes`; `.cartao-corpo`; `footer.cartao-rodape`;
  `variante="alerta"`), `EstadoCard` (carregando/vazio/erro), `SecaoCard`,
  `Metrica`/`Metricas`, `ItemLista` e `LinkCard`. CSS em
  `static/css/cartao.css` (escala `--esp-*`). Todo card novo usa esse
  componente; os blocos da Evolução (`BlocoEvolucao`) já usam.
- **Módulo de tarefas (`src/tarefas/`, 2026-12-10):** componente único de
  tarefa no app inteiro; substituiu o `construirListaTarefas` e os modais
  antigos do `equipe.js`, a Central antiga do `usuarios.js` e o
  `NoVanilla.tsx` (apagados). CSS em `static/css/tarefas.css`.
  - `tipos.ts`, `api.ts` (rotas que já existiam; `{ok:false}` vira
    exceção; `buscarTarefa(id)` procura em `minhas_e_criadas`, porque não há
    GET por id), `status.ts` (status/cor, grupos por urgência, ordenação).
  - `TarefaCard` (props `mostrarCliente`, `mostrarResponsavel`,
    `mostrarCriador`, `mostrarCheckbox`, `arrastavel`, `bloqueio`, `extra`,
    `compacto`, `onAbrir`) e `TarefaLista` (estados e agrupamento).
  - Modais (`TarefaFormModal`, `TarefaDetalhesModal`, `TarefaFinalizarModal`,
    `CentralTarefas`) numa pilha (`modais.ts`, `useSyncExternalStore`)
    desenhada por `ModaisTarefas`; sem host registrado, `raiz.tsx` monta um
    sob demanda em `#tarefas-modais-raiz`. Portal no body, X "Fechar" e Esc
    (componente `Modal`).
  - Fluxos em `acoes.ts` (`finalizarTarefa` também troca o desfecho de uma
    encerrada sem reabrir; `moverTarefa`/`motivoBloqueioMover` do Quadro).
  - `PainelTarefas` (modos `minha-conta`, `equipe`, `ficha`) e
    `QuadroTarefas` (kanban das públicas, visual `flags-*`).
  - **Ponte `window.*`** (até a rodada 3b; hoje `acoesApp.ts`, sem o
    `montarPainelTarefas`, que saiu sem uso):
    `abrirModalTarefa({tarefa?, clienteId?, clienteNome?, responsavelId?,
    aoSalvar?})`, `abrirDetalhesTarefa(tarefa|id, aoMudar?)`,
    `abrirCentralTarefas({visao?, status?, clienteId?, clienteNome?,
    pessoaId?, pessoaNome?})`, `montarPainelTarefas(container, opcoes)` e
    `montarQuadroTarefas(container)`. O JS antigo chama sempre por
    `window.` e, quando pode rodar antes da entrada React (ex.: clique na
    notificação), dentro de `quandoIlhasReactProntas(fn)` (`nucleo.js`).
  - **Comentários** (2026-12-10): tabela `tarefa_comentarios` (revisão
    `d4f8a1c6e2b9`; FK `tarefas.id` CASCADE, autor/removido_por FK
    `usuarios.id` SET NULL, índice `(tarefa_id, removido_em)`), acesso em
    `tarefa_comentarios_sql.py`, rotas em `rotas/equipe.py`
    (`GET/POST /api/tarefas/<id>/comentarios`,
    `PUT/DELETE /api/tarefas/comentarios/<cid>`). Exclusão lógica
    (`removido_em`/`removido_por_*`; a API devolve `texto` vazio). Quem vê a
    tarefa: `_pode_ver_tarefa`; @ aceito: `_mencionaveis_validos`.
    Auditoria via `registrar_acao(entidade_tipo="tarefa")` com acões
    `comentar`/`editar_comentario`/`remover_comentario`, sem `cliente_id`
    (não entra no `historico_cliente`). `GET /api/tarefas` devolve
    `comentarios_qtd` por tarefa numa consulta agregada
    (`contar_por_tarefa`). Front: `TarefaComentarios.tsx` no fim do
    `TarefaDetalhesModal` (Modal com `focarCampo={false}`), textarea não
    controlado com `<MenuMencao campo carregarUsuarios dica>` de
    `src/mencao.tsx` (sem opções = todos, como no Feed) e
    `idsMencionados`/`limparMencoes`. `buscarTarefa(id)` procura
    também nas públicas.
  - **Evento `tarefas:mudou`** (`window`): toda mudança dispara
    (`avisarTarefasMudou`); `useTarefas` (painéis, Central, Quadro, Visão
    Geral) e o Meu painel recarregam ao ouvir. Chamar `montarPainelTarefas`
    /`montarQuadroTarefas` de novo no mesmo container recarrega sem
    desmontar.
- **Visão Geral da Ficha (`src/telas/visao-geral/`, 2026-12-09):** desde
  23/12/2026 os props vêm da `TelaFicha` (`dadosFicha.ts` +
  `estadoFicha.ts`); o texto a seguir descreve a ponte anterior. O `ficha.js` continuava carregando e decidindo
  (chamados, Wootric, Health, URs, flag, marcos, dados cadastrais) e monta
  *view models* em `propsVisaoGeralReact()` (`flagVisaoGeralVM`,
  `contatosVisaoGeralVM`, `marcosVisaoGeralVM`,
  `dadosCadastraisVisaoGeralVM`, `itensIndicadoresPlanilha`), mais as ações
  (`AcoesVisaoGeral`: abrir onboarding/tratativa/flags, trocar período de
  URs). `montarVisaoGeralReact(wrap)` chama
  `window.montarVisaoGeral(container, props)` (espera
  `ilhas-react-prontas`); cada carga em segundo plano
  (`atualizarFichaAposSegundoPlano`, troca de período, recarga do Health via
  `fichaHealthRecarga`) remonta com props novos (`key = clienteId`). Tipos em
  `tipos.ts`, textos/formatos puros em `dados.ts`, cards em `CardsTopo.tsx`,
  `CardsDados.tsx`; o card de tarefas é o `PainelTarefas` modo `ficha`.
  Todo cliente passa por aqui, inclusive o que só tem Migração: o
  `/api/ficha` responde 404 sem registro de cliente. O caminho antigo em
  vanilla da Visão Geral e do Informações (cards de contatos, chamados, NPS,
  dados cadastrais, progresso, operacional, Health e URs), que só servia
  para a ficha sem cadastro, foi apagado em 22/12/2026; o `health.js` e o
  `urs.js` ficaram só com a carga dos dados. O CSS desses cards continua
  (parte das classes é usada pelo React).
- **Ficha do cliente: cabeçalho e Histórico (`src/telas/ficha/`,
  2026-12-21, item 7 etapa 1):** mesmo modelo da Visão Geral. O `ficha.js`
  segue dono da barra de abas, das outras abas e das regras (flags,
  migração, cancelamento); o React desenha.
  - `Cabecalho.tsx`: título, IdCentral, engrenagem, `BotaoContato`, botão
    Anotações (com contador), menus "⋯" e "Adicionar" e as tags (Cancelado,
    Momento, Persona, Flag com Sinalizar/Escalar/Rebaixar/Encerrar,
    Atrasado, Migração, `TagsRadar`). Props de `propsCabecalhoReact(data)`;
    ponte `window.montarCabecalhoFicha(container, props|null)`
    (`#ficha-cliente-cabecalho`, `key` = cliente; `null` limpa).
  - `Historico.tsx`: Timeline (`Timeline.tsx`, caminho em SVG medido com
    `ResizeObserver`) e Detalhado em chat (`Chat.tsx`), filtros no estilo
    Excel (`FiltroExcel.tsx`). Ponte `window.montarHistoricoFicha(container,
    props)`; o `mostrarFichaAba` cria `#ficha-historico-raiz` e liga a
    classe `ficha-historico-detalhado-ativo` (CSS em `ficha.css`).
  - `PainelAnotacoes.tsx`: painel lateral "Anotações" (Hoje/7 dias). Fecha
    pelo evento `ficha:fechar-anotacoes` (shim `fecharPainelNotas`).
  - `ModalAcontecimento.tsx`: "Novo acontecimento"/editar/transformar nota.
    Ponte `window.abrirModalAcontecimento(cliente, evento, opcoes)` (o
    shim `abrirModalFichaChatEvento` chama).
  - `registros.ts`: store único (notas, eventos, histórico de tarefas,
    Radar) do cliente aberto, com `useSyncExternalStore`. Expõe
    `window.registrosFicha = { invalidar, mudaram }` para o JS antigo e
    recarrega tarefas ao ouvir `tarefas:mudou`.
  - As cores de tag/setor (`EVENTO_TAG_COR`, `IMPLANTACAO_SETOR_COR`)
    estão copiadas do `implantacao.js` em `historicoDados.ts`; um teste
    confere que as duas listas batem.
- **Ficha do cliente: aba Implantação (`src/telas/ficha/implantacao/`,
  2026-12-21, item 7 etapa 2):** ponte `window.montarImplantacaoFicha(
  container, props)` (`#ficha-implantacao-raiz`, criado pelo
  `mostrarFichaAba`). Props de `propsImplantacaoReact(implantacao)` no
  `ficha.js`: o resumo já calculado (status pelo `statusImplantacaoCard`,
  etapa, atalho para o Onboarding, implantador) e as ações que atualizam o
  objeto da Ficha depois de salvar (`objetivosSalvos`).
  - `AbaImplantacao.tsx`: resumo do topo e a ordem dos cards.
  - `DiagnosticoImplantacao.tsx` (2026-12-23): card do diagnóstico.
    `diagnostico.ts` guarda o salvo e o rascunho; um GET só, ao abrir a aba,
    alimenta o card e o score do topo.
  - `DescricaoImplantacao.tsx` (2026-12-23): card da descrição.
    `descricao.ts` guarda a versão salva e o rascunho (PUT
    `.../descricao-implantacao`); `textoDescricao.ts` interpreta parágrafos e
    listas; `saidaImplantacao.ts` confere os rascunhos da descrição, do
    diagnóstico e dos objetivos antes de sair (`podeSair` do `estadoFicha.ts`).
  - `PainelObjetivos.tsx`: objetivos, sub-atividades, modo de edição e
    impedimentos por objetivo. `ModalAdicionarObjetivo.tsx`: templates ou
    do zero.
  - `objetivos.ts`: regras puras e o store do rascunho do cliente aberto
    (sobrevive à troca de aba; só reinicia ao trocar de cliente).
    Auto-save com 600 ms de pausa e um PUT por vez; ids temporários
    (`x-…`) trocados pelos reais na resposta, com chave estável no React.
    `window.objetivosFicha = { podeSair, limparTemplates }`, usada pelos
    shims `confirmarDescartarObjetivosImplantacao` e
    `limparCacheObjetivosTemplates` do `ficha.js`.
  - Saíram `templates/modais/objetivo-adicionar.html` e o estado dos
    objetivos do `implantacao.js`.
- **Ficha do cliente: aba Onboarding (`src/telas/ficha/onboarding/`,
  2026-12-21, item 7 etapa 3):** checklist dos 5 marcos. Ponte
  `window.montarOnboardingFicha(container, props)` (`#ficha-onboarding-raiz`);
  props de `montarOnboardingFichaReact` no `ficha.js`: `implantacao`,
  `cancelado` (pelo `clienteCancelado` do `nucleo.js`) e
  `acoes.recarregar` (`carregarFichaCliente(idcentral, "marcos")`, chamado
  depois de salvar).
  - `marcosFicha.ts`: regras puras (rascunho inicial com a mesma conversão
    do backend para clientes antigos, progresso, conclusão, prazos) e o
    store do rascunho. Reinicia a cada montagem da aba, mantendo o marco
    aberto se for o mesmo cliente. Usa `regrasMarcos()` e `marcoAtrasado`
    de `telas/implantacao/marcos.ts` e o checklist padrão de
    `dadosApp().checklistMarcosPadrao`.
  - `AbaOnboarding.tsx`: lista dos marcos e painel do marco (mesmas
    classes de `implantacao.css`). "Salvar marcos" faz `PUT
    .../marcos`, invalida os eventos do Histórico e recarrega a Ficha.
  - `window.marcosFicha = { podeSair }`, usada pelo shim
    `confirmarDescartarMarcos` do `ficha.js`.
  - Saiu `templates/telas/ficha-marcos-reserva.html` (os nós fixos que o
    JS antigo movia para a aba).
- **Ficha do cliente: aba Migração (`src/telas/ficha/migracao/`,
  2026-12-21, item 7 etapa 4):** sub-abas Ativa | Histórico. Ponte
  `window.montarMigracaoFicha(container, props)` (`#ficha-migracao-raiz`);
  props de `montarMigracaoFichaReact` no `ficha.js`: `implantacao`,
  `migracoes` (lista de `/api/ficha`), `subAba` e as ações
  `subAbaMudou` (guarda em `fichaMigracaoSubAba`, que volta para "Ativa"
  ao trocar de cliente), `iniciarMigracao` (`iniciarMigracaoNaFicha`, a
  mesma do cabeçalho), `recarregar(subAba)` (`recarregarFichaNaMigracao`),
  `abrirInformacoes` (`abrirConfigMigracaoCliente`). "Ver veículos" abre
  direto a tela React (`abrirTelaVeiculos`, `telas/migracao/veiculos/`).
  - `AbaMigracao.tsx`: migração ativa (dados, resumo por modelo via `GET
    .../resumo-planilha`, "Importar da planilha", cancelar com motivo,
    acesso à plataforma de origem com senha mascarada) e os cards do
    Histórico (números de `snapshot_encerramento`). Etapa e datas usam
    `ETAPA_ROTULO`/`dataMigracao`/`diasNaEtapa` de `telas/migracao/dados.ts`.
  - `ModalFinalizarMigracao.tsx`: formulário de finalização (`Modal`
    padrão, `POST .../finalizar`).
  - Saiu `templates/modais/finalizar-migracao.html` e o desenho da aba do
    `ficha-abas.js`.
- **Ficha do cliente: aba Projetos (`src/telas/ficha/projetos/`,
  2026-12-21, item 7 etapa 5):** seletor [Ativos | Histórico (N)], cartões
  (`CardProjeto` do CRM → Projetos) e o detalhe do projeto. Ponte
  `window.montarProjetosFicha(container, props)` (`#ficha-projetos-raiz`);
  props de `montarProjetosFichaReact` no `ficha.js`: `implantacao`,
  `projetos`, `visao`, `abertoId` e as ações `navegou` (guarda
  `fichaProjetosVisao`/`fichaProjetoAbertoId` e atualiza a URL
  `?projeto=<id>`), `recarregar` (`recarregarProjetosFicha`) e
  `novoProjeto` (modal antigo do `crm.js`). O "Novo projeto" e o
  CRM → Projetos continuam abrindo um projeto por aquelas variáveis.
  - `DetalheProjeto.tsx`: ações (concluir, cancelar, reabrir, excluir só
    para `adm`), KPIs, Dados (motivo obrigatório quando paralisado),
    Etapas e o Histórico do projeto (`GET .../historico`). Encerrado é só
    leitura. Cada escrita chama `recarregar`, que redesenha a aba.
  - `projetosFicha.ts`: tipos, `requisicaoProjeto` (mesma regra do JS) e
    helpers. O controle segmentado é o `Segmentado` exportado de
    `Historico.tsx`.
- **Ficha do cliente: aba Financeiro (`src/telas/ficha/financeiro/`,
  2026-12-21, item 7 etapa 6):** só leitura. Ponte
  `window.montarFinanceiroFicha(container, { implantacao })`
  (`#ficha-financeiro-raiz`, montada por `montarFinanceiroFichaReact` no
  `ficha.js`). Valor de contrato do cadastro e colunas da planilha de CS
  (`dados_planilha`: último boleto, consumo, delta, e os boletos dos 12
  primeiros meses em "43 - 1"…"54 - 12" ou "1"…"12"), com o mês atual
  contado desde a `data_entrada`.
- **Modal de cadastro do cliente (`src/telas/cadastro-cliente/`,
  2026-12-22):** "Adicionar cliente" (só o essencial) e "Editar cliente"
  (com os complementares). Ponte `window.abrirModalCadastroCliente(props)`;
  os props vêm do `abrirModalImplantacaoCliente` do `implantacao.js`
  (mesmo nome e assinatura de antes, chamado pelas listas, pelo Controle
  de Marcos e pela engrenagem da Ficha): perfil, fase inicial, trava do
  "implantado", barra lateral (só com o contexto da engrenagem deste
  cliente), `queries` e as ações `salvarImplantado`
  (`salvarImplantadoCliente`), `salvo` (descarta o rascunho da ficha
  cadastral e recarrega a Ficha ou a lista da tela), `trocarAba`
  (`mostrarConfigFichaAba`, que fecha o modal com
  `window.fecharModaisConfigFicha` sem limpar o contexto) e `fechado`
  (limpa `fichaConfigContexto`). Salva pelo mesmo `POST /api/clientes` /
  `PUT /api/clientes/<id>`. O `Modal` comum ganhou `subtitulo` e
  `lateral` (a barra precisa ser filha direta do `.modal`). Saíram
  `templates/modais/implantacao-cliente.html` e o
  `criarComboboxPesquisavel` do `nucleo.js` (só esse modal usava).
- **Engrenagem da Ficha: Migração e Credenciais SSX
  (`src/telas/config-ficha/`, 2026-12-22):** os três painéis da
  engrenagem (cadastro, migração e credencial) são modais React com a
  mesma barra lateral (`BarraConfigFicha.tsx`: Implantação só pra cliente
  com implantação, Migração só com uma migração, Credenciais sempre). O
  `ficha.js` continua dono do contexto (`fichaConfigContexto`,
  `abrirConfigFicha`, `mostrarConfigFichaAba`, `lateralConfigFicha`); trocar
  de painel chama `window.fecharModaisConfigFicha()` (fecha o aberto sem
  limpar o contexto) e abre o outro. Fechar ou salvar limpa o contexto.
  - `ModalConfigMigracao.tsx` (ponte `window.abrirModalConfigMigracao`;
    props de `abrirModalMigracao`, pelo Controle de Migração, e de
    `abrirConfigMigracaoCliente`, pela Ficha, no `migracao.js`): campos da
    migração ativa (`PUT /api/clientes/<id>/migracoes/<id>`, sem
    idcentral/cs, que a rota ignora), etapa só exibida, link da planilha
    travado depois de salvo (admin libera com confirmação e o "Criar
    planilha" manda `substituir: true`) e os modelos de rastreador
    (`.../modelos`). O caminho da migração "solta"
    (`/api/migracao/clientes/<id>`, com IdCentral e CSM no modal) saiu: o
    `GET /api/migracao/clientes` só devolve migração de cliente e não há
    mais rota de escrita nesse caminho.
  - `ModalCredencialFicha.tsx` (ponte `window.abrirModalCredencialFicha`;
    props de `abrirModalFichaCredencial`, `ficha.js`): login e senha da
    credencial SSX (`PUT /api/ficha/<idcentral>/credencial`), também
    aberto pelo card da aba Informações.
  - Saíram `templates/modais/migracao.html`, `liberar-planilha.html` e
    `ficha-credencial.html`, o `ativarSidebarConfig` e o
    `popularSelectUsuariosPorArea` (só esses modais usavam).
- **Ficha do cliente: aba Informações (`src/telas/ficha/informacoes/`,
  2026-12-21, item 7 etapa 7):** ficha cadastral, em leitura por padrão;
  "Editar" põe a página toda em edição e "Salvar alterações" grava pelo
  `PUT /api/clientes/<id>` do modal de cadastro. Ponte
  `window.montarInformacoesFicha(container, props)`
  (`#ficha-informacoes-raiz`); props de `propsInformacoesReact` no
  `ficha.js`: `valores` (`valoresFichaCadastro`), `leitura` (fase,
  entrada, flag, "Sim · desde…", fases sempre implantadas, migração,
  objetivos, situação calculada e indicadores da planilha), `opcoes`
  (fases; Persona e Momento vêm de `telas/cadastro-cliente/opcoes.ts`), `queries`,
  `contatos`, `documentos`, `credencial` e as ações `csDaFase`,
  `buscarUsuarios` (`buscarUsuariosOpcoes`), `carregarEstados`,
  `carregarMunicipios` (`municipiosDoEstado`, `implantacao.js`),
  `aposSalvar` (`salvarImplantadoCliente` se o "implantado" mudou +
  `carregarFichaCliente`), `abrirCredencial` e `documentosMudaram`.
  - `cadastro.ts`: regras puras (máscaras CNPJ/CEP, completude, payload)
    e o store do rascunho, que sobrevive a redesenhos da aba e é
    descartado ao trocar de cliente. `window.cadastroFicha = { podeSair,
    descartar }`: o shim `confirmarDescartarFichaCadastro` e o modal de
    cadastro (`implantacao.js`, que vence um rascunho do mesmo cliente).
  - `Campos.tsx`: campo leitura/edição, lista de usuários por carteira (CS
    "pendente" depois de trocar a fase) e Estado/Cidade com o `Combobox`
    (cidade vira texto livre se a lista do IBGE falhar).
  - `Lateral.tsx`: contatos rápidos, completude, documentos (PDF em
    base64, `POST/DELETE .../documentos/<tipo>`) e credencial SSX.
- **Feed / Mural da equipe (`src/telas/feed/`, 2026-12-10):** a tela saiu do
  `equipe.js` sem mudar comportamento nem rotas (`/api/feed*`, mesmas
  classes `.feed-*` do `equipe.css`). Container `#feed-raiz` em
  `templates/telas/feed.html`; roteador `montarIlhaReact("Feed",
  "feed-raiz")`, remontando a cada abertura (`key` nova), como o
  `carregarFeed` antigo. `dados.ts` tem tipos e regras puras (tempo
  relativo, separador de dia, @menção como link, cor/iniciais do avatar),
  `api.ts` as chamadas, `imagens.ts` o redimensionamento no canvas,
  `comum.tsx` contexto, Avatar e TextoComMencoes, `PostFeed.tsx` o card com
  curtidas e comentários e `Composer.tsx` a caixa de publicar (textarea não
  controlado, por causa do autocomplete). Pontes:
  - **notificação → Feed:** o clique numa notificação de post
    (`abrirAlvo` em `src/telas/notificacoes/dados.ts`) grava
    `window.feedPostParaFocar` e abre a tela; o `TelaFeed.montar.tsx` lê e
    limpa. Post fora da lista vem de `GET /api/feed/<id>` e entra no topo.
  - **React → antigo:** só `irParaPerfilEquipe(id)` (autor e @menção, no
    `navegacao.js`). Presença (`usePresenca`, contador "N online") e
    @menção (`MenuMencao`, mesmo cache de usuários) vêm de módulos React
    (2026-12-17).
- **Equipe, Notificações, @menção e presença (2026-12-17):** saíram do
  `equipe.js` (apagado) e do `usuarios.js` sem mudar comportamento, rotas
  nem classes CSS.
  - `src/presenca.ts`: heartbeat `/api/presenca` a cada 60s com a aba
    visível (401 manda para `/login-app`), store com `useSyncExternalStore`;
    `usePresenca()` devolve o Set de ids online e o avatar põe
    `esta-online` no elemento com `data-presenca-id`. Iniciado pelo
    `main.tsx` em toda página (import dinâmico). Ponte
    `window.presencaEstaOnline(id)` (a tabela de Usuários, já React, usa
    `usePresenca` direto).
  - `src/mencao.tsx`: `<MenuMencao campo={ref} carregarUsuarios? dica?>`
    dentro do `.mention-campo`. O campo continua não controlado; o menu
    ouve `input`/`keydown`/`blur` no próprio elemento (antes do
    `onKeyDown` do React: Enter/Tab escolhe sem enviar o formulário, Esc
    fecha só o menu). Mapa "@Nome " → id por campo (`idsMencionados`
    re-varre o texto no envio; `limparMencoes`). Cache de
    `/api/app-usuarios/opcoes` compartilhado com o Feed; ponte
    `window.limparCacheMencao()`; a tela de Usuários (React) chama
    `limparCacheMencao` direto ao salvar ou desativar.
  - `src/telas/notificacoes/`: `estado.ts` (store do sininho: total de não
    lidas + 10 recentes, polling de 60s, `abrirNotificacao` marca como lida
    e navega, `lerTodas`), `dados.ts` (rotas, `rotuloDia`,
    `agruparPorDia`, `abrirAlvo` com o destino por `entidade_tipo`),
    `ItemNotificacao`, `Sininho` (montado pelo `main.tsx` em
    `#notif-menu-raiz` da topbar) e `TelaNotificacoes` (`#notificacoes-raiz`,
    `montarIlhaReact("Notificacoes", …)`; cache por filtro guardado no
    módulo e `seq` contra resposta atrasada, como antes). A página atualiza
    o contador do sininho ao carregar.
  - `src/telas/equipe/`: `dados.ts` (setores na ordem fixa, aniversário,
    WhatsApp, subtítulo da carteira) e `TelaEquipe` (grade ou página da
    pessoa). O roteador chama `window.montarTelaEquipe(el("equipe-raiz"),
    usuarioId)` a cada abertura; a página põe o nome no `#topbar-titulo` e
    usa o `PainelTarefas` (modo `equipe`) direto, sem ponte.
- **Configurações e Minha conta (2026-12-17):** `src/telas/configuracoes/`
  e `src/telas/minha-conta/`. Mesmas rotas e classes CSS de antes.
  - O roteador continua dono da URL e das permissões
    (`/configuracoes/<painel>/<área>/<aba>`, `dadosApp().configPode`):
    `mostrarConfigPainel` (usuarios.js) chama
    `window.montarTelaConfiguracoes(el("config-react-raiz"), {painel,
    sub2, sub3})` a cada navegação; ao sair da tela,
    `window.desmontarTelaConfiguracoes`.
  - `TelaConfiguracoes`: cards de escolha (`AreaCard`/`GradeAreaCards`,
    `src/componentes/AreaCard.tsx`) e um componente por painel:
    `usuarios/Usuarios` (admin), `templates/Templates` (objetivos +
    perfis de acesso), `integracoes/Integracoes` (URs, bases SSX sem
    cliente, API documentação/chaves, Radar), `ConfigContatos`,
    `ConfigHealth` (os dois sobre `FormularioNumerico`) e
    `Atualizacoes`.
  - `permissoes.ts` (catálogo `dadosApp().permissoesCatalogo`,
    `abasDePermissoes`/`permissoesDeAbas`/`abasPadrao`) e `ArvoreAbas`
    (componente único da árvore de abas, controlado) servem o modal de
    template e o de usuário.
  - `usuarios/`: `regras.ts` (áreas, cargos e fases de
    `dadosApp().equipeRegras`, `atribuicoes` = payload de carteira e
    supervisão), `CamposEquipe` (select com valor "(antiga)",
    `GrupoFases`, `CampoCarteira`), `ModalUsuario` (dados + perfil de
    acesso no mesmo form; `personalizadas` null ≠ {}), `ClientesPendentes`
    (409), `ModalUsuariosLote` e `TransferirCarteira` (`FormTransferir`,
    componente único: painel do modal de usuário e modal avulso).
  - Ponte `window.abrirTransferirCarteira(opcoes)` (registrada no
    `main.tsx`, import dinâmico): usada pela CRM → Clientes e pelo
    `selecaoTransferencia` das listas da fase. Depois de transferir limpa
    o cache de responsáveis do React e o do `crm.js`
    (`window.limparCacheResponsaveisFiltro`).
  - Ponte `window.limparCacheObjetivosTemplates()` (shim no `ficha.js`,
    que repassa a `window.objetivosFicha.limparTemplates`): chamada ao
    salvar/excluir template de objetivos.
  - `minha-conta/`: `TelaMinhaConta` (`#minha-conta-raiz`,
    `montarIlhaReact("MinhaConta", …)`; usa o `PainelTarefas` modo
    `minha-conta` direto), `ModalMinhaConta`, `ModalMinhaSenha`,
    `CorteFoto` (arrastar + zoom num visor de 260px, JPEG 200px; grava na
    hora em `PUT /api/app-usuario/foto`) e `dados.ts`
    (`aplicarFotoNoTopbar`/`aplicarNomeNoTopbar` mexem no topbar do
    Flask, fora do React). Ícone da engrenagem: `IconeEngrenagem`
    (`src/componentes`), o mesmo SVG do `nucleo.js`.
- **Implantação (2026-12-21):** `src/telas/implantacao/`.
  - `marcos.ts`: regras dos marcos, com espelho das regras do
    `implantacao.js`, que a Ficha continua usando. As regras vêm de
    `dadosApp().implantacaoMarcosRegras` (`marcos_implantacao.py`), e há
    uma cópia de reserva com os mesmos valores.
    - Etapas e os motivos de atraso.
    - Atrasado no marco, dias de atraso, parado (15 dias sem atividade) e
      possível risco.
    - Placas.
  - `controle.ts` + `ControleMarcos.tsx` / `KanbanMarcos.tsx`: Controle de
    Marcos.
    - Montagem: o container `#controle-marcos-raiz` fica numa section
      própria, `#tela-implantacao` (`templates/telas/controle-marcos.html`);
      antes ela dividia o painel `#saida` com a Migração. O roteador chama
      `montarIlhaReact("ControleMarcos", …)`.
    - Dados: lê `GET /api/clientes`, sem os clientes sem implantação e os
      em churn.
    - Kanban por etapa com os números clicáveis (no prazo, atrasados,
      parados, flags).
    - Lista em `<Tabela>`.
    - Filtros e visão ficam guardados no módulo entre aberturas.
    - Botões de escrita só com `podeOperar()`.
  - Pontes:
    - Vindas do JS antigo: `window.abrirModalImplantacaoCliente` (que abre
      o modal React de cadastro),
      `abrirModalNovoCliente("onboarding")`. O clique num cliente abre a
      Ficha (`window.irParaFicha`).
    - Expostas pelo React: `window.recarregarControleMarcos()`. O
      `carregarImplantacaoClientes()` do JS antigo chama essa ponte depois
      de salvar ou importar.
    - Para o JS antigo: `window.guardarImplantacaoClientesCache(lista)`,
      que preenche o cache que a Ficha e a busca global usam.
  - Dashboards:
    - `DashboardImplantacao.tsx` (`#dashboard-implantacao-raiz`, refeito em
      2027-01-02) busca as duas rotas (`cargaPainel.ts`, `useCarga`) e as
      entrega às partes:
      - `CardsImplantacao.tsx`: `/hoje` e `/resultados?dias=90`, sempre;
      - `HojeImplantacao.tsx`: `GET /api/dashboard-implantacao/hoje`;
      - `ResultadosImplantacao.tsx`:
        `GET /api/dashboard-implantacao/resultados?dias=30|90|365`. Com 90,
        usa a resposta dos cards (uma chamada só).
      As rotas ficam em `dashboard_implantacao_sql.py`: número fixo de
      consultas, cache de 5 min. `trechos` = `[estado, dia_inicio, dia_fim]`,
      com o dia 0 na entrada e as duas pontas incluídas.
    - `dadosPainelImplantacao.ts`: textos, filtros, ordem e posição da barra
      (funções puras). `listasImplantacao.ts`: listas que abrem em `ModalLista`.
      CSS `.dimp-*` em `dashboard.css`; quebra pela largura do conteúdo
      (`@container`), porque o menu lateral também aperta. Cores novas:
      `--impl-sem-valor` e `--impl-listra`.
    - Sem uso na tela desde então: `GET /api/dashboard-implantacao`,
      `/objetivos-atrasados`, `/concluidos-por-objetivos`, `/sem-objetivo` e
      quase todo o `dadosDashboardImplantacao.ts` (ficam
      `rotuloResponsabilidade` e `sufixoPlural`).
    - `dadosDashboardOnboarding.ts` + `DashboardOnboarding.tsx`
      (`#dashboard-onboarding-raiz`: atrasados por motivo, parados, tempo
      nos marcos e funil).
    - Os nomes `dados*` evitam colidir com os `.tsx` no Windows, que não
      diferencia maiúsculas de minúsculas.
    - `ModalLista.tsx` substitui os modais "Impedimentos filtrados" e
      "Clientes por objetivo". Os templates
      `modais/impedimentos-lista.html` e `modais/implantados.html` foram
      apagados.
- **Migração (2026-12-21):** `src/telas/migracao/`.
  - `dados.ts`: etapas do Kanban (espelho do `MIGRACAO_ETAPA_LABELS` do
    `migracao.js`, que a Ficha usa, e do `migracao_etapas.py`), filtros,
    números da barra, placas migradas, dias na etapa e a rota das ações
    (`urlAcao`: empresa fora do CRM usa `/api/migracoes/<id>/<acao>`).
  - `ControleMigracao.tsx` + `KanbanMigracao.tsx`: Controle de Migração.
    - Montagem: o container `#controle-migracao-raiz` fica numa section
      própria, `#tela-migracao` (`templates/telas/controle-migracao.html`).
      (O painel de Saída global, `#tela-saida-wrapper`, saiu em
      21/12/2026: a Importação e Consulta mostra a Saída dentro da tela.)
    - Dados: `GET /api/migracao/clientes`.
    - Kanban: arrastar e soltar nativo do HTML grava a etapa
      (`POST .../etapa`); soltar em Paralisada abre o modal do motivo.
    - Lista em `<Tabela>`, com a engrenagem e a lixeira (cancela a
      migração; não apaga o cliente).
    - Filtros e visão ficam guardados no módulo entre aberturas.
    - Escrita (adicionar, arrastar, engrenagem, lixeira) só com
      `podeOperar()`.
  - `ModaisControle.tsx` (paralisar e "+ Adicionar migração") e
    `ModalForaCrm.tsx` (resumo da empresa fora do CRM, com finalizar e
    cancelar; usado pelo Controle e pelo Dashboard). Os templates
    `modais/paralisar-migracao.html`, `adicionar-migracao.html`,
    `migracao-fora-crm.html` e `migracao-dashboard-lista.html` foram
    apagados.
  - `dadosDashboard.ts` + `DashboardMigracao.tsx`
    (`#dashboard-migracao-raiz`, `GET /api/migracao/dashboard`): cards
    por situação, tempo médio do ano, rosca por plataforma de origem
    (SVG próprio com as classes `.mig-graf-*`; as cores `--mig-serie-*`
    vêm da `#tela-dashboard-migracao`) e a lista de cada card em
    `<Tabela>` com busca.
  - Pontes (`ponte.ts`):
    - Vindas do JS antigo: `window.abrirModalMigracao(c)` (engrenagem).
      Cliente sem IdCentral abre direto a tela de veículos
      (`abrirTelaVeiculos`).
    - Expostas pelo React: `window.recarregarControleMigracao()`. O
      `carregarClientesMigracao()` do JS antigo chama essa ponte depois de
      salvar a configuração ou criar a planilha.
    - A Ficha abre na aba Migração por `irParaFicha(idcentral, "migracao")`.
  - Tela de veículos (`telas/migracao/veiculos/`, 23/12/2026; antes o
    overlay `veiculos-migracao` e ~1.100 linhas do `migracao.js`):
    - `abrirTelaVeiculos({clienteId, migracaoId, titulo, somenteLeitura})`
      abre em tela cheia (avulsa). Quem abre: "Ver veículos" da aba
      Migração da Ficha (o Histórico abre em somente leitura) e o Controle
      de Migração para cliente sem IdCentral.
    - `dadosVeiculos.ts`: colunas, status, consulta (`GET .../veiculos`
      com `pagina`, `tamanho=100`, `busca`, `status`, `col_<campo>`,
      `ordenar_por`/`ordem`), linhas novas (`novo-N`, só na tela e só na
      página 1), envio de SMS (`POST /api/comando/enviar`) e espera de job.
    - `TelaVeiculos.tsx`: cada linha é um `memo` com campos controlados.
      Sair de um campo grava só ele (`PUT .../veiculos/<id>`); Cliente +
      Veículo gravam a linha inteira (`POST .../veiculos/item`, cria ou
      renomeia). Escolher o modelo grava equipamento e comando juntos.
      O servidor recalcula os totais da migração nessas rotas; a tela só
      relê o resumo (`?pagina=0&tamanho=1`) para os chips e o
      "migrado/total" por cliente. Selecionar todos e enviar valem para a
      página carregada.
    - Verificar comunicação: `POST .../veiculos/verificar-comunicacao`,
      espera o job em `.../status/<job_id>`, recarrega e usa
      `status_por_veiculo` como dica de quem ainda não confirmou.
    - Larguras por arrasto: `componentes/tabela/colunasRedimensionaveis.ts`
      (chave `larguraColunas_veiculosMigracao`, só a 1ª linha do
      cabeçalho).
- **Ferramentas (2026-12-21, etapa 1):** `src/telas/ferramentas/`.
  - Sub-telas montadas pelo `ILHAS_REACT_POR_SUB` do `navegacao.js`, sem
    `key` nova: o estado continua ao voltar para a sub-tela.
    - `Comandos.tsx` (`#comandos-raiz`): SMS Market (autenticar, gerar,
      enviar, envio em massa). Os erros aparecem na própria tela; antes iam
      para o painel de Saída, escondido nessa sub-tela.
    - `SyncPlanilha.tsx` (`#sync-planilha-raiz`): prévia e aplicar.
  - `Validador.tsx`: modal avulso. O card chama
    `window.abrirValidadorPlanilha()`; o template `modais/validador.html`
    foi apagado.
  - `jobs.ts`: `acompanharJob` (polling de job longo com `?logs_desde=N`),
    usado também pela Importação e pelos Atalhos (`importacao/`).
- **Conversores de planilha (2026-12-21):**
  `src/telas/ferramentas/conversores/`, um componente para os 7 tipos.
  - `Conversor.tsx` (`ConversorPlanilha`): carregar, mapear pela ordem do
    layout, ajustar, validar, verificar na SSX, baixar e importar pela API.
  - `configs.tsx` (`CONVERSORES`): o que muda por tipo (textos, tipo de
    importação, aviso de baixar, modal de referências, barra de ajustes).
    Conversor novo: um item aqui e a barra em `Ajustes.tsx`. As rotas do
    back-end seguem o "Padrão dos Conversores".
  - `Ajustes.tsx`: a barra de cada tipo, com peças comuns
    (`PreencherTodas`, `PreencherCor`, `PadraoGt06`, senhas, DDD).
  - `Modais.tsx`: login da SSX (com os logins salvos de
    `/api/credenciais`), Templates/Categorias e o aviso de baixar com erro.
  - Tabela: `<Tabela>` (tipo B) com células editáveis, a `Paginacao`
    no rodapé (25 a 500 por página) e as colunas "Linha" e "Prob."
    congeladas. A largura por arrasto usa
    `componentes/tabela/colunasRedimensionaveis.ts` (antes no
    `migracao.js`), com as mesmas chaves no localStorage.
  - Containers `#conversor-<tipo>-raiz` (`templates/telas/ferramentas/`).
    Roteador: `ILHAS_REACT_POR_SUB` monta com
    `window.montarTelaConversorPlanilha(container, tipo)`.
  - O card chama `window.limparConversorPlanilha(tipo)` antes de abrir,
    e o conversor começa limpo. Voltar e avançar no navegador mantém o
    que estava.
  - "Importar via API" abre o `ModalImportacao` (`importacao/`) com a
    `origem` do conversor (`rota`, `nome`, `fileId`): usa os registros já
    carregados (`/api/<rota>/usar-como-upload`) e erros antes de o modal
    ficar pronto voltam para o conversor.
- **Conversor KML (2026-12-21):** `src/telas/ferramentas/kml/`.
  - `motor.ts`: leitura do KML/KMZ (o KMZ é aberto no navegador, com
    `DecompressionStream`), validação, KML/CSV de saída e partes de 1000
    registros. Tudo roda no navegador. As regras são as mesmas do
    `conversorkml.py` e do conversor da Universidade Systemsat: mudou uma,
    muda nos três.
  - `ConversorKml.tsx`: formulário, resumo, downloads por parte (com o aviso
    de baixar com erro de `conversores/Modais.tsx`) e a lista de registros
    com problema em `<Tabela>`.
  - `EdicaoManual.tsx`: modal de edição com Aplicar e Reverter.
  - Container `#conversor-kml-raiz`. Roteador:
    `window.montarTelaConversorKml(container)`. O card chama
    `window.limparConversorKml()` antes de abrir.
- **Central de Importação, Importação e Consulta e Atalhos (2026-12-21):**
  `src/telas/ferramentas/importacao/`, montados por `Importacao.montar.tsx`
  (`#central-importacao-raiz`, `#importacao-consulta-raiz`, `#atalhos-raiz`).
  - `CentralImportacao.tsx`: os cards; cada um limpa o conversor (ou os
    Atalhos) e chama `window.irParaTela`.
  - `ImportacaoConsulta.tsx`: login avulso na SSX (sessão no store de
    `sessaoSsx.ts`, lida por `useSessaoSsx`; estado inicial pelo
    `/api/status` na partida do app), importação,
    deletar/associar em massa e consultas. A Saída fica dentro da tela,
    com `<Tabela>` paginada (100 por página), Exportar Excel e Limpar; volta
    ao texto inicial a cada entrada na sub-tela. A navegação continua
    encerrando a sessão avulsa ao sair (`limparAuthSeSaiuDaTela`). Perfil
    pelo `data-usuario-perfil` do `<body>`: visualização não vê a
    importação; só admin vê "Gerenciar logins" (`Credenciais.tsx`).
  - `ModalImportacao.tsx`: importação genérica (`/api/import/*`), com a
    sugestão de mapeamento de `mapeamento.ts`; também usado pelo "Importar
    via API" dos conversores.
  - `ModaisMassa.tsx`: Deletar veículos e Associar rastreadores (uma config
    por operação).
  - `Atalhos.tsx`: login próprio (`ModalLoginSsx`), lista da SSX em
    `<Tabela>` com funil por coluna e seleção (checkbox desligado para quem
    não tem código de integração; Shift marca o intervalo) e o modal de
    exclusão com progresso. O polling fica no componente da tela: fechar o
    modal no meio não para o acompanhamento. `window.limparAtalhos()` (card
    e menu) faz a tela começar limpa.
  - `Progresso.tsx`: `BarraProgresso`, `LogMassa` e `useJobMassa`.
- **Quebra-String (2026-12-21):** `src/telas/ferramentas/quebra-string/`.
  - `motor.js`: os decodificadores (GT06/CRX, X3Tech, E3, J-R12, Suntech,
    ST310U/ST340UR, RST, MT2000, Teltonika). É cópia literal do antigo
    `quebra-string.js` + `quebra-string-suntech.js`, só com os exports, e
    fica em **JS de propósito**: são ~3.800 linhas de regra de protocolo e
    reescrever em TS arriscaria mudar a decodificação. Os tipos ficam em
    `motor.d.ts`. O `tsc` do projeto não checa o `.js`.
  - `QuebraString.tsx`: entrada, protocolo (automático ou forçado), faixa de
    bytes, `<Tabela>` dos campos ligada aos bytes (clique e hover), link do
    mapa e o modal "Equipamentos disponíveis".
  - Protocolo novo: parser e perfil (`QUEBRA_STRING_PERFIS`) no `motor.js`;
    nome do "Auto:" (`PERFIL_NOME`), opção do select (`PROTOCOLOS`) e lista
    de equipamentos (`EQUIPAMENTOS`) no `QuebraString.tsx`.
  - Pacote próprio no build (`QuebraString.montar.tsx`), para o motor não
    pesar em Comandos/Sincronizar Planilha. Container `#quebra-string-raiz`.
    Roteador: `window.montarTelaQuebraString(container)`. O texto colado
    continua ao sair e voltar para a sub-tela.
- **Dashboard inicial (2026-12-23):** `src/telas/dashboard/` (antes
  `static/js/dashboard.js` e o modal `objetivo-clientes`). O roteador chama
  `window.montarTelaDashboard` no `#dashboard-raiz` a cada abertura (key
  nova).
  - `indicadores.ts`: tipos dos cards de `/api/dashboard/indicadores`,
    número/variação, curva suave, escala do gráfico (degraus para contagem
    por evento).
  - `CardIndicador.tsx`: número, meta, variação, gráfico de evolução com a
    meta tracejada e dica ao passar o mouse, mini-indicadores. Número e
    mini-indicadores com `lista` abrem `ModalListaKpi` (dados de
    `card.listas`, sem nova consulta); a linha abre a Ficha.
  - `TelaDashboard.tsx`: Modo TV (classe `body.modo-tv`, tela cheia do
    navegador, Esc/voltar/sair da tela cheia saem, atualiza a cada 5 min),
    botão de modo noturno (usa `window.aplicarTema` do `navegacao.js`) e
    a carga de `/api/clientes`, que atualiza a lista da busca global
    (`guardarBuscaGlobalClientes`).
  - CSS do Modo TV em `dashboard.css`: `#dashboard-raiz` vira a coluna da
    camada e só ficam `.kpi-grid` e `.kpi-tv-barra`; a lista abre por cima
    (`.overlay-kpi-lista`).
- **Dashboard de Ongoing (2026-12-23):** `src/telas/dashboard-ongoing/`, reusa
  `Grafico` (de `CardIndicador.tsx`) e `ModalListaKpi`; CSS `.ongoing-*` em
  `dashboard.css`. `GET /api/dashboard-ongoing`
  (`indicadores_dashboard.CARDS_ONGOING`: `card_cobertura`, `card_health` e
  `card_red_flags` com `fase="ongoing"`).
- **Clientes em Ongoing (2026-12-21):** `src/telas/clientes-fase/`,
  `TelaClientesFase` com a fase por parâmetro (hoje só `ongoing`).
  - Container `#clientes-ongoing-raiz` (`templates/telas/clientes-fase.html`,
    ainda dentro do `{% for %}`); roteador
    `montarIlhaReact("ClientesOngoing", …)`.
  - Mesmo formato da CRM → Clientes: busca, CS e Comercial, `<Tabela>`
    (ordem padrão Cliente A→Z) e, só para admin, o modo de
    transferir responsável (`BotaoModoTransferir`, o mesmo da CRM →
    Clientes, e `abrirTransferirCarteira`).
  - Pontes: `window.recarregarClientesFase()`, que o
    `recarregarListaClientesTelaAtual` do JS antigo chama depois de salvar
    o modal de cliente, e `window.guardarClientesFaseCache(lista)`, que
    preenche o `clientesFaseCache` do `implantacao.js`, usado pela Ficha.
- **Pontes do Radar (2026-12-14):** `window.montarPainelRadar(container)`
  (Configurações → Integrações → Radar, `config-integracoes.js`) e
  `window.abrirOcorrenciaRadar(clienteId, ocorrenciaId, aoMudar)`
  (Histórico → Detalhado, `telas/ficha/Chat.tsx`). A ponte
  `window.montarTagsRadar` saiu em 21/12/2026: o cabeçalho React usa o
  `TagsRadar` direto.
- **Pontes React → antigo:** `window.irParaFicha(idcentral)` (clique na
  linha da Churn); `window.abrirClientesCrmFiltrados({ uf, estagio, csm, vendedor })`
  (`crm.js`; cliques do Dashboard CRM: abre CRM → Clientes filtrada; tudo
  opcional, o que não vier limpa o filtro; `csm`/`vendedor` aceitam
  `CRM_FILTRO_SEM_CSM`/`CRM_FILTRO_SEM_VENDEDOR`, repetidos no `dados.ts`).
  Estado, CS e Comercial ficam pendentes (`crmFiltrosPendentes`) até o
  select ter as opções, porque CS e Comercial são preenchidos depois de
  buscar os nomes.
- **Rotas da Churn:** `/api/churn` (registros + `motivos`, a lista
  `CHURN_MOTIVOS`), `/api/churn/base-mensal` (base ativa no início de cada
  mês, `clientes_sql.base_ativa_mensal`; corte da taxa em
  `CHURN_TAXA_CORTE`, `CHURN_TAXA_CORTE_CONFIRMADO = True` desde
  23/12/2026; com `False` a tela mostra "(a confirmar)") e `/api/churn/exportar` (POST com os registros filtrados).
- **Build:** `npm run build` roda o typecheck e gera `static/dist/`
  (`manifest.json` + `assets/` com hash). `static/dist/` e
  `frontend/node_modules/` não vão para o git; o Render gera no deploy.
- **Como entra no `index.html`:** `{{ vite_tags() }}` (helper
  `vite_assets.py`, registrado no Jinja pelo `app.py`) no fim do
  `<body>`, depois dos dados injetados. Lê o `static/dist/manifest.json` e devolve o
  `<script type="module">` da entrada (mais CSS/preload, se houver). Sem
  manifest devolve vazio; com `VITE_DEV_SERVER` aponta para o Vite.
- **Partida:** o `main.tsx` importa os módulos da casca (que registram as
  pontes `window.irParaTela`, `irParaFicha`, `aplicarTema`, caches das
  listas), lê a sessão avulsa da SSX (`atualizarSessaoSsx`, `/api/status`),
  liga a presença, registra as pontes dos modais e monta a casca
  com o roteador no `#app-casca`. Até a rodada 2a cada tela era uma
  "ilha" (`window.montarTela<Nome>`); até a 3 havia o evento
  `ilhas-react-prontas` para o JS antigo.
- **Peso:** a entrada leva React, React DOM, React Router e a casca
  (~126 KB gzip), que toda tela usa; cada tela desce só quando abre
  (`lazy`).
- **Fetch:** `api<T>(url, init)` em `src/api.ts` trata a resposta igual ao
  antigo `parseJsonResponse` do `nucleo.js` (mesmas mensagens: sessão expirada,
  "O servidor demorou para responder…", "Resposta inesperada do
  servidor."). JSON com `{ok: false}` volta como veio.
- **Visual:** as telas usam as classes e variáveis de `static/css/` (ex.:
  `dashboard-tiles`, `stat-tile`); nada de CSS próprio por tela.
- **Tela de teste:** a `/ferramentas/teste-react` da Fase 2 foi removida em
  06/12/2026, junto com a entrada da Churn em React.
- **Tamanho:** a Churn (React + Recharts) dá ~680 kB (~200 kB gzip) e só
  desce quando a tela abre (`chunkSizeWarningLimit: 800` no
  `vite.config.ts`). Os testes do Vitest simulam `ResizeObserver`
  (`src/testes/setup.ts`), que o Recharts usa e o jsdom não tem.
- **Tela nova React, passo a passo:** componente em `src/telas/`, rota em
  `src/roteador/rotas.tsx` (com `Liberada` se for aba do perfil de
  acesso) e, enquanto a casca for JS, a tela em `CAMINHO_POR_TELA`,
  `TELA_POR_CAMINHO_RAIZ` e no título da topbar do `navegacao.js`.

## App Personalizado (2026-12-08)

- **Código:** `app_personalizado_sql.py` (regras + importação),
  `rotas/app_personalizado.py`, tela React em
  `frontend/src/telas/app-personalizado/` (`dados.ts` puro e testado,
  `CardApp.tsx`, `Modais.tsx`, `TelaAppPersonalizado.tsx`),
  `static/css/app-personalizado.css`. Ilha `window.montarTelaAppPersonalizado`,
  container `#app-personalizado-raiz`.
- **Tabelas:** `app_kanban_cards` (`cliente_id` → `clientes`, SET NULL),
  `app_kanban_dados` (checklist por `grupo_id`) e `app_kanban_movimentos`
  (histórico por `grupo_id`, sem FK pro card: sobrevive à junção iOS+Android).
  Datas sem fuso, em horário de Brasília (`agora_br`).
- **Rotas** (`/api/app-personalizado`; leitura livre, escrita barra
  `visualizacao`): `GET ""` (tudo: cards, checklists, etapas, comerciais),
  `GET /clientes`, `POST /cards`, `PATCH /cards/<id>` (só
  `CAMPOS_EDITAVEIS`), `POST /cards/<id>/mover` e `DELETE /cards/<id>`
  (devolvem a lista toda), `POST /grupos/<g>/prioridade`,
  `GET /grupos/<g>/movimentos`, `PUT /grupos/<g>/dados`,
  `GET /exportar?stage=` (XLSX).
- **Mover:** card único entrando em etapa de plataforma ganha um card
  `android` (o original vira `ios`); voltando pra `ETAPAS_CARD_UNICO`, fica o
  card de `id == platform_group_id` e o outro é apagado. Depois de todo
  mover/excluir, `_recompactar_prioridades` renumera 1..N os clientes em
  Em desenvolvimento.
- **Pendências e relatório** são calculados no front (`dados.ts`) a partir
  da lista; o relatório imprime pelo `window.print()` (CSS `@media print`).

## URs por cliente (2026-12-07)

- **Código:** `urs_sql.py` (parse, upsert, leituras, crescimento),
  `rotas/urs.py`, comando `flask importar-urs` em `app.py`,
  `static/js/urs.js` + `static/css/urs.css`.
- **Leitura da planilha:** API do Sheets com a conta de serviço do Firebase
  (`planilha_migracao._servico_sheets`), `UNFORMATTED_VALUE`. A planilha
  precisa estar compartilhada como leitor com o e-mail da conta de serviço.
  Colunas encontradas pelo texto do cabeçalho; na aba "D" só A–I.
- **Tabelas:** `ur_comunicacao` e `ur_base`, `UNIQUE(base_ssx, data)`,
  `cliente_id` NULLABLE (`ON DELETE SET NULL`). Upsert com
  `INSERT ... ON CONFLICT DO UPDATE` (Postgres e SQLite), em lotes de 1000.
  `pct_desatualizadas` é calculado na importação; diferenças e % da base,
  na consulta.
- **Execução:** sempre em thread (status na tabela `jobs`, tipo
  `importacao_urs` — ver "Jobs longos / timeout do Render";
  `GET /api/admin/urs/importar/<job_id>`), porque a primeira importação passa
  do tempo limite de requisição do Render. Disparo automático em
  `GET /api/clientes/<id>/urs` quando `max(ur_comunicacao.importado_em)` tem
  mais de 6 h (`rotas/urs.py`, INTERVALO_AUTOMATICO).
- **Última medição:** `DISTINCT ON (cliente_id)` no Postgres, MAX+join no
  SQLite (`_ultimas_por_cliente`).
- **Rotas:**
  - `GET /api/clientes/<id>/urs`, `/urs/crescimento?dias=7|30|90|tudo` e
    `/urs/historico?desde=`;
  - `GET /api/clientes/<id>/evolucao/urs?dias=7|30|90|tudo` (gráfico da
    seção Evolução; série em degrau de `urs_sql.serie_evolucao_urs`);
  - `GET /api/urs/ultimas`;
  - só admin: `POST /api/admin/urs/importar`,
    `GET /api/admin/urs/sem-cliente` e `POST /api/admin/urs/vincular`.
- **Migração:** `c8e1f4a7d2b9`. Depois dela:
  `python -m scripts.migracoes_unicas.preencher_base_ssx [--aplicar]`
  (preenche a partir de `dados_planilha["_chave_planilha"]`).

## Seção "Evolução" e Health Score (2026-12-08)

- **Front:** ilha React `frontend/src/telas/evolucao-ficha/` (Recharts, a
  mesma lib do resto), montada por `window.montarSecaoEvolucao(container,
  {clienteId, periodoUrs, recargaHealth})` em `static/js/ficha.js` (desde
  23/12/2026 a `VisaoGeral` renderiza direto, com período e recarga do
  `ficha/tela/estadoFicha.ts`)
  (`montarFichaEvolucao`). A Visão Geral é redesenhada a cada troca de aba:
  `SecaoEvolucao.montar.tsx` desmonta a raiz do container anterior
  (`desmontarIlha`). Período das URs = `fichaUrsPeriodo` de `static/js/urs.js`
  (trocar no card remonta a seção). Eixo X em tempo real (`scale="time"`), não
  categoria. Card do score e configuração: `static/js/health.js`.
- **Endpoints (um por gráfico, cada um carrega sozinho):**
  `rotas/evolucao.py` — `GET /api/clientes/<id>/evolucao/urs`,
  `/evolucao/financeiro`, `/evolucao/health`; `GET /api/clientes/<id>/health` (calcula, grava o
  registro de hoje e dispara a rotina diária se preciso);
  `GET|PUT /api/health/config` (só admin, PUT auditado).
- **Regras:** `health_sql.py`. Uma função pura por fator
  (`fator_queda_urs`, `fator_urs_desatualizadas`, `fator_consumo`,
  `fator_chamados`, `fator_flags`, `fator_marcos`), `calcular_health(cliente_id)`
  -> `{score, fase, fatores: [{chave, nome, valor, desconto, sem_dados,
  texto}]}` sem gravar nada. Escrita só por `registrar_health` (upsert por
  cliente+data+origem), `importar_saude_da_planilha`
  e `salvar_contagem_chamados`. Ganchos usam `registrar_health_seguro` (nunca
  derruba a operação principal); o sync usa `recalcular_em_segundo_plano`
  (thread, para não estourar o tempo limite).
- **Marcos — fonte única:** `marcos_implantacao.py` (ids, prazos, nomes,
  `marcos_vencidos`). O front recebe os mesmos valores em
  `dadosApp().implantacaoMarcosRegras` (`rotas/paginas.py`), e
  `static/js/implantacao.js` não tem mais a tabela própria.
- **Rotina diária:** sem agendador no Render (mesmo racional da importação de
  URs). Abrir a Ficha (`GET .../health`) dispara, em thread, se ainda faltar
  score de hoje para algum cliente ativo (no máximo uma tentativa por dia por
  processo). Conta chamados (só se `SSXDESK_API_KEY` existir) e grava o score
  de todos. Manual: `flask rotina-health`.
- **Tabelas (migração `b5d9e3a7c1f2`):** `cliente_health_registro`
  (`UNIQUE(cliente_id, data, origem)`, origem "sistema" | "planilha",
  `fatores` JSON), `health_config` (chave -> valor, padrões em
  `health_sql.CONFIG_PADRAO`), `cliente_chamados_contagem` (PK cliente_id) e
  `clientes.valor_unitario_ur`.
- **Depois da migração em produção:** `flask importar-saude-planilha` uma vez
  (idempotente).
- **Valor mínimo:** `health_sql.valor_minimo_do_cliente` — registro mensal
  mais recente, planilha de CS só como reserva (único ponto a tirar quando
  ela sair).
- **Financeiro:** `financeiro_sql.py`. Escrita só por
  `registrar_financeiro_mensal` / `registrar_financeiro_em_lote` (upsert por
  cliente+mês; None não apaga). O Sincronizar Planilha guarda boleto/mínimo de
  todas as linhas na prévia (`SYNC_PLANILHA_FINANCEIRO`) e, ao confirmar,
  grava o mês corrente numa transação (`_registrar_financeiro_do_sync`) e só
  então recalcula o Health em segundo plano. Leitura:
  `GET /api/clientes/<id>/evolucao/financeiro` -> 12 meses
  (`montar_serie_financeira`, função pura: registro > estimado pelo mês de
  contrato). Tabela `cliente_financeiro_mensal`
  (`UNIQUE(cliente_id, mes)`, `mes` = dia 1), migração `d2f6a8c4e1b7`.

## Últimas atualizações (2026-12-08)

- **Código:** `rotas/atualizacoes.py` (`GET /api/atualizacoes`, só admin; lê
  `atualizacoes.json` da raiz a cada chamada, sem cache), painel
  `#config-painel-atualizacoes` em `templates/telas/configuracoes.html`,
  tela em `frontend/src/telas/configuracoes/Atualizacoes.tsx` (React desde
  2026-12-17; antes `carregarAtualizacoes()` no `usuarios.js`), estilos
  `.atualizacao-*` em `static/css/usuarios.css`. Teste:
  `tests/test_atualizacoes.py` (inclui validar o arquivo real: id único, data
  ISO, itens não vazios).

## Controle de contatos ativos (2026-12-07)

- **Código:** `contatos_sql.py` (todas as regras: grupo, carteira, prazo,
  status, métricas, foto da semana, importação), `rotas/contatos.py`,
  `static/js/contatos.js` (só Configurações) +
  `static/css/contatos.css`, tela React `frontend/src/telas/contatos/`
  (`window.montarTelaContatos`, container `#contatos-raiz`, rota
  `/crm/contatos`, tela `contatos-crm` no roteador). Filtros iniciais da tela
  vêm de `irParaTela("contatos-crm", { filtros })` →
  `window.contatosFiltrosIniciais`.
- **Painel do Dashboard (2026-12-08):** ilha React
  `frontend/src/telas/painel-contatos/`, renderizado pelo Dashboard React
  (`telas/dashboard/TelaDashboard.tsx`) dentro da coluna lateral. O painel
  chama `window.atualizarStickyLateral()` ao mudar de altura (a função é
  registrada pelo Dashboard enquanto ele está montado). Peças
  compartilhadas com a página: `telas/contatos/api.ts`, `Urgencia.tsx`
  (switch, badge, chips), `Adiar.tsx` (Adiar, Adiados, popover).
- **Painéis da coluna lateral:** componente comum
  `frontend/src/componentes/PainelLateral.tsx` (título, resumo, recolher com
  localStorage por painel, aviso ao sticky). Painel novo = componente React
  dentro do `<aside className="dashboard-lateral">` do
  `TelaDashboard.tsx`, num `<div>` próprio. Hoje: `painel-contatos` e
  `painel-urs` (rota `/api/contatos/urs-queda`,
  `contatos_sql.urs_em_queda_do_responsavel`).
- **Urgência:** `contatos_sql.FATORES` + `contexto_urgencia` (uma consulta
  por fonte para a lista toda: flags abertas, URs da janela) +
  `urgencia_cliente`; cada item de `_montar_itens` leva `urgencia` e
  `adiamento`. Ordem: `contatos_sql.ordenar(itens, "tempo"|"urgencia")`.
- **Botão de contato (React desde 2026-12-15):** componente único
  `frontend/src/telas/contatos/BotaoContato.tsx` (botão, modal "Registrar
  contato" no `Modal` padrão e popover "Últimos contatos"); regras puras em
  `botaoContatoDados.ts`. As telas React usam direto, inclusive o
  cabeçalho da Ficha (`telas/ficha/Cabecalho.tsx`, desde 21/12/2026; a ponte
  `window.montarBotaoContato` saiu).
  Ao abrir, o modal busca `GET /api/clientes/<id>/contatos?limite=1` para
  saber `meu_contato_hoje`/`outros_hoje` (os itens da lista não trazem
  isso). Último canal usado: localStorage `contatoUltimoCanal:<usuario_id>`.
- **Só "falei" conta:** `contatos_sql.FALEI` entra em `_ultimos_contatos`
  (último por cliente; com várias linhas no mesmo dia vale o maior id),
  `_contatados_entre` (clientes distintos) e `estado_do_cliente`; tudo o
  mais (status, urgência, painel, cobertura, foto da semana, carteira do
  Meu painel) sai dessas três.
- **Tabelas:** `contatos_ativos` (UNIQUE cliente_id+data+usuario_id desde a
  migração c4e8a2d6f1b3; colunas `canal` e `resultado` com server_default
  'ligacao'/'falei'; índices
  (cliente_id, data desc) e (data)), `contato_config` (chave → valor),
  `contato_cobertura_semanal` (UNIQUE semana_inicio+responsavel+grupo; linha
  "TOTAL" por grupo), `contatos_adiamentos` (ativo = cancelado_em NULL e
  ate > hoje; índice cliente_id+cancelado_em). Dia local por `ZoneInfo("America/Sao_Paulo")`.
- **Rotas:** `POST /api/clientes/<id>/contatos` (`{canal, resultado, data,
  nota}`, upsert pelo trio cliente/data/usuário), `PUT`/`DELETE
  /api/contatos/<contato_id>` (todas devolvem `{ok, contato, estado}`),
  `GET /api/clientes/<id>/contatos?limite=` (também devolve o `estado` do
  botão, com `meu_contato_hoje`, `outros_hoje` e `ultimo_canal`), `GET /api/contatos?responsavel=&grupo=&status=a,b&busca=&limite=&metricas=1`
  (devolve também `eu`, `responsaveis`, `pode_supervisionar`),
  `GET /api/contatos/cobertura?semana=AAAA-MM-DD` (supervisor/admin),
  `GET`/`PUT /api/contatos/config` (admin), `GET /api/contatos/painel?responsavel=&ordem=`,
  `GET /api/contatos/adiados?responsavel=`, `POST`/`DELETE /api/clientes/<id>/adiamento`
  (`{ate, motivo}`). `ordem=urgencia|tempo` também em `/api/contatos`.
- **Migração:** `e3b7c1d9a5f2` (só cria; já insere a config inicial);
  `a4c8e2f6b1d3` (2026-12-08, só cria `contatos_adiamentos`). Depois:
  `python -m scripts.migracoes_unicas.importar_contatos_planilha [--aplicar]`.


## CNPJ e endereços do cliente (2026-12-08)

- Colunas texto em `clientes` (migração `e9a3c5f7b2d4`, padrão ""):
  `cnpj`, `endereco_cep/logradouro/numero/complemento/bairro` (o principal
  usa `estado`/`cidade` que já existiam) e `corresp_cep/logradouro/numero/
  complemento/bairro/cidade/estado`.
- `email` (2026-12-23, migração `a6d3f1b8c5e2`): segue as mesmas regras, no
  mesmo módulo; um endereço só, com formato validado. Preenche os e-mails da
  aba Ações (`ctx.email` em `acoes/mensagens.ts`).
- `documento_endereco.py` (puro): `CAMPOS`, `ROTULOS` (auditoria),
  `cnpj_valido` e `normalizar(data, atual, siglas_uf)`. CNPJ/CEP gravados só
  com dígitos; campo ausente do payload mantém o valor salvo; erro =
  `DocumentoEnderecoErro` → 400 no `PUT /api/clientes/<id>`.
- Front: `static/js/ficha.js` (`FICHA_CAMPOS_ENDERECO`, `formatarCnpj`,
  `formatarCep`, opção `mascara` em `construirFichaCadastroCampo`,
  `construirFichaCadastroLocalizacaoEdicao` parametrizado pelas chaves de
  estado/cidade). Testes: `tests/test_documento_endereco.py`.

## Perfis de acesso por aba (2026-12-09, etapa 1)

- **Fonte única:** `permissoes.py` — `CATALOGO_ABAS` (chave, rótulo, grupo,
  ícone, `acoes_disponiveis`; chaves = as de `TELAS_NAV` em
  `static/js/navegacao.js`, ícones = os do sidebar), `GRUPOS_ABAS`,
  `ABAS_SEMPRE_LIBERADAS`, `ABAS_POR_GRUPO_SIDEBAR`. Aba nova: acrescentar no
  catálogo, no sidebar (com o `{% if %}`), em `ABAS_POR_GRUPO_SIDEBAR` se for
  de grupo, e `@requer_aba` na rota de página.
- **Formato:** `{"clientes-crm": ["ver"], ...}`. Aba liberada = "ver" na
  lista. `normalizar_permissoes` (leitura) ignora chave/ação fora do
  catálogo; `validar_permissoes` (escrita) rejeita (`PermissoesInvalidas`).
  Etapa 2 acrescenta ações em `acoes_disponiveis`.
- **Resolução:** `abas_efetivas(perfil, permissoes_personalizadas,
  tem_template, permissoes_template)` — adm → todas; personalizadas não-None
  → as dele (`{}` = nenhuma); template → as dele; nada → `abas_padrao()`
  (todas menos `ABAS_CONFIG`).
  `abas_do_usuario_logado()` lê do banco a cada request (cache só em
  `flask.g`), via `perfis_acesso_sql.dados_de_acesso`.
- **Banco (migração `a3f8c1d6b247`):** tabela `perfis_acesso` (id, nome
  único, descricao, area nullable, permissoes JSONB, criado_em,
  atualizado_em); `usuarios.perfil_acesso_id` (FK RESTRICT, nullable,
  indexada) e `usuarios.permissoes_personalizadas` (JSONB nullable). Tipo
  `models.JSON_PERMISSOES` = `JSON(none_as_null=True)` com variante JSONB no
  Postgres (SQLite nos testes/servidor local). `none_as_null` é obrigatório:
  NULL (segue o template) e `{}` (personalizado vazio) não podem se misturar.
- **Barreiras:** `_renderizar_shell` (rotas/paginas.py) passa
  `abas_liberadas`, `grupos_sidebar_visiveis` e `permissoes_catalogo` ao
  template; a lateral (React, `casca/itensLateral.ts`) mostra só os itens de
  `dadosApp().abasLiberadas` e os grupos de `dadosApp().casca.gruposVisiveis`;
  `@requer_aba("<chave>")` nas rotas de página redireciona pra `/`
  (`/equipe/tarefas` → `quadro-tarefas` e `/onboarding` → `implantacao` são
  tratados à parte); Ferramentas Auxiliares é por página: chaves
  `ferramentas-central-importacao|comandos|quebra-string|validador` (não são
  telas de `TELAS_NAV`), sub-tela → aba em `ABA_POR_SUB_FERRAMENTAS`
  (conversores/importacao-consulta/atalhos → Central), checagem em
  `permissoes.ferramentas_liberada(sub)` (rotas `/ferramentas[/<sub>]`) e
  `telaLiberada("ferramentas", sub)` no front (mapa vai em
  `PERMISSOES_CATALOGO.ferramentas_por_sub`); cards da visão geral e itens do
  sidebar com `{% if %}`; `irParaTela` (navegacao.js) troca tela não liberada por
  `TELA_INICIAL` usando `dadosApp().abasLiberadas`. Listeners dos botões do
  sidebar usam `?.` porque o item pode não existir no HTML.
- **APIs NÃO barradas por aba** nesta etapa (pendência da etapa 2), com uma
  exceção: as áreas de Configurações. Grupo `configuracoes` do catálogo
  (`config-templates-objetivos|contatos|health|integracoes|atualizacoes`),
  painel → aba em `CONFIG_ABA_POR_PAINEL`. `config_liberada(painel, sub2)`
  decide a página `/configuracoes[/...]` (sem área nenhuma → `/`; área não
  liberada → `/configuracoes`; `admin` e `templates/perfis-acesso` só adm) e
  vai pronto ao front em `dadosApp().configPode` (`_config_pode` em
  rotas/paginas.py; `configLiberada` em navegacao.js; topbar, sidebar de
  Configurações e cards com `hidden`). As APIs das áreas trocaram
  `_sou_admin()` por `pode_area_config("<chave>")`: `/api/contatos/config`,
  `/api/health/config`, `/api/objetivos-templates` (escrita),
  `/api/admin/urs/*`, `/api/admin/api-externa[/chaves...]` e
  `/api/atualizacoes`. `/api/app-usuarios` e `/api/perfis-acesso` seguem só adm.
- **API (só admin):** `GET/POST /api/perfis-acesso`, `PUT/DELETE
  /api/perfis-acesso/<id>` (rotas/perfis_acesso.py; DELETE em uso → 409 com
  `usuarios`). `POST/PUT /api/app-usuarios` aceitam `perfil_acesso_id` e
  `permissoes_personalizadas` (PUT: só os campos presentes; erro de
  validação volta com `painel: "acesso"` para o modal abrir o painel certo).
- **Front (React desde 2026-12-17:** `ArvoreAbas`, `permissoes.ts`,
  `templates/PerfisAcesso` e `usuarios/ModalUsuario` em
  `frontend/src/telas/configuracoes/`; o texto abaixo descreve a versão
  antiga, mesma regra**): `static/js/perfis-acesso.js` — `criarArvoreAbas` (componente
  único da árvore, usado no modal de usuário e no modal de template),
  `abasDePermissoes`/`permissoesDeAbas`, a escolha de Configurações →
  Templates (cards `data-sub-templates`; `CONFIG_TEMPLATES_SUBABAS`,
  `mostrarSubTemplates`, `configTemplatesSubAtual` = null na escolha) e a lista/modal
  de perfis (`templates/modais/perfil-acesso.html`). Estado do modal de
  usuário em `usuarios.js` (`acessoTemplateId`, `acessoPersonalizadas`).
  URL `/configuracoes/<painel>/<sub2>`: `resolverCaminho` e `irParaTela`
  aceitam `sub2` só para `templates`.
- Testes: `tests/test_perfis_acesso.py`.
