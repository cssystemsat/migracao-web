# Histórico de Decisões

> Mudanças relevantes de requisitos/arquitetura e por que foram tomadas.
> Antes de "corrigir" algo que parece estranho no código, verificar aqui se
> não é uma decisão deliberada. Reconstruído a partir dos planos de trabalho
> e do histórico de commits disponíveis — não é exaustivo; complementar
> sempre que uma decisão permanente for tomada.

## Dashboard de Implantação: próxima ação (2027-01-02)

Pedido de Duda: a tela dizia o que estava travado, mas não o que fazer nem quem
faz.

- **A próxima ação é uma tarefa comum com uma marca** (`tarefas.proxima_acao`),
  não um cadastro novo: aparece também no Meu painel e na Ficha. Com várias
  marcadas abertas, vale a de prazo mais próximo.
- **Ligação opcional a um impedimento ou a um objetivo** (`impedimento_id`,
  `objetivo_id`). Só a ligação não bastaria: há cliente travado sem objetivo
  nenhum. Excluir o impedimento ou o objetivo só limpa a ligação.
- **Trocar ou tirar o cliente da tarefa desfaz a marca e a ligação.**
- **Concluída, cancelada ou excluída, o cliente volta para o texto do impedimento
  ou para "Definir próxima ação"**, mesmo que continue travado: falta decidir o
  passo seguinte.
- **O texto "Próxima ação" do impedimento continua** e vira o título da tarefa.
  Vale o do impedimento ativo mais antigo que tiver texto.
- **Responsável vem de `Cliente.implantador_usuario_id`**, nunca do nome em texto.
  Vazio ou inativo, o campo abre em branco, e não com quem está criando.
- **Quem acessa o dashboard ou a Ficha do cliente vê a tarefa**, mesmo que não seja
  pública: é a regra de toda tarefa com cliente. O formulário avisa.
- **Dias por responsável não são a soma das causas:** duas causas do mesmo
  responsável, no mesmo cliente e dia, contam uma vez. Com responsáveis
  diferentes, o dia conta para cada um.
- **"Em andamento" do ranking** são os em jogo no período menos os concluídos.
- **Card de KPI ganhou `tamanho="pequeno"` e `marcador`** (quadradinho com a cor
  do gráfico; o número fica na cor do texto). O tamanho grande passou de 64 para
  48.
- **Fechados, ranking e "O que mais trava" têm altura fixa** (6 objetivos e 5 causas), para a
  página não pular ao trocar filtro, período ou ordem; "Ver todos" abre a
  lista para baixo e a página cresce, sem rolagem interna. Nomes compridos cortam com reticências. Sem medalhas: a posição tem a
  cor da barra, azul em "Mais usados" e âmbar nas outras ordens.

## Cards de KPI dos dashboards: dois componentes (2027-01-02)

Pedido de Duda. Implantação, Onboarding, Ongoing, Migração, CRM, Churn, NPS e
Projetos usam `Indicador` (não clica) e `IndicadorClicavel`, com a mesma caixa e a
mesma fonte. Saíram o `CartaoKpi`, os cartões do NPS e os do topo da Implantação.
Dashboard inicial (Modo TV) e cards de gráfico, tabela e texto ficam de fora.

- **O que cada tom quer dizer, também nos próximos cards:**
  - `perigo`: problema ou perda;
  - `atencao`: parado ou perto do limite;
  - `marca`: em andamento e no ritmo;
  - `sucesso`: concluído ou meta atingida;
  - sem tom: contagem, valor ou nota.
- **Zero em card de problema** (`perigo` ou `atencao`) fica na cor do texto: zero
  atrasado não é alerta.
- **Sem lista para abrir, não clica.** Card selecionado continua clicável mesmo
  zerado, para dar para desfazer o filtro. No NPS, zero é nota: ele só deixa de
  clicar sem avaliações.
- **`aria-pressed` só quando filtra a tela.** Na aba Indicadores do NPS o clique
  troca de aba, então nenhum cartão fica selecionado.
- **Fundo fixo (TTFV):** o número fica na cor do texto; quem mostra a situação é o
  fundo.
- Um teste (`cards-kpi.test.ts`) falha se um dashboard criar card próprio.

## Visual vem de componentes compartilhados (2027-01-02)

Regra de Duda, também no `CLAUDE.md`: mudança pedida em uma tela é feita no
componente e vale para todas que o usam. Tela não cria estilo próprio; exceção só
quando Duda pedir explicitamente, registrada aqui.

## Tom de atenção mais claro no modo claro (2027-01-02)

Pedido de Duda: o texto de atenção estava marrom demais. Só o modo claro mudou.

- **`--crm-atencao-text`** passou de `#92400E` para `#B45309`. Fundo, borda e tom
  cheio continuam iguais. `--amarelo` e `--amarelo-escuro` apontam para ele.
- **Número grande (24px ou mais, em negrito) em situação de atenção** usa o tom
  cheio, `#D97706`, pela variável `--crm-atencao-numero` (no escuro ela repete o
  tom do texto, para nada mudar lá). **Texto pequeno usa sempre
  `--crm-atencao-text`.** Vale em "travadas por impedimento", no Health âmbar
  (Ficha e Meu painel), em Projetos "Paralisados" (só no número; o rótulo pequeno
  fica no tom do texto) e na nota NPS neutra da Ficha. No Churn não: ali a cor só
  diferencia os cartões (depois, no mesmo dia, Taxa, Receita e Tempo de casa
  ficaram sem tom).
- **Contraste:** o texto precisa de 4,5:1. Se o fundo for mistura de cor e ficar
  abaixo, clareia-se o fundo (`--crm-atencao-bg`), não se escurece o texto.
  Sobre branco, a mistura com o tom cheio pode ir até 10%. O número grande
  precisa de 3:1 e não alcança isso sobre `--cinza-100`.
- **Funil do Onboarding em um tom só**, do claro ao escuro na ordem dos marcos;
  "Marcos concluídos" continua verde. Os marcos 4 e 5 usavam os dois amarelos,
  que viraram a mesma cor, e cor diferente por marco não dizia a ordem.
- As etiquetas "Fricção" e "Financeiro" do Histórico têm cor própria e ficaram.

## Dashboard de Implantação: tela nova (2027-01-02)

Etapa 2. Pedido de Duda: a tela antiga tinha muitos números e não dizia o que
fazer. Substitui o conteúdo de `/implantacao/dashboard`; o backend não mudou.

- **Uma página, duas perguntas**, sem abas: o que resolver hoje e se o primeiro
  valor está saindo mais rápido.
- **Saíram da tela:** objetivos atrasados, concluídas por objetivos, tempo em
  implantação por faixa, perto do vencimento, ativação e os números do objetivo
  universal. As rotas antigas continuam no ar, sem uso na tela.
- **Textos montados a partir de `motivo`**, não de `detalhe`, porque `dias` muda
  de sentido: parado, de atraso, além da meta ou que faltam.
- **Escala fixa de 90 dias na barra:** dá para comparar clientes, e um caso
  antigo não espreme os outros. Acima disso, corte e total escrito.
- **Dois cards no topo, fixos em 90 dias e na equipe toda:** são os números de
  referência, então não mudam com filtro nem período. O período de baixo mexe
  só nos resultados.
- **Situações são o card de KPI padrão como filtro** (`tom` + `selecionado`): a
  caixa dos outros dashboards e, com o mouse ou selecionado, a cor da própria
  situação. Teal não quer dizer "selecionado".
- **Teal é "com valor entregue"; verde, só no card TTFV dentro da meta.**
- **Avisos de cadastro clicáveis**, para achar e corrigir quem está sem data de
  entrada, objetivo ou implantador. Ficam à vista com o "No ritmo" recolhido.
- **Reta entre os meses, não curva:** a curva sugeria altos e baixos que não
  existem. Mês sem dado interrompe a linha.
- **Listas de todos os períodos:** as rotas delas não filtram por data, e o
  título avisa.

## Dashboard de Implantação: rotas hoje e resultados (2027-01-02)

Etapa 1 do novo dashboard, só backend (`dashboard_implantacao_sql.py`). A tela e
`GET /api/dashboard-implantacao` não mudaram; sem migração de banco.

- **Duas perguntas, duas rotas:** `/hoje` (quem está em implantação e o que
  trava, sem período) e `/resultados?dias=30|90|365` (janela corrida até hoje).
- **Uma situação por cliente**, nesta ordem: travado, vencido, sem_valor,
  no_ritmo. A soma das quatro é o total. Impedimento do objetivo universal
  também trava; prazo e primeiro valor olham só os específicos.
- **Prazo original**, sem ajuste por impedimento; vence no dia seguinte à data
  prevista. `criado_em` é convertido de UTC para São Paulo, então pode diferir
  em 1 dia de `/objetivos-atrasados`.
- **Falta de data não se inventa:** objetivo feito sem data conta como feito,
  não gera trecho e liga `conclusao_sem_data`; impedimento ativo sem início
  trava com `dias: null` e liga `impedimento_sem_data`.
- **O dia da resolução ou conclusão já conta como liberado**, para o último
  trecho bater com a situação de hoje. `dias_impedimento_objetivo` (prazo
  ajustado da Ficha) inclui esse dia e continua assim.
- **% do ranking:** divide pelos objetivos em jogo na janela (abertos, ou
  concluídos dentro dela). A rota antiga divide por todos já criados e o % cai
  conforme o histórico cresce. Aberto de cliente cancelado não entra; atrasado
  só de cliente ainda em implantação.
- **Causas:** dias do mesmo cliente e causa não contam em dobro. Param no que
  vier primeiro: resolução, conclusão do objetivo, implantação, cancelamento.
- **Ajuste em massa fora das concluídas e do tempo médio:** os 84 clientes de
  2026-12-01 têm `implantado_em` do dia do ajuste. Reconhecidos por
  `implantado_por`, nunca pela data, e devolvidos em `ajuste_em_massa`
  (quantos caem na janela). Os registros não mudaram.
- **Série do primeiro valor** traz a média do próprio mês e a quantidade de
  clientes (média de 1 ou 2 engana); mês sem dado é `null`. O Dashboard inicial
  usa média móvel de 12 meses, então os números diferem.

## Dias da flag contados no horário de São Paulo (2026-12-28)

A Ficha contava em UTC (o dia virava às 21h) e o Meu painel em São Paulo: a
mesma flag aparecia com 13d em uma tela e 12d na outra. Agora todos os
lugares que contam dias de flag usam o dia do calendário de São Paulo
(`flags_sql.dia_br`), inclusive a lista de flags do Dashboard, que contava
períodos de 24 horas.

## Tag de status única, começando pelas flags (2026-12-28)

Pedido de Duda: havia mais de 15 estilos de tag, e a mesma flag tinha cor e
texto diferentes em cada tela.

- **Texto da flag igual em todas:** "Yellow Flag", "Red Flag", "Black Flag",
  com "· Nd" só onde os dias já apareciam (antes "Red" e "flag vermelha 6d").
  No card da Visão Geral, a tag traz o nome e o título fica "6d em flag".
  No Meu painel, vale também para a linha expandida e a dica da Urgência.
- **Seis tons.** `critico` é só da Black Flag; perigo sólido, só de cliente
  cancelado. "Atrasado" usará perigo normal.
- **Fase e Migração não entram:** terão cores de categoria, separadas das
  cores de status.
- **"Em andamento" de Projetos é `marca`, não azul** (2027-01-02), como nos cards
  dos dashboards. Para isso a tag ganhou o sétimo tom, `marca`.
- **Migração por etapas:** classe antiga só sai quando ninguém mais a usa.

## Diagnóstico de Implantação: respostas à vista e nota só completa (2026-12-23)

Pedido de Duda: o card mostrava só nota e classificação; para saber o que
faltava era preciso abrir o formulário.

- **Nota só com as 6 respostas.** Antes a nota ignorava o que não foi
  respondido e um "Sim" sozinho dava 10/10. Com as 6, a conta é a mesma.
  Clientes com avaliação parcial deixam de exibir nota e passam a "Avaliação
  incompleta"; nada muda no banco (nota e classificação são calculadas).
- **"Incompleto" vale mesmo com "Não" entre as respostas:** falta de dado não é
  julgamento do cliente.
- **Ordem Não, Não avaliado, Sim:** o que falta vem primeiro.
- **Respostas anteriores na auditoria**, sem tabela nova. O Histórico da Ficha
  recebe só as perguntas alteradas; o texto das observações não vai para lá.
- **Sem mudança, nada é gravado:** senão o "Avaliado por" trocava de nome sem
  nova avaliação.
- **Rascunho fora do componente** (`diagnostico.ts`), na conferência única de
  saída (`saidaImplantacao.ts`).
- **`Segmentado` ganhou `cor` opcional por opção** (só quando ativa, e sempre
  com ícone). Quem não usa continua igual.

## Descrição da implantação com leitura e edição (2026-12-23)

Pedido de Duda: o campo é o resumo do kickoff e era um textarea sempre aberto.

- **Texto livre, sem modelo nem campos separados:** muda de cliente para
  cliente. A formatação (parágrafos e listas) é só na leitura; o banco guarda o
  que foi digitado e as descrições antigas seguem valendo.
- **Sem biblioteca de Markdown e sem HTML:** uma função pequena devolve blocos
  e o React desenha. HTML digitado aparece como texto.
- **Autor e data vêm do histórico do cliente**, pelo título "Descrição da
  implantação atualizada", sem coluna nova. Por isso o título é uma constante
  (`clientes_sql.TITULO_DESCRICAO_IMPLANTACAO`): mudá-lo perde o autor das
  descrições já salvas. O nome é o do cadastro; o histórico guarda o login.
- **Versão anterior só na auditoria.** O `registrar_acao` vai com
  `descricao=""`; sem isso, o texto antigo e o novo iriam inteiros para o
  Histórico.
- **Conferir a saída separado de descartar** (`saidaImplantacao.ts`): com dois
  rascunhos na mesma aba, descartar um e desistir no outro perdia o primeiro.
  Substitui o `podeSairObjetivos`.

## Templates pessoais na aba Ações (2026-12-23)

Pedido de Duda: cada pessoa cria os próprios templates de e-mail e WhatsApp.

- **Pessoais, só do dono.** Template de outra pessoa responde 404, inclusive
  para admin, para nem revelar que existe. Compartilhar com a equipe e editar
  as mensagens padrão pela tela ficaram fora.
- **Sem auditoria:** é conteúdo pessoal, não uma ação no cliente.
- **Variáveis trocadas na tela**, numa passada só; o banco guarda o texto com
  `{contato}`, `{empresa}` e `{usuario}`.
- **Boas-vindas por e-mail e Conclusão de marco não viram template:** o
  primeiro tem senha, a segunda depende de campos próprios.

## Mensagens padrão na aba Ações (2026-12-23)

Pedido de Duda: a aba Ações deixa de ter só o e-mail de boas-vindas e passa a
gerar mensagens padrão por tópico (lista na Documentação Funcional).

- **Textos no código nesta etapa** (`mensagens.ts`). Editar em Configurações →
  Templates precisa de banco e ficou para depois, assim como o envio pela API
  do Google (depende do TI) e o registro do envio no Histórico.
- **Corpo do e-mail fora da URL do Gmail.** O e-mail de boas-vindas tem senha,
  e a URL fica no histórico do navegador. Por isso a mensagem é copiada e a
  pessoa cola. Pelo mesmo motivo, nenhum texto de WhatsApp leva senha.
- **"E-mail do cliente" no cadastro** (pedido seguinte de Duda): coluna nova
  `clientes.email`, editada em Informações. É do cliente, não do decisor. O
  modal de cadastro e a planilha não mandam o campo e não o apagam.
- **E-mail e WhatsApp não são versões do mesmo texto:** cada mensagem tem um
  canal fixo, sem troca no modal.
- **Confirmação de pendência em modal, não `window.confirm`:** o navegador pode
  bloquear a nova aba se o clique for antigo; o "Continuar" é um clique novo.

## Sistema de design único, claro e escuro (2026-12-23)

Duda enviou a especificação CSS do Systemsat CRM (cores, escala e regras dos
componentes nos dois modos).

- **Aplicada nas variáveis e componentes que já existiam.** As cores passaram
  a morar em `--crm-*` (pedido de Duda) e os nomes antigos viraram apelidos,
  para não haver dois sistemas. O escuro continua em `data-theme="dark"`.
- **Seis cores com significado + neutros Slate**, no lugar de 185 tons.
  Decisões de Duda: teal para ação, aba ativa, seleção e filtro ligado; azul
  só em link e aviso informativo; amarelo e laranja viram uma cor de atenção;
  violeta só na Migração; botão principal no claro em `#00796B` (o `#009688`
  não dava contraste com branco e ficou para filetes e ícones).
- **Verde e âmbar cheios com texto branco** ficam abaixo de 4,5:1 com os tons
  da paleta. Onde há texto em cima, o fundo usa o tom `-text`.
- **Exceções:** login, séries de gráfico, avatares, etiquetas do Histórico,
  WhatsApp e cores dos ícones de conversores.
- **Substitui decisões anteriores:** controles de 32px (2026-12-02) passam a
  36px; raio de 6px a 8px; texto das abas navegador de 13px a 12px; switch
  ligado de azul para a cor da marca.
- **Rótulo do filtro em cima do campo:** confirmado por Duda no padrão de
  filtros (entrada "Filtros de página como componentes").
- **Ajuste visual no componente, não na página** (pedido de Duda): os seis
  alternadores feitos à mão nas telas viraram `<Segmentado>`, e saíram as
  alturas e cores repetidas por tela que o componente já define.
- Botão flutuante de celular (48px) não foi criado: nenhuma tela usa.

## Filtros de página como componentes (2026-12-23)

Pedido de Duda, com o "Padrão de Filtros de Página". Detalhes em
`docs/DOCUMENTACAO_TECNICA.md`, "Componente de barra de filtros".

- **O comportamento é da barra, não da tela:** contador, chips, destaque e
  "Limpar filtros" ficaram iguais em todas. Saiu a versão que mexia no HTML
  por fora (`comportamentosPagina.ts`).
- **Botões da tela sobem para o cabeçalho** dos filtros; no card ficam só os
  filtros.
- **Período** é um bloco só (atalho + intervalo). No Dashboard de Implantação
  as datas aplicam na hora, sem botão "Aplicar"; mexer numa vira
  "Personalizado".
- **Data se escolhe no calendário ou digitando**, com o mesmo campo no sistema
  todo (Duda não gostou das listas de mês e ano). No Churn o calendário é de
  meses, porque a tela é mensal. O "colar data" da página toda virou parte do
  campo, e `comportamentosPagina.ts` saiu.
- **"Só as que acompanho" e "Sem empresa ligada"** viraram liga/desliga.
- **Central de tarefas:** cliente e pessoa escolhidos continuam no select,
  além do chip; Status conta como filtro quando difere de Pendente + Em
  andamento.

## Padrão visual único nos dashboards das áreas (2026-12-28)

Pedido de Duda: os dashboards de Implantação, Onboarding, Ongoing, Migração e
CRM com os mesmos cards, tabelas e gráficos. O Dashboard inicial (`/dashboard`,
o da TV) fica de fora, com o visual próprio.

- **Base = o visual minimalista do Ongoing (2026-12-23):** rótulo, número e uma
  linha de apoio, sem faixa colorida, na moldura do card padrão.
- **Listas viraram a tabela padrão**, ordenável e com páginas acima de 10
  linhas. No Onboarding, isso substitui o corte em 6 com "+ N outros".
- **Dois gráficos de quantidade, cada um com um uso:** barra única com legenda
  para partes de um total (fase, funil, envelhecimento) e barras por linha
  para comparar itens (CS, comercial, impedimentos). Por isso saíram os blocos
  grandes de "Carteira por fase" do CRM; clicar na fase segue abrindo a lista.
- Os números e as regras de cálculo não mudaram. O Onboarding ganhou cards no
  topo com contagens que a tela já calculava.

## Dashboard inicial só com os indicadores (2026-12-23)

Pedido de Duda: saem do Dashboard inicial "Seus clientes com queda de
URs", "Seus clientes sem contato", "Flags de atenção · sua carteira" e
"Veículos por status (Migração)". Ficam os seis cards, o Modo TV e o modo
noturno.

- A tela ainda carrega `/api/clientes`, só para atualizar a lista da busca
  global.
- **A apagar depois:** ficaram sem uso os componentes `PainelContatos` e
  `PainelUrsQueda` e as rotas `/api/contatos/painel`,
  `/api/contatos/urs-queda` e `/api/dashboard`.

## Dashboard de Ongoing minimalista (2026-12-23)

Pedido de Duda: os cards grandes (gráfico, mini-indicadores e faixa de cor) são
estilo de Modo TV. No Dashboard de Ongoing, blocos simples com número e uma
linha de apoio; Cobertura e Red flags sem gráfico.

## Ficha do cliente em React, uma aba por vez (2026-12-21)

Item 7 do plano. Etapa 1: cabeçalho + Histórico, junto com o painel
Anotações e o modal "Novo acontecimento".

- **O JS antigo continua dono das regras; o React desenha.** Mesmo modelo
  da Visão Geral: o `ficha.js` monta os props e as ações e chama as pontes
  (`montarCabecalhoFicha`, `montarHistoricoFicha`,
  `abrirModalAcontecimento`). As outras abas seguem em JS comum até a vez
  delas.
- **Shims com os nomes antigos** (`fichaRegistrosMudaram`,
  `invalidarCacheFichaTimeline`, `abrirModalFichaChatEvento`,
  `fecharPainelNotas`) ficam no `ficha.js` e repassam ao React. Assim as
  abas ainda antigas (Projetos, Migração, Churn) não precisaram mudar. Saem
  quando o último chamador migrar.
- **Um store só para notas e acontecimentos** (`registros.ts`). Painel,
  contador do botão, Timeline e Detalhado leem dele; salvar ou excluir
  atualiza tudo sem redesenhar a aba inteira, como fazia o
  `fichaRegistrosMudaram` antigo.
- **Cores duplicadas de propósito.** `EVENTO_TAG_COR` e
  `IMPLANTACAO_SETOR_COR` continuam no `implantacao.js` (outras telas
  antigas usam) e foram copiadas para `historicoDados.ts`. Um teste falha
  se as duas divergirem. A cópia do JS sai quando a Implantação da Ficha
  migrar.
- **Pontes que ficaram sem uso foram apagadas:** `window.montarBotaoContato`
  e `window.montarTagsRadar` (o cabeçalho React usa os componentes direto).
- Textos, confirmações e estados vazios são os mesmos de antes; os
  `flag-lista.html` e `.ficha-historico-*` do CSS continuam (Visão Geral e
  Projetos usam).

Etapa 2: aba Implantação. Mesmo modelo (o `ficha.js` calcula o resumo e
recebe de volta o que foi salvo). Regras mantidas: auto-save com pausa de
600 ms, um PUT por vez, conclusão do objetivo manual e independente das
sub-atividades, Universal sem excluir, confirmação ao sair da aba com
alteração pendente. Mudanças pequenas:

- **"Concluído em" usa a data local.** Antes vinha do relógio em UTC e, à
  noite (depois das 21h), carimbava o dia seguinte.
- **O score do resumo acompanha o diagnóstico.** Antes eram dois GETs e o
  score só mudava ao reabrir a aba; agora é um GET e salvar o diagnóstico
  atualiza os dois.
- **Erro ao salvar fica visível no rodapé** ("Erro ao salvar — tente de
  novo") até a próxima alteração, além do `alert`.
- O modal "Adicionar objetivo" abre sempre limpo (antes o título digitado
  e não enviado ficava para a próxima vez).

Etapa 3: aba Onboarding (checklist dos marcos). Regras mantidas: rascunho
salvo só no "Salvar marcos", conclusão automática com todos os itens ou
manual, itens extras só do cliente, cliente cancelado sem prazo/atraso,
conversão do progresso antigo em conclusão manual, confirmação ao sair com
rascunho alterado, recarregar a Ficha depois de salvar voltando ao mesmo
marco. Mudança pequena: **a data de finalização do item usa a data local**
(antes UTC, mesmo caso dos objetivos na etapa 2). A aba **Ongoing** ficou
de fora: está sempre oculta e não tem conteúdo.

Etapa 4: aba Migração. O desenho foi para o React; continuam no JS antigo
a sub-aba aberta, iniciar a migração (agora uma função só,
`iniciarMigracaoNaFicha`, para o cabeçalho e a aba), recarregar a Ficha e
os modais de veículos e de informações da migração. Textos, confirmações e
validações do formulário de finalização são os mesmos. Mudanças pequenas:

- **"Importar da planilha" não é mais desfeito pelo resumo inicial.** Se a
  importação terminasse antes do resumo carregado ao abrir a aba, o resumo
  velho sobrescrevia o novo.
- **"Dias em migração" e as datas aceitam data com hora** (antes, com
  `data_inicio` em data-hora, os dias apareciam como "-").

Etapa 5: aba Projetos. O cartão é um só para a Ficha e o CRM → Projetos
(antes havia uma cópia em JS e outra em React). Continuam no JS antigo a
visão e o projeto aberto (o "Novo projeto" e o CRM → Projetos abrem um
projeto por elas), a URL `?projeto=` e o recarregar depois de cada
escrita. Textos, confirmações, perfis (visualização só lê, `adm` exclui) e
validações são os mesmos; não há mudança de comportamento.

Etapa 6: aba Financeiro (só leitura). Mudança pequena: **o "mês atual" da
linha do tempo dos boletos usa a data de entrada no fuso local.** Antes a
data era lida em UTC e, para quem entrou no dia 1º, caía no mês anterior,
marcando como "atual" o boleto de um mês à frente. As barras de abas do JS
antigo (`construirAbasNavegador`/`construirAbasSimples`) saíram por estarem
sem uso desde a etapa 4.

Etapa 7: aba Informações (ficha cadastral). Mesmo modelo das outras: o
`ficha.js` calcula os textos e as listas, o React desenha e guarda o
rascunho da edição (sobrevive a redesenhos, some ao trocar de cliente).
Textos, confirmações, travas por perfil e o payload do `PUT` são os
mesmos. A ficha sem cadastro (só Migração) continua no JS, porque a Visão
geral desse caso também usa aquele código. Mudança pequena: **voltar a
fase de vida para a original, durante a edição, devolve a lista normal de
CS** (antes o campo ficava em "Deixar pendente" até salvar ou cancelar).

Aba Churn (2026-12-22, fora da lista original do item 7). O React desenha,
guarda o rascunho e salva pelo mesmo `PUT /api/clientes/<id>/churn`;
recarregar a Ficha, desfazer o cancelamento (`desfazerChurn`, `crm.js`) e
abrir a flag de origem continuam no JS antigo. Textos, confirmações e
classes CSS são os mesmos. Correção: **o "Editar" voltou a funcionar.** O
JS lia a lista de motivos do `<select>` do modal antigo de registro, que
sumiu quando o modal foi para o React (16/12), e a edição dava erro. A
lista agora vem do `GET /api/clientes/<id>/churn`, a mesma do modal React.

Aba Ações (2026-12-22): a lista de ações e o modal do e-mail de
boas-vindas foram juntos para o React (o modal só era usado ali). Texto,
marcador "EMAIL DO CLIENTE", troca só das linhas de login e o "Copiar" são
os mesmos. Mudança pequena: o modal passa a fechar também com Esc, como os
outros modais React.

Ficha sem cadastro (2026-12-22): não havia o que migrar. Desde a v4.0
("Lista única de clientes") o `/api/ficha` responde 404 quando o cliente
não tem cadastro, então a Visão Geral e o Informações antigos em JS, que
só rodavam nesse caso, nunca eram alcançados. Foram apagados (~1.100
linhas no `ficha.js`, `health.js` e `urs.js`), junto com os cards e
funções que só eles usavam (inclusive o card de alertas, já fora de uso
desde 01/12). Nenhuma mudança na tela.

Modal de cadastro do cliente (2026-12-22): "Adicionar/Editar cliente" em
React (`frontend/src/telas/cadastro-cliente/`). O nome
`abrirModalImplantacaoCliente` continua no `implantacao.js` como ponte, e
a barra lateral da engrenagem da Ficha continua trocando para os painéis
de Migração e Credenciais, ainda em JS. As listas de Persona e Momento,
que a ficha cadastral lia dos `<select>` do modal antigo, viraram um
módulo único (`opcoes.ts`). Campos, travas por perfil, payload, "implantado"
salvo na hora e recarregamento depois de salvar são os mesmos. Mudanças
pequenas: o modal fecha com Esc, como os outros modais React; e a cidade
digitada fora da lista do IBGE não é mais gravada (só com a busca fora do
ar, em texto livre), como já era na ficha cadastral.

Engrenagem da Ficha: Migração e Credenciais SSX (2026-12-22): os dois
painéis que faltavam foram para o React, com a barra lateral num
componente só para os três. O JS antigo continua dono do contexto da
engrenagem e da troca de painel. O modo "migração solta" do modal (com
IdCentral e CSM, salvando em `/api/migracao/clientes/<id>`) foi apagado:
desde a lista única o Controle só traz migração de cliente ("unificado")
e a rota de escrita desse caminho não existe mais. O payload da migração
deixou de mandar `idcentral`/`cs`, que a rota ignorava (e que às vezes
iam com valores de outro cliente aberto antes). Textos, travas, o
"Liberar edição" da planilha e os modelos de rastreador são os mesmos.
Mudança pequena: os dois modais fecham com Esc, como os outros modais
React.

Importação de clientes por planilha (2026-12-22): modal em React, aberto
direto pelo Controle de Marcos (a ponte `window.abrirModalImportarClientes`
saiu; só ele usava). Mesmo fluxo de dois passos (prévia com erros, depois
confirmar), mesmas rotas e textos; ao importar, o Controle recarrega.

Saída da antiga "Linha do tempo" do cliente (2026-12-22): o modal em tela
cheia (`abrirTimelineImplantacao`, `templates/modais/implantacao-timeline.html`)
só abria para cliente sem IdCentral, e o IdCentral é obrigatório no
cadastro, na importação e no banco (`clientes.idcentral` NOT NULL), então
ele não abria mais. Saíram o modal, o CSS `.timeline-*`, as cópias JS das
cores de setor e tag (a fonte agora é só o `historicoDados.ts`, e o teste
de sincronia com o JS saiu) e o `abrirClienteOuFicha`. A busca global e o
Controle de Marcos abrem direto a Ficha. A linha do tempo do cliente segue
na aba Histórico da Ficha.

Tela de veículos da migração em React (2026-12-23,
`frontend/src/telas/migracao/veiculos/`): mesma tabela, filtros, chips,
paginação no servidor, envio de comandos e verificação de comunicação na
SSX. A aba Migração da Ficha e o Controle abrem a tela direto (saíram as
pontes `abrirVeiculosCliente`/`abrirVeiculosMigracao` e o caminho da
migração "legada" solta, que não existia mais). O redimensionar de colunas
virou `componentes/tabela/colunasRedimensionaveis.ts`, usado também pelo
Conversor e pelos Atalhos. Mudanças pequenas:
- Escolher o modelo do equipamento grava também o comando preenchido. Antes
  o comando só aparecia na tela e se perdia ao recarregar.
- Deixou de mandar o `PATCH` de contagens depois de criar ou excluir um
  veículo: as próprias rotas já recalculam os totais no servidor (a rota
  continua existindo).
- Filtro sem resultado mantém a tabela com o cabeçalho e as caixas de
  filtro (antes a tabela sumia e não dava para apagar o filtro de coluna).
- As larguras das colunas consideram só a 1ª linha do cabeçalho. Antes as
  caixas de filtro entravam na soma e a tabela ficava com o dobro da
  largura.
- Somente leitura (Histórico): campos travados de verdade (antes só o
  clique era bloqueado, e dava para digitar pelo teclado; o servidor
  recusava).

Dashboard inicial em React (2026-12-23, `frontend/src/telas/dashboard/`):
saiu o `static/js/dashboard.js` inteiro. Mesmos cards, rotas, Modo TV e
modo noturno. Os painéis da coluna lateral (contatos e URs em queda)
passaram a ser componentes da própria tela (saíram as pontes
`window.montarPainelContatos`/`montarPainelUrsQueda`). Mudanças pequenas:
- A lista aberta pelos KPIs ordena por coluna (componente `Tabela` padrão)
  e fecha com Esc, como as outras listas React.
- A coluna lateral aparece mesmo se `/api/dashboard` falhar (antes só era
  montada depois dessa resposta).

Modal "Novo projeto" em React (2026-12-23,
`frontend/src/telas/ficha/projetos/ModalNovoProjeto.tsx`): era a última
interface do `crm.js`. O CRM → Projetos importa direto; a Ficha abre pela
ponte `window.abrirModalNovoProjeto` (o `novoProjetoNaFicha` do
`ficha-abas.js` monta o "depois de criar": aba Projetos com o projeto
novo aberto). Saíram também do `crm.js` o código sem uso
`popularFiltroResponsaveis`/`crmPopularSelectDistinto` e a cópia
`FLAG_EVENTO_TITULO`. O que resta no `crm.js` são rótulos e pontes que a
Ficha (`ficha.js`) e as telas React chamam; saem junto com a Ficha.

Parte estrutural da migração para React (aprovada em 2026-12-23; rodadas em
`docs/PLANO_MIGRACAO_REACT.md`, "Parte estrutural"): Ficha primeiro (1a
dados em TS, 1b `TelaFicha`), depois React Router (2a), a casca (2b) e a
limpeza do `nucleo.js` (3). Decisões: as URLs não mudam; React Router 7 com
`createBrowserRouter`, por causa do bloqueio de saída com alteração não
salva; telas passam a ser desmontadas ao sair (filtros guardados no módulo
continuam, rolagem só onde fizer falta); publicação separada ao fim de cada
rodada.

Rodada 1b (2026-12-23): a Ficha inteira é React (`ficha/tela/`). Decisões:
- **Um store da Ficha (`estadoFicha.ts`) em vez de pontes.** Os stores das
  abas (churn, objetivos, marcos, registros, cadastro) deixaram de ficar em
  `window`; quem precisa importa. Para o roteador antigo fica só
  `window.fichaReact` e `window.abrirTelaFicha`, até a rodada 2a.
- **Mesmo comportamento do `ficha.js`:** a aba da URL vale mais que a aba
  pedida ao abrir; cache por IdCentral com as abas já conhecidas pelas
  listas; trocar de aba com rascunho pede confirmação; Projetos guarda a
  visão e o projeto aberto (`?projeto=`).
- **A engrenagem virou módulo (`config-ficha/abrirConfig.ts`)**, importado
  pela Ficha, CRM → Clientes, Onboarding/Ongoing, Controle de Marcos e
  Controle de Migração, em vez das funções globais do `ficha.js`,
  `implantacao.js` e `migracao.js`.
- **Lista de flags virou modal React** (`ModalListaFlags.tsx`); saiu o
  overlay `templates/modais/flag-lista.html`.
- `crm.js` e `implantacao.js` ficaram só com os caches das listas, que o
  roteador antigo ainda usa; saem com a 2a/2b.

Rodada 2a (2026-12-23): React Router 7 na área de conteúdo. Decisões:
- **O roteador é dono da URL e do histórico; a casca acompanha.** O
  `irParaTela` do `navegacao.js` só calcula a URL e chama
  `window.navegarApp`; Voltar/Avançar ficam com o roteador, que avisa a
  casca a cada mudança (`window.aoMudarRotaApp`). Assim as telas React e o
  JS antigo continuam chamando `irParaTela`/`irParaFicha` sem mudar.
- **Mesmos ids e classes nas `<section>` das rotas.** O CSS e as telas
  dependem de `#tela-…`/`#…-raiz`; os templates `templates/telas/` saíram.
- **A tela desmonta ao sair e reabre do zero a cada navegação**, como o
  `key={Date.now()}` dos montar antigos. Duas exceções: a Ficha (troca de
  aba não recarrega) e Ferramentas (sub-tela aberta fica montada enquanto
  se está em Ferramentas, para Voltar/Avançar não perder um conversor ou
  uma consulta).
- **Alteração não salva na Ficha: um ponto só (`useBlocker` na rota).**
  Vale para qualquer saída do cliente, inclusive o Voltar do navegador
  (antes ele não perguntava). Saíram as checagens espalhadas pelo
  `navegacao.js`. Entre abas quem pergunta continua sendo o clique na aba.
- **Permissões e validação de URL duplicadas de propósito** (`regras.ts` e
  `navegacao.js`) até a casca ir para React (2b), porque a casca ainda
  precisa delas para destacar a lateral e o título.
- Os cards da tela de Ferramentas viraram React, com a mesma regra de
  perfil; o teste Python que conferia o card no HTML passou a conferir as
  abas liberadas injetadas na página.

Rodada 2b (2026-12-23): a casca (lateral, topbar, busca global, tema, menu
do usuário) é React (`frontend/src/casca/`). Decisões:
- **Um contêiner só, `#app-casca`, com `display: contents`.** O `<body>` é
  uma grade (lateral / topbar / conteúdo) e o CSS depende de `nav.sidebar`,
  `header.topbar` e `.app-body` serem filhos dela; o contêiner some da
  grade e o React desenha os três ali. Mesmos ids e classes de antes.
- **A casca é o elemento raiz das rotas.** Sai o `window.aoMudarRotaApp`:
  a `Casca` lê a URL a cada navegação (item ativo, título, Voltar,
  layout compacto de Implantação/Migração, fim da sessão avulsa da SSX ao
  sair da Importação e Consulta). As regras de URL e permissão deixaram de
  ser duplicadas: ficam em `roteador/regras.ts` e `casca/telas.ts`.
- **A origem da Ficha vai no `state` da entrada do histórico** (`origem`,
  `origemBusca`), para o item destacado e o breadcrumb "Clientes"
  continuarem certos no Voltar/Avançar do navegador.
- **Título e usuário da topbar por estado, não pelo HTML.** Ficha e Equipe
  pedem o título (`definirTituloTela`, que vale só para o caminho em que
  foi pedido; na Ficha, para o cliente inteiro); Minha conta troca nome e
  foto (`definirUsuarioNaCasca`).
- **O servidor manda o que a casca precisa num bloco só, `window.CASCA`**
  (usuário, grupos visíveis da lateral, versão, link de sair, logos). Os
  itens da lateral seguem `window.ABAS_LIBERADAS`, como antes no template.
  Os testes Python passaram a conferir esses dados em vez do HTML da
  lateral.
- **`crm.js` e `implantacao.js` saíram junto**, porque só tinham os caches
  das listas e dependiam do `navegacao.js`; os caches foram para
  `casca/listasClientes.ts` (mesmas pontes `window.guardar*Cache`).
- **Correção:** desde a 2a a raiz do roteador não tinha `data-ilha-react`,
  e a ordenação automática de tabelas do `nucleo.js` podia mexer nas
  tabelas do React. O `#app-casca` recebe o atributo.
- As pontes do `window` (`irParaTela`, `irParaFicha`, `aplicarTema` etc.)
  continuam porque as telas chamam por lá; viram imports na rodada 3.

Rodada 3a (2026-12-23): sai o `static/js/nucleo.js`, o último arquivo de
JS antigo. Decisões:
- **Colar data e barras de filtro continuam, agora em TypeScript**
  (`frontend/src/comportamentosPagina.ts`, ligado uma vez no `main.tsx`).
  Conferido no navegador antes de mexer: o destaque do filtro ativo e o
  botão "Limpar filtros" injetado pelo `nucleo.js` estavam em uso nas
  telas React (CRM → Clientes, Controle de Marcos, Flags) e funcionavam.
  Mantido o mesmo jeito (eventos no document, botão no começo de
  `.filtros-acoes`), para não mexer em cada tela. Diferença: o checkbox de
  `.filtro-check` é desmarcado por clique, para o React perceber.
- **Sessão avulsa da SSX virou store** (`sessaoSsx.ts`), sem as pontes
  `window.lerEstadoAuth`/`aplicarEstadoAuth`/`atualizarStatus`; o
  `main.tsx` lê o `/api/status` na partida e a casca encerra a sessão ao
  sair da Importação e Consulta.
- **A ordenação automática de tabelas saiu.** Ela só valia para tabelas
  fora do React; desde a 2b não havia nenhuma, a não ser duas `<table>`
  soltas em modal (credenciais da migração, um formulário que não deveria
  ser reordenado, e o resultado da importação de clientes), que perdem a
  ordenação por clique. Saíram junto o `data-ilha-react` e o evento
  `ilhas-react-prontas`.

Rodada 3b (2026-12-23): nenhuma função do app fica mais no `window`, e os
dados do servidor chegam num bloco só. Decisões:
- **Uma fachada, `acoesApp.ts`, para o que uma tela pede a outra**, em vez
  de cada tela importar a casca ou o modal da outra. Ela só repassa (a
  navegação para `casca/navegacao.ts`, os modais por import dinâmico, como
  as pontes faziam), e nos testes é trocada inteira por `vi.fn()` no
  `setup.ts`: o teste confere a chamada como antes conferia
  `window.irParaFicha = vi.fn()`, sem montar a casca.
- **Recargas por registro** (`recargas.ts`): a tela aberta registra a
  própria função ao montar e tira ao desmontar; quem salva chama
  `recarregar(chave)`. É o mesmo que o `window.recarregarX?.()` fazia (não
  faz nada com a tela fechada), sem a tela que salva conhecer a outra.
- **Valores iniciais num módulo** (`roteador/valoresIniciais.ts`), lidos uma
  vez pela rota, como as globais `clientesCrmFiltrosIniciais`,
  `contatosFiltrosIniciais` e `feedPostParaFocar`.
- **A aba aberta da Ficha** chega à casca por `informarAbaFicha` (antes
  `window.fichaReact.aba`), e a origem do Voltar vem de `estadoNavegacao()`
  (antes `window.origemFichaAtual`).
- **Dados do servidor num `<script type="application/json">`** (`dadosApp.ts`):
  um bloco tipado em vez de oito `<script>window.X = ...</script>`. Os
  `data-*` do `<body>` ficam (o CSS depende de `body[data-usuario-perfil]`).
- Saíram sem substituto, por não terem mais quem chamasse:
  `window.presencaEstaOnline`, `window.limparCacheMencao` e
  `montarPainelTarefas` (`tarefas/PainelTarefas.montar.tsx`).

Ambiente de testes (2026-12-22): a suíte do Vitest às vezes falhava
inteira ("Vitest failed to find the current suite", no `setup.ts`). Causa:
com a pasta aberta como `c:\...` (letra minúscula, como o VS Code abre) o
npx carrega o Vitest por um caminho e o Vitest normaliza a raiz para
`C:/`, carregando uma segunda cópia. O `vite.config.ts` agora reinicia o
Vitest com a letra maiúscula quando isso acontece. Junto, o teste
"exportar" da TelaChurn, que já falhava antes desta migração, foi corrigido: a
resposta falsa usava um `Blob` do jsdom, que o `Response` do Node não
aceita (a exportação em si nunca esteve quebrada).

## Ferramentas e conversores antecipados (2026-12-21)

O plano dizia que ferramentas e conversores só migrariam quando
precisassem de mudança. A usuária pediu para migrar agora. Vai em etapas
(lista no `PLANO_MIGRACAO_REACT.md`), cada uma testada antes da próxima.
Etapa 1: Envio de Comandos, Sincronizar Planilha e Validador.

- **Envio de Comandos:** os erros aparecem na própria tela. Antes iam para
  o painel de Saída, escondido nessa sub-tela, e não apareciam para
  ninguém.
- **"Enviar" sem comando gerado** pede para gerar o comando. Antes mandava
  o texto de instrução da caixa ("Escolha o modelo...") como SMS.
- **Os 7 conversores de planilha viraram um componente só** (etapa 2),
  configurado por tipo. As rotas do back-end já eram padronizadas ("Padrão
  dos Conversores" na documentação técnica). Assim a interface fica igual
  entre eles e uma correção vale para os sete. Saíram cerca de 6.300
  linhas de JS e 17 modais.
  - O Conversor de Clientes ganhou as colunas "Linha" e "Prob." separadas,
    como os outros seis. Antes ele juntava ícone e número numa coluna "#".
  - O resumo (Válidos / Com erro) continua na tela depois de um ajuste em
    massa, com a mensagem abaixo. Antes a mensagem tomava o lugar dos
    números.
  - O erro do login da SSX aparece no próprio modal de login. Antes ia
    para a área de resultado, atrás do modal.
  - A paginação usa o rodapé padrão das tabelas, mas com as opções de 25
    a 500 por página.
- **Conversor KML** (etapa 3): o motor (`kml/motor.ts`) é uma tradução fiel
  do `kml.js`, com as mesmas regras do conversor da Universidade Systemsat e
  do `conversorkml.py`. Regra de conversão muda nos três juntos.
  - A lista de registros com erro/aviso virou `<Tabela>` ordenável.
  - A Edição manual usa o rodapé padrão de paginação (10 a 500 por página).
  - Saíram o `kml.js`, os modais `conversor-edicao` e
    `conversor-baixar-erro` e o `CORES_SSX` do `nucleo.js`. Com isso a pasta
    `static/js/conversores/` ficou vazia. O CSS `conversores/kml.css`
    continua em uso.
- **Quebra-String** (etapa 4): o motor continua em **JavaScript**
  (`quebra-string/motor.js`, cópia literal dos dois arquivos antigos, com
  `motor.d.ts` para os tipos). Reescrever ~3.800 linhas de regra de
  protocolo em TS arriscaria mudar a decodificação sem ganho para quem usa.
  Ele usava `formatarDataBR`/`formatarHoraBR` do `nucleo.js` como globais:
  as duas foram copiadas para dentro dele.
  - A tabela de campos virou `<Tabela>` (regra de que toda tabela React usa
    o componente), então dá para ordenar. Sem ordem escolhida, segue a ordem
    do esquema, como antes. O clique no byte e o hover no dado bruto
    continuam iguais.
  - O modal "Equipamentos disponíveis" usa o `Modal` padrão (X no topo, Esc
    fecha). Clicar fora não fecha mais.
  - Se um parser der erro inesperado, a tela mostra um aviso em vez de não
    fazer nada.
- **Central de Importação, Importação e Consulta e Atalhos** (etapa 5,
  fecha o item):
  - **O painel de Saída global saiu.** A Importação e Consulta mostra a
    Saída dentro da própria tela, em `<Tabela>` ordenável e paginada (100
    por página; antes a tabela vinha inteira). Saíram junto, do
    `nucleo.js`, `setSaida`/`mostrarErro`/`mostrarPlaceholder`/
    `mostrarTabela` e o `estado` da importação. O `carregarDashboard` do
    `dashboard.js`, sem chamador desde que "Ver indicadores" saiu do menu
    e que só escrevia nesse painel, foi apagado (fica no histórico do git).
  - **Erros nos modais**, não mais em `alert` nem no painel de Saída (que
    nem aparecia quando o modal vinha de um conversor). Ex.: falha ao
    iniciar a importação deixa o modal aberto com a mensagem.
  - **Fechar Deletar veículos/Associar rastreadores no meio** para de
    acompanhar o job na tela (o job continua no servidor). Na exclusão dos
    Atalhos o acompanhamento continua mesmo com o modal fechado e a lista
    recarrega no fim, como antes.
  - **Atalhos:** os filtros por coluna viraram o funil padrão da `<Tabela>`
    (valores com busca), no lugar da caixa de texto por coluna. O botão
    "Entrar na SSX" some depois de entrar (antes ficava e não fazia nada).
  - **Perfil:** esconder a importação (visualização) e "Gerenciar logins"
    (só admin) passou do `{% if %}` do template para o React, pelo
    `data-usuario-perfil`. As rotas continuam checando no servidor.
  - A seleção da `<Tabela>` ganhou `desabilitada` e o aviso de Shift no
    `aoAlternar` (usados pelos Atalhos).
  - Correção de passagem: as células editáveis dos conversores e da Edição
    manual do KML recebiam o valor novo do servidor num efeito, um render
    depois; agora entra no mesmo render (deixava um teste instável).

## Migração e Clientes em Ongoing em React (2026-12-21)

O Controle de Migração, o Dashboard de Migração e a lista Ongoing →
Clientes em Ongoing passaram para React (`frontend/src/telas/migracao/` e
`telas/clientes-fase/`). Escolhas tomadas na migração, no mesmo sentido da
Implantação:

- **O Controle de Migração ganhou uma section própria** (`#tela-migracao`).
  O painel de Saída ficou só com as Consultas de Ferramentas.
- **Perfil Visualização:** não vê "+ Adicionar migração", a engrenagem, a
  lixeira, os botões de finalizar/cancelar da empresa fora do CRM nem o
  "+ Adicionar cliente" de Ongoing, e não arrasta cards. Antes via e
  conseguia usar.
- **Listas em `<Tabela>`, ordenáveis.** Vale para a Lista do Controle e para
  a lista de cada card do Dashboard.
- **Ficaram no JS antigo** o modal de configuração (engrenagem), a tela de
  veículos e a sincronização SSX, porque a Ficha também usa. Eles migram
  com a aba Migração da Ficha.

## Implantação em React (2026-12-21)

O Controle de Marcos e os Dashboards de Implantação e Onboarding passaram
para React (`frontend/src/telas/implantacao/`). Escolhas tomadas na
migração:

- **Lista em `<Tabela>`**, pela regra de que toda tabela React usa o
  componente. Com isso saiu o arraste para mudar a largura da coluna
  Objetivo; o texto quebra em linhas.
- **Botões de escrita** (adicionar, importar, editar, excluir) ficam
  escondidos para o perfil Visualização, como nas outras telas React.
- **O modal "Implantados" foi removido**: não havia mais botão que o
  abrisse desde 2026-12-01.
- **O Controle de Marcos ganhou uma section própria** (`#tela-implantacao`)
  e deixou de dividir o painel `#saida` com a Migração.
- **Regras dos marcos em dois lugares** (`marcos.ts` e `implantacao.js`)
  até a Ficha migrar. Os valores (prazos, metas) vêm de um só lugar, o
  `marcos_implantacao.py`. Mudança de regra precisa ser feita nos dois
  arquivos.

## Dois estilos de abas, escolhidos por tela (2026-12-16)

A usuária definiu dois padrões de abas (arquivos de referência "Abas Simples
(Underline)" e "Abas no Estilo Navegador") e a regra de uso **por tela**,
não por posição na página: **Ficha do cliente = estilo navegador/fichário**
(inclusive as subabas de dentro dela); **NPS e Contatos = estilo simples**.
Uma primeira proposta ("navegador no topo das páginas, simples nas
subseções") foi recusada por ela. Lugares não citados continuam como
estavam (ex.: área API de Configurações segue no navegador). A cor de
destaque das duas passou do azul para a da marca (`--brand`, teal). Detalhes
em "Componentes de abas" na `DOCUMENTACAO_TECNICA.md`.

## Faixas do NPS: detrator 0-5, passivo 6-8 (2026-12-16)

Pedido explícito da usuária, junto com o Dashboard da página CRM → NPS: as
faixas passam a ser **detrator 0-5, passivo 6-8, promotor 9-10**, no
sistema inteiro (servidor `wootric_sql._metricas_nps`, página de NPS, bloco
NPS da Visão Geral e do Histórico da Ficha). Antes eram as do padrão NPS
(0-6 / 7-8). Foi avisado que isso foge do padrão de mercado e muda o NPS
calculado (uma nota 6 deixa de puxar o NPS para baixo); a escolha foi
trocar tudo, para os números baterem entre as telas. Na mesma conversa:
meta de NPS fixa em 70 no código e o cartão "Sem tratamento" adiado (as
avaliações ainda não têm tag nem nota interna).

## Versão do sistema pela contagem de commits (2026-12-15)

Decisão da usuária: **versão no canto inferior esquerdo (menu e login),
calculada pelos commits**: MAIOR.MENOR.N, N de 1 a 99 e, no commit seguinte,
MENOR sobe e N recomeça (1.0.99 → 1.1.1). Com 375 commits na criação, a
versão já nasceu 1.3.78.

- A MAIOR só muda quando o time decidir: em `versao.py`, `VERSAO_MAIOR = 2`
  e `COMMITS_ANTES_DA_MAIOR` = commits naquele momento (aparece 2.0.0).
- **A contagem é a da máquina de quem publica** (decisão do usuário,
  2026-12-15): `scripts/dev/atualizar_versao.py`, rodado logo antes do push
  para a main, grava a contagem em `VERSAO_COMMITS.txt` (com o próprio
  commit "Versão X.Y.Z" contado). Em produção (variável `RENDER`) a versão
  vem SÓ desse arquivo; na máquina de desenvolvimento, do git local.
- Histórico do porquê: o Render não tem o histórico do git, então contar lá
  não funcionou; a tentativa seguinte (API do GitHub, contando no servidor)
  travou a página de login para todos por alguns minutos, porque a página
  esperava a contagem. Desde então a página **nunca espera**: a contagem roda
  em segundo plano e, sem valor, a versão só não aparece.
- Junto veio a regra de sempre perguntar antes de publicar (CLAUDE.md).

## Progresso pela planilha: uma por vez, numa fila (2026-12-15)

Incidente: depois da importação do histórico, o Controle de Migração fazia o
Render matar o processo (falta de memória) a cada abertura — uma thread por
migração ativa com link, todas lendo o Google Sheets ao mesmo tempo, e as
planilhas sem a aba "Migração" eram relidas a cada abertura.

- `_percentual_migracao_para_lista` (rotas/migracao.py) põe a leitura numa
  fila com UM trabalhador. Não voltar para thread por migração.
- Leitura que falhou só é tentada de novo depois de 5 minutos.

## Histórico de migrações importado; empresas fora do CRM (2026-12-15)

Decisão da usuária: **importar o histórico de migrações de uma planilha
externa e manter as empresas que não estão mais no CRM só no controle de
Migração**, com aviso — em vez de criar cliente para elas.

- `migracoes.cliente_id` passou a aceitar nulo (empresa fora do CRM) e
  ganhou `nome_empresa`. Criar um cliente "fantasma" sujaria CRM, carteira
  e indicadores.
- Vínculo: número do IdCentral (`codigo_idcentral`, não o `idcentral` da
  base SSX); sem IdCentral, pelo nome — inclusive clientes de churn.
- O painel passou a ter só o que está na planilha, mais a migração da DPS
  Control: as migrações cadastradas antes (ex.: Tremix) foram apagadas e a
  versão da planilha vale.

## Urgência da tarefa em 3 níveis (2026-12-14)

Decisão da usuária: **urgência em 3 níveis (normal/alta/urgente) em vez de
escala 1–10**, porque escala numérica é usada de forma inconsistente entre
pessoas e o padrão no meio faz tudo virar médio.

- Padrão "normal"; só "alta" e "urgente" aparecem (selo no card).
- Na Carteira, tarefa urgente atrasada ou de hoje soma +10 à nota do
  cliente, além dos pontos da tarefa atrasada (a regra da Black Flag não
  muda: tarefa atrasada continua somando).
- Mapeamento para importar a nota da Minha rotina do kanban: **1–6 →
  normal, 7–8 → alta, 9–10 → urgente**.
- Quadro e listas de tarefas não ganharam ordenação por urgência: não têm
  escolha de ordenação (ordem fixa), e a ordem padrão não deveria mudar.

## Meu painel unificado em uma lista por cliente (2026-12-14)

Decisão da usuária: **Meu Painel unificado em uma lista por cliente (Minha
carteira) + aba Semana; os painéis separados de contatos, URs, health e a
fila Fazer hoje saem do Meu Painel; a Minha rotina do kanban não será
migrada.**

Motivo: o mesmo cliente aparecia em vários lugares (fila "Fazer hoje",
"Meus clientes", contatos, URs, Health) com informação repetida, e a tela
ficou confusa. A tela passa a ser separada **por pergunta**: "quem da minha
carteira precisa de atenção?" (Minha carteira) e "quando vencem minhas
tarefas?" (aba Semana, etapa seguinte). A "Minha rotina" do kanban antigo
(grade cliente × dia para criar tarefas rápidas) fica coberta pelo "+
Tarefa" da linha da carteira e da Ficha (formulário curto) + a aba Semana.

- **Primeira tentativa descartada:** um painel "Meus clientes" separado
  (com contagem de tarefas) no Meu painel, criado e removido no mesmo dia —
  duplicava a fila "Fazer hoje".
- **Carteira:** CSM atual **ou** implantador na fase de implantação (a
  mesma regra de responsável por fase do contato ativo), pelo id do usuário
  com o nome como alternativa. Os cancelados com churn incompleto entram só
  para o selo de pendência (a fila antiga os mostrava; sem isso a pendência
  sumiria).
- **Health e URs não são selos, são colunas fixas** na linha; os selos ficam
  só para acontecimentos (tarefa, flag, contato, churn). Queda de URs (a
  partir de 5%, a 1ª faixa do Health) e Health vermelho continuam somando na
  urgência.
- **Pesos da urgência:** tarefa atrasada 20; flag amarela 10, vermelha 25,
  preta 25; contato vencido até 25; queda de URs até 15; Health vermelho 15;
  churn pendente 10 (soma limitada a 100). É uma nota própria do Meu painel:
  a nota da tela de contatos não mudou.
- **Regra da Black Flag:** enquanto o cliente tem Black Flag aberta, contato
  vencido, queda de URs e Health baixo **não somam** na urgência — a flag já
  representa esse problema; soma só a flag preta e a tarefa atrasada.
  Selos e colunas continuam aparecendo; só a nota muda. Objetivo: o cliente
  "sumido" com Black Flag não fica sempre no topo, na frente de clientes
  mais urgentes.
- **Tarefas sem cliente ou de cliente fora da carteira** (a fila mostrava;
  na carteira não têm linha) ficaram primeiro num cartão "Outras tarefas" da
  Carteira; com a aba Semana, **"Outras tarefas" migrou para a Semana** (grupo
  "Sem cliente / outros clientes" de cada dia) e o cartão saiu.
- **Aba Semana** (Etapa B): duas colunas, Hoje e Próximos dias, agrupadas
  por cliente e ordenadas pela nota de urgência da Carteira; sem requisição
  nova (tarefas e notas que a tela já tem). **"Tarefas hoje" abre a Semana**
  em vez de filtrar a Carteira; os outros indicadores, clicados na Semana,
  voltam para a Carteira com o filtro. O selo de tarefa da Carteira abre a
  Semana destacando o cliente. Arrastar entre dias ficou de fora (opcional).
- **Atalho "Sexta"** do formulário curto: numa sexta-feira aponta para a
  sexta seguinte (não repete o "Hoje").
- Sem mudança de schema. Rota nova só de leitura `GET /api/meu-painel/carteira`
  (uma requisição para a lista toda, sinais calculados no servidor
  reaproveitando contatos_sql, health_sql e as fontes de meu_painel_sql). A
  rota `/api/meu-painel/clientes` da primeira tentativa foi removida.
- **Ajuste depois do 1º teste (mesmo dia):** a carteira inteira poluía.
  Padrão passou a ser **"Precisa de atenção"** (só quem tem exceção, até 10)
  com "Ver carteira completa"; virou **tabela** (Cliente | Último contato |
  Health | URs 30d | Atenção); **contato deixou de ser selo** (virou
  coluna); os 4 cards de contadores viraram uma **faixa fina** de 6
  indicadores; ações só no hover.
- **Health "100" por falta de dado:** o score parte de 100 e só desconta
  fatores com dado; o fator flags sempre tem valor (zero também conta). Na
  carteira, Health só aparece quando há pelo menos um fator além de flags;
  senão "—" (e não soma na urgência). A Ficha e o painel antigo de Health
  não mudaram — avaliar depois se a mesma regra vale lá.
- **Pendência registrada:** a tela de contatos ainda compara a carteira só
  pelo nome (csm_nome/implantador_nome) e deve passar a usar o mesmo
  critério (id do usuário, nome como alternativa).
- **A apagar depois:** o componente PainelHealth e a rota
  `/api/meu-painel/health` ficaram sem uso; a rota `/api/meu-painel/fila`
  também não é mais chamada pelo Meu painel.

## Flags: novas colunas e Resolvida por 7 dias (2026-12-10)

Decisão do usuário: o quadro de Flags passa a ter Nova Flag, Plano de ação
feito, Em tratativa, Encaminhado ao comercial, Coordenação/Gerência de CS,
Futuro Churn e Resolvida. Saem "Precisa escalonar" e "Fora do setor"; as
flags abertas nelas **foram para Em tratativa** (escolha do usuário, em vez
de mapear para as colunas novas), e o CS reposiciona à mão. A mudança fica
registrada na linha do tempo de cada flag.

A Resolvida mostra só as encerradas nos últimos **7 dias** (antes, 30).
Depois disso a flag sai só do quadro: todas continuam guardadas e visíveis
na Ficha do cliente. "Futuro Churn" é apenas coluna; não registra churn.

Depois, a pedido do usuário: quem pode operar também retira uma flag
encerrada do quadro na hora ("Retirar do quadro"), sem esperar os 7 dias.
É só visual, guardado em `flags.retirada_quadro_em`: a flag não é apagada
e continua na Ficha. Flag aberta não pode ser retirada.

## Flags: importação do sistema antigo com reset (2026-12-10)

Decisão do usuário: as flags do banco são **substituídas** pelas do quadro
de "Problemas" do sistema antigo (export CSV), mantendo o visual atual do
quadro. Script `scripts/migracoes_unicas/importar_flags_problemas.py`
(prévia por padrão; `--aplicar` salva backup JSON em `backups/` e grava numa
transação). Regras principais:

- No sistema antigo, `precisa_escalonar` já era a coluna "Encaminhado ao
  comercial" e `fora_do_setor`, "Coordenação/Gerência de CS" (conferido
  contra o print do quadro antigo: mesmas contagens por coluna).
- `isActive=1` entra aberta (77 cards do quadro antigo); `isActive=0` entra
  encerrada, só para o histórico da Ficha: etapa resolvida -> desfecho
  resolvida (virou_churn se a situação era "11 - Cancelado"); outra etapa
  -> cancelada (flag retirada do quadro).
- Responsável vira usuário do sistema pelo nome; sem equivalente, fica o
  CSM do cliente (e o nome escrito vai para a nota de importação).
- Boleto, comercial, CSM, persona e setor da planilha **não** são
  importados: são dados do cliente, que o CRM já tem.

## Feed em React, com a @menção ainda no equipe.js (2026-12-10)

O Feed (Mural da equipe) foi a próxima tela da Fase 4 do
`PLANO_MIGRACAO_REACT.md` e saiu do `equipe.js` para
`frontend/src/telas/feed/`, com o mesmo visual (classes `.feed-*`), as
mesmas rotas e o mesmo comportamento, incluindo a ausência de atualização
automática (cada leitura do feed custa consulta; recarrega só ao abrir a
tela ou no botão Atualizar).

O autocomplete de @menção e a presença (bolinha de online) **continuam no
`equipe.js`**, de propósito: os comentários de tarefa (React) e a página da
Equipe (vanilla) também usam. A tela React chama esse código por pontes
(`src/mencao.ts`, `presencaPintar`, `mentionCarregarUsuarios`), em vez de
ter uma segunda cópia. A @menção vira componente React quando a Equipe
migrar.

## CI com GitHub Actions (2026-12-10)

Os commits iam direto para a `main`, que sobe sozinha para produção no
Render, e os testes só rodavam quando alguém lembrava. Agora
`.github/workflows/testes.yml` roda as suítes do back-end e do front-end
a cada push e PR na `main`, para que um teste quebrado apareça no commit
em vez de ser descoberto em produção. Detalhes em `CONTRIBUTING.md`, seção 5.

Back-end roda com `python -m unittest discover tests`, **não pytest**: a
trava de serviços reais (`tests/trava_servicos_reais.py`) é instalada por
`tests/__init__.py` e por `tests/test_000_trava_servicos_reais.py`, que o
discover do unittest importa antes dos demais. Outro runner pode carregar
os módulos em outra ordem ou sem o pacote e pular essa proteção — e aí um
teste poderia chegar a serviço real.

A `CREDENCIAIS_ENCRYPTION_KEY` do CI é gerada a cada execução e jogada
fora; a chave real nunca vira secret do repositório. Python 3.13 no CI:
o repositório não fixa versão (sem `runtime.txt`, `.python-version` ou
`render.yaml`), então vale a variável `PYTHON_VERSION` do painel do
Render, se houver — manter as duas iguais.

## Notificações do sininho — sem pop-up (2026-11-24)

Decisão explícita do usuário: notificações (tarefa criada, prazo de tarefa,
NPS novo, @ menção/comentário/curtida no Feed) só acumulam no contador do
sininho e aparecem na lista ao abrir o painel — nunca em pop-up/toast. Ver
regra completa em `docs/DOCUMENTACAO_FUNCIONAL.md`.

Limiares de prazo de tarefa definidos pelo usuário: notifica a 3 dias, a 1
dia, no dia do vencimento e quando a tarefa já está atrasada (uma
notificação por limiar, não repete a cada vez que o job roda).

@ menção usa autocomplete (dropdown de usuários ao digitar `@`, reaproveita
`/api/app-usuarios/opcoes`) em vez de parse de texto livre — decisão
explícita pra evitar nome ambíguo/erro de digitação não notificar ninguém.

## Unificação do cadastro de cliente (Implantação + Migração)

Antes: clientes em implantação e clientes em migração viviam em coleções
separadas (`implantacao_clientes` e `migracao_clientes`), podendo gerar
cadastro duplicado para o mesmo cliente.

Decisão: unificar em uma única coleção `clientes`, identificada por ID
Central, com Migração vivendo como subcoleção (`clientes/<id>/migracoes`).
Implantação e Migração passam a ser processos paralelos e independentes do
mesmo cadastro — nunca duas entidades. Ver regra completa em
`docs/DOCUMENTACAO_FUNCIONAL.md`.

Migração de dados feita em fases, com scripts aditivos e idempotentes
(`migrar_clientes.py`, `migrar_migracao_para_clientes.py`) para permitir
conferir a coleção nova funcionando antes de remover a antiga, e
`limpar_migracao_orfa.py` para remover, só depois de confirmado, os
registros de migração sem vínculo com nenhum cliente.

Remoção do código morto (2026-11-18): as rotas `/api/implantacao/clientes...`
e a coleção Firestore `implantacao_clientes` ficaram no `app.py` por mais
tempo, sem nenhuma tela chamando-as (confirmado por busca em `script.js`/
`index.html`) — pararam de receber cliente novo desde a virada pra Postgres,
mas o código não tinha sido removido. Removidas as 9 rotas e as funções
auxiliares exclusivas delas (`_dados_implantacao_cliente`,
`_recalcular_ultima_acao_implantacao`); os dados antigos continuam no
Firestore, só o código foi apagado. `_dados_implantacao_evento` foi mantida
por ser compartilhada com o sistema novo (`/api/clientes/<id>/eventos`).

## Objetivo universal "IMPLANTAÇÃO" obrigatório (2026-11-10)

Contexto: plano de ampliação da área de Implantação (impedimentos, jornada
de ativação de 30 dias, diagnóstico de prontidão, novos indicadores do
Dashboard — ver seções seguintes e `docs/DOCUMENTACAO_FUNCIONAL.md`).

Decisão: existe um `ObjetivoTemplate` fixo chamado "IMPLANTAÇÃO"
(`universal=True`, seed da migração `44240710c2b8`) que é copiado
automaticamente para todo cliente novo com `tem_implantacao=True`, nos 3
pontos de criação de cliente (cadastro manual, sync da planilha de CS,
importação em lote) — ponto único em `clientes_sql.criar_cliente`, chamando
`objetivos_sql.criar_objetivo_universal_para_cliente`. Esse template não
pode ser excluído (`TemplateUniversalProtegidoError`) nem o objetivo
resultante pode ser removido da ficha do cliente — só editado (nome, itens,
prazo), igual a qualquer template normal.

Decisões explícitas confirmadas com a usuária:
- **Revisão (mesmo dia, 2026-11-10):** a decisão original era só criar o
  objetivo universal em clientes novos, sem rodar retroativamente nos já
  cadastrados. A usuária viu a tela de Objetivos vazia num cliente antigo e
  pediu que o objetivo universal **sempre** apareça, pra todo cliente de
  Implantação. Em vez de uma migração em lote, o backfill é preguiçoso: `GET
  /api/clientes/<id>/objetivos-implantacao-detalhados` chama
  `objetivos_sql.criar_objetivo_universal_para_cliente` (idempotente) antes
  de listar — garante o objetivo na primeira vez que a ficha de qualquer
  cliente antigo é aberta, sem precisar varrer a base inteira de uma vez.
- **Não altera a regra oficial de "implantado"**, que continua sendo pelos
  marcos (`Cliente.etapa`/`concluido_em`). O objetivo universal fica fora da
  futura regra de "todos os objetivos específicos concluídos" (`universal`
  marca exatamente isso).
- A migração `44240710c2b8` foi aplicada diretamente em produção (Render) —
  confirmado com a usuária depois do fato (ver observação de processo: a
  migração deveria ter sido testada antes contra um banco local, mas o
  `DATABASE_URL` do `.env` já apontava pra produção na hora do teste).
- **Nome do objetivo** (mesmo dia): o label exibido é "Implantação" (não
  "IMPLANTAÇÃO" em caixa alta) — migração de dado `7f6aa5a7a29f` renomeia o
  template seed e os objetivos já copiados (`universal=True`, nunca compara
  por nome no código).
- **Backfill em lote** (mesmo dia, revisão da decisão "só clientes novos"
  acima): rodado uma vez via `objetivos_sql.backfill_objetivo_universal_todos_clientes()`
  pra cobrir os 190 clientes de Implantação existentes antes dessa mudança,
  além do backfill preguiçoso que já cobre qualquer cliente futuro que passe
  batido.
- **Ordem**: o objetivo universal sempre aparece primeiro na Ficha,
  independente do valor de `ordem` guardado — `listar_objetivos` ordena por
  `universal DESC, ordem, id` (não dá pra confiar só em `ordem=0` porque
  "Salvar objetivos" reatribui `ordem` pela posição que o front mandou,
  sem tratamento especial pro universal).

## Marco sai do Dashboard de Implantação — vai virar parâmetro de Onboarding (2026-11-24)

Pedido explícito da usuária: marco deixa de ser parâmetro de Implantação —
vai virar parâmetro de uma futura área de Onboarding (ainda não
implementada). Por enquanto isso só mudou o Dashboard de Implantação, não a
regra oficial de "implantado" em todo o resto do sistema (`Cliente.etapa`/
`concluido_em`, ver seção "Objetivo universal..." acima), que continua
intacta até decisão explícita em contrário.

Removidos do Dashboard de Implantação (`templates/index.html`,
`static/script.js`): tiles "Implantações concluídas (marcos)" e "Clientes
com marco atrasado", e os cards de detalhe "Clientes com marco em atraso",
"Implantações paradas" e "Tempo nos marcos" (todos baseados em
`Cliente.etapa`/marcos). As funções `clientesComMarcoAtrasado`,
`renderDashboardAtrasados`, `renderDashboardParados` e
`renderDashboardTempoMarcos` **não foram apagadas** — continuam em uso no
Dashboard geral (tela inicial), que não foi alterado por esse pedido.
Ficaram: "Tempo médio de implantação (concluídas)" (tile do topo, ainda
baseado em marco — não foi pedido pra sair) e "Envelhecimento da carteira"
(usa `data_entrada`/`etapa`, não os marcos em si).

**Mesmo dia, pedido seguinte:** o card "Funil de Implantação" (distribuição
de clientes por etapa/marco, `construirBarraDistribuicao` com
`IMPLANTACAO_ETAPAS_ORDEM`/`MARCO_COR`) também saiu do Dashboard de
Implantação pelo mesmo motivo. A função `construirBarraDistribuicao`
continua em uso no Dashboard geral e no funil por status — não foi
apagada, só a chamada específica desta tela.

## TTFV (Time to First Value) como KPI principal da Implantação (2026-11-24)

Pedido explícito da usuária (responsável por Implantação): TTFV passa a ser
o KPI principal dela. Definição confirmada: dias entre `Cliente.data_entrada`
e a data de conclusão do PRIMEIRO objetivo ESPECÍFICO do cliente (nunca o
universal "Implantação" — mesma separação já decidida em "Objetivo
universal... obrigatório" acima). Meta: 14 dias.

Decisão explícita de escopo: é um KPI novo e separado — **não substitui**
o card "Ativação e prevenção de churn" existente (checklist "Primeiro valor
percebido", meta 30 dias, ver seção "Dashboard de ativação/churn
recalculado..." acima), que continua como está. Os dois medem coisas
diferentes com o mesmo nome popular ("primeiro valor") — não misturar.

Implementação: `objetivos_sql.estatisticas_dashboard_implantacao` agora
também recebe `Cliente.data_entrada` na query principal e calcula
`ttfv_tempo_medio_dias`, `ttfv_pct_dentro_meta` e `ttfv_amostra` (dias < 0
descartados, mesmo filtro de período dos demais indicadores de conclusão).
Na tela, substituiu a tile "Clientes sem objetivo cadastrado" (pedido
explícito da usuária) como tile em destaque (`stat-tile-destaque`, borda
mais grossa e fundo tingido pela cor do tile) — a função de drill-down
`abrirModalClientesSemObjetivo` ficou sem uso e foi removida do
`script.js`; o endpoint `/api/dashboard-implantacao/sem-objetivo` não foi
removido do `app.py` (fora do pedido, sem efeito colateral ficar parado).

## Reorganização dos KPIs de Objetivos no Dashboard de Implantação (2026-11-24)

No card "Objetivos de Implantação — tempo e duração" do Dashboard de
Implantação: os KPIs do objetivo universal "Implantação" (`universal=True`,
ver seção acima) passaram a vir **primeiro**, antes dos KPIs dos objetivos
específicos — são "Tempo médio pra implantação", "Clientes com objetivo
concluído" e "Clientes com objetivo atrasado". O tempo médio é novo
(`universal_tempo_medio_dias` em `objetivos_sql.estatisticas_dashboard_implantacao`),
calculado do mesmo jeito que o tempo médio dos objetivos específicos
(`concluido_em - criado_em`, só objetivos `feito` com as duas datas), mas
isolado do cálculo dos específicos — mantém a separação já decidida entre
objetivo universal e objetivos específicos.

Nos KPIs dos objetivos específicos (abaixo do bloco do universal): "Objetivos
concluídos" deixou de mostrar contagem ("2 de 3") e passou a mostrar
porcentagem; "Tempo mediano de conclusão" foi removido (duplicava "Tempo
médio de conclusão"); "Clientes com objetivo cadastrado" foi removido do
card (pedido explícito da usuária, sem substituto).

## Impedimentos de objetivo (Fase 2 do plano de ampliação, 2026-11-10)

Nova entidade `ClienteObjetivoImpedimento` (tabela `cliente_objetivo_impedimentos`,
migração `b4fe5b856939`) — categoria (lista fixa por responsabilidade:
cliente/Systemsat/terceiro, ver `impedimentos_sql.CATEGORIAS`), datas de
início/resolução, status, impacto e próxima ação. Nunca excluído — só
editado ou resolvido/reaberto —, pra nunca apagar o atraso do histórico
(regra explícita do contexto de negócio da Implantação).

O prazo do objetivo (`ClienteObjetivo.prazo_dias`) nunca é sobrescrito; o
"prazo ajustado" é sempre calculado na hora (`objetivos_sql._objetivo_dict`),
igual já acontecia com a data prevista de conclusão — mesmo padrão de "nunca
guardar o que pode ser calculado e fica desatualizado" já usado no resto do
módulo de Objetivos. Intervalos de impedimento que se sobrepõem no tempo são
mesclados antes de somar (`impedimentos_sql.dias_impedimento_objetivo`) pra
não descontar o mesmo dia duas vezes, conforme pedido explícito.

## Jornada de ativação de 30 dias (Fase 3 do plano de ampliação, 2026-11-10)

Nova tabela `cliente_ativacao` (migração `93d5a1185682`), 1:1 com `Cliente`.
Decisão confirmada com a usuária no planejamento original: é um controle de
dados **separado** do funil de marcos existente (`Cliente.etapa`/
`marcos_*`), não uma evolução dele — os dois convivem sem se misturar, igual
já acontece entre "implantado pelos marcos" e "implantado por objetivos"
(ver decisão acima). O relógio dos 30 dias usa sempre `Cliente.data_entrada`
e nunca é pausado por impedimento (regra explícita do contexto de negócio),
diferente do prazo ajustado dos objetivos.

**Revisão de UI (mesmo dia, 2026-11-10):** a primeira versão mostrava isso
num painel próprio, separado dos Objetivos, no topo da aba Implantação. A
usuária não gostou — pediu pra ficar dentro do objetivo universal
"Implantação", sempre visível (não atrás de toggle), com esse card
visualmente destacado dos demais objetivos.

**Segunda revisão, removendo o controle por completo (mesmo dia):** a
usuária foi além e pediu pra as métricas virarem sub-atividades com data do
próprio checklist do objetivo universal, em vez de um controle de dados
separado. Mapeamento pedido:
- "Orientar sobre o primeiro acesso" (item já existia) = primeiro acesso.
- "Iniciou os treinamentos" (renomeado de "Realizar treinamento inicial") =
  primeiro treinamento.
- "Finalizou esteira de treinamentos" (item novo) = capacitação concluída.
- "Primeiro valor percebido" (item novo) = primeiro valor.

Confirmado explicitamente que NÃO entram em lugar nenhum: "Ativação
operacional" e "Primeiro vencimento" (quando precisar, é sempre
`data_entrada + 30 dias`, calculado na hora — nunca um campo), "situação de
ativação", "motivo de não ter iniciado" (vira impedimento quando for exceção
real) e "próxima ação" (é a próxima sub-atividade pendente do checklist).

Resultado: `cliente_ativacao` foi dropada (migração `24e683c0ce3a`, tabela
nunca teve linha real — conferido antes de remover), `ativacao_sql.py` foi
deletado, e as rotas/UI correspondentes removidas. O controle de atraso
dessas sub-atividades passa a ser só impedimentos (Fase 2), igual qualquer
outro objetivo específico.

## Dashboard: objetivo universal fora do ranking + bloco de impedimentos (Fase 5, 2026-11-11)

Pedido explícito da usuária: o objetivo universal "Implantação" não deve
competir no ranking de "objetivos mais usados" nem nas médias de tempo dos
objetivos específicos — é estruturalmente diferente (régua obrigatória, não
um projeto contratado). `objetivos_sql.estatisticas_dashboard_implantacao`
agora separa o laço em duas contagens: específicos (ranking, tempo, "todos
concluídos") e universal (métrica própria: total/concluídos/atrasados).
Efeito colateral correto: `clientes_sem_objetivo` passou a significar "sem
objetivo ESPECÍFICO" (antes, com o backfill do universal, teria ido pra
zero sempre — o que não fazia sentido pra regra de negócio).

Pedido também: métricas de impedimento no Dashboard —
`impedimentos_sql.estatisticas_dashboard_impedimentos` calcula dias de
atraso ATIVO por cliente (soma, por cliente, dos dias mesclados de cada
objetivo com impedimento em aberto — reaproveita `dias_impedimento_objetivo`
já existente da Fase 2), ranking por responsabilidade/categoria e tempo
médio de resolução dos já resolvidos. Fica num bloco novo "Impedimentos e
gargalos" no Dashboard de Implantação, com a lista de clientes clicável
(abre a ficha).

## Dashboard de ativação/churn recalculado em cima do checklist (2026-11-11)

Com `cliente_ativacao` removida, o bloco "Ativação e prevenção de churn" do
Dashboard de Implantação (seção 8.4 do contexto de negócio) precisou ser
recalculado: `objetivos_sql.estatisticas_dashboard_ativacao` usa a
sub-atividade "Primeiro valor percebido" do objetivo universal
(`ClienteObjetivoItem.concluido_em`) como marco, e `Cliente.data_entrada +
30 dias` (sempre calculado na hora) como vencimento — taxa de ativação,
tempo médio até o primeiro valor e lista de clientes perto do vencimento
sem valor percebido ainda (risco de churn).

## Diagnóstico de prontidão (Fase 4 do plano de ampliação, 2026-11-12)

Nova tabela `cliente_diagnostico_prontidao` (migração `3c1f3fccee31`), 1:1
com `Cliente` — diferente do checklist do objetivo universal (que virou
sub-atividades com data), aqui NÃO virou checklist de tarefas: é uma
fotografia das condições iniciais do cliente num dado momento (possui
equipamento? chip? operação definida?), sem data de "quando foi feito" —
não faz sentido como sub-atividade. Campos booleanos nullable (`None` =
"não avaliado ainda", distinto de `False` = "não possui" — importante pra
classificação não tratar falta de dado como negativo). Vive dentro do card
do objetivo universal na Ficha, mesmo padrão de painel expansível dos
impedimentos.

**Nota + UX revisado (mesmo dia):** pedido pra gerar uma nota (0-10) junto da
classificação — apoio pro CS num eventual churn, provando que a fragilidade
já estava visível desde a entrada (`diagnostico_sql._nota`, proporção de
"Sim" entre as perguntas respondidas). Também revisado o UX: o botão do
painel carrega a nota/classificação assim que a ficha abre (sem precisar
clicar), e o formulário recolhe de novo sozinho depois de "Salvar" — antes
ficava aberto com as 6 perguntas + observações até a usuária fechar na mão,
poluindo o card do objetivo universal.

**Virou painel independente (mesmo dia):** pedido pra tirar o diagnóstico de
dentro do card do objetivo "Implantação" — agora é um painel próprio na aba
Implantação (`construirPainelDiagnosticoProntidao`), entre as informações
gerais e os Objetivos. O card de informações gerais do topo também passou a
mostrar a nota+classificação num campo "Score de implantação", substituindo
"Última ação" ali (que continua existindo só na timeline completa).

## Drill-down de impedimentos por responsabilidade/categoria (Fase 6, 2026-11-12)

Último item pendente do plano original de interatividade do Dashboard:
clicar numa linha de "Por responsabilidade" ou "Maiores categorias" do
bloco "Impedimentos e gargalos" abre modal com os registros (`impedimentos_sql.
listar_por_filtro`, rota `/api/dashboard-implantacao/impedimentos`), igual
já existia pro ranking de objetivos e pra lista de clientes mais atrasados.
**Revisão da Fase 6 (mesmo dia):** na revisão, faltavam 3 tiles do topo sem
drill-down ("Objetivos atrasados", "Clientes sem objetivo cadastrado",
"Implantações concluídas (por objetivos)") e o tile "Implantações
concluídas (marcos)" também não abria nada. Fechados com
`objetivos_sql.listar_objetivos_atrasados`/`listar_clientes_sem_objetivo_especifico`/
`listar_clientes_concluidos_por_objetivos` (3 rotas novas) + reaproveitando
o modal "Clientes implantados" (`abrirModalImplantados`) já existente pro
tile de marcos — só precisou alimentar `implantacaoClientesCache` também a
partir do loader do Dashboard de Implantação, que antes fazia sua própria
consulta de clientes sem atualizar esse cache compartilhado.

Com isso, os 6 pontos do plano original de ampliação da Implantação estão
todos entregues (com os ajustes de rota combinados ao longo do caminho,
documentados nas entradas anteriores).

## Conclusão do Objetivo de Implantação virou independente das sub-atividades

Antes: um objetivo com sub-atividades era considerado concluído automaticamente
quando todas as sub-atividades estavam marcadas (`ClienteObjetivo.feito` era
derivado de `all(item.feito for item in itens)`); objetivo sem sub-atividades
usava um campo `feito` manual. Não existia data de conclusão nem prazo no
nível do objetivo — só cada sub-atividade tinha `concluido_em`.

Decisão (pedido explícito da responsável pelo Controle de Implantação, ao
planejar o Dashboard de Implantação): `ClienteObjetivo.feito` e o novo
`ClienteObjetivo.concluido_em` passam a ser **sempre manuais e independentes**
das sub-atividades, em todo objetivo (com ou sem itens). As sub-atividades
continuam existindo na Ficha como checklist de apoio, mas não determinam mais
a conclusão do objetivo nem alimentam nenhum KPI do Dashboard de Implantação.
`concluido_em` é carimbado com a data de hoje na primeira vez que o usuário
marca o objetivo como concluído, mas fica sempre editável — e os indicadores
de tempo/prazo do dashboard são sempre recalculados a partir do valor atual
desse campo, nunca de um valor cacheado.

Também foi adicionado `ClienteObjetivo.prazo_dias` (nullable, em dias a partir
de `criado_em`) — prazo individual por objetivo, usado para calcular a data
prevista de conclusão e identificar atraso. Objetivo sem prazo definido fica
fora dos KPIs de atraso/previsão. Objetivo concluído antes dessa mudança
(`feito=True` e `concluido_em=""`) é tratado como legado: conta nos KPIs de
quantidade, mas fica fora de qualquer média/mediana de tempo (sem dado
retroativo pra calcular).

**"Implantação concluída (por objetivos)"** (cliente com pelo menos 1
objetivo e todos concluídos) é uma métrica NOVA, só do Dashboard de
Implantação — decisão explícita de manter `Cliente.etapa`/`concluido_em`
(baseado nos 5 marcos do Playbook) como a fonte oficial de "cliente
implantado" em todo o resto do sistema (Dashboard geral, lista de clientes
implantados, switch manual "Implantado"). As duas métricas convivem sem se
sobrepor.

Migração: `9ba7a2a2212e_adiciona_prazo_e_conclusao_independente_.py` (adiciona
`cliente_objetivos.concluido_em` e `cliente_objetivos.prazo_dias`).

## API do ssxdesk: domínio mudou para desk.systemsat.com.br

Era `ssxdesk.ssatx.com.br`. A chave de API (`SSXDESK_API_KEY`) e os
endpoints/escopo continuam os mesmos — só a base URL mudou, em
`ssxdesk_api.py` (`_BASE_URL`).

Isso foi descoberto investigando um 403 "sem permissão (escopo)" que só
acontecia em produção (Render), nunca testando a mesma chave localmente: o
corpo real da resposta era uma página de challenge do Cloudflare
("Attention Required!"), não um erro do ssxdesk — o domínio antigo estava
bloqueando o IP de datacenter do Render antes da requisição chegar na
aplicação. A chave sempre teve escopo completo; não era bug de código nem
de permissão. Trocar para o domínio novo resolveu.

Se esse erro voltar a aparecer (mensagem de escopo só em produção, nunca
localmente), suspeitar primeiro de bloqueio de rede/WAF, não de chave ou
escopo — comparar o corpo da resposta, não só o status HTTP.

## Terminologia "tentativa" → "processo" de migração

Decisão explícita: um processo de migração nunca deve ser chamado de
"tentativa" na interface — mesmo cancelado, foi um processo que chegou a um
fim, não "só uma tentativa". Textos visíveis ao usuário em `script.js`
foram ajustados (placeholder da aba Migração da Ficha, confirmação de
cancelamento, título da lista de processos anteriores); comentários internos
no código não foram alterados nessa rodada, por não serem visíveis ao
usuário (diff mínimo).

## Tela Churn do CRM inspirada em outro projeto interno (2026-11-26)

Pedido explícito: deixar a tela Churn (`/crm/churn`, antes placeholder) igual
à tela Churn de outro projeto interno da Systemsat
(`github.com/cssystemsat/kanban_dashboard_dev`, React/tRPC). Esse projeto lê a
aba "CHURNS" da MESMA planilha Google Sheets já usada pela Sincronização de
Planilha de CS (`PLANILHA_CS_URL`), só que outra aba (gid diferente).

Escopo combinado com a usuária, dividido em 2 rodadas:
- **Feita agora**: KPIs (cancelamentos no período, média de tempo de casa,
  cliente mais antigo, valor total de boletos), 3 gráficos de barra
  (tempo de casa / tipo / persona — feitos com divs, sem lib de gráfico, nunca
  recharts, mesmo padrão já usado no resto do projeto), tabela filtrável
  (período com atalhos + seleção manual de mês/ano, cliente, CSM, vendedor,
  persona) e exportar Excel. Rota `/api/churn` (leitura, cache 5 min) e
  `/api/churn/exportar` (recebe os registros já filtrados pelo front e gera o
  .xlsx com openpyxl, mesmo padrão de `/api/clientes/importar/modelo`).
- **Fora desta rodada, explicitamente**: o botão "Gerar análise" (resumo por
  IA dos cancelamentos filtrados) e a edição de motivo/persona/boleto direto
  na tela (que no projeto de referência ESCREVE de volta na planilha do
  Google, com sistema de permissão por usuário) — dependem de integração que
  não existe neste projeto (LLM e escrita autenticada no Google Sheets).
  Avaliar de novo se a usuária pedir.

> **Atualização (2026-12-06):** a regra "sem lib de gráfico" foi substituída
> pela decisão "Organização do código e migração gradual para React" (vale
> para as telas React).

## Campo `estagio` (onboarding/ongoing) mantido dormente

O cadastro de cliente já tem o campo `estagio` com os valores `implantacao`,
`onboarding` e `ongoing`, mas só `implantacao` é controlado por tela hoje.
Decisão do usuário: não ativar onboarding/ongoing nesta rodada — fica para
quando houver definição mais completa do fluxo de pós-vendas. Não
interpretar isso como funcionalidade esquecida/bug.

**Revisão parcial (2026-11-25): módulo CRM criado, mas ainda sem controle de
onboarding/ongoing.** Pedido explícito do usuário: novo grupo "CRM" no
sidebar com 3 sub-telas — Dashboard CRM, Clientes e Churn (placeholder vazio,
"em construção"). A tela Clientes lista TODOS os clientes (qualquer
`estagio`) com CS responsável, Comercial responsável, etapa atual, busca e
filtros, e abre a Ficha ao clicar. Isso dá visibilidade ao `estagio` pela
primeira vez numa tela, mas **não é a ativação de onboarding/ongoing**
decidida acima — onboarding e ongoing continuam sem nenhum controle próprio
(sem Kanban, sem marcos, sem objetivos equivalentes ao de Implantação); só
aparecem como rótulo na lista. O próprio usuário confirmou que montar esse
controle (nos mesmos moldes do Controle de Implantação) é a "próxima etapa",
ainda não deste pedido. Implementação: reaproveitou `/api/clientes`
(já existente, sem filtro de estágio) pra lista, e uma função nova
`clientes_sql.estatisticas_dashboard_crm` (rota `/api/dashboard-crm`) pros
totais do Dashboard CRM — nenhuma rota/coleção nova precisou ser criada só
pra isso.

## Log de auditoria e histórico do cliente em banco relacional paralelo

Decisão: criar um banco relacional (Postgres em produção, SQLite em dev) só
para `log_auditoria`, `log_auditoria_mudanca` e `historico_cliente`, correndo
**em paralelo** ao Firestore (que continua sendo a fonte de verdade dos
dados de negócio). Motivo: essas duas features (auditoria imutável e
histórico/timeline) se beneficiam de FK e consulta relacional de verdade, que
o Firestore não oferece bem; não se justificou migrar todo o resto do
sistema para SQL só por isso.

## Login/usuários migrados pro Postgres (cutover, não dual-write)

Login/usuários (antes `app_usuarios` no Firestore) agora são 100% Postgres
(`models.Usuario`, acessado via `usuarios_sql.py`) — o banco relacional do
Render (`migracao-ssx-db`) passou a existir, cumprindo a condição que
deixava essa migração pendente.

Decisão de corte: **cutover direto**, não dual-write. `app.py` parou de
ler/escrever a coleção `app_usuarios` do Firestore de uma vez; ela **não foi
apagada**, fica intacta lá como backup read-only, sem prazo definido de
remoção. Rollback, se precisar, é reverter o deploy do `app.py` (o Firestore
intacto garante isso) — só dados criados/alterados depois do corte (novo
usuário, troca de senha, foto) ficariam só no Postgres nesse cenário.

Dois ajustes feitos durante a migração que vale registrar:
- A foto de perfil foi pra uma tabela própria (`UsuarioFoto`, 1:1 com
  `Usuario`, sem linha = sem foto) — pedido explícito pra não deixar a
  tabela principal pesada com um blob base64 que pode chegar a ~700KB.
  Listagens em massa (Gerenciar Usuários, dropdown de responsável, mapa de
  telefones, aniversariantes do dia) nunca consultam essa tabela; só login,
  Minha Conta e o endpoint de avatar fazem.
- Coluna `aniversario_post_em` (controle de "já postei hoje" no post
  automático de aniversário do feed) foi adicionada ao model — existia em
  uso ativo no Firestore mas não estava no model ainda.

Sem tabela `Pessoa` separada de `Usuario` (dados de login e dados pessoais
na mesma tabela) — decisão explícita: hoje não existe nenhuma outra
entidade no banco relacional que reaproveitaria esses dados pessoais
("Colaborador" é só um conceito do Conversor que envia dados pra API
externa da SSX, não é persistido localmente), então separar seria desenhar
pra um requisito hipotético.

## Base de conexão com Google Sheets/Drive sem UI

Foi implementada só a conexão autenticada com a API do Google Sheets/Drive
(`planilha_migracao.py`), reaproveitando a credencial de service account do
Firebase com escopo próprio — sem nenhuma tela ou rota nova no Flask ainda.
Motivo: duas features futuras (gerar planilha nova por cópia de modelo no
Drive, e ler a planilha de um cliente para extrair insights) dependem dessa
base; ela foi deixada funcionando e verificável antes de construir qualquer
tela em cima.

## Versões de dependências do Firestore fixadas

`google-cloud-firestore`, `google-api-core`, `grpcio`, `google-auth` e
`protobuf` foram fixados em `requirements.txt` depois que uma atualização
automática (puxada pelo `firebase-admin`, que não fixa suas próprias
dependências) quebrou produção com o erro "Invalid database id (default)".
Não remover essas fixações sem testar a aplicação de ponta a ponta.

## Jobs longos em thread de fundo com polling

Importação de planilha e envio de comando em massa passaram a rodar em
thread de fundo com endpoint de status por `job_id`, em vez de manter a
requisição HTTP aberta até terminar. Motivo: evitar timeout da plataforma de
deploy (Render) em operações demoradas.

(2026-12-09: o estado desses jobs saiu da memória para o banco — ver
"Estado dos jobs longos e uploads no banco".)

## Padrão único para os Conversores

Cada novo Conversor (Clientes, Veículos, Rastreadores, SIM Cards, Áreas, UO)
foi construído seguindo o mesmo fluxo de tela e o mesmo conjunto de rotas
(`campos → upload → mapear → editar/excluir/adicionar linha → limpar vazias
→ transformar → validar → verificar duplicidade → exportar`), reaproveitando
`validador_importacao/` para as regras de cada tipo. O Conversor de Unidades
Organizacionais é o único sem exportação de arquivo — a SSX só aceita esse
cadastro via API, então o fluxo importa direto. Motivo do padrão único:
manter a curva de aprendizado baixa entre um conversor e outro, e permitir
reaproveitar a mesma base de validação no Validador de Planilha de
Importação.

## Verificação de comunicação da Migração por `IdTracker`

As listas `ListMonitoredTrackedUnits` e `ListOutdatedTrackedUnits` da SSX
identificam o rastreador pela propriedade `Tracker` (`IdTracker`), distinta
de `TrackerIntegrationCode`. O botão Verificar comunicação compara esse
`IdTracker` diretamente com o campo `id_equipamento` da ficha, sem traduzir
o código de integração nem recorrer à placa. Veículos sem `id_equipamento`
não são correspondidos nem confirmados; confirmações históricas desses
registros são removidas ao atualizar a lista. Cada lista é consultada uma vez
por verificação.

## Equipamento da Migração preenchido pelo modelo SSX

O campo `equipamento` na ficha representa o nome do modelo do rastreador.
Durante a sincronização, `Vehicle/List.IdModelTracker` é resolvido por
`Tracker/ListTrackerModel` para `TrackerModel`; o nome é gravado em veículos
novos e atualizado nos existentes quando a API retorna um modelo conhecido.
Modelo ausente ou não resolvido não apaga valor já preenchido. Se os códigos
de integração não permitirem localizar um veículo existente, a placa é usada
como último critério de correspondência para evitar duplicá-lo.

## Avaliações de NPS (Wootric) persistidas localmente, não consultadas ao vivo

A integração com a Wootric (bloco "Avaliações NPS" da Ficha) começou
consultando a API ao vivo a cada Ficha aberta (varredura paginada de
`/v1/end_users`, casando o IdCentral pelo sufixo do e-mail — nessa conta o
`external_id` do end_user não é preenchido). Mesmo com cache de 5 min e
paralelização da varredura, a primeira consulta depois do cache expirar
ficava em 7-8s, e um end_user sem atividade recente podia cair fora do teto
de 30 páginas da API e nunca ser encontrado.

Foi trocada por uma tabela própria (`wootric_avaliacoes`) sincronizada em
segundo plano (disparada, sem bloquear, a cada Ficha aberta — no máximo 1x a
cada 5 min por worker) a partir de `GET /v1/responses`, que já devolve o
e-mail do end_user embutido em cada resposta — não precisa mais varrer
`/v1/end_users`. A Ficha passou a ler só do Postgres (instantâneo). Motivo:
eliminar a espera e resolver a limitação de alcance da varredura por
end_user (ver `docs/DOCUMENTACAO_TECNICA.md` pros detalhes de
sincronização incremental vs. carga inicial).

**Bug real encontrado e corrigido antes de ir pra produção:** a primeira
versão da carga inicial (tabela vazia, sem cursor) buscava em ordem
crescente de data — numa conta com histórico desde 2020, isso significava
trazer as respostas mais ANTIGAS dentro do teto de 1500 da API, nunca
chegando nas recentes. Corrigido pra ordem decrescente (mais recentes
primeiro) quando não há cursor; a sincronização incremental normal (com
cursor) continua em ordem crescente, que é o certo pra não pular nada entre
uma rodada e outra.

As avaliações também viraram evento sintético na Timeline/Detalhado do
Histórico da Ficha (setor/tag "NPS", mesmo padrão já usado pros chamados do
ssxdesk e pras tentativas de migração — nunca um registro real em
`cliente_eventos`, sempre montado em memória a partir da tabela de
avaliações, igual a `construirEventosSinteticosChamados`).

## Ficha cadastral com modo edição de página inteira (2026-11-26)

A sub-aba "Informações do Cliente" da Visão Geral deixou de ser uma colagem
dos cards da Visão Geral (contatos, Dados cadastrais, Informações
operacionais — com CSM, vendedor e cidade/estado repetidos) e virou uma
ficha cadastral no formato CRM/ERP, com as mesmas seções do formulário de
cadastro e todos os campos dele (Persona, Implantado, Possui Migração e
Código IdCentral não apareciam antes).

Edição: a usuária escolheu **um botão "Editar" para a página toda + "Salvar
alterações"**, em vez de lápis por seção ou edição inline por campo — fora
do modo edição nada é editável. O salvamento usa o mesmo `PUT
/api/clientes/<id>` do modal (payload completo, mesmas travas de admin no
backend); "Implantado" continua indo pelo endpoint próprio
(`PUT .../implantado`, que registra data/quem) só quando muda.

O rascunho da edição fica em memória no JS (`fichaCadastroEdicao`), não nos
inputs, porque a Visão Geral é redesenhada em segundo plano; além disso, a
chegada de chamados/NPS não redesenha mais essa sub-aba (ela não mostra
nenhum dos dois). O modal "Editar cliente" continua existindo (cabeçalho da
Ficha e listas) — salvar por ele descarta um rascunho aberto na ficha do
mesmo cliente.

`descricao_implantacao` ficou fora da ficha cadastral de propósito: já tem
lugar próprio na aba Implantação.

## Fase de vida (Implantação / Onboarding / Ongoing) ativada no cadastro (2026-11-26)

Revisão da decisão "Campo `estagio` (onboarding/ongoing) mantido dormente":
pedido explícito da usuária pra começar a separar os clientes por time. O
`estagio` virou o campo **"Fase de vida"** do cadastro (modal Adicionar/
Editar cliente e Ficha cadastral), com as 3 opções, escolhido à mão. Cada
time ganhou seu grupo no menu lateral — Onboarding e Ongoing — com, por
enquanto, só a lista dos clientes na fase (rotas `/onboarding` e
`/ongoing`, mesma fonte `/api/clientes` da CRM → Clientes, filtrada no
front). É intencionalmente quase um placeholder: a ideia é cada time ter seu
próprio controle depois; agora é só pra começar a colocar os clientes na
fase certa. Nenhuma mudança de schema (a coluna já existia).

**Bug latente corrigido junto:** o `PUT /api/clientes/<id>` caía no padrão
`implantacao` quando o payload não trazia `estagio` (nenhum formulário
mandava) — enquanto o campo era dormente não fazia diferença, mas com ele
ativo qualquer edição devolveria um cliente de Onboarding/Ongoing pra
Implantação. Agora o PUT mantém o `estagio` atual quando o campo não vem, e
o modal e a Ficha cadastral passaram a mandá-lo.

Em aberto: o Controle/Dashboard de Implantação continuam listando todos os
clientes com Implantação, independente da fase de vida (não filtram por
`estagio`) — decidir com a usuária se cliente em Onboarding/Ongoing deve
sair de lá.

## Fase de entrada do cliente — antigos não contam nas fases anteriores (2026-11-26)

As fases de vida são sequenciais (Implantação → Onboarding → Ongoing) para
quem entra hoje, mas clientes antigos são cadastrados direto em Onboarding
ou Ongoing. Decisão da usuária: esses não podem interferir nos dados/KPIs das
fases anteriores — Ongoing não conta em Implantação nem em Onboarding;
Onboarding não conta em Implantação.

Escolhido (com aprovação explícita, por envolver schema) **gravar a fase de
entrada** numa coluna nova `clientes.fase_entrada` (migração
`c7e2a4f8d913`, só `add_column` com `server_default 'implantacao'` — todos
os clientes existentes entraram por Implantação). Preenchida na criação
(`POST /api/clientes` copia a fase escolhida) e nunca alterada pelo PUT.
Regra centralizada em `clientes_sql.fases_entrada_que_contam(fase)` — os
KPIs de Onboarding/Ongoing, quando existirem, devem filtrar por ela. A
alternativa (só documentar e criar a coluna quando houver KPIs de
Onboarding) foi descartada porque os clientes cadastrados até lá ficariam
sem o registro de por onde entraram.

Implantação continua filtrando por `tem_implantacao` (não foi trocado): o
`POST` grava `tem_implantacao=false` para quem nasce em Onboarding/Ongoing,
o que dá o mesmo resultado sem mexer em nenhuma consulta de KPI existente, e
o campo também cobre o caso antigo de cliente criado só pela Migração.

Corrigido junto: o `PUT /api/clientes/<id>` reescrevia `tem_implantacao`
para `True` quando o payload não trazia o campo (nenhum formulário traz) —
editar um cliente nascido só pela Migração o colocava na Implantação. Agora
o PUT preserva o valor atual. E a exclusão pela tela de Migração só apaga o
cliente inteiro se ele for "só de migração" (`tem_implantacao=false` e fase
Implantação); cliente sem Implantação em Onboarding/Ongoing tem só a
migração cancelada.

**Deploy:** a migração `c7e2a4f8d913` precisa rodar no Postgres antes (ou
junto) do código novo — o model passa a ler `fase_entrada` em toda consulta
de cliente.

## Migração: uma ativa + Histórico, sem sincronização SSX (2026-11-26)

Reestruturação pedida pela usuária. Decisões:

- **Uma migração ativa por cliente** (regra que já existia), com **Histórico**
  das anteriores — não projetos simultâneos. Enquanto a migração está ativa,
  tudo que o cliente manda entra nela. A aba Migração da Ficha ganhou
  sub-abas Ativa | Histórico; a aba aparece pra quem tem ou já teve
  migração (ver "Aba Migração só pra quem tem ou teve migração" abaixo). `/api/ficha` passou a devolver em `migracao` só a ATIVA (antes
  "a ativa ou a mais recente").
- **Finalização com formulário** (resultado, o que aconteceu, pendências,
  data) e **números congelados** no encerramento. Colunas novas em
  `migracoes` (migração `e5b1d7c3a920`, só `add_column`): `resultado`,
  `resumo`, `pendencias`, `encerrado_por`, `snapshot_encerramento` (JSON).
  Cancelamento também grava snapshot e vai pro Histórico como "Cancelada".
- **Migração encerrada é só leitura**: trava central em `app.py`
  (`_bloquear_escrita_em_migracao_encerrada`, `before_request` sobre
  `/api/clientes/<id>/migracoes/<id>/...`) — cobre todas as rotas de escrita
  de uma vez, inclusive as que não buscavam a migração antes de gravar.
- **Migração nunca cria cliente.** "+ Adicionar migração" escolhe um cliente
  já cadastrado; "Possui Migração?" saiu do formulário do cliente e virou
  só leitura na Ficha cadastral. Com isso, "Excluir" no Controle de Migração
  passou a ser só cancelar (a regra "apaga o cliente inteiro se ele existir
  só por causa da migração", ajustada mais cedo hoje, deixou de existir). O
  único cliente de produção que nasceu pela Migração continua cadastrado
  normalmente.
- **Sincronização de veículos com a SSX removida** (botão, rotas, worker,
  funções de diff e testes). Motivo: ao puxar da plataforma, misturava
  veículos de outras migrações e o que o cliente preencheu sozinho. Veículos
  entram só pela planilha; a conferência é pela Verificação de comunicação,
  que só consulta. A tabela `migracao_ssx_sync_jobs` e o model ficaram
  (desativados) pra não exigir migração destrutiva.
- **Chave da verificação mantida**: ID do equipamento da planilha ==
  `IdTracker` das listas de comunicação (a usuária falou em "códigos de
  integração"; foi confirmado manter o IdTracker, porque traduzir código de
  integração exigiria consultar o cadastro de veículos da SSX).

**Deploy:** a migração `e5b1d7c3a920` precisa rodar no Postgres antes (ou
junto) do código novo — o model passa a ler as colunas novas de `migracoes`.

## Quem entra direto em Onboarding usa marcos (2026-11-26)

Problema relatado: o Tremix (entrou direto em Onboarding, `tem_implantacao
= false`) aparecia como "marco atrasado" no Dashboard principal, mas a Ficha
dele não tinha aba Marcos. O Dashboard principal calculava atraso no front
com TODOS os clientes, sem filtro nenhum.

Decisão da usuária: cliente que entra direto em **Onboarding usa os 5
marcos**, com prazo contado da **data de entrada** (não de uma data de
início do Onboarding — então cliente antigo aparece atrasado; aceito).
Quem entra direto em **Ongoing não usa marcos**. Implementado no front com
uma regra única, `clienteUsaMarcos(c)` = `tem_implantacao !== false ||
fase_entrada === "onboarding"`, usada na aba Marcos da Ficha, na tag de
atraso/Progresso/Situação e nos blocos de marcos do Dashboard principal
(Atrasados, Parados, Tempo nos marcos, Funil; Flags continua com todos). A
aba Implantação continua só pra quem tem Implantação (`tem_implantacao`), e
o Dashboard/Controle de Implantação não mudaram (seguem sem esses clientes,
pela regra de fase de entrada).

## Onboarding/Ongoing = implantado automaticamente (2026-11-26)

Regra da usuária: se o cliente está em Onboarding ou Ongoing, ele já está
implantado (as fases são sequenciais). Aplicado no backend
(`_garantir_implantado_por_fase` em `app.py`, chamado no criar e no editar
cliente — vale pra qualquer tela), com a mesma gravação do switch manual
(`implantado_em`, `implantado_por`, auditoria). `PUT .../implantado` recusa
desmarcar nessas fases. Não altera `tem_implantacao`/`fase_entrada`: quem
entrou direto em Onboarding/Ongoing continua fora dos KPIs de Implantação.

## Ficha do cliente sem "piscar" ao abrir (2026-11-26)

Problema: ao abrir a Ficha, a lateral mostrava por um instante abas que o
cliente não tem (o HTML nascia com Implantação/Marcos visíveis) e a Visão
Geral era redesenhada inteira ~1s depois, quando chegavam chamados (ssxdesk)
e NPS (Wootric). Correção:
- As abas opcionais nascem escondidas e são definidas antes de `/api/ficha`
  responder, a partir do cadastro já em memória (qualquer lista carregada)
  ou, abrindo direto pela URL/F5, do que o servidor manda na própria página
  (`window.FICHA_ABAS_INICIAIS`, calculado em `tela_ficha_cliente`). Regra
  única: `abasFichaDoCliente` (JS) = `_abas_ficha_do_cliente` (Python),
  derivada de `tem_implantacao`/`fase_entrada` — que já estão no banco, sem
  campo novo. A aba pedida já fica marcada como ativa durante o carregamento.
- Chamados/NPS são disparados antes do render (cartões nascem em
  "Carregando...") e, quando chegam, só o cartão é trocado
  (`preencherSlotFicha`); a página não é mais redesenhada. Abas do Histórico
  que misturam esses dados continuam sendo redesenhadas, como antes.

## Aba Migração só pra quem tem ou teve migração (2026-11-26)

Revisão do mesmo dia: a aba Migração tinha ficado sempre visível (pra
mostrar "Nenhuma migração ativa" + "Iniciar migração" em todo cliente). A
usuária pediu que ela não apareça pra quem nunca teve migração — começar
uma migração é pelo "+ Adicionar migração" do Controle de Migração. A aba
aparece pra quem tem migração ativa OU encerrada (Histórico). Pra lateral
nascer certa sem esperar `/api/ficha`, `/api/clientes` passou a trazer
`tem_migracoes` (1 consulta `DISTINCT cliente_id` em `migracoes`, não N+1) e
a página aberta pela URL já vem com isso calculado (`_abas_ficha_do_cliente`).

## Feed: sem cliente, com imagens (2026-11-26)

A pedido da usuária, o seletor "Vincular a um cliente" saiu do composer do
Feed e entrou o anexo de imagens. A coluna `feed_posts.cliente_id` foi
mantida (não apaga dado de posts antigos); `POST /api/feed` só deixou de
aceitar `cliente_id`. Imagens ficam no Postgres em tabela própria
`feed_post_imagens` (data URL base64, FK `ON DELETE CASCADE`), seguindo a
regra de anexo em tabela separada — o Render não tem disco persistente,
então arquivo em disco não serve. A listagem leva só os ids; o binário sai
por `GET /api/feed/imagem/<id>`. Limites: 4 imagens/post e ~1,5M chars por
imagem (validado no servidor e no navegador).

## Marco 3 não sugere mais "Implantado" (2026-11-27)

A pedido da usuária, saiu a pergunta "Marco 3 concluído. Marcar o cliente
como implantado?" que aparecia ao salvar os marcos. O switch "Implantado"
segue sendo decisão manual da equipe (ou automático só pela fase de vida
Onboarding/Ongoing, `FASES_SEMPRE_IMPLANTADO`); concluir marco nenhum liga
ou sugere ligar o switch.

## Página de cada funcionário: tela Equipe (2026-11-27)

A pedido da usuária: página "pública" de cada funcionário, com clientes,
tarefas entre as duas pessoas, aniversário, celular e e-mail. "Pública"
foi interpretado como visível a todo usuário logado, não aberta na internet:
a rota passa pelo mesmo `exigir_login_app` do resto do app. Não houve
mudança de schema, porque todos os campos já existiam em `usuarios`
(Minha conta), `clientes.responsavel_usuario_id`/`vendedor_usuario_id` e
`tarefas.criado_por`/`responsavel_id`. A API (`/api/equipe`, `/api/equipe/<id>`)
nunca devolve `senha_hash` nem perfil de acesso. As tarefas retornadas são só
as que um passou pro outro, entre quem está vendo e a pessoa da página;
ninguém vê tarefas entre dois terceiros. A foto sai por
`/api/equipe/<id>/foto`, porque `/api/app-usuario/foto` serve só a do
próprio usuário logado.

## Área, subárea e cargo do usuário separados (2026-11-30)

A pedido da usuária, o campo único `usuarios.area` (que misturava área e
subárea, ex.: "CS - Implantação") virou três colunas: `area`, `subarea` e
`cargo` (migração `e8c4a2f1b905`, que converte os valores antigos "CS - X"
em area="CS" e subarea="X"). Áreas: Comercial, Suporte (subárea Hardware),
Treinamento, CS (subáreas Implantação/Onboarding/Ongoing) e Financeiro.
Subárea é opcional. Cargos: Analista, Supervisor, Gestor.

O cargo **não substitui** o perfil de acesso (`adm`/`analista`/
`visualizacao`). A usuária quer que o cargo dê permissões novas no futuro,
mas deixou isso pra depois. Por enquanto o cargo só aparece no cadastro, na
lista de usuários e na tela Equipe. O filtro `?area_prefix=CS` dos selects
de Responsável segue igual: casa a área "CS" e também valores antigos que
comecem com "CS".

## Churn preparado pra vir do banco (2026-11-30)

A usuária quer que a página de Churn seja alimentada pelos clientes do app
quando eles virarem churn, e não pela planilha. Decisões dela:

- **Fonte:** por enquanto a página continua lendo a planilha, junto com os
  churns do app; o destino é ler só do banco (`CHURN_LER_PLANILHA` em
  `app.py` desliga a planilha). Mesmo cliente nos dois = vale o do app.
- **Cliente com churn sai das listas ativas** (Implantação, fases, CRM →
  Clientes, Dashboard CRM, carteira) e não conta mais como ativo; a Ficha
  continua acessível.
- **Só preparar:** tabela `cliente_churn` + funções de registrar/desfazer,
  sem botão na tela ainda.

Tabela própria (1:1) em vez de colunas em `clientes` ou de um estágio
"churn": `estagio` continua dizendo em que fase o cliente estava quando
saiu, e nenhuma das listas/filtros que já usam `ESTAGIOS_CLIENTE` precisou
mudar de significado.


## Comentário × acontecimento no Histórico → Detalhado (2026-11-30)

A usuária pediu pra, no Detalhado da Ficha, poder escrever um comentário
que **não vira acontecimento na Timeline**, além do acontecimento normal.

- **Tabela própria** (`cliente_comentarios`) em vez de uma coluna `tipo` em
  `cliente_eventos`: assim a Timeline, as abas por setor, o modal antigo de
  linha do tempo e `recalcular_ultima_acao` continuam lendo `/eventos` sem
  precisar filtrar nada — não tem como um comentário vazar pra Timeline por
  esquecimento.
- Comentário não tem setor/tag/data manual: é só texto, com autor (usuário
  logado) e hora automáticos. Não conta como "última ação" do cliente.
- Excluir: só o autor ou um admin (mesma regra dos comentários do Feed). Sem
  edição por enquanto. *(Revisto em 2026-12-15: nota passou a ser editável
  pelo autor ou admin — ver "Notas, acontecimentos e Histórico detalhado".)*
- Junto veio a repaginação visual do Detalhado (filtro Tudo/Acontecimentos/
  Comentários, faixa de cor nos cartões, comentário em balão com avatar,
  composer fixo embaixo) e do modal de acontecimento (Setor e Tag viraram
  chips coloridos, Responsável já vem preenchido com o usuário logado,
  rodapé com Cancelar/Registrar).

## "Implantado" vem só do switch; marcos viram progresso do onboarding (2026-12-01)

Novo modelo de trabalho: cada cliente em implantação tem em paralelo um
**implantador** (equipe de implantação) e um **CS de onboarding** (Ana/Lucas).
O switch "Implantado" marca a saída do implantador como responsável; os
marcos passam a ser controlados pelo CS do onboarding.

Por isso, tudo que significava "cliente implantado" e ainda lia
`Cliente.etapa == "concluido"` passou a ler `Cliente.implantado`:
lista/modal "Clientes implantados" (data = `implantado_em`), card
"Implantação" e "Implantações concluídas" dos dashboards
(`contar_clientes_implantacao`), tempo médio de implantação
(`data_entrada` → `implantado_em`), rótulo "Implantado" da busca global e
"Envelhecimento da carteira" (ativos = switch desligado).

Continuam pelos marcos (são progresso do onboarding, não "implantado"):
Kanban de marcos e suas estatísticas, stepper/legenda de prazo, alertas e
contagem de atraso, "Etapa" na Ficha, distribuição por marco no Dashboard.

Ajuste de dados no mesmo dia: os 84 clientes de Ana/Lucas sem o switch foram
marcados como implantados (`implantado_em` = 2026-12-01, `implantado_por` =
"Ajuste em massa (Ana/Lucas)", com auditoria), sem mexer nos marcos.

## Implantado nunca fica na fase Implantação (2026-12-01)

Complemento da regra Onboarding/Ongoing = implantado: o inverso também vale.
Ligar o switch "Implantado" com o cliente em Implantação leva a fase de vida
pra **Onboarding** (`salvar_implantado_cliente`, auditoria com
"(fase de vida → Onboarding)"); voltar a fase pra Implantação na edição do
cliente desliga o switch (limpa `implantado_em`/`implantado_por`).
Ajuste de dados: os 84 clientes de Ana/Lucas marcados como implantados no
mesmo dia foram movidos pra Onboarding (auditoria "Fase de vida → Onboarding
(cliente implantado)"); marcos não mudaram.

## IdCentral = nome SSX_, Código IdCentral = número (2026-12-01)

A Sincronizar Planilha gravava o número da coluna "Id central" no campo
IdCentral. Correto: **IdCentral** = nome da central no padrão `SSX_...`
(1ª coluna da aba Onboarding) e **Código IdCentral** = o número (usado pra
Wootric/SSXDesk). O sync agora lê assim e casa cliente existente pelo
IdCentral e, se não achar, pelo Código IdCentral.

Ajuste de dados: 132 clientes tiveram os dois campos corrigidos; 8 estavam
duplicados (ficha manual com SSX_ + ficha criada pelo sync com o número —
Gbrast, Tremix, Jesat, NET.COM, RLF, Numpe, Rastrotrack, TURN ONE): os dados
da planilha foram copiados pra ficha manual (que tinha histórico/migração/
credencial) e a duplicada, que só tinha o objetivo automático, foi apagada.
Backup antes do ajuste em `backups/2026-12-01_idcentral/clientes_antes.json`.
Complemento: "Implantações paradas" do Dashboard de Implantação ignora
cliente implantado (switch). Tudo que é de marco (marco atrasado, contagem
de atrasados, selos do Kanban/Ficha) continua igual — decisão da usuária.

## Marcos = onboarding; Implantação dentro do grupo Onboarding (2026-12-01)

- Concluir os 5 marcos **não** conclui implantação: rótulo "Marcos
  concluídos" (era "100% Implantados"), evento "Marcos concluídos (5
  marcos)" (era "Implantação concluída (5 marcos)"). Próximo passo seria
  Ongoing, mas a mudança de fase continua manual.
- Kanban do Controle de Marcos ganhou a coluna "Concluídos" (antes quem
  concluía saía do board).
- Blocos de marcos (marco em atraso, "Onboarding parado", tempo nos marcos,
  "Funil do Onboarding") saíram do Dashboard geral e foram pro novo
  **Dashboard de Onboarding** (`/onboarding/dashboard`). Alerta da Ficha
  "Implantação parada" virou "Onboarding parado". O filtro que escondia
  implantados de "parados" foi desfeito (implantado parado nos marcos é
  problema de onboarding).
- Menu: o grupo "Implantação" foi unificado no grupo **Onboarding**
  (Dashboard de Implantação, Dashboard de Onboarding, Controle de Marcos —
  ex-"Controle de Implantação", mesma URL `/implantacao` —, Clientes em
  Onboarding). A lista "Clientes em Onboarding" saiu do menu (a visão em
  lista do Controle de Marcos já cumpre esse papel e ganhou a coluna
  "Fase"); a URL `/onboarding` abre o Controle de Marcos.
- Pendente: campo Implantador separado do CS de onboarding.

## Fase de vida x trilha de Implantação (2026-12-01)

Implantação deixa de ser fase de vida. Dois eixos independentes:
- **Fase de vida** (`estagio`): Onboarding → Ongoing, do CS de onboarding
  (`csm`), acompanhada pelos marcos. Passagem pra Ongoing é manual.
- **Trilha de Implantação**: switch `implantado` (Em andamento / Implantado)
  + campo novo **Implantador** (`implantador_usuario_id`/`implantador_nome`,
  migração `b3e9f4a1c7d2`). No futuro a conclusão pode vir dos objetivos.

Regras: cliente novo nasce em Onboarding com implantação em andamento
(`tem_implantacao=True`); só quem nasce em Ongoing fica sem trilha de
implantação e já implantado. O switch é livre em Onboarding e travado
("sempre implantado") só em Ongoing. Saíram os remendos "ligar switch →
Onboarding" e "voltar pra Implantação desliga o switch". Valor legado
`estagio="implantacao"` é lido como Onboarding. `fase_entrada` continua
existindo, só pra tirar clientes antigos das métricas de
implantação/onboarding (decisão da usuária).

Par fixo implantador → CS: Duda → Ana Modesto, João → Lucas. Ajuste dos 56
clientes ainda na fase legada: script fora do repo (scratchpad), roda junto
com a publicação.
Complemento (mesmo dia): **na exibição**, cliente com implantação em
andamento (`tem_implantacao` e switch desligado) aparece com fase
"Implantação" (sobrepõe Onboarding) e responsável = implantador (cai no CS
se não houver implantador). No banco a fase continua Onboarding. Regra
centralizada em `emImplantacao`/`faseExibida`/`responsavelExibido`
(static/script.js); vale pra CRM (lista, filtros, tiles/barra), Controle de
Marcos (card, lista, filtro), busca global, dashboards e Ficha.
Complemento: o mapa por estado do Dashboard CRM também usa a fase exibida
(aba nova "Implantação"); clicar numa bolinha preenche o filtro próprio de
Estado da lista CRM → Clientes (antes ia pra busca livre e casava nomes).
A tabela CRM → Clientes ordena por qualquer coluna (clique no cabeçalho).

## Sincronizar Planilha lê também a aba "ongoing" (2026-12-01)

- Lê as abas Onboarding (gid 0) e ongoing (gid 1152476970), cada uma com
  seu mapa de colunas (`ABAS_PLANILHA_CS`). Onboarding tem prioridade:
  cliente que aparece nas duas fica com a linha da Onboarding. A aba
  ongoing só cria clientes novos e só atualiza quem já está em Ongoing.
- Cliente criado pela aba ongoing: fase Ongoing, `tem_implantacao=False`,
  `fase_entrada="ongoing"`, implantado sem data (fora das métricas de
  implantação/onboarding). Campos que a aba não tem (momento, valor de
  contrato, marcos) não são criados nem sobrescritos; serão preparados
  depois e ressincronizados (decisão da usuária).
- Coluna de CS com Duda/João (implantador) vai pro **Implantador** e o CS
  vira o par (Duda → Ana Modesto, João → Lucas).
- Valor de contrato zerado/vazio na planilha não apaga valor já cadastrado.
- Primeira carga: 271 clientes de Ongoing criados (backup em
  `backups/2026-12-01_sync_ongoing/`). Ficaram de fora 3 linhas sem nome
  SSX_ (TURN ONE na Onboarding — já cadastrada à mão — e 2 SAT PLUS).

## Aba "Fricção" da planilha → Timeline (importação única, 2026-12-01)

Cada linha virou um acontecimento (Histórico/Timeline) do cliente cujo nome
bate exatamente com a coluna "Central". Setor "CSM" → setor novo **CS**;
tags novas **Contato ativo, Contato passivo, Risco de cancelamento, Novo
projeto**. Eventos marcados com `origem_tipo="planilha_friccao"` + hash da
linha (rodar de novo não duplica). 461 de 494 importados (122 clientes); 33
registros de 11 nomes sem cliente correspondente ficaram pra revisão manual.
Script guardado em `backups/2026-12-01_sync_ongoing/importar_friccao.py`
(fora do git). Não faz parte da Sincronizar Planilha (decisão da usuária).

## 2026-12-01 — Acontecimento editável com marca de edição
- Acontecimento pode ser editado no Detalhado (lápis) e na Timeline; ao salvar com mudança, grava `editado_em`/`editado_por` (migração c6f2a8d4e913) e a mensagem mostra "(editado)" com data e autor no hover.
- Ajustes automáticos do sistema (ex.: data de marco) não marcam como editado. Chamados/Wootric/migração seguem só leitura.
- Tentativa de deixar o Detalhado mais denso (cabeçalho compacto, filtros, layout sem cartão) foi desfeita a pedido da usuária — o visual do Detalhado e do cabeçalho fica como estava.

## 2026-12-01 — CS vinculado ao usuário, subárea filtra listas, senha provisória
- O nome de CS/implantador no cliente vincula ao usuário pelo **Nome de exibição** (`nome_responsavel`), sem acento/maiúscula. Ajustados: ana → "Ana Modesto", luiz.felipe → "Luiz Felipe" (Ongoing), jpsotelino → "João"; clientes revinculados. Micaele ganha usuário (CS/Ongoing).
- Listas de CS respeitam a subárea: Controle de Marcos = Implantação + Onboarding; campo CS do cliente = Onboarding (ou Ongoing se o cliente está em Ongoing); Implantador = Implantação.
- Botão "Implantados" saiu do Controle de Marcos; card "Atenção" saiu da Visão Geral.
- Cadastro de usuário em modal, com Nome, Sobrenome, Nome de exibição e Usuário.
- Senha definida/restaurada pelo admin é **provisória** (`usuarios.senha_provisoria`, migração d7a3b9e1f524): no acesso o app sugere trocar (dá pra adiar na sessão); vira pessoal quando a própria pessoa troca. Admin nunca vê a senha, só restaura.

## Grupo Equipe no menu, Quadro de tarefas e tarefa pública/privada (2026-12-02)

A pedido da usuária, "Equipe" virou um grupo do menu lateral com duas
páginas: **Pessoas** (a antiga tela Equipe, lista de funcionários, URL
`/equipe`) e **Quadro de tarefas** (`/equipe/tarefas`), um kanban para os
supervisores acompanharem as tarefas da equipe.

- Nova coluna `tarefas.publica` (migração `b4d9f2a7c815`). Tarefas que já
  existiam ficaram **privadas**, para nada passar a aparecer sem
  consentimento. Tarefas novas nascem **públicas** (o checkbox do formulário
  vem marcado). Editar uma tarefa sem enviar o campo não muda a
  visibilidade.
- O Quadro mostra só as tarefas públicas e é visível a **todo usuário
  logado** (decisão da usuária). Isso flexibiliza a regra da tela Equipe de
  2026-11-27 ("ninguém vê tarefas entre dois terceiros"): a regra continua
  valendo para as tarefas privadas. Tornar a tarefa pública é a forma de
  liberá-la.
- As colunas são os status que já existem: Pendentes, Concluídas e
  Canceladas. Arrastar um cartão usa as rotas de concluir/reabrir. Mover para
  Canceladas pede o motivo no mesmo modal de finalizar tarefa. O cargo
  (Supervisor/Gestor) ainda não dá nenhuma permissão.
- O visual reaproveita o componente de kanban das Flags.
- A coluna **Em andamento** foi pedida logo depois. Virou o booleano
  `tarefas.em_andamento` (migração `c6e1a8d4f293`) e não um campo de status
  único, pra não mexer em `concluida`/`resultado`, que o resto do app usa.
  O booleano só vale para tarefas abertas: concluir ou reabrir zera o
  campo. Arrastar para essa coluna usa `POST /api/tarefas/<id>/andamento`.

## 2026-12-02 — Organização do repositório para trabalho em dupla

- Scripts manuais saíram da raiz para `scripts/` (`dev/`, `migracoes_unicas/`),
  rodando com `python -m scripts.<nome>` a partir da raiz. Módulos importados
  pelo `app.py` (`*_sql.py`, `conversor_*.py`) continuam na raiz por ora —
  virar pacote mexe em muitos imports de um app em produção; fica para um
  passo próprio.
- `backups/` deixou de ser versionado (contém dados de cliente); logs, prints
  de debug e `.vscode/` entraram no `.gitignore`.
- Criado `CONTRIBUTING.md`: `main` = produção, branch por tarefa, PR revisado
  pela dupla, regra de migração Alembic (uma pessoa aplica em produção).
- Próximo passo combinado: componentes únicos de quadro de tarefas, botões e
  formulários — o redesign visual que a usuária vai fazer já nasce nesses
  componentes.

## 2026-12-02 — Controle de usuários ativos e presença online

- `usuarios.ativo` (bool, default true) e `usuarios.ultimo_acesso`
  (timestamptz), migração `d9f4b2e7a1c3`. Desativar em vez de excluir:
  o histórico (tarefas, posts, auditoria) guarda o id solto e continua
  legível.
- "Último acesso" e o switch Ativo ficam em Configurações > Usuários (só
  admin), a pedido da usuária. O "online agora" é visível a todos.
- Presença sem WebSocket: o `before_request` grava `ultimo_acesso` no
  máximo a cada 45s por sessão (controle no cookie, `app_presenca_em`) e o
  navegador chama `GET /api/presenca` a cada 60s com a aba visível. Online =
  sinal nos últimos 3 min. Custo: ~1 UPDATE/min por aba aberta.
- O mesmo UPDATE checa `ativo`: sessão de quem foi desativado cai em até
  45s (API responde 401, página volta pro login). Id inexistente no banco
  não derruba a sessão (mantém o comportamento anterior).

## 2026-12-02 — Botão primário no padrão do Stitch

- `.btn-primary` passou de verde (`--verde #15803d`) para o padrão do projeto
  Stitch "Padrão de Botão de Adicionar — CRM" (id 2870052751203256181):
  teal `--brand #009688`, hover `#00796B` (no tema escuro o hover clareia
  para `#14A899`), raio 8px, 40px de altura, 14px/500, sombra leve, anel de
  foco e leve "afundar" ao clicar. Tokens novos: `--brand`, `--brand-hover`,
  `--brand-ring`.
- Mantidos de propósito no `.btn-primary`: `width: 100%` e `margin-top`
  (dezenas de formulários/modais dependem disso). Contextos compactos que já
  sobrescreviam o padding ganharam `min-height` 36px/32px.
- Os CTAs "Nova Tarefa" da Ficha, que tinham azul próprio, passaram a usar o
  mesmo primário.
- `--verde` continua existindo para outros usos (status, badges).
- Na mesma data, aplicado o modelo completo "Sistema Unificado de Botões"
  (ver DOCUMENTACAO_TECNICA, "Componente de botões"): primário passou a
  `width: auto` + `.btn-block` só no login; secundário virou branco com
  borda; criados `.btn-danger`, `.btn-danger-outline`, `.btn-ghost`,
  `.btn-add-inline`, `.btn-add-icon` e os modificadores de tamanho.
  "Excluir veículos" virou danger; "Importar via API" e "Verificar na SSX"
  viraram primários. Menu rápido (split) do Stitch ficou de fora: o app não
  tem hoje um "adicionar" com vários tipos de registro.

## 2026-12-02 — Troca de senha provisória obrigatória, em tela própria

- Antes (2026-12-01): ao entrar com senha provisória o app sugeria trocar num
  modal e dava pra **adiar** na sessão. Agora a troca é **obrigatória** e
  acontece antes de acessar a plataforma, em `/trocar-senha`, com o mesmo
  fundo/cartão do login (referência visual enviada pela usuária).
- Pede só nova senha + confirmação (a pessoa acabou de entrar com a
  provisória). Mínimo 4 caracteres e precisa ser diferente da provisória.
- Enquanto `session["app_trocar_senha"]` estiver ligado, o `before_request`
  manda qualquer página pra `/trocar-senha` e responde 403 nas APIs. A seta
  de voltar faz logout. Sessão aberta antes da mudança com senha provisória
  cai na mesma tela ao abrir qualquer página.

## 2026-12-04 — Ficha do cliente: navegação em um nível só

Pedido da usuária: a ficha tinha 3 níveis de navegação empilhados (lateral
geral + bloco "Contexto operacional" + abas dentro de cada item), com nomes
repetidos ("Visão Geral" 2x, "Financeiro" com dois sentidos) e abas que eram
só filtros. Reorganizado antes de construir Churn e Projetos, pra que nasçam
no lugar certo. Só front + uma regra no servidor; nada no banco.

- **Regra geral:** lateral só com navegação global e nunca muda; a ficha tem
  UM nível de abas, uma por assunto; dentro de uma aba só filtros e troca de
  visualização.
- **Lateral:** destaca a lista de origem (link direto = CRM → Clientes);
  breadcrumb "Clientes" volta pra ela (antes ia pro Dashboard).
- **Implantação e Onboarding separadas** (a proposta de juntar foi
  recusada): Implantação = status, etapa, score, e-mail, descrição,
  diagnóstico e objetivos; Onboarding = os 5 marcos (antiga aba Marcos). A
  chave interna continua `marcos`; URL nova `/onboarding`, `/marcos`
  continua valendo.
- **Projetos:** aba pronta mas oculta pra todos até existir o cadastro
  (próxima etapa: vários projetos ativos ao mesmo tempo, cartões compactos,
  Histórico só leitura, no modelo da Migração).
- **Sem botão desabilitado/placeholder:** "Novo projeto" e "Registrar
  cancelamento" só aparecem quando funcionarem. O "⋯" foi pra produção com
  Copiar link / Copiar IdCentral; "Abrir no SSX" e "Exportar ficha" ficaram
  pra depois (não há link do SSX por cliente nem exportação pronta).
- **Uma janela só de acontecimento:** o "Adicionar" do cabeçalho abre a
  mesma do Histórico (antes abria a janela antiga da linha do tempo).
- **Histórico:** as 6 abas de setor eram filtros sobre o mesmo conjunto que
  o Detalhado já juntava (chamados têm setor Suporte, Wootric setor NPS,
  migração automática setor Migração), então viraram filtro de setor sem perder
  dado. Tipo ficou só Tudo/Acontecimentos/Notas, sem Chamados/NPS, pra não
  repetir os chips. O botão "Setor" da Timeline saiu (ela fica só com Tags).
  Ajuste pedido no teste: Detalhado em formato chat (antigo em cima, caixa
  no rodapé, um scroll só), setor como lista suspensa (não chips) e todos
  os filtros numa linha — conferido em janela 1366x768.
- **"Comentário" → "Nota"** só na tela e só na ficha (Feed e o comentário do
  cliente no NPS continuam "comentário"). A nota herda a **área atual** do
  autor (`usuarios.area`, devolvida como `autor_area` pela API de
  comentários) — se a pessoa muda de área, as notas antigas mudam de chip;
  aceito pra não mexer no banco.
- **Próxima etapa (5):** painel lateral "Notas (N)" no cabeçalho, sobre
  qualquer aba, lendo/gravando as mesmas notas. Já preparado:
  `salvarNotaFicha` e `fichaNotasMudaram` (script.js) são o ponto único de
  gravação/aviso.
- **Teste local sem risco:** `scripts/dev/copiar_producao_para_sqlite.py`
  copia a produção (conexão só-leitura, sem tabelas de credenciais) pra um
  SQLite fora do projeto e do OneDrive; o arquivo deve ser apagado depois.
- **Etapa 5 — painel de Notas:** gaveta sobreposta (position fixed, não
  empurra a página — a Timeline recalcula pela largura e não pode mudar ao
  abrir/fechar). Usa o mesmo cache/gravação do Detalhado. Feature flag
  `NOTAS_PAINEL_ATIVO` (padrão ligado) pra esconder em produção sem deploy
  de código. Conferido abrir/fechar em todas as abas, rolada e no topo.
- **Etapa 6 — barra de abas pra até 9:** nova ordem (Informações e
  Financeiro foram pro fim; Histórico antes de Financeiro), aba Ongoing
  prevista e "Projetos (N)". Testado o estilo só-texto com sublinhado;
  a usuária preferiu manter a aba de navegador (só com padding menor). Overflow "Mais ▾" calculado
  por ResizeObserver na própria barra; com largura 0 não calcula (mesma
  lição do bug da Timeline). A aba reserva a largura do negrito
  (`data-texto` + `::after`) pra não mudar de tamanho ao ficar ativa.

## Projetos do cliente (2026-12)

Pedido da usuária: projetos de apoio a um cliente (integração/API com
terceiro, desenvolvimento, configuração) começavam e paravam sem
registro, num painel de outro sistema sem histórico. Agora vivem dentro
do cliente, rastreáveis e com histórico permanente.

- **Separado da jornada e N ativos por cliente** — não é uma fase nem um
  processo único como a Migração (uma ativa por vez).
- **Nada se apaga:** encerrado (concluído/cancelado) vai pro Histórico,
  só leitura, com Reabrir. Excluir só adm. A trava é no servidor, não só
  na tela. Exceção à trava: o DELETE do projeto (só adm) — sem ela, um
  cadastro errado teria que ser reaberto antes de ser excluído.
- **Paralisado exige "Por que parou"** — é o que a cobrança precisa.
- **Progresso nunca gravado** (etapas concluídas ÷ total, na hora), pra
  não divergir das etapas.
- **Rastro em dois níveis:** log de auditoria = linha do tempo do projeto
  (antes → depois de cada campo); marcos = acontecimentos na Timeline do
  cliente, **setor CS** (confirmado pela usuária). `historico_cliente`
  continua sendo gravada, mas nenhuma tela lê — por isso o rastro visível
  vai em `cliente_eventos`.
- **"Sem movimentação" = 15 dias** sem nenhuma mudança (confirmado pela
  usuária), numa constante só (`projetos_sql.DIAS_SEM_MOVIMENTACAO`).
- **Aba Projetos sempre visível** pra cliente cadastrado (antes: "quem
  tem ou teve"), porque é onde se cria o primeiro; "Projetos (N)" =
  ativos. "Novo projeto" também no menu Adicionar do cabeçalho.
- **[Ativos | Histórico (N)] é seletor de visualização**, não sub-aba —
  segue a regra de um nível só de abas (2026-12-04).
- **CRM → Projetos não tem detalhe próprio:** o cartão abre a Ficha na aba
  Projetos com o projeto aberto (`?projeto=<id>`), pra existir um lugar só.
- **Filtro de alertas dentro do Status:** "Sem movimentação" e "Prazo
  vencido" viraram opções do select Status (grupo Alertas) pra barra de
  filtros caber numa linha em 1366px.
- **Sem importação** dos projetos do painel antigo: a usuária vai
  recadastrar pela tela nova; se precisar, script de uso único depois.
- **Deploy:** a migração `b7e3d1f9a2c4` precisa rodar antes do código
  (as rotas novas leem as tabelas novas).

## 2026-12-05 — Flags viram ocorrências (fase 1: modelo + serviço)

Reformulação aprovada pela usuária, implementada em fases (ver plano na
conversa). Fase 1 = dados + serviço, sem mudança visual.

- **Flag = ocorrência** (`flags`), com eventos (`flag_eventos`) e
  acompanhantes (`flag_acompanhantes`). Antes a flag era só um campo do
  cliente e o histórico se perdia ao trocar/apagar.
- **Uma aberta por cliente**, garantida no serviço e por índice único
  parcial (`encerrada_em IS NULL`). Mudar de nível = evento `mudou_nivel`
  na mesma ocorrência, nunca ocorrência nova.
- **`Cliente.flag` continua existindo, mas é derivado**: só
  `flags_sql.py` escreve (na mesma transação da ocorrência). Formulário do
  cliente, sync da planilha de CS e importação por Excel **ignoram flag** —
  a planilha e a importação vão deixar de ser usadas (decisão da usuária);
  a exportação continua com a coluna.
- **Chave = `cliente_id`** (o `idcentral` é editável e preenchido depois).
- **Campos além do pedido:** `status_desde` (dias no status / ordenação) e
  `caminho` (ex. `yellow>red>churn`) — aprovados pela usuária.
- **Responsável = CSM do cliente** (copiado na abertura). **Acompanhantes**
  sugeridos = supervisor(es) da fase do cliente, sem nome fixo no código.
  *Atualizado com o perfil de usuário (2026-12-05):* a supervisão é a
  tabela `usuario_supervisao_fases` (uma pessoa pode supervisionar mais de
  uma fase), separada da carteira (ex.: o supervisor do Onboarding tem
  carteira de Ongoing), editada em Configurações → Usuários. O campo
  provisório `usuarios.supervisor_fase` foi descartado antes de ir pra
  produção; o preenchimento inicial (luiz.felipe → onboarding, rafaela →
  ongoing) está na migração `a9d3f6c2e815`. Lista de acompanhantes
  continua editável na flag.
- **Migração das flags ativas** (`c4f8a2d6b913`): data de abertura = dia da
  migração com `data_aproximada`; cliente em churn → encerrada
  `virou_churn`; coluna "resolvida" → encerrada `resolvida`; nas
  encerradas `cliente.flag` é limpo. Problema vazio vira "(não registrado
  antes da migração)" (problema é obrigatório).
- **Churn:** não há registro de churn no app ainda (projeto separado).
  O serviço já tem `ao_registrar_churn` (encerra com `virou_churn`) e
  `ao_desfazer_churn` (NÃO reabre, só registra evento) pra plugar depois.
- **Transição:** a rota antiga `PUT /api/clientes/<id>/flag-tratativa`
  passou a agir sobre a ocorrência via serviço; arrastar pra Resolvida no
  quadro antigo encerra a ocorrência. Sai na fase 3. Os campos legados
  `flag_status/flag_problema/flag_prazo` são espelhados até lá.
  Resolução gravada nesse caso: texto fixo "Resolvida pelo quadro de
  flags.", desfecho `resolvida` (o quadro antigo não pede os dois).
- **Select de flag do formulário (transição até a fase 4 — JÁ REMOVIDA na
  fase 4, ver abaixo):** continua
  funcionando, traduzido em operação do serviço — sem flag → nível =
  `abrir` (problema provisório "(aberta pelo formulário do cliente —
  registre o problema)"); outro nível = `mudar_nivel`; vazio = `encerrar`
  com desfecho `resolvida` e resolução "Flag removida pelo formulário de
  edição do cliente.". Assim a fase 1 pode ir pra produção sozinha
  (pedido da usuária).
- **Deploy:** migração `c4f8a2d6b913` precisa rodar antes do código.
- **Fase 2 (API):** `GET/POST /api/flags`, `GET/PUT /api/flags/<id>`,
  `PUT .../nivel`, `.../status`, `.../data-abertura`, `.../acompanhantes`,
  `POST .../notas`, `.../encerrar`, `GET /api/clientes/<id>/flags` e
  `.../flags/sugestao-acompanhantes`. Escrita barrada pro perfil
  visualização; toda mutação vai pro log de auditoria com
  `entidade_tipo="flag"`.
- **Fase 3 (página Flags):** o cartão passa a ser a ocorrência (nível,
  cliente, problema, dias em flag — "~" quando a data é aproximada — e
  dias no status). Colunas abertas ordenadas por mais dias em flag (empate:
  mais dias no status); Resolvida mostra as encerradas nos últimos 30 dias,
  mais recente primeiro, com o desfecho. Arrastar pra Resolvida abre o
  modal de encerramento (resolução + desfecho; resolução obrigatória só pra
  "resolvida"). "+ Nova flag" com busca de cliente e acompanhantes
  sugeridos pela fase (editáveis). Filtro novo "Flags que eu acompanho".
  Clicar no cartão abre o **modal da ocorrência** (status, data de
  abertura com "corrigir", dias, responsável, caminho, problema/plano/prazo,
  acompanhantes, linha do tempo com notas, mudar nível, encerrar) —
  componente único (`abrirOcorrenciaFlag`, `abrirEncerrarFlag`,
  `abrirNovaFlag` no script.js) que a Ficha vai reaproveitar na fase 4.
- Rota antiga `PUT /api/clientes/<id>/flag-tratativa` e o modal antigo
  saíram. As colunas `clientes.flag_status/flag_problema/flag_prazo`
  continuam no banco (ainda espelhadas pelo serviço, ninguém lê) — remoção
  numa migração própria depois que as ocorrências estiverem estáveis.
- A página não esconde mais clientes em churn: o que manda é a ocorrência
  (quando o registro de churn existir, ele encerra a flag).
- **Fase 4 (Ficha):** `/api/ficha` devolve `implantacao.flags` (todas as
  ocorrências, mais recente primeiro). Cabeçalho: tag "Red Flag · 6d"
  clicável com menu (Ver tratativa / Escalar ou Rebaixar para cada outro
  nível / Encerrar flag); sem flag aberta, botão discreto "Sinalizar" com
  popover (nível + problema obrigatório; acompanhantes = sugestão da fase).
  A tag/Sinalizar aparece pra qualquer cliente cadastrado (Momento/Persona/
  Atraso continuam só pra quem tem trilha de marcos). Visão Geral, sem aba
  nova: flag aberta → card na cor do nível (nível, dias, status, problema,
  responsável, "Ver tratativa", "Histórico (N)" se houver mais de uma);
  só histórico → linha "Histórico de flags: N ocorrências · última X em
  mês/ano (desfecho)"; nunca teve → nada. Várias ocorrências → lista
  primeiro (`overlay-flag-lista`), depois o modal da ocorrência.
- **Select de flag saiu do formulário de cliente** (modal e ficha
  cadastral, que mostra a flag só leitura) e a ponte provisória do backend
  (`_aplicar_flag_do_formulario`) foi removida: criar/editar cliente
  ignora `flag` de novo.
- **Fase 5 (Timeline/Detalhado):** a flag aparece no Histórico da Ficha
  como acontecimento de leitura do setor CS ("registrado na flag"), cor da
  bolinha = nível da flag naquele momento (cinza no encerramento).
  Timeline só com os marcos (abertura, mudança de nível, encerramento);
  Detalhado com todos os eventos (status, notas, data corrigida,
  notificação, churn desfeito). **Decisão:** não gravar cópia em
  `cliente_eventos` — os eventos são montados de `flag_eventos` na tela, pra
  não duplicar nem dessincronizar (e as flags migradas já aparecem sem
  backfill). Por isso não dá pra editar/excluir esses itens pelo Histórico.
- **Fase 6 (churn):** `clientes_sql.registrar_churn` chama
  `flags_sql.ao_registrar_churn` na MESMA transação (encerra a flag aberta
  como "virou churn"; se algo falhar, nem churn nem encerramento ficam);
  `remover_churn` chama `ao_desfazer_churn` (não reabre, só anota "Churn
  desfeito"). Cliente com churn registrado **não pode abrir flag nova**
  (FlagErro). Encerrar a flag como "virou churn" à mão continua sem criar
  registro de churn e sem aviso de inconsistência (decisão da usuária).
  A rota `/api/clientes/<id>/churn` (registro de churn pela Ficha,
  2026-12-05, ver abaixo) faz a auditoria (`registrar_acao`).
- **Fase 7 (Notificar):** botão "Notificar" no modal da ocorrência abre um
  painel com a lista de usuários ativos (acompanhantes já marcados) e uma
  mensagem curta obrigatória (até 300 caracteres). `POST
  /api/flags/<id>/notificar` grava o evento `notificacao` (nomes + mensagem,
  aparece no Detalhado) e avisa cada pessoa **só pelo sininho**
  (`_notificar`, tipo "flag": "Fulano te chamou numa flag (Cliente):
  “mensagem”"); quem envia não recebe. **Sem tarefa automática.** Clicar
  na notificação abre o modal da ocorrência. Falha ao criar uma notificação
  não desfaz o evento (melhor esforço). Funciona também em flag encerrada.

## 2026-12-05 — Perfil do usuário: carteira e supervisão separadas (fase 1)

- **Problema:** a `subarea` fazia dois papéis (equipe que a pessoa
  supervisiona e clientes com que trabalha). Quebra no supervisor de
  Onboarding com carteira de Ongoing e em quem não tem carteira (Suporte).
- **Decisão:** a **área** decide em qual lista de responsável a pessoa entra
  (sem conceito separado de "papel"). CS com carteira → CSM (fase =
  `estagio` do cliente) e Implantador (fase `implantacao`), conforme as
  fases marcadas. Comercial com carteira → Consultor Comercial, **sem fase**
  (o vendedor é um só pra vida toda do cliente; só troca por rotatividade).
  Demais áreas: sem carteira. Supervisão: N fases, só CS, não dá permissão
  (permissão continua vindo de `perfil`). Cargo e o resto da área: informativos.
- **Modelo:** `usuarios.tem_carteira` (bool — o Comercial não tem fase, então
  "tem carteira" não dá pra derivar só das fases) + `usuario_carteira_fases`
  + `usuario_supervisao_fases`. Fases como constante de código + CHECK (não
  tabela), como o resto do código já trata fases.
- **Migração `a9d3f6c2e815`:** CS com subárea → carteira nessa fase;
  Comercial → com carteira; demais → sem. Supervisão: luiz.felipe →
  onboarding, rafaela → ongoing; outro Supervisor de CS → fase da subárea.
  A `c4f8a2d6b913` (Flags), que ainda não tinha ido pra produção (head era
  `b7e3d1f9a2c4`), foi reescrita em cima dela e **não cria mais**
  `usuarios.supervisor_fase`.
- **Transição:** `subarea` continua no banco e nas listas atuais até a fase
  de listas/filtros; o modal antigo ainda manda `supervisor_fase` (1 fase),
  aceito como compatibilidade. Criação sem os campos novos usa o padrão da
  área (mesma regra da migração).
- **Fase 2 (feita):** modal em seções, chips e contagem na tabela, 409
  `clientes_pendentes` (só bloqueia o que a edição TIRA da carteira; vínculo
  antigo já descoberto não trava edição).
- **Fase 3 (feita):** selects de responsável pela carteira; "⚠ (não
  elegível)" pro responsável atual fora da carteira; filtros por
  responsável = carteira + atuais + quem já foi (fonte: auditoria do
  cliente, por nome). Não existe filtro por CSM na "Visão geral" (é aba da
  ficha de um cliente só).
- **Próximas fases (aprovadas):** 2 modal/tabela da Equipe + bloqueio 409;
  3 listas de responsável e filtros por CSM/Comercial (incluindo quem já foi
  responsável); 4 Transferir carteira (só adm; CSM, Implantador e Comercial; entradas: Equipe, seleção múltipla nas listas de clientes e o bloqueio 409; destino ativo e elegível por cliente; grava id + nome e registra no histórico do cliente; decisões de 2026-12-05: flag aberta do cliente passa pro novo CSM com evento na flag; Implantador só em implantação aberta; uma notificação única ao destino; excluir usuário com clientes ou histórico é bloqueado e orienta a desativar); 5 Flags (fase do cliente, implantação
  → supervisor de Implantação senão Onboarding, todos menos o próprio CSM);
  6 limpeza (`subarea`, compatibilidades, avaliar colunas Hunter/Farm).
- **Fase 4 (feita, 2026-12-05):** `POST /api/clientes/transferir-responsavel`
  (só adm; `simular` mostra transferíveis e sem destino elegível, com motivo;
  só clientes ativos; Implantador só implantação aberta; com origem, só
  clientes que ainda são dela). Grava id + nome; CSM leva junto as flags
  ABERTAS (evento `responsavel` na flag). Notificação única ao destino; a
  origem não é notificada. Entradas: botão na tabela de Usuários, "Transferir
  agora" no 409 e seleção múltipla em CRM → Clientes e listas por fase (tipo
  pré-marcado pelo que a coluna mostra, editável). Serviço em
  `transferencia_sql.py`. Em CRM → Clientes os checkboxes ficam escondidos
  até o admin ligar o botão ⇄ "Transferir responsável" (à esquerda de
  "+ Adicionar cliente"); desligar limpa a seleção. Nas listas por fase
  ficavam sempre visíveis; desde 2026-12-23 (pedido de Duda) Clientes em
  Ongoing usa o mesmo botão ⇄.
- **Histórico de trocas de responsável:** função única
  `auditoria.registrar_trocas_responsavel` — uma linha "CSM/Implantador/
  Comercial: X → Y" por troca, com autor, data/hora, origem (Edição do
  cliente / Transferência em massa / Planilha) e motivo como descrição.
  A Sincronizar Planilha **não registrava** essas trocas; passou a registrar.
- **Excluir usuário** que é/foi responsável por cliente ou tem histórico
  (auditoria) → 409 `usar_desativar`, orientando a desativar.
- **Fase 5 (feita, 2026-12-05):** sugestão de acompanhante da flag pela FASE
  ATUAL DO CLIENTE (`flags_sql.sugerir_para_cliente`): em implantação (não
  ongoing, tem_implantacao e não implantado) → supervisores de Implantação,
  e se não houver nenhum, de Onboarding; senão o `estagio`. Todos os
  supervisores da fase menos o próprio CSM; se ele for o único, ninguém (não
  cai pra outra fase). Vale na abertura da flag e na rota de sugestão. O
  Notificar ainda não tem tela (fase futura das Flags) — vai pré-selecionar
  os acompanhantes, então segue a mesma regra.
- **Acompanhantes automáticos ampliados (2026-12-11):** além dos supervisores
  da fase (regra acima), entram o CSM responsável e, se o cliente estiver em
  implantação, o implantador. Sem repetição, só usuários ativos. Substitui o
  "menos o próprio CSM" da fase 5.
- **Supervisão só pro cargo Supervisor (2026-12-05, pedido da usuária):**
  muda a decisão de "cargo só informativo" — agora o cargo `Supervisor` (e
  área CS) é condição pra supervisionar fases; analista não vê a seção. A
  `a9d3f6c2e815` passa a gravar cargo Supervisor em luiz.felipe/rafaela.
  Permissão de acesso continua vindo só do perfil.
- **Fase 6 (feita, 2026-12-05):** removidos `usuarios.subarea` (migração
  `f6b2d8e4a1c7`, downgrade recria e preenche CS com 1 fase), o
  compatível `supervisor_fase` da API, `?area_prefix`/`?subarea` na lista de
  usuários (Migração usa `?area=CS`) e a leitura das colunas "23 - vendedor
  Hunter" / "Vendedor farm" da planilha (não são mais usadas; vale só
  "Vendedor atualizado"/"vendedor"). Áreas e cargos vão pro front via
  `window.EQUIPE_REGRAS` (uma fonte só).
- **Cliente que muda de fase sai da carteira do CSM (2026-12-05, pedido da
  usuária):** ao editar o estágio, se o CSM não tem carteira na fase nova o
  cliente fica SEM CSM (pendente pro adm escolher), com a saída no histórico
  (origem "Mudança de fase"). Não há distribuição automática. Casos já
  existentes são corrigidos uma vez no deploy por
  `scripts/migracoes_unicas/liberar_csm_fora_da_fase.py --aplicar`.
  Flags abertas não mudam de responsável nesse momento.
  Na ficha, ao trocar a fase de vida, o campo CS passa a listar a carteira
  da fase nova, com a opção "Deixar pendente (sem CSM)" (padrão quando o
  CSM atual não atende a fase). A lista de clientes ganha o filtro
  "Sem CSM", que só aparece quando existe cliente sem CSM.
- **Interface em 90% (2026-12-05, pedido da usuária):** o sistema inteiro
  passa a aparecer como se o navegador estivesse em 90% de zoom (primeiro 80%, ajustado pra 90% no mesmo dia), via
  `zoom` no `html` (`--ui-zoom`), em vez de reduzir medida por medida.
  Somado à base de 14px que já existia. Detalhes técnicos (vh/vw e
  `escalaUi()` no JS) na Documentação Técnica.

## Registro de churn pela Ficha (2026-12-05)

Completa o "Churn preparado pra vir do banco (2026-11-30)": a tabela e as
funções já existiam, faltava a tela. Decisões da usuária:

1. **Entrada:** "Registrar cancelamento" no "⋯" do cabeçalho da Ficha,
   último item, vermelho, depois de um divisor (`.app-menu-perigo`, mesma
   regra visual do Sair). Não aparece pro perfil Visualização nem pra
   cliente já cancelado — segue o "sem botão desabilitado/placeholder" da
   reorganização da Ficha (2026-12-04).
2. **"Tipo" = fase do cliente no registro**, automático
   (`clientes_sql.fase_atual_do_cliente`, mesma regra de
   `flags_sql.fases_supervisao_do_cliente`: em implantação → Implantação;
   senão o `estagio`). Não se digita; numa edição se mantém mesmo que o
   cliente mude de fase depois. A rota ignora "tipo" no corpo.
   `ROTULOS_FASE` passou a morar em `clientes_sql.py` (o `app.py` importa).
3. **Campos:** obrigatórios só data de saída (padrão hoje, data local) e
   motivo do cancelamento; motivos cliente/CSM/financeiro/comercial e
   valor do boleto podem ser completados depois, editando.
   `registrado_em`/`registrado_por` só na criação (antes a função
   sobrescrevia a cada chamada).
4. **Cliente cancelado:** tag "Cancelado em dd/mm/aaaa" no cabeçalho, com
   menu no padrão da tag da flag — "Ver / editar" ("Ver detalhes", só
   leitura, pro perfil Visualização) e "Desfazer cancelamento" (pede
   confirmação; a flag NÃO reabre). Cliente cancelado não mostra o
   "Sinalizar". Sem aba nova na Ficha.
5. **Flag → churn:** encerrar uma flag como "Virou churn" (Ficha ou página
   Flags) abre em seguida o formulário de cancelamento do cliente; dá pra
   fechar sem registrar (continua sem criar churn sozinho, como na fase 6).
   Detalhe de implementação (não foi decisão da usuária): se o cliente já
   estiver cancelado, o formulário não abre, pra não cair numa edição por
   engano.

6. **Cancelado não tem atraso nem entra nos dashboards das áreas** (pedido
   da usuária no mesmo dia: "se está cancelado não tem como estar
   atrasado"). Front: `clienteCancelado(c)` (`em_churn` nas listas, `churn`
   na Ficha) zera atraso de marco em todo lugar. Back: filtro único
   `filtros_sql.cliente_ativo()` (módulo neutro — `objetivos_sql` não pode
   importar `clientes_sql`) nas contagens de situação atual dos dashboards
   de Implantação e inicial (objetivos atrasados/pendentes, sem objetivo,
   impedimentos ativos, alerta de ativação, migrações). Métricas históricas
   (concluídos, tempos médios, iniciadas no período, impedimentos
   resolvidos, veículos migrados) **continuam contando o cancelado**
   (confirmado pela usuária): o cliente passou por lá de verdade e os
   números do passado não mudam quando alguém cancela.
   **Tarefas** do cliente cancelado seguem normais, com atraso e aviso
   (confirmado pela usuária): tarefa é trabalho de alguém e pode ser
   justamente do cancelamento (ex.: recolher equipamentos).

Auditoria com `entidade_tipo="churn"` (origem "Churn" no Histórico); a
edição registra só os campos que mudaram (datas em dd/mm/aaaa, boleto em R$)
e, sem mudança, não registra nada. Fora do escopo desta rodada: desligar a
planilha (`CHURN_LER_PLANILHA`), migrar churns antigos e abrir a Ficha pela
linha da página CRM → Churn.

## Divisão do script.js por assunto (2026-12-05)

O `static/script.js` tem ~34 mil linhas e a dupla mexe nele o tempo todo,
o que gera conflito a cada merge. Ele passa a ser dividido em arquivos por
assunto em `static/js/`, um PR por arquivo. Primeiro passo: `nucleo.js`
(helpers gerais, painel de Saída, combobox pesquisável, formatadores de
moeda/data e barra de filtros padrão — lista em "Organização de pastas e
scripts" na `DOCUMENTACAO_TECNICA.md`).

- **Scripts comuns, não módulos.** Cada arquivo entra no `index.html` como
  `<script src>` comum, em ordem, no mesmo lugar onde já estava o
  `script.js`. Scripts comuns dividem o mesmo escopo global: as funções e
  `let`/`const` do topo de um arquivo são vistas pelos outros pelo nome,
  como hoje dentro do arquivo único. Com `type="module"` cada arquivo teria
  escopo próprio, então seria preciso escrever `import`/`export` em todo
  arquivo (deixaria de ser só mover código), e módulo roda adiado
  (`defer`), o que muda o momento em que o código executa. Também não tem build: o
  Render serve `static/` direto, sem Vite/webpack.
- **Só mover.** Os commits de divisão não mudam nenhuma linha de conteúdo;
  conferido com `git diff --color-moved` (todas as linhas aparecem como
  movidas, só a tag `<script>` nova é linha nova). Correção ou melhoria
  achada no caminho vai em commit/PR separado.
- **Ordem de carregamento importa** (antes tudo era um arquivo só e as
  `function` valiam no arquivo inteiro). Código que roda ao carregar o
  arquivo só pode usar nomes de arquivos já carregados; dentro de função
  chamada depois (clique, `fetch`), qualquer um. Por isso `nucleo.js` vem
  primeiro; navegação, tema, sidebar e busca global vão para
  `navegacao.js` num PR próprio, carregado por último (trocado depois:
  ver "navegacao.js carregado antes do script.js"). No `nucleo.js`,
  `setSaida`, `mostrarTabela` e o Exportar Excel usam `estado` (que fica no
  `script.js`), mas só quando chamados, nunca no carregamento.
- **Nome no topo é único entre os arquivos.** Hoje não há nenhum nome
  repetido no topo do `script.js` (conferido com um parser de JS ao montar
  o mapa). Repetir `let`/`const` em outro arquivo derruba o arquivo inteiro;
  repetir `function` faz a do arquivo carregado por último valer em
  silêncio.
- Diferença de execução aceita no `nucleo.js`: os listeners de
  `input`/`change` no `document` e o `MutationObserver` da barra de filtros
  passam a ser registrados antes do resto do app. Não existe outro listener
  de `input`/`change` no `document`, então a ordem entre eles não muda; o
  observer só pode disparar uma revarredura a mais das barras visíveis no
  carregamento, que só reflete o estado atual dos campos.

## navegacao.js carregado antes do script.js (2026-12-05)

Segundo passo da "Divisão do script.js por assunto": as seções Tema escuro,
Sidebar minimizável, Navegação principal e Busca global da topbar foram
para `static/js/navegacao.js` (só movimento, conferido com
`git diff --color-moved`). Ordem de carregamento: `nucleo.js` →
`navegacao.js` → `script.js`.

- **Troca a decisão anterior de carregar a navegação por último.** O
  parser mostrou 24 pontos do `script.js` que rodam no carregamento e usam
  nomes da navegação: os `NAV_BOTOES.x.addEventListener(...)` espalhados
  pelas seções (Feed, Equipe, dashboards, CRM, Projetos),
  `NAV_BOTOES_FERRAMENTAS`, `topbarBreadcrumbRaiz`, `FICHA_ABAS` e o início
  do app no fim do arquivo (`resolverCaminho(location.pathname)` +
  `irParaTela`). Com a navegação por último, a página daria
  `ReferenceError` ao carregar e nenhuma tela abriria. Carregada antes,
  nenhum código da navegação que roda no carregamento usa nome do
  `script.js` (0 casos no parser), então a divisão fica só movimento.
  Levar esses 24 pontos para o `navegacao.js` seria remapear código de
  outras seções; decisão da usuária: não agora.
- Diferença de execução aceita: aplicar o tema salvo, aplicar o estado da
  sidebar, montar os grupos da sidebar e ligar os listeners da busca global
  passam a acontecer antes do resto do `script.js`, e não no meio dele.
  Nenhum outro código mexe nesses elementos nem no tema no carregamento
  (o tema salvo é aplicado antes por um script inline no `<head>`), então
  o resultado é o mesmo.
- Conferido no servidor local: telas pela sidebar, link direto, Voltar do
  navegador, tema, sidebar recolhida após recarregar, busca global e Área
  de Importação e Consulta com o painel de Saída.

## Helpers de fase e de filtro no nucleo.js; commits direto no main (2026-12-05)

- **Helpers genéricos para o `nucleo.js`** (só movimento, antes do
  `crm.js`): `CRM_ESTAGIO_ORDEM`, `CRM_ESTAGIO_LABELS`, `normalizarFase`,
  `emImplantacao`, `chaveFaseExibida`, `faseExibida` e `responsavelExibido`
  estavam no início da seção do Dashboard CRM, mas são usados também por
  Implantação, Ficha e dashboards; `normalizarBusca` e
  `criarCampoFiltroLista` tinham ido para o `navegacao.js` só por estarem
  dentro da seção da busca global. Nenhum deles depende, no carregamento,
  de nada fora do `nucleo.js`. Assim o `crm.js` fica só com o que é do CRM
  e nada é movido duas vezes.
- **Sem PR enquanto só uma pessoa desenvolve** (decisão da usuária):
  commits direto no `main`, com testes passando antes do push. Registrado
  como exceção temporária no `CONTRIBUTING.md`.

## crm.js (2026-12-05)

Terceiro arquivo da "Divisão do script.js por assunto": `static/js/crm.js`
(~2 mil linhas), carregado entre `navegacao.js` e `script.js`. Ordem geral
passa a ser `nucleo.js` → `navegacao.js` → arquivos de tela → `script.js`,
com a partida do app sempre no fim do `script.js`.

- **O que entrou** (decisão da usuária): Dashboard CRM, CRM → Clientes,
  NPS, Flags (quadro e componentes), página de Churn e formulário de
  cancelamento, CRM → Projetos. **Não entrou:** a Ficha, inclusive "Flag na
  Ficha" e a tag "Cancelado em" do cabeçalho, que vão para o `ficha.js`.
- **Seções com título enganoso**, cortadas pelo conteúdo e não pelo título:
  "CRM: Churn" termina em `carregarChurn`; depois dela, na mesma seção,
  vêm os dashboards de Implantação/Onboarding (`carregarDashboardImplantacao`
  e seguintes), que ficaram no `script.js`. "CRM → Projetos" só tem
  Projetos até o botão "Novo"; o resto (~1.590 linhas: objetivos de
  implantação, diagnóstico de prontidão, impedimentos, e-mail de
  boas-vindas, acessos) é da Ficha e ficou no `script.js`.
- **Carregamento:** os 49 pontos que rodam ao carregar o `crm.js` usam só
  `el`/`USUARIO_PERFIL_ATUAL` do `nucleo.js` e nomes do próprio `crm.js`
  (conferido com parser). Ficha, Implantação e o sininho chamam funções do
  `crm.js` (`abrirOcorrenciaFlag`, `abrirFormularioChurn`, `desfazerChurn`,
  `responsavelExibido`…) só dentro de funções, então funciona com o
  `crm.js` antes do `script.js`.
- **Lacuna anterior, não corrigida:** a página CRM → Churn não tem botão
  de exportar. A rota `/api/churn/exportar` existe desde a criação da tela,
  mas nenhuma versão do front chamou essa rota (conferido no histórico do
  git), apesar da entrada "Tela Churn do CRM… (2026-11-26)" citar
  "exportar Excel".

## Pendências da divisão: estado e helpers no núcleo (2026-12-05)

Passo 1 do `docs/MAPA_DIVISAO_SCRIPT.md`, antes do `dashboard.js`. Helpers
genéricos que estavam dentro de seções de tela foram movidos sem mudar
nenhuma linha (187 linhas, todas marcadas como movidas no
`--color-moved`):

- **`nucleo.js`:** `estado`, `clienteUsaMarcos`, `clienteCancelado`,
  `diasSemAtividade`, `diasEntre`, `diasDesdeEntrada`, `CORES_SSX`,
  `elConteudoPrincipal`, `formatarDataBR`, `formatarHoraBR`,
  `dataLocalIsoDe` e `horaLocalDe`.
- **`navegacao.js`:** Voltar da sidebar e clique na raiz do breadcrumb
  (`sidebarVoltar`, `destinoVoltar`, `atualizarSidebarVoltar`) e
  `irParaFicha` (saiu do `crm.js`).
- **`crm.js`:** o clique do botão Projetos da sidebar.
- **Por que `estado` no núcleo:** o conversor KML chama
  `limparConversor()` no carregamento, e ela usa `estado`. Se o
  `estado` fosse junto com o login SSX para o `ferramentas.js` (carregado
  depois dos conversores), o KML quebraria. No núcleo, nenhum arquivo usa no
  carregamento algo de arquivo posterior (conferido com parser). Para não
  virar depósito, o `estado` ganhou um comentário (commit separado, a
  única linha nova do passo): guarda a sessão SSX, a Importação/Consulta e
  os conversores; estado novo de tela fica no arquivo da tela.
- **Ficam onde estão:** `clienteAtrasadoNoMarco` (usa `marcoAtrasado`, de
  Implantação), `formatarNumeroBR`/`formatarCoordenada` (só o
  Quebra-String usa).

## dashboard.js (2026-12-05)

Passo 2 do `docs/MAPA_DIVISAO_SCRIPT.md`. `static/js/dashboard.js` (~1.120
linhas), carregado entre `crm.js` e `script.js`. Só movimento (1.123
linhas; a única linha nova é a tag no `index.html`).

- **O que entrou:** seção DASHBOARD (`STATUS_COR`,
  `construirBarraDistribuicao`, `carregarDashboard`/`renderDashboard`),
  Dashboard inicial (`carregarDashboardNovo`, que estava dentro de
  "SINCRONIZAR PLANILHA"), Dashboard de Implantação com os modais "Clientes
  por objetivo" e "Impedimentos filtrados", e os dashboards de
  Implantação/Onboarding (`carregarDashboardImplantacao` até
  `renderDashboardVeiculosStatus`, que estavam no fim de "ONBOARDING /
  ONGOING"). A lista de clientes por fase (Onboarding/Ongoing) ficou no
  `script.js` e vai para o `implantacao.js`.
- **Dashboard CRM fica no `crm.js`**, com as outras telas do CRM.
- **Carregamento:** o que roda ao carregar o arquivo (referências de DOM
  dos dois modais, listeners dos botões Fechar e dos cards clicáveis) usa só
  `el` do `nucleo.js` e nomes do próprio `dashboard.js` (conferido com
  parser).
- **Sem chamador, já antes da divisão:** `carregarDashboard` (antigo "Ver
  indicadores" das Ferramentas Auxiliares), mantida de propósito para
  reaproveitar no Dashboard, como diz o comentário acima dela.

## implantacao.js (2026-12-05)

Passo 3 do `docs/MAPA_DIVISAO_SCRIPT.md`. `static/js/implantacao.js` (~2.050
linhas), carregado entre `dashboard.js` e `script.js`. Só movimento (2.053
linhas; a única linha nova é a tag no `index.html`).

- **O que entrou:** Clientes em Implantação (modal do cliente com UF e
  município), Kanban, modal "Implantados", Marcos da Implantação,
  importação de clientes por planilha, linha do tempo e a lista de
  clientes por fase (Ongoing). Junto vão as regras de Implantação que a
  Ficha e os dashboards usam (`IMPLANTACAO_SETORES`, `EVENTO_TAG_*`,
  `IMPLANTACAO_MARCOS`, `clienteAtrasadoNoMarco`).
- **Carregamento:** os pontos que rodam ao carregar o arquivo usam só o
  `nucleo.js`, o `navegacao.js`, o `crm.js` e o próprio arquivo
  (conferido com parser). Precisa vir antes da Ficha, que usa
  `EVENTO_TAG_COR`, `IMPLANTACAO_SETOR_COR` e os elementos do modal
  "Adicionar objetivo" no carregamento.
- **Comportamento antigo encontrado, não corrigido:** a linha do tempo de
  Implantação (`abrirTimelineImplantacao`, aberta ao clicar num cliente
  **sem IdCentral** no Kanban, na lista ou nos dashboards) quebra com
  "Cannot set properties of null (setting 'innerHTML')": o código usa o
  elemento `implantacao-timeline-setores`, que não existe no
  `index.html`. O modal abre com o título e o botão "+ Adicionar
  acontecimento", mas sem os setores. Já era assim antes da divisão.

## migracao.js (2026-12-05)

Passo 4 do `docs/MAPA_DIVISAO_SCRIPT.md`. `static/js/migracao.js` (~1.930
linhas), carregado entre `implantacao.js` e `script.js`. Só movimento
(1.928 linhas; a única linha nova é a tag no `index.html`).

- **O que entrou:** Clientes em Migração (lista/Kanban e modal da
  migração), modelos de rastreador por cliente, veículos do cliente em
  migração, sincronização com SSX e verificação de comunicação,
  busca/filtro por status e o modal "+ Adicionar migração".
- **Corte pelo conteúdo, ajuste no mapa:** a faixa "+ Adicionar migração"
  do mapa ia até `aplicarAbasFicha`, mas depois do modal a seção tem as
  funções das abas da Ficha (`marcarFichaAbaAtiva`, `mostrarFichaAba`,
  `abasFichaDoCliente`, `aplicarAbasFicha`…). Ficaram no `script.js` e a
  faixa delas passou para o `ficha.js` no mapa, colada à faixa seguinte
  da Ficha ("Overflow da barra de abas").
- **Carregamento:** os pontos que rodam ao carregar o arquivo usam só
  arquivos anteriores e o próprio `migracao.js` (conferido com parser).
- **Teste local:** o banco local não tinha migração; para abrir o modal da
  migração e o de veículos, uma migração de teste foi criada pelo "+
  Adicionar migração" no SQLite do servidor local (nada em produção).

## equipe.js; cliques gerais da sidebar no navegacao.js (2026-12-05)

Passo 5 do `docs/MAPA_DIVISAO_SCRIPT.md`. `static/js/equipe.js` (~1.690
linhas), carregado entre `migracao.js` e `script.js`. Só movimento
(1.714 linhas; a única linha nova é a tag no `index.html`).

- **O que entrou:** autocomplete de @menção, Feed, Equipe (lista e
  perfil), Tarefas (lista usada pela Ficha e pela Minha Conta, modais e
  Quadro de tarefas) e Presença.
- **Corte pelo conteúdo:** a seção EQUIPE terminava com os cliques de
  Central CRC, logo e botões gerais da sidebar (Dashboard, Implantação,
  Migração, CRM, Ongoing, Churn, NPS, Flags). São navegação, não Equipe:
  foram para o fim do `navegacao.js`, ao lado do `NAV_BOTOES` e do
  `irParaTela`. Os cliques de Equipe e Quadro de tarefas ficaram no
  `equipe.js`, como o de Projetos ficou no `crm.js`.
- **Presença antes da partida do app:** no `script.js` a Presença vinha
  depois da partida (`irParaTela` da rota inicial). Agora o
  `presencaIniciar()` roda ao carregar o `equipe.js`, antes da partida.
  Ele só dispara o `fetch` de `/api/presenca` e agenda o timer; a
  pintura das bolinhas acontece na resposta, depois da partida de
  qualquer jeito. Muda só a ordem em que essa chamada sai.
- **Carregamento:** conferido com parser; nenhum ponto usa arquivo
  posterior.

## usuarios.js (2026-12-05)

Passo 6 do `docs/MAPA_DIVISAO_SCRIPT.md`. `static/js/usuarios.js` (~1.970
linhas), carregado entre `equipe.js` e `script.js`. Só movimento (1.972
linhas, uma faixa contínua; a única linha nova é a tag no `index.html`).

- **O que entrou:** usuários da ferramenta (lista, edição, carteira e
  supervisão, transferir carteira, cadastro em massa), menu da
  engrenagem, sininho e página Notificações, Configurações, Minha senha,
  Minha Conta, Central de tarefas e ajuste da foto de perfil.
- **Carregamento:** os 47 pontos que rodam ao carregar o arquivo usam só
  arquivos anteriores e o próprio `usuarios.js` (conferido com parser).

## quebra-string.js e quebra-string-suntech.js (2026-12-05)

Passo 7 do `docs/MAPA_DIVISAO_SCRIPT.md`. Dois arquivos, carregados entre
`usuarios.js` e `script.js`, nesta ordem. Só movimento (4.171 linhas; as
únicas linhas novas são as duas tags no `index.html`).

- **`quebra-string.js` (~1.760 linhas):** tela do Quebra-String e os
  protocolos GT06, J-R12 (String, Zip, JSON) e Suntech Normal.
- **`quebra-string-suntech.js` (~2.410 linhas):** Suntech Zip (hex) e, no
  fim, a ligação da tela inteira (render inicial, listeners do botão, do
  campo e do modal "Protocolos disponíveis"). Essa ligação ficou onde
  estava, no fim da seção Suntech Zip: ela chama funções dos dois
  arquivos, então no `quebra-string.js` usaria nomes do Suntech antes de
  ele carregar. Por isso o Suntech vem depois.
- **Conferência:** 17 protocolos × 5 amostras decodificados antes e
  depois com resultado idêntico; parser sem nenhum ponto de carregamento
  usando arquivo posterior.

## Conversores em static/js/conversores/ (2026-12-05)

Passo 8 do `docs/MAPA_DIVISAO_SCRIPT.md`. Oito arquivos, um por conversor,
carregados entre `quebra-string-suntech.js` e `script.js`: `kml.js`,
`clientes.js`, `veiculos.js`, `rastreadores.js`, `simcards.js`,
`colaboradores.js`, `uo.js` e `areas.js`. Só movimento (7.549 linhas; as
únicas linhas novas são as 8 tags no `index.html`).

- **Pasta própria**, como os `conversor_<tipo>.py` do backend.
- **Sobra das pendências:** o comentário de
  `ajustarAlturaConvcliTabelaArea` (7 linhas logo acima de onde estava o
  `elConteudoPrincipal`) tinha ficado no `script.js` quando só a linha do
  `elConteudoPrincipal` foi para o núcleo. Foi junto com a função para o
  `conversores/clientes.js`; a faixa do mapa foi ajustada.
- **Carregamento:** nenhum ponto usa arquivo posterior (conferido com
  parser). O `limparConversor()` do KML, única violação prevista no mapa
  original, usa o `estado`, que já está no `nucleo.js`.
- **Conferência:** os 7 conversores de planilha receberam o mesmo CSV de
  teste e o KML um arquivo de teste, antes e depois, com resultado
  idêntico (mapeamento, prévia e resultado do KML).

## ferramentas.js; popstate no navegacao.js (2026-12-05)

Passo 9 do `docs/MAPA_DIVISAO_SCRIPT.md`. `static/js/ferramentas.js` (~2.850
linhas), carregado entre os conversores e o `script.js`. Só movimento
(2.874 linhas; a única linha nova é a tag no `index.html`).

- **O que entrou:** login SSX e Logins salvos, modal de importação SSX
  (com o "usar como upload" de cada conversor), envio de comando (SMS
  Market), deletar veículos e associar rastreadores em massa, operações
  em massa (Atalhos), validador de planilha, Comandos de rastreadores,
  botões e cards de Ferramentas (`PREPARAR_FERRAMENTA_PARA_ABRIR`, que usa
  as funções de limpar dos 8 conversores no carregamento) e Sincronizar
  planilha.
- **Corte pelo conteúdo:** o fim da seção SINCRONIZAR PLANILHA tinha o
  listener de `popstate` (Voltar/Avançar do navegador), que é navegação
  do app inteiro: foi para o `navegacao.js`. O comentário de
  `podeSairDaAbaFicha` (última linha da faixa do mapa) ficou junto da
  função, que vai para o `ficha.js`. Voltar/Avançar do navegador
  conferido antes e depois com o mesmo resultado.
- **Comportamento antigo encontrado, não corrigido:** o botão de
  engrenagem "Gerenciar modelos de comando" da tela Ferramentas → Comandos
  abre um modal que chama `/api/comando-modelos` e `/api/comando-itens`.
  Essas rotas saíram do backend no commit `c933066` (v4.0), quando o
  catálogo de comandos foi refeito (ver comentário "Substitui o antigo par
  comando_modelos/comando_itens" no `app.py`). Hoje o modal abre vazio e a
  tela mostra "O servidor demorou para responder", porque a resposta 404
  vem em HTML. Já era assim antes da divisão.

## ficha.js, ficha-historico.js e ficha-abas.js (2026-12-05)

Passo 10 do `docs/MAPA_DIVISAO_SCRIPT.md`. Três arquivos, carregados entre
`ferramentas.js` e `script.js`, nesta ordem. Só movimento (7.597 linhas;
as únicas linhas novas são as 3 tags no `index.html`).

- **`ficha.js` (~2.870):** estrutura da Ficha (abrir, cabeçalho, abas,
  overflow "Mais", Visão geral e slots, documentos, ficha cadastral,
  credencial SSX).
- **`ficha-historico.js` (~2.130):** Flag na Ficha, Timeline, Detalhado,
  Notas e o modal "Novo acontecimento".
- **`ficha-abas.js` (~2.590):** aba Projetos, objetivos, diagnóstico de
  prontidão, impedimentos, e-mail de boas-vindas, acessos e aba Migração.
- **Divisas corrigidas no mapa:** duas faixas do mapa cortavam logo antes
  da declaração e deixavam o comentário de cabeçalho dela no arquivo
  anterior ("Preenche (ou re-preenche) o cartão…" de `preencherSlotFicha`
  e "Projetos do cliente" de `PROJETO_STATUS_LABELS`). O movedor passou a
  avisar quando uma faixa termina em comentário colado na linha seguinte,
  e uma checagem em todos os arquivos já publicados confirmou que nenhum
  outro comentário ficou separado da sua declaração.
- **Carregamento:** nenhum ponto usa arquivo posterior (parser). A Ficha
  usa constantes e elementos do `implantacao.js` no carregamento, que
  vem antes.
- **Sobra:** o `script.js` fica com 30 linhas: o toggle `.menu-cabecalho`
  e a partida do app.

## Fim da divisão: script.js vira js/inicio.js (2026-12-05)

Último passo do `docs/MAPA_DIVISAO_SCRIPT.md`. O toggle `.menu-cabecalho`
foi para o fim do `navegacao.js` e o que sobrou do `script.js` (a partida
do app: rota inicial + `irParaTela`, `history.replaceState`,
`atualizarSidebarVoltar()`, `atualizarStatus()`) virou
`static/js/inicio.js` (renomeação, 23 linhas), carregado por último. A
tag do `index.html` passou de `script.js` para `js/inicio.js`; foi a
única linha alterada.

- **Resultado:** 23 arquivos em `static/js/`, todos `<script>` comuns, sem
  build. Parser: nenhum código de carregamento usa arquivo posterior e
  nenhum nome de topo se repete. Todos os roteiros de tela usados durante
  a divisão deram o mesmo resultado no fim.
- **`inicio.js` só tem a partida.** Código de tela novo vai para o
  arquivo da tela, não para o `inicio.js`.
- **Comportamento antigo encontrado, não corrigido:** não existe nenhum
  `.menu-cabecalho` no `index.html` desde a v4.0 (commit `c933066`, que
  trocou o menu antigo pela sidebar). O toggle no JS e as regras
  `.menu-grupo`/`.menu-cabecalho` no `style.css` não têm efeito.
- **Comentários desatualizados, não alterados:** cerca de 40 comentários
  em `app.py`, `style.css`, `templates/index.html`, `clientes_sql.py`,
  `conversorkml.py` e `migracoes_sql.py` ainda dizem "ver X em
  script.js". O nome da função continua valendo; só o arquivo mudou
  (`git grep -n "script.js"` lista todos). Ficaram como estavam, porque
  o passo era só de movimento.
- **Correção de documentação:** a descrição do `ficha.js` citava
  `abrirFichaCliente`, que não existe; o nome certo é
  `carregarFichaCliente`.

## Organização do código e migração gradual para React (2026-12-06)

Decisão da usuária, a partir do plano de organização do código (fases 0 a
3+): o frontend passa a migrar para React, tela por tela, em
**TypeScript**. O Flask continua sendo o backend e continua servindo o
`index.html`; as telas React entram como "ilhas" dentro dele, então tela
antiga (JS puro em `static/js/`) e tela nova (React em `frontend/`)
convivem até a migração acabar.

O plano completo, com as fases e o andamento, está em
[`docs/PLANO_MIGRACAO_REACT.md`](PLANO_MIGRACAO_REACT.md).

- **Substitui a decisão de 26/11** ("Tela Churn do CRM inspirada em outro
  projeto interno"), que mandava fazer gráficos com divs, sem biblioteca
  de gráfico, nunca recharts. A partir das telas React, biblioteca de
  gráfico está liberada; as telas que continuam em JS puro seguem como
  estão até migrarem.
- **Substitui também** a regra da `DOCUMENTACAO_TECNICA.md` "não usar um
  framework de frontend sem decisão explícita": esta é a decisão.
- **Tela nova nasce em React.** Tela existente só migra na vez dela,
  inteira, sem mudar comportamento na mesma rodada.

## Fase 2 (fundação React) antes de terminar a Fase 1 (2026-12-06)

Mudança de ordem do plano, pedida pela usuária: da Fase 1 (organização do
código atual) só a divisão do `script.js` foi feita (ver "Fim da divisão:
script.js vira js/inicio.js"). A divisão do CSS, a do HTML e os
Blueprints do Flask ficam para depois; a Fase 2 (fundação React) vem
agora. Nenhuma tela existente muda na Fase 2.

## Fundação React: frontend/, build no deploy e tela de teste (2026-12-06)

Estrutura descrita em "Telas React (frontend/)" na
`DOCUMENTACAO_TECNICA.md`. Escolhas desta rodada:

- **Vite + React 19 + TypeScript**, `package.json` próprio em
  `frontend/`; testes com Vitest + Testing Library (jsdom).
- **Build em `static/dist/` com `manifest.json`**, fora do git. O Flask
  lê o manifest (`vite_assets.py`, função `vite_tags()` no Jinja) e
  coloca as tags no `index.html` depois do `js/inicio.js`. Sem build a
  tag sai vazia e o resto do sistema funciona igual (a suíte Python não
  precisa do Node).
- **Render:** o serviço é nativo Python; o Node já existe na imagem. O
  Build Command passou a ser
  `node --version && pip install -r requirements.txt && cd frontend && npm ci --include=dev && npm run build`
  com `NODE_VERSION=22.16.0` (Vitest e jsdom exigem Node 22.12+/22.13+).
  `--include=dev` porque Vite e TypeScript são dependências de
  desenvolvimento e o `npm ci` as pularia se `NODE_ENV=production`. O
  Start Command continua `gunicorn app:app`. A troca no painel é feita
  pela usuária antes do merge no main; sem ela o deploy sobe sem
  `static/dist/` (as telas React mostram o aviso de build ausente).
- **Ilha:** `window.montarTela<Nome>(container)`, chamada pelo roteador
  atual (`montarIlhaReact` no `navegacao.js`). O build é
  `type="module"`, que roda depois dos `<script>` comuns; por isso a
  entrada avisa com o evento `ilhas-react-prontas` e o roteador espera por
  ele quando a página abre direto na URL da tela.
- **React só desce na tela React:** a entrada que vai em toda página tem
  ~1 KB gzip; React (~69 KB gzip) e a tela vêm por `import()` quando a ilha
  monta. Quem não abre tela React não baixa nada além disso.
- **`api.ts`:** fetch único que trata a resposta igual ao
  `parseJsonResponse` (mesmas mensagens), para as telas React e as
  antigas falarem a mesma coisa quando o servidor falha.
- **Tela de teste em `/ferramentas/teste-react`:** sub-tela de
  Ferramentas sem card na grade (só pela URL), mostra os usuários online
  (`/api/presenca`). Nenhuma rota do Flask mudou (a sub-tela já é
  atendida pela rota de Ferramentas). Sai quando a primeira tela real
  estiver no ar.
- **Ambiente local:** Vite na 5173 com proxy de tudo que não é dele
  (páginas, `/static`, `/api`) para o Flask local; o Flask, com
  `VITE_DEV_SERVER`, aponta as tags para o Vite. Abrindo pela 5173 a
  sessão funciona sem CORS e a tela React recarrega ao salvar.

## Churn: aba CHURNS pelo cabeçalho e motivo em lista (2026-12-06)

Dois passos antes do piloto React da Churn (ver Fase 3 em
`docs/PLANO_MIGRACAO_REACT.md`).

- **Aba CHURNS lida pelo texto do cabeçalho** (`COLUNAS_PLANILHA_CHURN`),
  não pela posição. A coluna 5 ("ANO") virava número do decisor e a 18
  ("Soma das perdas por contrato") virava ID central. A aba não tem ID
  central, então a junção app × planilha por ID nunca achava ninguém e
  saiu. Até o import da aba para o banco, um cliente cancelado pela Ficha
  que também esteja na planilha aparece duas vezes.
- **Motivo do cancelamento em lista fechada.** São os 12 motivos da coluna
  "Motivo" da planilha (`clientes_sql.CHURN_MOTIVOS`), com acento e grafia
  corrigidos ("inadiplente" → "inadimplente", "Discordancia contratual
  valores/técnica" → "Discordância contratual (valores)/(técnica)",
  "sistema proprio" → "próprio"). O texto livre vai para a coluna nova
  `motivo_detalhe`.
- **Migração `a4d9e2c7b318`:** cria `motivo_detalhe` e move o texto livre
  dos cancelamentos já registrados pela Ficha para ele, deixando o motivo
  "sem categoria". A usuária categoriza esses registros pela Ficha. O
  exportar Excel ganhou as colunas Motivo e Detalhe do motivo.

## Import da aba CHURNS para o banco (2026-12-06)

Decisão da usuária: em vez de juntar app e planilha a cada consulta, a aba
CHURNS é importada uma vez, com cada linha virando um cliente cancelado.
Depois do import, a página de Churn lê só do banco
(`CHURN_LER_PLANILHA = False`, em commit separado).

**Aplicado em produção em 06/12/2026:** 124 clientes criados, 0 ligados e
2 linhas puladas: FEDERAL ASSISTÊNCIA, que segue ativo (cliente 406) até a
usuária decidir, e VSS CONTROL, "Cancelamento anunciado" sem data de saída.
Rodar de novo não criou nada. Vip Sat ficou com o detalhe "Cliente voltou
depois: ver cadastro 272". Depois do import, `CHURN_LER_PLANILHA = False`.

- **Script:** `scripts/migracoes_unicas/importar_churns_planilha.py`.
  - Sem argumento, faz só a prévia, que não grava nada e escreve um
    arquivo de decisões fora do projeto.
  - Com `--aplicar <arquivo>`, grava seguindo a coluna "decisao". Recusa
    se faltar decisão em algum caso duvidoso ou se a planilha tiver mudado
    desde a prévia.
  - Rodar de novo não duplica.
- **Ligação com o cadastro:** pelo nome normalizado (sem acento,
  maiúscula, pontuação e LTDA/ME/EIRELI), só neste import.
  - **Duvidosos:** nome igual a um cliente ativo (ligar quer dizer
    cancelar esse cliente), igual a mais de um, parecido (85% ou mais),
    repetido na planilha, data de saída inválida, motivo fora da lista ou
    situação "Protestado".
  - **Já cancelado no sistema:** a linha é pulada e vale o registro do
    sistema.
- **Cliente novo:**
  - ID central provisório `churn-planilha-<linha da planilha>`, que pode
    ser trocado depois na Ficha;
  - fora da implantação (`tem_implantacao=False`), com fase de entrada e
    estágio iguais ao Tipo da planilha;
  - campos de cadastro vindos da planilha (entrada, persona, objetivo,
    decisor, CSM e vendedor só pelo nome);
  - registrado por "Importação da aba CHURNS", com uma entrada no
    Histórico da Ficha.
- **Motivo:** a grafia da planilha é convertida para a lista
  `CHURN_MOTIVOS`. Motivo vazio continua vazio ("não informado"). Motivo
  que não está na lista vai para o detalhe.
- **Efeitos conferidos numa cópia do banco local:**
  - nenhum dashboard nem lista de clientes ativos muda;
  - `/api/clientes` passa a trazer os importados com `em_churn`;
  - os filtros por responsável ganham os nomes de CSM e vendedor dos
    importados, como já acontece com quem "já foi" responsável.
- **Decisões da usuária para a taxa de churn (2026-12-06):**
  - "Protestado" conta como cancelamento. O script ainda lista essas
    linhas como duvidosas na prévia, só para conferir o nome; a decisão
    padrão é `criar`.
  - Data de corte provisória: janeiro de 2025. Antes dela a tela mostra
    só a contagem. O corte aparece como "a confirmar" no plano e na tela,
    porque a usuária ainda não sabe desde quando a planilha tem todos os
    cancelamentos.
  - **Confirmado em 2026-12-23:** o corte fica em janeiro de 2025
    (`CHURN_TAXA_CORTE_CONFIRMADO = True`); a tela deixa de mostrar
    "(a confirmar)".

## Ambientes separados: .env local e .env.producao (2026-12-06)

Até aqui o `.env` era o da produção: qualquer script ou `alembic` rodado
sem cuidado gravava no Postgres do Render, e o servidor local precisava
forçar o SQLite. Decisão da usuária: o `.env` passa a ser o local, como
padrão, e a produção vai para `.env.producao`, usado só de propósito.

- **Quem escolhe o arquivo:** `ambiente.py`. Ele lê o `.env.producao` só
  quando `MIGRACAO_AMBIENTE=producao`; senão, o `.env`.
- **Atalho:** `python -m scripts.dev.em_producao <módulo> [args]` liga a
  variável só para aquele comando e avisa `*** PRODUÇÃO ***`.
- **`run_local.py`** (app na porta 5000 com o banco de produção) se recusa
  a rodar fora do atalho.
- **`.env` local:** a URL é o SQLite do servidor local, com a chave de
  criptografia local e SSX Desk e Wootric vazios. A credencial do Firebase
  continua, porque o `import app` exige; o servidor local troca o Firestore
  por um fake.
- **`copiar_producao_para_sqlite`** lê a URL do `.env.producao`.
- Os dois arquivos estão no `.gitignore` (`.env` e `.env.*`). O passo a
  passo está no `CONTRIBUTING.md`, seção 8.
- **Complemento, no mesmo dia:**
  - O `alembic` e os scripts de `scripts/` mostram o banco antes de
    rodar, local ou produção, sem usuário nem senha.
  - Em produção pedem que se digite `PRODUCAO`; resposta errada ou falta
    de terminal cancelam. Só a leitura do Alembic (`current`, `history`,
    `heads`, `show`, `check`) roda sem a pergunta.
  - A confirmação fica no `ambiente.carregar()`, então vale também para
    quem define `MIGRACAO_AMBIENTE=producao` à mão, sem o atalho.
  - O `.env` original foi copiado inteiro para o `.env.producao` antes
    de o `.env` virar o local; nada se perdeu.

## Piloto React: página de Churn (2026-12-06)

Fim da Fase 3 do `docs/PLANO_MIGRACAO_REACT.md`. A página CRM → Churn é a
primeira tela real em React, e a tela de teste da Fase 2 saiu.

- **Gráficos com Recharts**, um gráfico por medida. Cancelamentos, receita
  perdida e taxa mês a mês ficam em três gráficos separados, em vez de um
  só com dois eixos, que confunde a leitura. Cores e textos vêm das
  variáveis do `style.css`, então o tema escuro funciona sem regra própria.
- **Taxa de churn** com a base ativa por mês (rota nova de leitura
  `/api/churn/base-mensal`), nas regras do plano.
  - Corte provisório em jan/2025, marcado "a confirmar" na tela
    (`CHURN_TAXA_CORTE_CONFIRMADO = False`).
  - **Sem taxa com filtro de cliente, CSM, vendedor ou persona:** a base é
    a carteira inteira, e dividir uma parte filtrada por ela dá número
    errado.
- **Saída no futuro** ("cancelamento anunciado"): aparece na tabela como
  "prevista", mas só conta em KPI, gráfico e taxa quando a data chegar. O
  banco não guarda a situação da planilha, então a regra vale pela data.
- **Motivo:** "Não informado" quando o importado não tem motivo; "Sem
  categoria" quando um cancelamento da Ficha ainda não tem motivo da lista.
  A tela separa os dois pelo `registrado_por`, que agora vem na
  `/api/churn`, junto com a lista de motivos.
- **Componentes base:** só os que a Churn usa, em `frontend/src/componentes/`.
- **Tempo de casa:** "Média de tempo" e "Cliente mais antigo" mudaram um
  pouco (28 → 27 meses no ano). O banco calcula o tempo entre a entrada e a
  saída; a planilha trazia a coluna "Mêses" pronta.
- **Tamanho:** a tela tem ~200 kB gzip e só desce quando abre.

## Correções dos problemas antigos achados na divisão do JS (2026-12-06)

Os quatro "comportamentos antigos encontrados, não corrigidos" das entradas
da divisão do `script.js`, cada um num commit.

- **Linha do tempo de Implantação** (cliente sem IdCentral): o commit
  `b2607f8` trocou o `<div id="implantacao-timeline-setores">` do modal por
  um contêiner "cobrinha" vazio, que nenhum JS usa. O `implantacao.js`
  continuou desenhando nos setores e quebrava. O elemento voltou para o
  lugar do contêiner vazio, e o modal abre com os setores.
- **"Gerenciar modelos de comando"** (engrenagem de Ferramentas → Comandos):
  o modal chamava `/api/comando-modelos` e `/api/comando-itens`, que saíram
  na v4.0 (`c933066`), quando o catálogo virou o `catalogo_comandos`. Saíram
  o botão, o modal do `index.html`, o código do `ferramentas.js` (~260
  linhas, que nenhuma outra parte usava; conferido nome a nome) e quatro
  regras `.comandos-modelo-*` do `style.css`. O formulário de envio de
  comando da mesma tela não mudou.
- **Toggle do `.menu-cabecalho`:** o menu saiu na v4.0 (`c933066`), trocado
  pela sidebar. Saíram o toggle do `navegacao.js` e as regras sem uso do
  menu antigo no `style.css`: `.menu-lateral`, `.menu-grupo`,
  `.menu-cabecalho`, `.menu-seta` e `.menu-conteudo`. As `.titulo-*` e
  `.botoes` ficaram, porque ainda são usadas.
- **Comentários "ver X em script.js":** cerca de 40 comentários em
  `app.py`, `clientes_sql.py`, `conversorkml.py`, `migracoes_sql.py`,
  `style.css` e `index.html` apontavam para o `script.js`, que não existe
  mais. Agora apontam para o arquivo certo em `static/js/` (conferido função
  a função). Três descreviam coisas que já não existiam e foram reescritos:
  o do `ficha-sidebar-nome` (o card saiu; as regras ficaram sem efeito), o do
  mapa do CRM (as bolhas usam `CRM_UF_LABEL_POINTS` sobre o
  `brasil-estados.svg`, não mais centroides aproximados) e o do modal
  `overlay-liberar-planilha` (que falava de outro modal). Só comentários:
  nenhum código mudou. Ficam de fora a documentação (registro histórico) e
  as menções ao "quebra-string" do script.js, que descrevem a história.

## Churn: média mensal só com os meses fechados (2026-12-06)

A média das taxas mensais ao lado da taxa de churn incluía o mês em
andamento, que puxava a média para baixo (em 05/12/2026, dezembro tinha
1,19% com cinco dias). Agora a média usa só os meses fechados. O mês atual
continua na taxa do período e no gráfico mês a mês, marcado como parcial, e
o KPI diz "mês atual parcial, fora da média". Sem nenhum mês fechado no
período (ex.: "Esse mês"), a média não aparece. Em produção, 2026: a média
foi de 1,43% (jan–dez) para 1,45% (jan–nov).

## Limpeza: CSS do card "Cliente em foco" da sidebar (2026-12-06)

O card "Cliente em foco" (`ficha-sidebar-nome`, `.sidebar-cliente-*`) saiu
do `index.html` e do JS antes da divisão do `script.js`, mas as regras
ficaram no `style.css`. Conferido com `git grep` que nenhum HTML, JS ou
React usa esses nomes (nem montados por concatenação). Saíram as regras
`.sidebar-cliente-card`, `-topo`, `-rotulo`, `-ativo` e `-nome`, com os
comentários delas, e o `#sidebar-cliente` (id que também não existe mais)
do seletor que ele dividia com o `#sidebar-config`, que continua igual.

## dev_offline_preview.py apagado (2026-12-06)

O `scripts/dev/dev_offline_preview.py` chamava funções que saíram do
`app.py` (`obter_ou_criar_cliente_migracao`, `_criar_usuario_app`) e
nenhum código o usava: só documentação, um comentário e o `.gitignore`. O
`servidor_local` cobre o mesmo uso (banco e Firestore falsos), e o Firestore
fake que ele usa já tinha saído para o `scripts/dev/firestore_fake.py`.
Saíram o script, as entradas `.dados_offline*.json` do `.gitignore` e as
menções na `DOCUMENTACAO_TECNICA.md`.

## Divisão do style.css por assunto (2026-12-06)

O `static/style.css` (5.852 linhas) virou 17 arquivos em `static/css/`,
carregados por `templates/partes/estilos.html` (ordem e conteúdo em
`docs/MAPA_FASE1.md` e na `DOCUMENTACAO_TECNICA.md`).

- **Por que a prova mudou:** o pedido original era provar que "juntando os
  arquivos na ordem de carregamento, o resultado é igual ao style.css". O
  arquivo estava em ordem cronológica (a Ficha em 11 trechos, por exemplo),
  então um arquivo por assunto obriga a mudar a ordem das regras. A usuária
  escolheu a opção A: agrupar por assunto, com prova por (1) mesmas regras,
  (2) conflitos de ordem e (3) estilo calculado, também nos 3 perfis.
- **Classificação:** cada bloco vai para o arquivo de quem usa os nomes do
  seletor (tela ou modal do `index.html`, arquivo de `static/js/`, React);
  nome usado por 3+ assuntos fica no `base.css`, a não ser que o prefixo
  diga o dono (`.ficha-*`, `.kmarcos-*`…). Ajustes manuais estão no mapa.
- **`ajustes-gerais.css` por último:** a barra de filtros padrão e os ajustes
  do fim do arquivo foram escritos para vencer o estilo de cada tela; no
  `base.css` perderiam o empate de especificidade.
- **Resultado das provas:** blocos idênticos (2.446); nenhum par de regras
  que muda de ordem pega um mesmo elemento em 50 telas × 3 perfis; estilo
  calculado idêntico em 304 páginas (3 perfis × 2 temas + login e troca de
  senha); Churn em React idêntica pixel a pixel nos dois temas.
- **Limite da prova:** estados só alcançáveis com interação (hover, modal
  preenchido por JS) entram pela checagem de conflitos (que ignora estados),
  não pela comparação de estilo calculado.
- **Regra para CSS novo:** vai para o arquivo do assunto; regra genérica que
  precise vencer a de uma tela vai para o `ajustes-gerais.css`.

## Divisão do index.html em telas, modais e partes (2026-12-06)

O `templates/index.html` (4.635 linhas) virou um esqueleto de 233 linhas que
junta 101 arquivos com `{% include %}`: `partes/` (sidebar e topbar, por
decisão da usuária), `telas/` (com as subtelas de Ferramentas em
`telas/ferramentas/`) e `modais/`. Mapa e provas em `docs/MAPA_FASE1.md`.

- **Include na coluna 0:** o Jinja do Flask tira a última quebra de linha do
  arquivo incluído e a linha do include devolve ela; o arquivo guarda a
  indentação original. Com isso a página renderizada fica idêntica byte a
  byte (conferido nos 3 perfis, mais login e troca de senha).
- **Nomes:** tela = id sem `tela-`, modal = id sem `overlay-`. Exceções:
  `tela-clientes-{{ fase }}` → `telas/clientes-fase.html` (incluído dentro do
  `{% for %}`), `tela-saida-wrapper` → `telas/saida.html`, `#overlay` →
  `modais/importacao-ssx.html`, `#marcos-pagina-reserva` →
  `telas/ficha-marcos-reserva.html`.

## app.py em Blueprints (2026-12-07)

As 301 rotas que não são de login saíram do `app.py` (10.444 linhas) para
Blueprints por assunto em `rotas/`. O `app.py` ficou com 299 linhas:
configuração, login, os hooks globais e o registro. Mapa, provas e
números em `docs/MAPA_FASE1.md`; organização em "Organização de pastas e
scripts" no `DOCUMENTACAO_TECNICA.md`.

- **Hooks continuam no app:** `exigir_login_app`, os dois bloqueios de
  escrita (projeto e migração encerrados) e o `_cache_api_invalidar` ficam
  como `@app.before_request`/`@app.after_request`, na mesma ordem. Assim
  valem para todas as rotas; num Blueprint valeriam só para ele.
- **Blueprint não importa do `app.py`:** daria import circular, e no
  `run_local` o app roda como módulo à parte (duas cópias). O que é usado
  por mais de um assunto foi para `rotas/comum.py` e `rotas/ssx.py`,
  inclusive o Firestore (o `app.py` reexporta `app.db`).
- **Nomes de endpoint com prefixo** (`paginas.index`,
  `usuarios.foto_meu_perfil`…); URLs e métodos iguais. Teste que troca
  função com `patch.object` precisa trocar no módulo da rota.
- **Por que gerado por script:** a divisão foi feita por um script que
  move cada item de topo inteiro (com os comentários de cima), na ordem
  original, e confere nomes indefinidos e ciclos de import antes de gravar.
  Cortar à mão 10 mil linhas tinha risco alto de esquecer um nome.
- **O que a prova pegou:** um `url_for("index")` dentro de uma rota de
  página (`/configuracoes/admin` para quem não é adm) daria 500 em vez de
  redirecionar. Não aparecia na suíte (o teste de fumaça entra como adm);
  apareceu na comparação das páginas renderizadas por perfil.

## Aba Churn na Ficha e modal curto de cancelamento (2026-12-07)

Revê a decisão de 2026-12-05 ("sem aba nova na Ficha", churn só por modal e
pela tag do cabeçalho), a pedido da usuária.

- **Aba Churn** (`static/js/ficha-churn.js`, `static/css/ficha-churn.css`):
  opcional como Implantação/Migração/Projetos, só pra cliente cancelado, e
  em primeiro lugar. Ver, editar inline e desfazer ficam nela.
- **Aba padrão:** cliente cancelado abre no Churn quando nenhuma aba é
  pedida. Pra separar "nenhuma aba" de "Visão geral", a navegação ganhou o
  valor `FICHA_ABA_PADRAO` ("padrao"): `irParaFicha` e `/cliente/<id>` sem
  segmento usam ele; `/cliente/<id>/visao-geral` continua abrindo a Visão
  geral.
- **Modal só registra:** saíram dele os motivos por área, o boleto e os
  modos editar/visualizar. Chamado pra cliente já cancelado, vai pra aba.
- **API sem mudança:** a edição inline usa o mesmo `PUT
  /api/clientes/<id>/churn` (campo ausente fica como está, então o modal
  curto não apaga os complementares). `_abas_ficha_do_cliente` passou a
  devolver `churn` pra aba nascer certa na Ficha aberta pela URL.

## Dashboard CRM em React (2026-12-07)

Primeira tela da Fase 4 depois do piloto da Churn. Migração pura: mesmas
classes de `static/css/`, mesmos números, mesmo comportamento (inclusive a
aba do mapa lembrada entre aberturas e o percentual da barra com ponto,
`toFixed(1)`, como era). O clique na bolha chama a ponte nova
`window.abrirClientesCrmFiltrados({ uf, estagio })` no `crm.js`, porque a
lista de Clientes ainda é JS antigo. `StatTile`, `BarraDistribuicao` e
`RankingSimples` viraram componentes para o Dashboard de Implantação
reaproveitar. O código antigo do dashboard saiu do `crm.js`;
`construirBarraDistribuicao` fica no `dashboard.js` (usado por outras telas).

## Dashboard CRM: melhoria visual (2026-12-07)

Commit separado da migração. Tiles viram Clientes ativos / Valor / Ticket
médio; fases viram blocos clicáveis; rankings viram barras clicáveis; mapa
ganha top 6 estados, abas segmentadas e bolhas na cor da fase.

- **CS do ranking = responsável exibido** (decisão da usuária): a rota
  agrupava por `csm_nome`, mas o filtro de CS da CRM → Clientes compara com
  `responsavelExibido` (implantador durante a implantação). Pra o clique
  mostrar os mesmos clientes do número, `por_csm_fase` (chave nova) usa a
  regra exibida; `por_csm` continua como era.
- **"Sem CS" = CS do cadastro vazio** (`por_csm`), o mesmo critério do
  filtro "Sem CSM" (`!c.csm`). Um cliente em implantação sem CS mas com
  implantador aparece no ranking (no implantador) e também no aviso.
- **Mapa cinza por filtro CSS**, sem cópia do `br.svg`.

## URs por cliente (2026-12-07)

- **Chave = `clientes.base_ssx` (campo novo)**, aprovado pela usuária. Valor
  inicial vem de `dados_planilha["_chave_planilha"]` (1ª coluna da planilha
  de CS). Na cópia da produção de 07/12, 410 de 412 clientes casaram.
- **Linha de base sem cliente não é descartada** (decisão da usuária): as
  importações seguintes só leem datas novas, então descartar perderia o
  histórico. Por isso a chave das tabelas é `(base_ssx, data)` e o
  `cliente_id` é opcional.
- **Colunas ignoradas da planilha:** "Variação (%)" e "Desatualizados" (vêm
  mal formatadas), "DATA" (duplicada), Dif/Percent (recalculados).
- **Vincular em Configurações nunca cria cliente**, e recusa cliente que já
  tem outra base (troca só pela Ficha, para não sobrescrever por engano).
- **Importação automática ao abrir a Ficha** (opção 1 escolhida pela
  usuária, em vez de Cron Job no Render ou agendador externo): a cada 6 h,
  sem custo nem infraestrutura nova. Limitação aceita: só roda quando alguém
  usa o sistema. Trocar por um agendador quando for para o servidor da empresa.
- **Sem alerta automático** por enquanto.

## Controle de contatos ativos (2026-12-07)

Pedido da usuária: substituir o botão de telefone do sistema antigo
(kanban_dashboard_dev), que só gravava a data do último contato na planilha,
localizava o cliente pelo nome e não guardava histórico. Regras em
`DOCUMENTACAO_FUNCIONAL.md` ("Controle de contatos ativos").

- **Tabela própria (`contatos_ativos`), fora da Timeline/Histórico** (pedido
  da usuária): é registro diário e rápido; misturar com os acontecimentos
  encheria a Ficha. UNIQUE (cliente_id, data): um por cliente por dia, e
  clicar de novo no mesmo dia só mexe na nota. (Substituído em 14/12/2026:
  um por pessoa por dia — ver "Botão de contato com modal".)
- **Registrar/desfazer não vai para a auditoria.** A própria tabela guarda
  quem e quando; seriam dezenas de registros por dia sem valor de auditoria.
  Só a mudança de configuração é auditada.
- **Outra pessoa clicando no mesmo dia** não troca quem registrou nem a nota
  (o contato já conta para o cliente). Editar nota e desfazer: só quem
  registrou ou admin, como pedido para o desfazer.
- **Responsável = nome** (`csm_nome`/`implantador_nome`), não o login, como
  no resto do sistema (nem todo CS tem login). O padrão do filtro e o card do
  Dashboard usam o `nome_responsavel` do login.
- **Grupo "implantacao"** = mesma regra de `flags_sql.fases_supervisao_do_cliente`
  e do `emImplantacao` do front (não Ongoing, `tem_implantacao` e não
  implantado).
- **`contato_config` como chave → valor** (numérico, NULL = vazio), em vez de
  uma linha com colunas: prazo por porte entra depois sem migração nova.
- **Foto da semana no primeiro acesso** (o app não tem agendador; mesmo
  racional das URs e da Wootric). Só a última semana fechada: semanas mais
  antigas não têm como ser fotografadas com a carteira da época. Cache por
  processo evita refazer a consulta a cada requisição.
- **Supervisão:** admin, cargo Supervisor/Gestor ou quem tem fase em
  `usuario_supervisao_fases`. Primeira vez que supervisão dá acesso a algo
  (antes só sugeria acompanhantes de flags).
- **Botão em JS comum (`static/js/contatos.js`), não em React:** a regra é
  "tela nova nasce em React", mas o botão precisa morar na Ficha e no
  Dashboard (JS antigo). Para ter um componente só, a página Contatos (React)
  usa o mesmo botão por `window.criarBotaoContato`.
- **Interpretações a confirmar com a usuária:**
  - "Visão Geral" do pedido = Dashboard (tela inicial), não a Visão geral da
    Ficha;
  - "menu CS" = grupo CRM da lateral (não existe grupo CS);
  - "Meta: Atingida" = as três métricas na meta;
  - botão de contato nesta entrega: Ficha, Dashboard e página Contatos (não
    entrou nas listas de Clientes/Controle de Marcos).

## 2026-12-08 — Meu painel como tela inicial

- "/" passa a ser o **Meu painel** (saudação + fila "Fazer hoje"); o
  Dashboard foi para `/dashboard` sem outra mudança. Logo, "Central CRC" e os
  "Voltar" que iam ao Dashboard agora vão à tela inicial.
- **Tarefas:** reaproveita a tabela, rotas e modal existentes. Prazo
  continua obrigatório (não mexer no prazo opcional); responsável vem como o
  usuário logado. Concluir pela fila usa a rota normal (notifica quem criou e
  grava no histórico da Ficha).
- **"Meus clientes" = CSM atual** do cliente (id do usuário; sem vínculo,
  pelo nome), não a cópia do CSM gravada na flag, que fica velha quando a
  carteira é transferida.
- **Pendência de Código IdCentral fora desta etapa**: só admin grava o
  campo, então viraria pendência que o analista não resolve. `idcentral` em
  si é obrigatório e único — nunca falta.
- **Tela em React** (ilha), seguindo "tela nova nasce em React".

## 2026-12-08 — App local com produção sem digitar PRODUCAO

`python -m scripts.dev.em_producao scripts.dev.run_local` (app em :5000 com o
banco de produção) não pede mais a palavra PRODUCAO, a pedido da usuária. O
banco ainda é anunciado na saída. Migrações (`alembic upgrade`) e scripts de
importação continuam exigindo a confirmação.

## 2026-12-08 — Contatos: ordenação por urgência e "Adiar"

- **Duas ordens, mesma fila.** "Urgência | Tempo" só muda a ordem; quem
  entra na fila do painel continua sendo Nunca / Atrasados / Vencendo em
  até 3 dias. Assim o "Y na fila" não muda ao trocar o switch. Padrão =
  Urgência; a escolha fica no localStorage e vale para painel e página.
- **Fator sem dado sai da conta** (numerador e denominador), em vez de
  valer 0: cliente sem medição de URs não fica artificialmente menos
  urgente nem mais. Consequência: um cliente só com tempo e flag pode ficar
  acima de outro com os três fatores, mesmo tendo pontos iguais.
- **Queda de URs** = mesmo "crescimento real" do card de URs da Ficha
  (janela 30 dias), em % das URs atualizadas no início da janela; satura em
  20% de queda.
- **Health score preparado, inativo**: fator registrado com fonte que
  devolve vazio e peso 0, para entrar depois sem mexer no resto.
- **Fatores registrados** (`contatos_sql.FATORES`: chave, rótulo, função;
  peso `peso_<chave>` em contato_config). Pesos usam o valor padrão do
  código até alguém salvar — sem migração de dados.
- **Adiar**: tabela própria `contatos_adiamentos` (migração a4c8e2f6b1d3),
  com `usuario_nome` além do pedido (para mostrar quem adiou mesmo sem
  login vinculado, como em contatos_ativos). Adiado só sai da fila de ação;
  métricas não mudam. Registrar contato encerra o adiamento. Na página
  Contatos o adiado também sai da lista (fica em "Adiados (N)").
- **Painel do Dashboard em React** (ilha `painel-contatos`, montada por
  `window.montarPainelContatos`), no lugar do card em JS comum. O botão de
  contato segue sendo o `criarBotaoContato` do JS comum (igual à Ficha).
  `componentes/Painel.tsx` não foi usado: são peças de gráfico dos
  dashboards, não um container de painel.
- **Linha igual nas duas ordens** (ajuste no mesmo dia): o pedido original
  trocava dias/"Quem · nota" por nota/fatores no modo Urgência; na tela isso
  fez os modos parecerem componentes diferentes. Agora dias e "Quem · nota"
  ficam sempre; Urgência só soma a badge da nota e uma linha de fatores.
- **Painel "Seus clientes com queda de URs"** no Dashboard (mesmo dia), na
  coluna lateral, em React. Usa a MESMA medição do fator queda_urs (uma
  função só, `_medicoes_urs_por_cliente`), para a lista e a nota de
  urgência nunca discordarem. O cabeçalho/recolher dos painéis virou o
  componente `PainelLateral.tsx` (padronização pedida pela usuária).
- **Card "Flags de atenção" do Dashboard inicial** passou a contar só a
  carteira do usuário logado (antes: todos os clientes ativos), com a regra
  de carteira dos contatos. Sem nome de responsável (ex.: admin), o card
  some, como os painéis da coluna lateral.

## Meu painel: Tarefas e Avisos separados (2026-12-08)

Pedido da usuária: a fila única "Fazer hoje" misturava tarefas com alertas
de flag/churn. Agora são dois cartões (Tarefas e Avisos), cada um com os
filtros por nível; o filtro "Tarefas" e o rótulo "Tarefa"/"Alerta" da linha
saíram (o cartão já diz o que é). A API (`/api/meu-painel/fila`) não mudou:
a separação é pelo campo `tipo` no front (`dados.ts`, `doBloco`).

## 2026-12-08 — Seção "Evolução" na Ficha e Health Score calculado

Pedido da usuária: levar para a Visão Geral os gráficos de evolução do painel
CS antigo e substituir a "Saude" da planilha por um Health Score calculado.

- **Sem histórico inventado.** Antes de codar, verificamos que boleto mensal,
  valor mínimo e "Saude" só existem como valor ATUAL (`clientes.dados_planilha`,
  sobrescrito a cada sync; a auditoria não guarda). Por isso:
  - Health: tabela nova `cliente_health_registro`, gravada pelo sistema daqui
    para a frente; a "Saude" da planilha entra uma vez só, como registro de
    origem "planilha" (chave única cliente+data+origem, aprovada).
  - Financeiro (opção A + B, aprovada): (B) tabela `cliente_financeiro_mensal`,
    um registro por cliente por mês, cada sync atualiza o mês corrente; (A)
    boletos do 1º ao 12º mês de contrato da planilha posicionados pela data
    de entrada, marcados como "estimado" — registro real do mês vale mais.
- **Valor unitário por UR = campo novo do cadastro, sem pré-preenchimento.**
  O "Valor médio por Placa" da planilha bate com boleto ÷ URs em 373 de 374
  clientes; usá-lo tornaria o fator consumo circular.
- **Chamados: contagem guardada** (não chama a API no recálculo em lote):
  atualizada ao abrir a Ficha e na rotina diária; falha da API mantém a
  última; nunca contado = "sem dados".
- **Flags:** ocorrências abertas (aberta_em) nos últimos 12 meses, em qualquer
  status (só existe uma aberta por vez, então "abertas agora" não faria
  sentido como contagem).
- **Marcos:** prazos levados para o backend como fonte única
  (`marcos_implantacao.py`); o front recebe pelo template.
- **Urgência de contatos** continua com o fator health score inativo (peso 0):
  decisão de não mexer agora.
- **Seletor de período:** um só para o card URs e o gráfico de URs, com a
  opção nova "Tudo".
- **Tabelas novas independentes da planilha:** escrita isolada em funções
  únicas (`registrar_financeiro_mensal`, `registrar_health`), porque a
  planilha de CS vai ser abandonada; hoje o sync é só quem chama.
- **Ordem de entrega pedida:** URs → Health → Financeiro.


## 2026-12-08 — Últimas atualizações em Configurações

**Fase 1 (feita):** card "Últimas atualizações" em Configurações, só admin,
com a lista dos deploys.

- **Fonte = arquivo `atualizacoes.json` escrito à mão, não o git.** Mensagens
  de commit são técnicas (ids de migração, nomes de função) e o Render pode
  não ter o `.git` no deploy. Arquivo no repo = sem tabela, sem migração, e a
  entrada vai junto com o código que ela descreve.
- **Só admin por enquanto** (pedido da usuária). Abrir para todos depois é só
  tirar o `_sou_admin()` de `GET /api/atualizacoes` e levar a lista para fora
  de Configurações.
- **Histórico** preenchido a partir das anotações de deploy (v4.0 de 23/09 e
  de 30/11 a 08/12). O período entre eles ficou sem entrada (não há registro
  confiável).
- **`id` por entrada, fixo**, já pensando na fase 2.

**Fase 2 (planejada, não implementar sem a usuária pedir): aviso de novidade.**

- Só as atualizações marcadas avisam: campo novo `"avisar": true` na entrada
  do `atualizacoes.json` (ausente = não avisa). A decisão de marcar é tomada
  em cada deploy, junto com a usuária.
- Guardar por usuário o último `id` de atualização com aviso que ele já viu.
  Precisa de coluna nova em `usuarios` (ex. `atualizacao_vista_id`), ou seja,
  migração Alembic.
- Aviso aparece se existe entrada com `avisar` mais nova que a vista. Some
  quando a pessoa abre a lista (grava o id mais recente).
- **Em aberto para decidir na fase 2:**
  1. Público do aviso: só admin (como a lista hoje) ou todos? Se todos, a
     lista precisa sair de Configurações (ex. menu do avatar).
  2. Forma do aviso: bolinha no menu/avatar, entrada no sininho
     (notificações) ou modal "Novidades" no primeiro acesso depois do deploy.
  3. Usuário recém-criado: começa já "em dia" (sem aviso do passado) ou vê a
     última novidade?

## 2026-12-09 — Visão Geral da Ficha em React, com card padrão

- **Pedido:** padronizar os cards da Visão Geral pensando em componentes
  React; escolhida a opção "Visão Geral toda em React", em etapas.
- **Card único (`Card.tsx` + `cartao.css`)** para todos os cards, inclusive
  os blocos da Evolução, seguindo a regra de padronizar como componente.
- **Ponte em vez de reescrita das regras:** o JS antigo segue dono das
  cargas e das regras (chamados, NPS, Health, URs, flags, marcos) e passa
  *view models* prontos ao React. Assim a regra não fica duplicada nem
  diverge entre o React e o restante da Ficha. Migrar as regras para o
  React fica para quando o resto da Ficha migrar.
- **Lista de tarefas reaproveitada via `NoVanilla`**: o quadro de tarefas é
  componente único do sistema (mesma lista do Meu painel e da aba Tarefas);
  reescrever só para a Visão Geral criaria uma segunda versão.
  *(Substituído em 2026-12-10 pelo módulo de tarefas React; ver
  "Tarefas inteiras em React".)*
- **Chamados abertos sempre visível** ("Nenhum chamado em aberto."), como o
  NPS, para o card não "pular" de lugar entre clientes.
- **Teste do Health dependente de data** (`test_rotina_diaria`) passou a
  contar só o registro do dia fixo do teste: a contagem nova de chamados
  recalcula o score na data real, o que dava 2 linhas a partir de 09/12.

## 2026-12-09 — Perfis de acesso por aba (etapa 1)

- **Pedido:** liberar/esconder as telas do menu lateral por usuário, com
  templates reutilizáveis (por área, cargo etc.). As ações dentro de cada
  aba ficam para a etapa 2, mas o formato dos dados já nasce preparado:
  `{"aba": ["ver"]}`.
- **Template LIGADO, não copiado** (diferente dos Templates de Objetivos,
  que copiam): o objetivo é mudar o acesso de um grupo inteiro num lugar só.
  Personalizar um usuário desliga ele do template (guarda a própria lista),
  com "Voltar a seguir o template" para religar. O template fica guardado
  como "baseado em", e por isso também bloqueia a exclusão.
- **`null` ≠ `{}`** em `usuarios.permissoes_personalizadas`: `null` = segue
  o template (ou acesso total); `{}` = personalizado sem nenhuma aba.
  Desmarcar tudo grava `{}`; "Voltar a seguir o template" grava `null`.
- **Sem template e sem personalização = todas as abas**, para o deploy não
  tirar acesso de ninguém; os templates são atribuídos aos poucos.
- **Aba nova não entra sozinha em template nenhum:** o template guarda a
  lista explícita. Mais seguro que liberar tela nova sem ninguém decidir.
- **Calculado a cada carregamento** (não na sessão): mudar o template vale no
  próximo F5, sem relogar.
- **APIs ainda sem barreira por aba:** nesta etapa só o menu, as rotas de
  página e a navegação do front. Quem conhece a URL de uma API ainda lê os
  dados. Pendência registrada para a etapa 2, junto com as ações por aba.
- **Perfil adm/analista/visualizacao não mudou:** continua controlando as
  ações e o acesso a Configurações (adm). No modal de usuário virou "Perfil
  de ações", no painel novo "Perfil de acesso".
- **"Templates de Objetivos" virou "Templates"** em Configurações: uma tela
  de escolha com um card por tipo (Objetivos de implantação e Perfis de
  acesso), e cada card abre a área dele com URL própria
  (`/configuracoes/templates/objetivos` e `/perfis-acesso`). A primeira
  versão usava sub-abas; a usuária pediu cards porque são coisas muito
  diferentes e cada uma deve ter sua área. `/configuracoes/templates`
  (links antigos) cai na escolha; o Voltar de uma área volta pra escolha.
- **"Gerenciar templates" abre em outra aba do navegador:** evita perder o
  que já foi preenchido no modal do usuário; ao voltar, a lista de templates
  do modal é recarregada.
- **Ferramentas Auxiliares por página** (pedido da usuária no mesmo dia,
  antes do deploy, substituindo o item único "ferramentas"): Central de
  Importação SSX, Envio de Comandos, Quebra-String e Validador de Planilha.
  As sub-telas da Central (conversores, Importação/Consulta, Atalhos) seguem
  a Central, porque só se chega nelas por ela. Sincronizar Planilha ficou de
  fora: já é só adm, e adm vê tudo.
- **JSONB com variante JSON:** Postgres usa JSONB; SQLite (testes e servidor
  local) usa JSON, para os testes continuarem rodando sem Postgres.

## 2026-12-09 — API externa de clientes (somente leitura)

Pedido da usuária: uma API para enviar as informações do sistema para outros
lugares. Escopo confirmado com ela: o consumidor é **outro sistema interno**,
ele **busca** os dados (não há webhook), só **cadastro/fase do cliente** e
**somente leitura**.

- **Chave por sistema em variável de ambiente** (`API_EXTERNA_CHAVES`), e não
  tabela nem tela de gestão: é a solução mais simples para poucos
  consumidores internos. Se aparecerem muitos consumidores ou a necessidade
  de criar/revogar chave pela tela, migrar para tabela.
- **Contrato próprio e versionado** (`/api/externa/v1`), separado do dict
  usado pelas telas: mudar a interface não pode quebrar a integração.
- **Fora do contrato**, de propósito: valor de contrato e da UR, contato do
  decisor, linha crua da planilha de CS e marcos. Entram só se um consumidor
  precisar e a usuária liberar.
- **Cliente com churn fica fora da lista por padrão**, igual ao resto do
  sistema (decisão de 2026-11-30); `incluir_churn=1` traz os cancelados e a
  busca por IdCentral sempre encontra o cliente.
- **Sem chave configurada a API responde 503** (desligada), em vez de ficar
  aberta. O teste de fumaça roda com uma chave configurada.

## 2026-12-09 — Integrações dividida em áreas + documentação da API

Pedido da usuária, antes do commit da API externa: Configurações →
Integrações passa a ter tela de escolha com cards (mesmo padrão de
Templates), cada área com URL própria — URs, Bases SSX sem cliente e API.

- **URs e Bases sem cliente só mudaram de lugar**, sem mudança de
  comportamento. Antes, abrir Integrações já carregava a lista de bases;
  agora ela carrega ao abrir a área dela.
- **Área inexistente volta para a escolha** (o servidor redireciona
  `/configuracoes/integracoes/<qualquer>` e o JS faz o mesmo). Em Templates
  o comportamento antigo foi mantido como estava (a usuária pediu para não
  mexer em Templates); só a validação da área virou uma função comum
  (`subAreaConfigValida`), com o mesmo resultado para Templates.
- **Campos da documentação vêm da mesma constante da API**
  (`clientes_sql.CAMPOS_API_EXTERNA`), para a documentação nunca ficar
  desatualizada.
- **O painel mostra só os nomes dos sistemas com acesso, nunca as chaves**,
  e não gerencia chaves: elas continuam só na variável de ambiente.
- **Endpoint do painel fora de `/api/externa/`** (`/api/admin/api-externa`),
  com login e só admin: o prefixo da API é liberado do login, então nada
  interno pode ficar nele.

## 2026-12-09 — Controle de chaves da API pela tela

Pedido da usuária, no mesmo dia da API externa: criar e revogar chaves em
Configurações → Integrações → API → Chaves. **Substitui a decisão "sem tela
para gerenciar chaves"** (registrada acima, mesma data): com chave só na
variável, dar ou cortar acesso exigia editar o Render e reiniciar o
servidor, e não havia registro de quem criou nem de último uso.

- **A variável `API_EXTERNA_CHAVES` fica só na transição.** As chaves dela
  continuam valendo e aparecem na lista como somente leitura; depois que
  cada sistema receber uma chave criada na tela, o par sai da variável e,
  por fim, a variável é apagada.
- **Mesmo nome na variável e na tela: as duas chaves valem.** Alternativa
  descartada: a da tela anular a da variável — cortaria o sistema no
  instante em que se cria a chave nova, antes de ele receber a chave. A
  tela avisa nas duas linhas.
- **No banco, só SHA-256 + 6 primeiros caracteres.** A chave tem 256 bits
  aleatórios, então SHA-256 basta (bcrypt/argon2 servem para senha fraca,
  não para chave aleatória, e deixariam cada chamada lenta).
- **Chave mostrada uma única vez**, só na resposta de criação. Perdeu:
  revoga e cria outra.
- **Um nome ativo por vez** (sem diferenciar maiúsculas/espaços nas pontas),
  garantido também por índice único parcial no banco; revogadas ficam na
  tabela para o histórico.
- **Último uso no máximo a cada 5 minutos por chave**, para não gravar no
  banco a cada chamada.
- **Revogar a última chave ativa desliga a API (503)**, pela regra "ligada
  = pelo menos uma chave ativa"; quem usava a chave fica sem acesso do
  mesmo jeito.
- **Área API ganhou abas** (Documentação | Chaves), com o componente padrão
  de abas e endereço próprio por aba (`/configuracoes/integracoes/api/<aba>`).
  O terceiro nível de endereço só existe nessa área; em Templates e nas
  outras áreas continua 404.

## 2026-12-09 — Áreas de Configurações no perfil de acesso

- **Pedido:** colocar as opções de Configurações no perfil de acesso. A
  usuária primeiro quis todas as áreas, inclusive Usuários e Perfis de
  acesso, e o admin virando um template "tudo liberado". Depois de ver os
  riscos (quem tem Usuários ou Perfis de acesso pode se dar qualquer acesso;
  um template "Admin" editado por engano trancaria todo mundo para fora; o
  perfil adm ainda controla ações em outras telas, que são da etapa 2),
  decidiu: **marcáveis só as áreas que não são Usuários nem Perfis de
  acesso, e o admin continua separado** (perfil de ações `adm`, vê tudo).
- **Áreas marcáveis:** Templates de objetivos, Contatos ativos, Health
  Score, Integrações (uma área só: URs, bases sem cliente e API, inclusive
  as chaves) e Últimas atualizações.
- **Marcar a área libera de verdade:** as APIs dela passam a aceitar quem
  tem a aba (`pode_area_config`), não só admin — sem isso a tela abriria
  quebrada. É a primeira barreira de API por aba; as demais APIs seguem
  para a etapa 2.
- **O "Padrão" (sem template nem personalização) não inclui
  Configurações:** antes, quem não tinha template via todas as abas; se
  Configurações entrasse aí, todos os 24 usuários ganhariam acesso a
  Configurações no deploy. Configurações só vem marcada explicitamente.

## 2026-12-09 — Estado dos jobs longos e uploads no banco

- **Problema:** o status de cada operação longa ficava num dicionário
  `*_JOBS` em memória (7 deles) e os arquivos entre `/upload` e `/executar`
  em `*_UPLOADS` (6 nos fluxos simples). Num restart/deploy do Render o
  status sumia ("Job não encontrado") e, com mais de um worker do gunicorn,
  o polling e o `/executar` podiam cair num processo que não conhecia o job
  ou o arquivo.
- **Decisão:** tabelas `jobs` e `uploads_temporarios` (migração
  `c7e2a9f4d1b8`), com `jobs_sql.py` e `uploads_sql.py`. As URLs e o JSON
  das rotas de status não mudaram; o front só ganhou o tratamento de
  `erro`/`interrompido` e o `?logs_desde`.
- **Escopo pedido pela usuária:** os 7 jobs (importação, exclusão em massa
  dos Atalhos, SMS em massa, deletar veículos, associar rastreadores,
  verificação de comunicação SSX e importação de URs) e os uploads de
  importação, validador, SMS em massa, deletar veículos, associar
  rastreadores e importação de clientes. **Os Conversores ficam para
  depois** (estado mutável entre ~10 rotas cada; refatoração maior).
- **"Interrompido" depois de 2 min sem sinal de vida** (configurável por
  `JOB_INTERROMPIDO_APOS_SEGUNDOS`), com heartbeat de 30 s — necessário
  porque o SMS em massa dorme entre linhas e a verificação SSX faz chamadas
  de até 120 s. Não há retomada automática: a mensagem manda conferir o log
  para ver até onde foi.
- **Logs limitados a erros + últimas 500 mensagens comuns** (pedido da
  usuária: com ~100 mil linhas nas URs o JSONB ficaria enorme e cada polling
  leria tudo). Nas URs não há log por linha, só o resumo. O append no
  Postgres é `logs || novos`; a compactação roda a cada 100 mensagens além
  do limite, não a cada gravação.
- **Upload só pode ser usado por quem enviou** e uma vez só (o validador é
  exceção: dá pra rodar de novo e sai na limpeza de 1 h).
- **Nada de credencial no banco:** token da SSX, usuário/senha/auth da SMS
  Market continuam só como argumento da thread.
- **Testado:** SQLite e Postgres (o append `||` e a compactação só existem
  no Postgres), cadeia completa de migrações num Postgres vazio, e restart
  no meio de "deletar veículos" (status virou `interrompido` com os logs
  preservados).

## 2026-12-09 — gunicorn gthread (1 worker, 8 threads)

Até aqui o gunicorn rodava com o padrão: 1 worker síncrono, uma requisição
por vez — uma chamada lenta à SSX ou uma tela pesada travava todo mundo,
inclusive o polling dos jobs. Decisão: `gunicorn.conf.py` com
`worker_class="gthread"`, `workers=1`, `threads=8`, `timeout=120` (Start
Command continua `gunicorn app:app`). Continua 1 worker porque os 7
Conversores guardam a planilha em memória do processo (ver
DOCUMENTACAO_TECNICA, "PENDÊNCIA QUE BLOQUEIA AUMENTAR OS WORKERS").

Ajustes que as threads exigiram: cliente Google por thread
(`threading.local`, httplib2 não é thread-safe); foto semanal de contatos
trata `IntegrityError` quando duas requisições gravam a mesma semana; edição
dos Conversores alterando o registro dentro do lock; `pool_pre_ping` e
`pool_recycle=300` no engine. Na mesma rodada, a prévia do sync da planilha e
a conversão KML saíram da memória para `uploads_temporarios`, e os
Conversores ganharam limpeza do que fica parado há mais de 3h.

Como foi testado (o gunicorn não roda no Windows): o app servido pelo
waitress com 1 processo e pool de 8 threads — o mesmo modelo do gthread —
contra o mesmo app com 1 thread. Com 8 threads, requisições rápidas
responderam em ~10 ms durante uma de 5 s, e o polling de um job em ~13 ms
com duas telas de 6 s carregando; com 1 thread, esperaram 4,7 s e 11,7 s.

## 2026-12-09 — Meu painel: "Health Score da sua carteira"

Novo painel lateral do Meu painel com a média e os piores/melhores clientes
da carteira. Decisões:

- **Média = último score de origem "sistema" de cada cliente ativo da
  carteira do CSM** (CSM atual, mesma regra de `meu_painel_sql._meus_clientes`;
  cancelado fora por `filtros_sql.cliente_ativo`). O registro "planilha" fica
  fora mesmo quando é mais recente ou o único: é só histórico da coluna
  "Saude" antiga e não é comparável com o cálculo do sistema. Cliente sem
  registro "sistema" conta só no "N sem score".
- O "último" é por cliente (não "o de hoje"): um cliente cujo score não foi
  recalculado hoje entra com o mais recente que tiver. Para o número não
  ficar velho, a rota dispara `disparar_rotina_diaria_se_preciso` antes de
  ler, como a rota de health da Ficha.
- A fase mostrada é a **atual** do cliente (`contatos_sql.grupo_do_cliente`),
  não a gravada no registro.
- Média arredondada para o inteiro mais próximo (,5 sobe); empate de score
  ordena por nome.

## 2026-12-10 — Tarefas inteiras em React (módulo `frontend/src/tarefas/`)

O módulo de tarefas foi migrado inteiro para React, em seis etapas no
branch `feat/tarefas-react`: card e lista, modais e ponte, Visão Geral e
Meu painel, Central e painéis (Minha conta, Equipe, Ficha), Quadro e, por
fim, a remoção do código antigo. Decisões:

- **Fim do `construirListaTarefas` como componente único.** O componente
  único passa a ser o `TarefaCard`/`TarefaLista` React, usado em todo lugar.
  O `NoVanilla.tsx`, os modais antigos (`templates/modais/tarefa*.html`,
  `central-tarefas.html`, `ficha-tarefas-concluidas.html`), a Central do
  `usuarios.js`, o Quadro do `equipe.js` e o CSS deles foram apagados.
- **Ponte com o mesmo nome e a mesma assinatura** (`window.abrirModalTarefa`,
  `abrirDetalhesTarefa`, `abrirCentralTarefas`, mais `montarPainelTarefas` e
  `montarQuadroTarefas`): o JS antigo que abre tarefas não precisou mudar de
  lógica, só passou a chamar por `window.`.
- **Evento `tarefas:mudou` em vez de callbacks encadeados:** qualquer
  mudança avisa a janela e cada lista aberta recarrega sozinha (antes, cada
  tela passava o seu `aoMudar` e as outras ficavam velhas).
- **Troca de desfecho sem reabrir:** a rota de concluir já aceitava trocar
  Concluída ↔ Cancelada numa tarefa encerrada; o Quadro e os detalhes usam
  isso direto (antes reabria e encerrava de novo, gerando duas notificações).
  O criador é notificado da troca com "Tarefa “X” mudou de Concluída para
  Cancelada por Fulano", só quando o desfecho muda de verdade (aprovado pela
  usuária; teste em `tests/test_tarefas_desfecho.py`).
- **Checkbox do Meu painel abre o Finalizar** com Concluída marcada e foco
  no botão (um Enter conclui), em vez de concluir sem perguntar: o desfecho
  e a descrição passam a poder ser informados ali também, e Cancelada
  continua exigindo motivo. A linha fica riscada antes de sumir.
- **Central com abas Minhas / Delegadas / Todas e chips de status**
  (padrão Pendente + Em andamento). Filtro de origem (cliente pela Ficha,
  pessoa pelo perfil da Equipe) vira chip removível, para ficar claro por
  que a lista está reduzida. "Ver concluídas" virou "Ver todas as tarefas
  do cliente" (abre a Central com todos os status).
- **Perfil da Equipe igual à Minha conta**, sem o checkbox "Mostrar
  concluídas" (pedido da usuária): o painel mostra só pendentes e o
  histórico fica na Central filtrada pela pessoa (Passei + Recebi).
- **Quadro:** mantém "só o responsável move" com o motivo no hover, e ganha
  **"Mover para…"** como alternativa ao arrastar (teclado/notebook).
  Desistir do Finalizar deixa o card na coluna de origem (o card só muda
  quando a API confirma). Área continua select comum; Responsável e Criada
  por usam o `Combobox` React.
- **Tarefa aberta por id** (notificação): não há GET por id; procura em
  `minhas_e_criadas`. Se não achar, avisa ("Essa tarefa não existe mais ou
  não está com você.") e abre a Central, em vez de não fazer nada.
- **Separador do card por espaço (gap), sem "·":** o ponto ia junto do item
  na quebra de linha e sobrava no começo da linha nova.
- **Ficha só com Migração:** conferido que todo cliente passa pela Visão
  Geral React (o `/api/ficha` responde 404 sem cliente), então o painel de
  tarefas do caminho vanilla antigo (`construirFichaTarefasPainel`) era
  código morto e saiu.

## 2026-12-10 — Vínculo com cliente em switch e "Pública" desligada por padrão

- **"Pública" passou a vir desligada por padrão** no formulário de tarefa
  nova (antes vinha ligada). Tarefa nova só aparece no Quadro da Equipe se a
  pessoa marcar "Pública". Edição mantém o valor salvo. O backend continua
  tratando ausência do campo como pública, mas o formulário sempre envia.
- **Switch "Vincular a um cliente"** separado de "Pública": desligado não
  mostra campo de cliente; ligado mostra o combobox (ou a tag fixa, quando
  aberto pela Ficha) com a ajuda "Aparece na Ficha do cliente para quem tem
  acesso a ela". Ligado sem cliente bloqueia o salvar ("Escolha o cliente ou
  desligue o vínculo"). Desligar na edição e salvar desvincula a tarefa
  (`cliente_id` vazio no PUT, que já zerava `cliente_id`/`idcentral`/
  `cliente_nome`).

## 2026-12-10 — Tarefas no Histórico > Detalhado da Ficha

- **Fonte:** `historico_cliente` (já gravada pelo `registrar_acao` das rotas
  de tarefa, com data e hora e `tarefa_id`) + `log_auditoria` para o título
  de tarefa excluída. Rota nova só de leitura
  `GET /api/clientes/<id>/historico-tarefas`, **sem mudança no banco**.
  Antes nenhuma tela lia essa tabela.
- **Momentos:** criada, concluída, cancelada, reaberta e, novos desde
  2026-12-10, "Vinculada ao cliente" (tarefa ganha cliente por edição) e
  "Desvinculada do cliente" (gravado sob o cliente antigo). Edição comum não
  aparece. Só leitura, fora da Timeline e de "Acontecimentos"; filtro
  próprio "Tarefas".
- **Desvincular não apaga:** os itens antigos ficam no Histórico do cliente
  (decisão da usuária) — as linhas guardam o cliente da época.
- **Motivo/descrição:** a partir de 2026-12-10 concluir grava a descrição
  opcional e cancelar grava o motivo na `descricao` da linha. Encerramentos
  anteriores aparecem sem texto (o `resultado_descricao` da tarefa só vale
  para o último encerramento, por isso não foi usado para preencher os
  antigos).
- **Link só com acesso:** o título abre os detalhes só se a pessoa ainda vê
  a tarefa (vinculada a este cliente, pública, ou criou/é responsável —
  `pode_abrir`, calculado no servidor). Senão o item continua, sem link,
  com "(sem acesso)" (ex.: tarefa privada desvinculada).
- **Ordem por data e hora** (o item mostra a hora), intercalado com as notas
  do mesmo dia.
- Mover no Quadro de Concluída/Cancelada para Pendente ou Em andamento
  reabre a tarefa: a rota `/andamento` passou a gravar também o momento
  "Reaberta", igual à rota `/reabrir`.

## 2026-12-10 — Comentários nas tarefas

- Tabela própria `tarefa_comentarios` (desenho aprovado pela usuária antes
  de mexer no banco), com exclusão **lógica**: no lugar fica "Comentário
  removido", com quem removeu e quando; o texto fica no banco e no log de
  auditoria.
- Comenta quem vê a tarefa (quem criou, responsável, todos se pública, quem
  acessa a Ficha se vinculada, admin), inclusive tarefa encerrada.
- Notifica quem criou e o responsável, menos o autor. @menção reaproveita o
  autocomplete do Feed, restrito a quem vê a tarefa (privada: só quem criou
  e o responsável, com a dica "Torne a tarefa pública para chamar outras
  pessoas"). Mencionado não recebe duas notificações pelo mesmo comentário.
- Autor edita e apaga o próprio; admin apaga qualquer um. Editar não
  notifica de novo (decisão de implementação: evita aviso repetido).
- Card mostra só o contador (balão + número), vindo de uma consulta
  agregada no `/api/tarefas`, nunca uma chamada por card.
- Detalhes da tarefa passam a abrir com o foco no próprio modal (não no
  campo de comentário, que fica no fim e puxaria a rolagem).

## 2026-12-10 — Meu painel: tarefas da semana entram como Pendência

Pedido da usuária: o cartão Tarefas ficava vazio quando nenhuma tarefa
estava vencida ou vencendo hoje. Agora tarefas com prazo nos próximos 7 dias
(`TAREFA_DIAS_ANTECEDENCIA` em `meu_painel_sql.py`) entram como Pendência,
com "vence amanhã" / "vence em X dias". Escolha de implementação: "semana" =
próximos 7 dias corridos (não "até domingo"), para o painel não esvaziar na
sexta. `dias` fica negativo nas futuras, e a ordenação existente (mais dias
primeiro) já põe a mais próxima no topo; a API não mudou de formato.

## 2026-12-11 — Nova tela de login

O usuário enviou um modelo pronto da tela de login (fundo azul, "Painel de
Controle do CS", mapa do Brasil com caminhão, cartão branco à direita) e pediu
para trocar a logo do modelo pela oficial da Systemsat. Decisões:

- Logo: os mesmos PNGs oficiais do menu lateral (`systemsat-logo-escuro.png`
  no fundo azul, `systemsat-logo-claro.png` no cartão branco).
- Foto: recortada do próprio modelo (`static/login-caminhao.jpg`, só mapa e
  caminhão, sem textos nem logo) e fundida no fundo com máscara. Se chegar uma
  foto original em resolução maior, é só trocar o arquivo.
- Campo "Usuário", não "Usuário ou e-mail" como no modelo: o login só aceita o
  nome de usuário.
- "Precisa de ajuda?" abre um texto curto (falar com um administrador), porque
  não existe recuperação de senha por e-mail.
- A tela "Alterar senha" ficou com o visual antigo por enquanto (classes
  `.tela-acesso`/`.cartao-acesso`); o login usa classes próprias `.login-*`.

## Churn: período único, filtros de motivo/tipo e filtros na URL (2026-12-11)

Pedido da usuária. Muda o "filtros iguais aos de antes" do piloto React.

- **Período num controle só.** O select de atalho, os 12 chips de mês e o
  ano com "Todos" diziam quase a mesma coisa e confundiam; os chips
  mostravam um ano só, então em janeiro "Últimos 3 meses" acendia só Jan.
  Agora: atalho (Mês atual, Últimos 3/6/12 meses, Esse ano, Ano passado,
  Tudo) + intervalo "de mês/ano até mês/ano", sempre coerentes. O modelo
  `Periodo` virou `{ atalho, de, ate }` (meses "AAAA-MM"); saíram `Faixa`,
  `inferirFaixa` e `TODOS_OS_MESES`. "Esse ano" continua até dezembro.
- **Motivo e Tipo** viraram filtro (a pergunta mais comum é "só os
  cancelamentos por X").
- **Taxa:** Tipo tira a taxa (cliente ativo também tem fase; o certo seria
  dividir pela base daquela fase, que `/api/churn/base-mensal` não separa —
  mesmo caso de CSM/persona). Motivo **não** tira: motivo só existe no
  cancelamento, então a carteira inteira é o único denominador possível e
  o número é exato — a fatia da taxa total causada por aquele motivo (as
  fatias somam a taxa). O rótulo diz "Taxa de churn · só <motivo>" e "Fatia
  da taxa total" para não ser lida como a taxa geral. O corte (jan/2025)
  vale igual: "Últimos 12 meses"/"Ano passado" começando antes dele ficam
  só com a contagem.
- **Filtros na URL** (query string), regravados com `replaceState` (não
  `pushState`: o Voltar não passa por cada clique). Atalho vai pelo nome
  (relativo: recalcula no dia em que o link abre); intervalo à mão vai por
  `de`/`ate` (fixo). Valor inválido = padrão.
- **Navegação:** o `inicio.js` gravava só o `pathname` na carga inicial e
  apagava a query (os filtros sumiriam ao abrir um link; a `?projeto=` da
  Ficha também ganha com isso). O "Clientes" do breadcrumb voltava para a
  origem sem a query; agora a Ficha guarda a query da origem.
- **CSM e vendedor** (e Motivo, Tipo, persona) listam só quem tem
  cancelamento no período, com a contagem; o selecionado fica mesmo com
  zero. A Churn deixou de usar `/api/responsaveis-filtro` (escolher alguém
  sem churn dava tela vazia); a rota continua para as outras telas.
- **Linha de filtros ativos** (`FiltrosAtivos`, componente reaproveitável)
  com "Limpar filtros". Filtro novo (ex.: o clique no gráfico do próximo
  plano) = uma linha em `CAMPOS_FILTRO` do `dados.ts`.

## Churn: hierarquia dos gráficos e clique para filtrar (2026-12-11)

Pedido da usuária: 9 gráficos com o mesmo peso não diziam o que olhar
primeiro, só mostravam, e Comercial/CSM ocupavam dois cartões.

- **Tendência em abas** (Cancelamentos, padrão; Receita perdida; Taxa) num
  cartão largo, no lugar dos três cartões lado a lado. A decisão do piloto
  continua: uma medida por gráfico, sem eixo duplo — muda só que não se vê
  as três ao mesmo tempo.
- **Perfil dos cancelamentos** com Motivo em destaque (2 de 3 colunas) e
  **Por responsável** num cartão só, alternando Comercial/CSM.
- **Clique para filtrar:** barra de motivo, tempo de casa, tipo, persona,
  CSM ou vendedor liga o filtro (os do plano de filtros; tempo de casa
  entrou agora em `CAMPOS_FILTRO` e tira a taxa, porque cliente ativo
  também tem tempo de casa). Clicar de novo tira. Campo vazio = "Sem valor"
  (`SEM_VALOR`), também filtrável.
- **Filtro cruzado:** cada gráfico de barras ignora o próprio filtro, para
  continuar mostrando as outras barras (senão, com Motivo = X, o gráfico de
  motivo ficaria com uma barra só e não daria para trocar).
- **Clique no mês** da tendência = período só daquele mês; clicar de novo
  volta ao período anterior (guardado só até outra mudança de período).
- **Acessibilidade:** barra/ponto viram botões com `aria-pressed`; roving
  tabindex (um item por gráfico no Tab; setas, Home, End). A seleção não
  depende só da cor (esmaece as outras, contorno e "✓").
- **Continua Recharts** (barra pelo `shape`, ponto pelo `dot`), em vez de
  barras em HTML. O Recharts 3 recria os elementos em renders comuns, o que
  tirava o foco do teclado; resolvido com dados estáveis e restauração do
  foco por `MutationObserver` (detalhe na técnica).
- A aba da tendência e a vista Comercial/CSM vão para a URL
  (`tendencia`, `responsavel`), fora dos filtros ativos.
- Testes: os gráficos passam a desenhar no jsdom por um mock de tamanho no
  `setup.ts` (decisão da usuária, em vez de uma prop de largura só para
  teste).

## Churn: KPIs com comparação, pendências e fim do parágrafo explicativo (2026-12-11)

Pedido da usuária: os KPIs não tinham referência, os registros incompletos
ficavam escondidos, "Valor total dos boletos" não dizia o que era e o
parágrafo acima dos KPIs era longo.

- **Comparação:** período anterior de mesmo tamanho e, com menos de 12
  meses, o mesmo período do ano anterior (com 12, seria o mesmo). As
  contagens vão até o mesmo dia de hoje nos dois lados — "Esse ano" vai até
  dezembro por causa das saídas previstas, mas comparar janeiro–dezembro
  contra um ano inteiro favoreceria o atual. Mesmo número de meses, mesmo
  dia de corte (dia que não existe vira o último do mês).
- **Taxa comparada pela média mensal** (só meses fechados), por mês inteiro:
  a taxa do período inclui o mês parcial, e compará-la com um período
  fechado sempre favoreceria o atual. A fórmula não mudou (a mesma
  `calcularTaxa`). "Mês atual" fica sem comparação de taxa (não há mês
  fechado) — dito no cartão e no ⓘ, para não parecer erro. Decisão da
  usuária.
- **Tempo de casa** com seta neutra (cancelar mais cedo ou mais tarde não é,
  sozinho, bom ou ruim). **Cliente mais antigo** virou linha desse cartão:
  um número sem comparação não justificava um cartão.
- **Pendências só da Ficha** (decisão da usuária): o aviso conta os
  registrados pela Ficha sem motivo da lista ou sem boleto (`null`; R$ 0 é
  informado). Os importados da aba CHURNS (124 em produção) são histórico e
  o motivo/boleto da maioria não se recupera: se entrassem, o aviso ficaria
  sempre aceso e a equipe deixaria de olhar. Eles aparecem só no ⓘ e
  continuam filtráveis (`pendencia=planilha`).
- **Diferença conhecida com o Meu painel:** lá "sem motivo" é motivo vazio
  (inclui importados, não pega motivo fora da lista). Alinhar fica para um
  plano separado (decisão da usuária).
- **"Receita mensal perdida"** no lugar de "Valor total dos boletos", com
  "N sem boleto (contam R$ 0)". A tabela passou a mostrar boleto R$ 0 como
  "R$ 0,00" (antes "—", o que contradizia o aviso).
- **O parágrafo `churn-nota` saiu.** Fórmula, corte e clientes sem data de
  entrada foram para o ⓘ da taxa; saídas futuras, para o ⓘ de cancelamentos
  e a linha visível "+N previstas" (muda a leitura do número, então não
  fica só escondida).

## 2026-12-11 — Churn: tabela redesenhada

- **Linha expansível em vez de painel lateral.** Os textos livres dos
  motivos são curtos e consultados de vez em quando; expandir na linha não
  tira o contexto da lista. A seta expande; o resto da linha continua
  abrindo a Ficha (a seta e o Completar não propagam o clique).
- **Selos no lugar da coluna "Falta".** A pendência aparece em toda linha,
  não só com o filtro ligado: âmbar para registros da Ficha (acionáveis),
  cinza para importados da planilha (histórico, coerente com o aviso).
- **Completar sempre nas linhas da Ficha com pendência**, escondido para o
  perfil Visualização (mesma regra de `podeOperar`).
- **Sem paginação, cabeçalho fixo.** O volume de cancelamentos por período
  é pequeno; paginar atrapalharia a busca visual e o Ctrl+F.
- **Ordem na URL** (`ordem=campo-sentido`), junto com a visão, e não no
  localStorage como em Contatos: o link compartilhado traz a mesma tabela
  e o Excel sai na mesma ordem.
- **Nome do Excel com o período** e `_filtrado` quando há filtro além do
  período, para não confundir arquivos baixados.
- **Termo único "Sem motivo"** (antes "Sem categoria" no gráfico/filtro e na
  aba Churn da Ficha, "sem motivo" no aviso). Links antigos com
  `motivo=Sem categoria` continuam funcionando.

## 2026-12-11 — Tabela padrão do sistema

- **Um componente só** (`<Tabela>` + seção "Tabela padrão" no `base.css`),
  no visual da tabela da Churn/Contatos: sem borda vertical, cabeçalho
  discreto e fixo. Começa pelo React e só a Churn usa nesta etapa, sem
  mudança para o usuário; as telas antigas seguem em `tabela-saida` até
  migrarem.
- **Tipos A/B/C pelo propósito da tela:** A = Lista (ordenação, filtros,
  contagem, filtros ativos), B = Resultado/edição (só ordenação; paginação e
  edição existentes ficam), C = Resumo (só o visual). Linha clicável, ação e
  detalhe expansível são recursos opcionais, não tipos.
- **Filtros fazem parte da tabela** em dois lugares: barra no topo (busca
  geral e filtros que não são coluna, prop `ferramentas`) e funil no
  cabeçalho da coluna (Etapa 2; o `th` já tem o espaço `extra`).
- **Ordenação controlada por quem usa:** a tela decide onde guardar
  (URL com `useOrdemNaUrl`, localStorage com `useOrdemLocal`). Vazio vai
  para o fim nos dois sentidos, como já era na Churn.
- **Churn sem `useOrdemNaUrl`:** a URL da tela já é regravada em bloco pelo
  `filtrosParaUrl`; um segundo escritor na mesma query criaria corrida.
- **Filtro da tela no topo, filtro da tabela na tabela:** filtro que vale
  para a tela inteira (KPIs, gráficos e tabela) fica no topo da tela
  (`BarraFiltros` + `FiltrosAtivos`); filtro que vale só para a tabela fica
  em `ferramentas` ou no funil da coluna. Por isso, na Churn, só a contagem
  foi para `ferramentas`.
- **Funil na Churn grava no estado da tela (Etapa 2):** Motivo, CSM,
  Vendedor e Tempo de casa passaram para o funil da coluna, mas continuam
  filtrando a tela inteira e aparecem no `FiltrosAtivos` do topo. Cliente,
  Fase, Persona e o novo Pendência ficam na barra.
- **Escolha única no funil da Churn:** o estado da Churn é um valor por
  filtro, ligado ao destaque dos gráficos, à regra da taxa e à URL. Aceitar
  vários valores mudaria essa lógica. O componente aceita vários (padrão);
  a Churn usa `multiplo: false` (clicar aplica e fecha).
- **Vários valores na URL = parâmetro repetido** (`?csm=Ana&csm=Pedro`), não
  lista com vírgula: valor com vírgula não quebra.
- **Painel do funil em portal**, fechando ao rolar a página e ao
  redimensionar, para não ser cortado pela moldura nem ficar solto longe do
  cabeçalho.

## 2026-12-11 — Churn: Fase com Implantação; Comercial e CSM lado a lado

Pedido da usuária ao ver a tela publicada:

- **"Tipo" passou a se chamar "Fase"** no gráfico, no filtro e no chip, e o
  gráfico mostra sempre Implantação → Onboarding → Ongoing (com zero se
  não houver). O registro pela Ficha já grava "Implantação"
  (`fase_atual_do_cliente`); a planilha antiga não tinha essa fase, e isso
  está numa nota do cartão. O parâmetro da URL continua `tipo=` (links
  antigos seguem valendo).
- **Tempo de casa e Fase empilhados ao lado do Motivo**; embaixo, em linha,
  Persona, **Comercial e CSM em dois
  cartões lado a lado**, no lugar do cartão único com alternância. Sai o
  `responsavel=` da URL (link antigo com ele é simplesmente ignorado).

## 2026-12-11 — Contatos na tabela padrão (Etapa 3)

- **Coluna Urgência aparece sempre** (ajuste da decisão de 08/12, "linha
  igual nas duas ordens"): para ter cabeçalho ordenável, a badge da nota
  fica visível nos dois modos. Os chips de fatores embaixo do nome continuam
  só quando a ordem é Urgência.
- **Ordem "atraso" sem coluna:** o switch Tempo põe a ordem `atraso-desc`
  (dias ÷ prazo, Nunca primeiro, empate pelo nome, igual ao backend). Não
  há cabeçalho para ela, então nenhuma seta fica ativa e o botão Tempo fica
  marcado. O cabeçalho **Dias** ordena pelos dias puros (o número da
  coluna), que é outra ordem.
- **Mesma chave `contatosOrdem` para painel e página:** a página grava
  `campo-sentido`; o painel grava `urgencia`/`tempo`. O painel lê
  `atraso-*` e `tempo` como Tempo e todo o resto como Urgência; a página
  converte `urgencia`/`tempo` (valor antigo) em `urgencia-desc`/`atraso-desc`.
- **Filtros de Contatos ficam na tabela:** valem só para ela. Busca e Status
  na barra (`ferramentas`), Responsável e Grupo no funil, com vários valores.
- **Adiados com vários responsáveis:** busca todos no servidor e filtra no
  cliente pelos marcados, para a lista bater com o N, sem mudar a rota.
- **Supervisão = tipo C** (só o visual) com a linha TOTAL pela prop
  `linhaTotal` da `<Tabela>`.

## 2026-12-14 — Botão de contato com modal (canal, resultado, data)

Pedido da usuária: o clique registrava direto, sem dizer como foi o contato
nem se o cliente atendeu. Regras em `DOCUMENTACAO_FUNCIONAL.md` ("Controle
de contatos ativos").

- **Clique abre modal centralizado** (não mais o popover ancorado), com
  canal, resultado, data e nota. Continua um componente só
  (`criarBotaoContato` em `static/js/contatos.js`), montado com as classes
  do modal padrão. Foco no Registrar para o caso comum ser clique + Enter.
- **Um registro por pessoa por dia** (UNIQUE cliente+data+usuário, migração
  c4e8a2d6f1b3), em vez de um por cliente por dia (decisão de 07/12): na
  implantação CSM e implantador registram cada um o seu. O cliente continua
  contando uma vez nas métricas.
- **"Sem resposta" só no histórico:** não zera prazo, não muda último
  contato/urgência, não conta na cobertura nem na foto, não encerra
  adiamento. Implementado com o filtro `resultado = 'falei'` nas três
  consultas-base (`_ultimos_contatos`, `_contatados_entre`,
  `estado_do_cliente`).
- **Data retroativa até 7 dias**, nunca futura; editar/excluir só dono ou
  admin e só dentro da mesma janela.
- **✓ verde em todos os lugares** (antes só no painel do Dashboard, opção
  `marcarHoje`, que saiu). Fora isso o ícone é o canal do último contato.
  Na Ficha o texto ficou "Contato hoje" (sem o "✓" no texto), porque o
  ícone já é o ✓ — evitar "✓ ✓ Contato hoje".
- **Histórico só por clique:** saiu o popover por hover (600 ms) da versão
  compacta, que atrapalhava na tabela; agora é um link "Ver últimos
  contatos" dentro do modal. Na Ficha continua o chevron.
- **Erro sem alert():** o modal fecha na hora (otimista); se o servidor
  recusar, o botão volta como estava e o modal reabre com os dados
  digitados e a mensagem. O app não tem toast.
- **Estado do usuário no modal:** os itens das listas não sabem quem é o
  usuário logado, então o modal abre na hora com o que tem e busca
  `meu_contato_hoje`/`outros_hoje` em segundo plano; se o formulário ainda
  não foi mexido, troca para o modo edição. Enviar antes disso não duplica
  (o POST é upsert pelo trio).
- **Último canal no localStorage por usuário** (`contatoUltimoCanal:<id>`),
  para navegador compartilhado não misturar.
- **WhatsApp é o primeiro canal e o padrão** (sem canal salvo), a pedido da
  usuária: é a forma de contato mais comum. O banco continua com
  server_default 'ligacao' (registros antigos e importados da planilha
  eram ligação). Cliente sem contato mostra o telefone no botão.
- **Importação da planilha** continua idempotente sem depender da UNIQUE
  (com usuario_id NULL ela não barraria duplicata): o código já pulava
  cliente com registro importado e cliente com registro na mesma data.
- **Perfil Visualização:** continua sem registrar; como o histórico da
  versão compacta agora fica dentro do modal, esse perfil vê só o tooltip
  nas listas (na Ficha o chevron continua abrindo o histórico).

## 2026-12-14 — Carteira: tabela única paginada com posição de urgência, no lugar de top 10 + carteira completa e do switch Urgência/Tempo

- **Pedido da usuária:** a visão "Precisa de atenção" (top 10) com "Ver
  carteira completa" e o switch Urgência | Tempo eram duas formas de mexer
  na mesma lista. Virou uma tabela só, paginada (10 | 20 | 40 | 100) e
  ordenável pelo cabeçalho, vindo por padrão na ordem de urgência.
- **Coluna "Urgência" = posição no ranking, não a nota.** A nota continua
  escondida (só no tooltip, com os fatores). A posição é calculada sobre a
  carteira inteira antes de filtro/busca/ordem, para o número não mudar ao
  reordenar — assim "ordenar por Health" ainda mostra quem é o 1º.
- ~~Nota 0 sem posição ("—")~~ — mudou em 2026-12-15: todo cliente tem
  posição (nota 0 no fim, desempatado pelo tempo de contato), para dar para
  ordenar ao contrário e ver quem está bem.
- **"Tempo" virou ordenar por Último contato.** Valor salvo "tempo" no
  navegador é convertido para essa ordem (mesma chave `meuPainel.ordem`).
- **Fatores no backend** (`fatores_urgencia`): o tooltip lê a lista pronta
  em vez de repetir os pesos no frontend; `urgencia_carteira` passou a ser
  a soma dela (mesmas notas de antes, testes mantidos).
- **Paginação como opção da <Tabela>** (desligada por padrão,
  `componentes/tabela/Paginacao.tsx`), controlada por quem usa. Contatos e
  Churn não usam por enquanto.


## 2026-12-14 — Integração com o Radar (Treinamento): avisos, ocorrências e webhook

O Radar é o sistema do Treinamento e expõe uma API de integrações + webhooks.
A Documentação Central (seção 7) já previa uma integração futura com a
plataforma de treinamento; ela entra só como **aviso** pra quem cuida do
cliente, sem tirar o foco operacional deste sistema.

1. **Só quatro eventos viram aviso:** `cliente.suspenso`,
   `cliente.suspensao_encerrada`, `cliente.risco_churn` e
   `cliente.risco_churn_encerrado`. Suspensão é da trilha de treinamento.
2. **`cliente.cancelado` não entra:** o cancelamento é o CS que avisa o
   Treinamento (eles anotam lá); não registra churn nem cria acontecimento.
   `ongoing`, `ongoing_encerrado` e `esteira_concluida` também ficam de
   fora por enquanto. Esses tipos são respondidos com 200 e ficam só no log
   (`radar_eventos`, status "ignorado").
3. **Nada é automático além do aviso:** o Radar não abre flag nem registra
   churn. Quem decide é o CSM.
4. **Como o aviso aparece:** acontecimento no Histórico com setor
   "Treinamento" (setor que já existia), tag "Treinamento" (suspensão) ou
   "Risco de cancelamento" (risco de churn) — tags que já existiam em
   `EVENTO_TAGS` — + notificação pro CSM (`responsavel_usuario_id`) e,
   enquanto `implantado` for falso, também pro implantador.
5. **Ocorrências do Radar** aparecem na Ficha (card na Visão Geral + modal,
   sem aba nova) e o usuário registra atualização que vai pro Radar.
6. **Nunca criar cliente a partir do Radar:** IdCentral sem cliente fica
   "sem vínculo" (mesmo princípio das bases de URs).

Decisões tomadas durante a implementação (confirmadas com a usuária):

- **Aviso do Radar não conta como "última ação".** `recalcular_ultima_acao`
  ignora `origem_tipo="radar_evento"`: `ultima_acao_data` define
  "implantação parada", e um aviso automático do Treinamento faria o cliente
  parecer com movimento sem o CS ter feito nada.
- **Frontend todo em React**, inclusive as tags do cabeçalho da Ficha
  (ilha `TagsRadar` dentro da linha de badges que continua no `ficha.js`),
  antecipando um pedaço pequeno da migração do cabeçalho. O painel de
  Configurações → Integrações → Radar também é React (tela nova nasce em
  React, PLANO_MIGRACAO_REACT).
- **Consulta ao Radar só pelo Código IdCentral.** O `idcentral` é o nome
  SSX_ e o Radar não o conhece; sem Código IdCentral a Ficha não chama a
  API. Na volta (evento → cliente) vale o fallback `codigo_idcentral` →
  `idcentral` (`buscar_cliente_por_codigo_central`, que a Wootric também
  passou a usar).
- **Card aparece sempre**, mesmo sem ocorrência (pedido da usuária, mesmo
  dia; a primeira versão escondia o card vazio). Sem Código IdCentral ou
  sem integração configurada, o próprio card avisa.
- **Clique em notificação de cliente abre a Ficha.** Antes, notificação com
  entidade "cliente" (NPS) não levava a lugar nenhum; agora busca o
  IdCentral (`/api/clientes/<id>/identificacao`) e abre a Ficha.
- **Testes em unittest** (padrão do projeto, não pytest) e o teste do chip
  "Treinamento" roda no Vitest carregando as funções reais de filtro do
  `ficha-historico.js`.
- **Ocorrências do Radar no Histórico → Detalhado** (pedido da usuária,
  mesmo dia): todas entram como itens de leitura do setor Treinamento, com
  "Ver e comentar" abrindo o modal da ocorrência pra registrar atualização.
  Ficam fora da Timeline e de "Acontecimentos", como chamados e NPS: são
  registros de outro sistema, não acontecimentos do CS.

## 2026-12-14 — Tarefas no Detalhado: uma linha por tarefa

- **Problema:** cada momento de tarefa (criada, concluída, reaberta,
  cancelada, vinculada...) virava um item no Histórico > Detalhado; o
  vai-e-volta (concluir/reabrir, trocar desfecho, arrastar no quadro)
  poluía a Ficha.
- **Decisão da usuária (opção "mais agressiva"):** o Detalhado mostra **uma
  linha por tarefa**: "Criada em X · <último momento> em Y por Z", na data
  do último momento (motivo de cancelamento continua na descrição). O
  agrupamento é feito na leitura (`construirEventosSinteticosTarefas` em
  `static/js/ficha-historico.js`): **nada deixa de ser gravado** e o
  histórico antigo também fica resumido, sem migração.
- **Histórico completo vai para o detalhe da tarefa:** seção recolhível
  "Histórico da tarefa" no modal (`TarefaHistorico.tsx`), lida de
  `GET /api/tarefas/<id>/historico` (todo o `log_auditoria` da tarefa,
  com as edições campo a campo; comentários ficam de fora porque já têm
  seção própria). Mesma regra de acesso dos comentários.
- **Tarefa excluída some do histórico do cliente** (decisão da usuária,
  mesmo dia): `listar_historico_cliente` ignora linhas de tarefa que não
  existe mais. Nada é apagado — o rastro (criação, exclusão etc.) continua
  no `log_auditoria`. Substitui a regra de 2026-12-10 que mostrava
  "(tarefa excluída)".

## Ícones (Material Symbols) self-hosted (2026-12-14)

- Em alguns computadores os ícones apareciam como texto ("expand_more",
  "dark_mode"), parecendo "fonte grande". Causa: a rede bloqueia
  `fonts.googleapis.com`. A fonte passou a ser servida de
  `static/fonts/material-symbols-outlined.woff2` (fonte variável oficial,
  baixada de github.com/google/material-design-icons, ~4 MB, com
  `preload` no `index.html`). Nenhuma fonte do app depende mais do CDN do Google.


## Responsável do cliente ligado pelo código do usuário (2026-12-14)

- O vínculo cliente <-> usuário (CS, Implantador, Comercial) é o
  `*_usuario_id`; `csm_nome`/`implantador_nome`/`vendedor_nome` são só o
  nome mostrado. Ao trocar o nome de exibição (`nome_responsavel`) ou o login
  de alguém, `usuarios_sql.sincronizar_nome_nos_clientes` regrava esse nome
  nos clientes ligados pelo código — filtros e telas que comparam texto
  seguem batendo sem reescrever cada um.
- Nome de exibição não pode repetir (sem acento/maiúscula): a importação da
  planilha resolve o código pelo nome. No cadastro em lote, nomes repetidos
  são ignorados e listados.
- Clientes antigos só com nome: `scripts/migracoes_unicas/preencher_codigo_responsavel.py`
  (lista; `--aplicar` grava código e alinha o nome). Rodar em produção com
  backup antes.
- Topbar mostra o nome de exibição. Desde 2026-12-15 a própria pessoa edita
  esse nome em Minha conta (antes só o admin): seguro porque a carteira liga
  pelo código, não pelo nome.

## Migração só vai para produção depois de estar na main (2026-12-08)

O que aconteceu: a migração `a4c8e2f6b1d3` (contatos_adiamentos) foi
aplicada em produção antes de chegar ao GitHub. Ao mesmo tempo, a do App
Personalizado (`f4a2b8c6d1e3`) foi criada a partir do mesmo ponto
(`e3b7c1d9a5f2`). Com isso, a produção ficou numa revisão que a `main` não
conhecia, o Alembic se recusou a aplicar a outra ("Can't locate revision")
e a tela do App Personalizado deu erro em produção até as duas serem
encadeadas.

- **Bloqueio no `em_producao`, não só regra escrita:** `alembic upgrade`,
  `downgrade` e `stamp` em produção só rodam se as migrações locais forem
  iguais às da `origin/main`, sem nenhuma a mais, a menos ou diferente
  (`scripts/dev/checar_migracoes.py`). A comparação usa o hash do Git
  (`hash-object`, com os mesmos filtros do `git add`), para o CRLF do
  Windows não causar falso alarme. Sem internet para o `git fetch`, também
  cancela. Quem rodar o Alembic à mão com `MIGRACAO_AMBIENTE=producao`
  passa por fora da checagem, por isso o caminho documentado continua sendo
  o `em_producao`.
- **Teste de head única** (`tests/test_migracoes.py`): falha quando duas
  branches têm migrações com o mesmo `down_revision`, ou quando algum
  `down_revision` não existe. Assim o problema aparece ao juntar as branches,
  e não na hora de aplicar em produção.
- **Migração antes do código, quando preciso:** se a migração precisa ir
  para produção antes do código estar pronto, ela vai sozinha num PR
  pequeno para a `main`, desde que seja compatível com o código atual
  (ver `CONTRIBUTING.md`, seção 4).

## 2026-12-14 — Kanban de Migração com movimentação manual

Pedido do usuário: colunas Análise / Coleta de Dados, Aguardando envio de
Comandos, Comando enviado, Conferência e Reenvio e Paralisada; mover o card
à mão; Paralisada com o motivo; tudo de migração na Timeline em verde-limão.
Decisões:

- Etapas em `migracao_etapas.py` (fonte única). As antigas **não foram
  regravadas** no banco: `etapa_atual()` lê `importacao`/`comandos`/
  `concluido` na coluna nova equivalente. Em produção só havia migrações
  ativas em Análise, então nada muda de lugar.
- Etapa muda **só** por `POST /api/clientes/<id>/migracoes/<id>/etapa`
  (arrastar no Kanban). O `PUT` ignora `etapa` e o select do modal ficou
  só leitura — um caminho só garante o motivo da paralisação e o registro
  na Timeline.
- Colunas novas (aditivas) em `migracoes`: `etapa_desde` (tempo na etapa; nulo
  nas antigas, que contam da data de início) e `motivo_paralisacao` (limpo
  ao sair da Paralisada; o histórico fica na Timeline).
- Placas do card = veículos do painel ("Migrado"/total sem Cancelado e Sem
  rastreador), não o % lido da planilha — a planilha continua só leitura.
- Tag/setor Migração passou de verde (#16A34A) para verde-limão (#84CC16),
  valendo também para os acontecimentos antigos com essa tag.


## Notas, acontecimentos e Histórico detalhado (2026-12-15)

Pedido da usuária: o analista anota rápido o que acontece com o cliente
hoje; só o importante vira acontecimento (Timeline + "última ação"); o
Detalhado guarda tudo com filtros que fechem. Visual evoluído, sem redesenho.

- **Nota que vira acontecimento não é apagada nem duplicada.** Antes o
  "Registrar como acontecimento" criava um evento novo e a nota continuava
  (e a data/responsável vinham de hoje/de quem clicou). Agora
  `cliente_comentarios.evento_id` (único, FK `ON DELETE SET NULL`) liga a
  nota ao evento: a nota some da lista de notas, mas guarda autor, hora e
  texto original — é o que permite "Voltar a ser nota". Criar o evento e
  ligar a nota acontecem na mesma transação; nota já ligada = 409. Excluir
  o evento solta o vínculo (a nota reaparece, com aviso antes). Alternativa
  descartada: apagar a nota ao transformar (perderia o original e o desfazer).
- **Voltar a ser nota** usa a descrição do acontecimento se estiver
  preenchida (pode ter sido melhorada no modal), senão o texto original;
  título/setor/tag são descartados, com confirmação.
- **Nota editável** (revê a decisão de 2026-11-30): só autor ou admin,
  mesmo limite de tamanho, `editado_em`/`editado_por` só se o texto mudou.
- **Duplicados antigos** não são corrigidos pela migração: o script
  `ligar_notas_duplicadas` só lista (texto da nota idêntico à descrição do
  acontecimento, mesmo cliente); com `--aplicar` liga, sem apagar. Pares
  ambíguos ficam de fora para revisão. Quem aplica é a usuária.
- **Painel "Notas" → "Anotações"**: mesmo drawer, agora notas +
  acontecimentos de Hoje/7 dias. O número do botão continua sendo o total
  de notas (não muda de significado). Avisos automáticos do Radar
  (`origem_tipo = radar_evento`, devolvido por `/eventos`) ficam fora do
  painel, como chamados, NPS e tarefas.
- **Detalhado:** tipos Equipe e Outras áreas para os contadores fecharem
  (antes chamados/NPS/Radar só contavam em "Tudo"); select do Suporte só
  quando faz sentido ("Suporte: todos"); filtro de Período; nota se
  comporta como "(Sem tag)" (bug: desmarcar qualquer tag escondia todas as
  notas); filtros limpos ao trocar de cliente; linhas compactas para
  tarefas e Outras áreas; atendimentos de chat do mesmo dia agrupados;
  Radar mostra participantes e nota (e um "#" só no número).
- **Funções puras** de filtro, agrupamento e leitura do Radar foram para
  `static/js/ficha-historico-dados.js` (sem DOM/estado), testadas em
  `frontend/src/telas/ficha/historicoDados.test.ts`, para reaproveitar
  quando a Ficha for para React.
- Ajuste visual mínimo: padding dos chips de tipo 11px → 9px e select do
  Suporte mais estreito, para a barra caber numa linha em 1366px com a
  lateral aberta (com contadores de 3 dígitos ou Período ativo ela pode
  quebrar para 2 linhas — `flex-wrap` que já existia).
- **Hora do acontecimento** (pedido no teste): `cliente_eventos.registrado_em`
  (migração `d5b9f2a7c3e1`, nulo nos antigos). Um acontecimento criado
  depois de uma nota do mesmo dia ia para o topo do dia, antes dela. A hora
  só vale se for do mesmo dia do acontecimento. Em seguida a hora virou
  campo **editável e opcional** no modal ("Data e hora"), padrão = agora:
  o navegador manda o instante (data + hora locais) em `registrado_em`;
  vazio = sem hora; campo ausente = não mexe (outros chamadores de
  `_dados_implantacao_evento` seguem iguais). A hora escolhida vale mais
  que a da nota de origem (senão editar não teria efeito).
- **Excluir acontecimento** no próprio cartão (Detalhado e Anotações), com
  confirmação. Junto, as rotas POST/PUT/DELETE de `/eventos` ganharam
  `requer_operador`: antes só a tela escondia os botões do perfil
  visualização; o servidor aceitava.
- Ordem de deploy: migrações `c3a7e5d1f9b2` e `d5b9f2a7c3e1` em produção
  **antes** do código.

## 2026-12-15 — Contatos: botão em React, Cobertura de Base para todos, filtros antigos

- **Botão de contato migrou para React** (`BotaoContato.tsx`), revendo a
  decisão de mantê-lo em JS comum "porque as telas antigas também usam":
  só a Ficha usava em JS, e ela já monta outras ilhas React (Visão geral,
  Evolução, tags do Radar). A Ficha passou a usar a ponte
  `window.montarBotaoContato`; `criarBotaoContato` foi apagado. Uma
  implementação só continua valendo.
- **Aba Supervisão → "Cobertura de Base", visível para todos** (pedido da
  usuária); `/api/contatos/cobertura` deixou de exigir supervisor/admin.
  Abas no padrão da Ficha (`.ficha-subabas-navegador`).
- **Filtros da Lista de Contatos voltaram ao modelo antigo** (barra acima
  da tabela, um valor por campo): a usuária não gostou do funil por
  coluna. Sem a linha "X de Y clientes ativos" em cima da tabela.
- **Contato com comentário entra no Histórico → Detalhado como nota** (só
  leitura; muda pelo modal de contato).

## 2026-12-15 — Anexos na flag (arquivo e imagem no Postgres)

- **Pedido da usuária:** anexar arquivo e imagem ao problema da flag.
- **Onde fica:** tabela própria `flag_anexos` (migração `d5a9e3b7c1f2`,
  depois de `c4d8e2f6a1b3`), com a data URL base64 inteira, mesmo padrão de
  `cliente_documentos`/`feed_post_imagens`. O detalhe da flag só traz
  metadados; o arquivo sai por `GET /api/flags/anexos/<id>/arquivo`. Isso
  substitui, para as flags, a decisão de 2026-09-29 de "só links até o
  servidor próprio": o banco do Render já guarda os documentos da Ficha e
  as imagens do Feed do mesmo jeito.
- **Limites:** 5 MB por arquivo e 10 por flag, para não encher o Postgres do
  Render. Vídeo e arquivo grande ficam para quando existir o servidor
  próprio. Tipos em lista fechada (sem SVG/HTML, que poderiam rodar script
  ao abrir), servidos com `X-Content-Type-Options: nosniff`.
- **Regras:** só flag aberta; remover só quem enviou ou adm; sem anexo no
  formulário de abertura (escolha da usuária).
- **Deploy:** aplicar a `d5a9e3b7c1f2` em produção **antes** do código. O
  código novo sem a tabela quebra o `GET /api/flags/<id>`.

## 2026-12-16 — Dashboard: indicadores, Modo TV e red flags por evento

- Pedido do João: o topo do Dashboard vira seis cards no formato "número +
  meta + evolução + mini-indicadores", com o que o sistema já tem
  (`indicadores_dashboard.py`). Primeira versão; as regras de cada card vão
  sendo explicadas por ele, um por vez.
- **Red flags por evento, sem tabela nova:** a linha só muda quando entra ou
  sai red flag. Em vez de gravar foto diária (repetiria valor) ou criar
  tabela de histórico (migração), o histórico sai de `flag_eventos`
  (abertura / mudou_nivel / encerramento, com data e hora): parte do estado
  de agora e desfaz os eventos pra trás. Funciona porque flag nunca é
  apagada. Reset pedido por ele em 16/12/2026 14:45
  (`INICIO_HISTORICO_FLAGS`): antes disso não aparece, e a % (contra o início
  do mês) usa o valor do reset no mês de dezembro/2026.
- Lista rápida dos clientes no clique: vai junto na resposta da API (já em
  cache de 5 min e invalidada por qualquer escrita), pra abrir sem nova
  consulta.
- Gráficos travados no quadro em qualquer zoom; Modo TV (camada fixa + tela
  cheia do navegador) e Modo noturno usando o mesmo `aplicarTema` da topbar.

## 2026-12-17 — Equipe, Notificações, @menção e presença em React; equipe.js apagado

- Fecha o item 2 da Fase 4 do `PLANO_MIGRACAO_REACT.md` (Equipe, Feed e
  Notificações). A @menção e a presença tinham ficado no `equipe.js` em
  10/12 porque a Equipe ainda era vanilla; com a Equipe em React, viraram
  módulos (`src/mencao.tsx`, `src/presenca.ts`) e o arquivo foi apagado.
- **Comportamento igual**, de propósito: mesmas rotas, classes CSS, polling
  de 60s (sem tempo real), sininho sem pop-up, cache por filtro na página.
- **@menção continua num campo não controlado:** o menu ouve os eventos no
  próprio elemento, como o autocomplete antigo. Assim o Enter/Tab que
  escolhe alguém não envia o formulário e o Esc não fecha o modal. Virar
  campo controlado mudaria o Feed e os comentários de tarefa sem ganho.
- **Sininho e presença rodam em toda página** a partir do `main.tsx`
  (import dinâmico). Com isso o React passa a ser baixado em toda página,
  não só quando uma tela React abre. Sem o build do frontend, o sininho não
  aparece (antes aparecia), mas o build sempre roda no deploy.
- Pontes que sobraram para o JS antigo: `irParaPerfilEquipe` (agora no
  `navegacao.js`), `window.presencaEstaOnline` e
  `window.limparCacheMencao` (tabela e formulário de Usuários).

## 2026-12-17 — Configurações e Minha conta em React

- Fecha o item 3 da Fase 4 do `PLANO_MIGRACAO_REACT.md` (Configurações,
  usuários e Minha Conta), em quatro etapas (um commit cada): casca +
  Integrações + Contatos ativos + Health Score + Últimas atualizações;
  Templates (objetivos e perfis de acesso); Usuários (lista, modal,
  transferir carteira, cadastro em massa); Minha conta (dados, foto, senha).
- **O roteador continua dono da URL e das permissões.** O `navegacao.js`
  valida `/configuracoes/<painel>/<área>/<aba>` contra `CONFIG_PODE` e só
  passa o resultado para a tela React. Mover o roteamento agora mexeria em
  todas as telas.
- **Transferir carteira virou componente único** (`FormTransferir`), com a
  ponte `window.abrirTransferirCarteira`, porque as listas de clientes da
  fase (`implantacao.js`) ainda são JS antigo. O `selecaoTransferencia`
  ficou no `usuarios.js` até essas listas migrarem.
- Apagados: `perfis-acesso.js`, `config-integracoes.js`, `contatos.js`,
  os modais de usuário, transferir, cadastro em massa, template de
  objetivo, perfil de acesso, minha conta, minha senha e ajuste de foto.
  O `usuarios.js` caiu de ~1.500 para 145 linhas.
- Erros do modal de usuário passaram a aparecer no próprio modal, como nos
  outros modais React, em vez de `alert`.
