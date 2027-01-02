# Documentação Funcional

> Regras de negócio e comportamento de cada módulo. Ler em conjunto com
> `DOCUMENTACAO_CENTRAL_PROJETO.md` (propósito e princípios) e
> `docs/DOCUMENTACAO_TECNICA.md` (como isso é implementado).

## Regra de negócio central: Cliente / Implantação / Migração

- Todo cliente tem um **ID Central único** e uma **fase de vida**
  (`estagio`): `implantacao`, `onboarding` ou `ongoing`. É um campo do
  cadastro ("Fase de vida", no formulário do cliente e na Ficha cadastral),
  escolhido manualmente — não muda sozinho por marco/conclusão. Cliente novo
  nasce em Implantação. Cada fase seguinte tem seu grupo no menu lateral
  (Onboarding, Ongoing) com, por enquanto, só a lista dos clientes naquela
  fase (mesmo formato da CRM → Clientes; clicar abre a Ficha). O grupo
  Ongoing já tem também "Dashboard de Ongoing" (`/ongoing/dashboard`, ver a
  seção própria). O controle próprio do Onboarding ainda não está
  implementado (a usuária
  tirou o "Controle de Ongoing" em 2026-11-30). Mesma situação no grupo CRM,
  que ganhou "Flags" (`/crm/flags`), e no
  grupo Migração, que ganhou "Dashboard de Migração"
  (`/migracao/dashboard`, com conteúdo desde 2026-12-15 — ver seção do
  Kanban de Migração), todas ainda só com a página vazia (CRM →
  Projetos ganhou conteúdo em 2026-12 — ver seção "Projetos do cliente"). Ordem do menu
  CRM: Dashboard, Clientes, NPS, Flags, Churn, Projetos. A CRM → Clientes
  continua mostrando todas as fases.
- **CRM → NPS** (`/crm/nps`): avaliações da Wootric do período escolhido
  (último mês = 30 dias, últimos 3 meses = 90, último ano = 365; padrão:
  último mês), mais recentes primeiro. Cartões de NPS (com a meta 70), Detratores (0-5),
  Passivos (6-8) e Promotores (9-10), com a variação em relação ao período
  anterior de mesmo tamanho
  (NPS em pontos, os demais em pontos percentuais). Os cartões também
  filtram a lista: Detratores/Passivos/Promotores mostram só aquela
  categoria, e NPS (ou clicar de novo no ativo) volta pra todas. Cada avaliação mostra
  nota, comentário, e-mail, ID central, responsável, data e a avaliação anterior do
  mesmo e-mail (ou "Primeira avaliação identificada para este usuário").
  A Wootric não manda o nome da empresa: o título é o nome do cliente
  quando o ID central bate com um cliente cadastrado (`codigo_idcentral`,
  senão `idcentral`), e aí clicar abre a Ficha; senão aparece "Cliente não
  encontrado". Lê da tabela local `wootric_avaliacoes`. Tela em React desde
  16/12/2026 (mesmo visual e comportamento); período, cartão, busca e
  responsável continuam guardados ao sair e voltar (ex.: pela Ficha), até
  recarregar a página.
  **Duas abas (2026-12-16): Notas e Indicadores.** O cabeçalho (período,
  cartões) e os filtros de busca e responsável valem para as duas.
  - **Notas:** a lista descrita acima.
  - **Indicadores:** distribuição das notas em rosca (promotores, passivos,
    detratores), evolução do NPS por mês nos últimos 12 meses com a linha
    da meta 70 (toda a base: não muda com período nem filtros; mês pelo
    horário de Brasília; o mês atual é parcial), e três listas: clientes
    que mais avaliam e menores médias de nota (média 0-10 e NPS do
    cliente), ambas no período e filtros atuais, e **Nunca avaliaram**
    (clientes ativos, sem churn, com ID central que não aparece em nenhuma
    avaliação armazenada; filtra por busca e responsável). Clicar num
    cartão nos Indicadores abre a aba Notas filtrada por aquela categoria.
    Clicar num cliente de "mais avaliam" ou "menores médias" abre um modal
    com as avaliações dele no período e filtros atuais (nota, data,
    e-mail, comentário) e o botão "Abrir a Ficha do cliente"; em "Nunca
    avaliaram", o clique abre a Ficha direto. A meta é fixa no código (70). O cartão
    "Sem tratamento" (tags/nota interna por avaliação) ficou para depois:
    as avaliações ainda não têm esse dado.
  - Os botões de
  "fechar" e "estou ciente / confirmar ciência" ficaram pra depois.
- As fases são **sequenciais**: hoje o cliente entra por Implantação, vai pra
  Onboarding e depois Ongoing. Clientes antigos (de antes desse fluxo) podem
  ser cadastrados direto em Onboarding ou Ongoing — pelo "+ Adicionar
  cliente" da lista da fase, ou da CRM → Clientes com o filtro de etapa
  escolhido; a Fase de vida vem preenchida conforme a lista de origem.
- **Fase de entrada** (`fase_entrada`): fase em que o cliente entrou no
  sistema, gravada na criação e nunca alterada (aparece só leitura na Ficha
  cadastral). Regra de dados/KPIs: **cada fase só conta clientes que
  entraram nela ou numa fase anterior** — quem entrou em Ongoing não conta em
  Implantação nem em Onboarding; quem entrou em Onboarding não conta em
  Implantação. Cliente que entrou em Implantação e avançou continua contando
  nas fases por onde passou.
- Cliente criado direto em Onboarding/Ongoing nasce com `tem_implantacao =
  false`: fica fora do Controle e do Dashboard de Implantação, não recebe o
  objetivo universal "IMPLANTAÇÃO" e a Ficha não mostra a aba Implantação.
- **Marcos:** usa o plano de marcos (Marco 1 a 5) quem passou pela
  Implantação **ou entrou direto em Onboarding** — este usa os 5 marcos, com
  prazo contado da data de entrada (cliente antigo aparece atrasado, por
  decisão da usuária). Quem entrou direto em Ongoing (ou existe só pela
  Migração) não usa marcos: sem aba Onboarding (marcos), sem tag de atraso e fora dos
  blocos de marcos do Dashboard (Atrasados, Parados, Tempo nos marcos,
  Funil). Regra centralizada em `clienteUsaMarcos` (static/js/nucleo.js).
- **Fase de vida e Implantação são independentes (2026-12-01).** Fase de
  vida = Onboarding → Ongoing (CS de onboarding, marcos). Implantação =
  trilha paralela com o switch "Implantado" e o campo **Implantador**. O
  cadastro tem os dois campos, CS e Implantador. Não existe mais a fase
  "Implantação" (dado antigo é lido como Onboarding).
- **Responsável principal (2027-01-02).** Cada cliente tem **um** responsável,
  e a regra é a mesma em todo o sistema:
  - **em implantação: o implantador.** O CS só apoia e não é cobrado. Sem
    implantador, o cliente aparece como **"Sem implantador"**, nunca no CS;
  - **implantação concluída (ou Ongoing): o CS.** O implantador fica só como
    histórico na Ficha. Sem CS: "Sem responsável".
  - Ligar ou desligar "Implantado" troca o responsável na hora.
  - **Exceção: os marcos** continuam sob controle do CS, inclusive na
    implantação.
  - Vale para: Contatos, Meu painel, Health Score da carteira, Flags, aviso de
    NPS, CRM → Clientes, Dashboard CRM, NPS, Projetos e Controle de Marcos.
    Não muda: Churn, App Personalizado, Radar, API externa, Clientes por fase,
    Migração e Equipe.
- **Cliente em Ongoing é sempre implantado.** Ao criar ou
  salvar um cliente em Ongoing, o backend marca "implantado" sozinho (com
  data, quem e registro na auditoria). O switch fica travado em "Sim" em
  Ongoing; pra desmarcar, a fase de vida tem que voltar pra Onboarding. Em
  Onboarding o switch é livre.
- **Implantação e Migração são processos paralelos e independentes**, não um
  sub-estágio um do outro. Um cliente pode estar em qualquer etapa de
  relacionamento e, paralelamente, ter ou não um processo de Migração.
- **Nunca duplicar cliente**: o cadastro em `clientes` (por ID Central) é a
  fonte única. Se o mesmo cliente está em Implantação e também tem Migração,
  ele aparece nos dois controles — é o mesmo registro, não dois. Criar
  cliente com ID Central já existente é bloqueado.
- Um processo de Migração nasce como subcoleção do cliente
  (`clientes/<id>/migracoes/<id>`), nunca como uma entidade de cliente
  separada.
- **Terminologia**: quando o cliente pede uma migração, nasce um *processo*
  de migração — nunca chamar isso de "tentativa" na interface. Se
  cancelado, o processo "ficou cancelado" (não foi "só uma tentativa"); se
  concluído, é um processo que chegou ao fim.
- **Uma migração ativa por vez** por cliente; as anteriores ficam no
  Histórico (ver "Controle de Migração"). Migração **nunca cria cliente**: é
  sempre adicionada a um cliente já cadastrado.

## Meu painel (2026-12-08; unificado em 2026-12-14) — tela inicial

Tela inicial depois do login (`/`), primeiro item do menu lateral; o logo e
o "Central CRC" do topo levam a ela. Personalizada para o usuário logado.

**Desde 2026-12-14 (decisão da usuária): separado por pergunta, não por
tipo de informação.** "Quem da minha carteira precisa de atenção?" → a lista
única **Minha carteira**, uma linha por cliente. "Quando vencem minhas
tarefas?" → aba **Semana**. Saíram do Meu painel:
a fila "Fazer hoje" (cartões Tarefas e Avisos), o painel "Meus clientes" da
Etapa 1 e os painéis laterais de contatos, queda de URs e Health Score
(contatos e URs continuam no Dashboard; o de Health ficou sem uso no código,
a apagar depois). A "Minha rotina" do kanban antigo não será migrada.

- **Saudação:** "Bom dia" (até 11h59) / "Boa tarde" (até 17h59) / "Boa
  noite" + primeiro nome, pela hora de São Paulo; abaixo, a data por extenso
  ("Terça-feira, 8 de dezembro"). Botão "+ Nova tarefa" abre o modal de
  tarefa (prazo obrigatório; responsável = o usuário logado).
- **Faixa de indicadores** (uma linha fina, com divisórias; só contam):
  **Tarefas hoje** (as minhas abertas que vencem hoje + as atrasadas, com ou
  sem cliente; "N atrasadas" em destaque) · **Flags abertas** · **Contato em
  dia** (% da carteira ativa com contato dentro do prazo — a mesma métrica
  "em dia" da tela de Contatos) · **Health médio** (dos clientes com score,
  na cor da faixa) · **Queda de URs** (clientes com queda de 5% ou mais) ·
  **Pendências** (churn sem motivo/boleto). Fica nas duas abas, como o "+
  Nova tarefa". **"Tarefas hoje" abre a aba Semana** rolando até "Hoje". Os
  outros **filtram a Carteira** (Contato em dia = contato vencido; Health
  médio = Health vermelho); clicar de novo limpa; se eu estiver na Semana,
  o clique volta para a Carteira já com o filtro aplicado.
- **Abas "Semana | Carteira"** logo abaixo da faixa. **Semana vem primeiro e
  é a que abre por padrão** (pedido da usuária); a escolha fica guardada no
  navegador.
- **Carteira:** clientes **ativos** em que sou o **responsável principal**
  (implantador na implantação, CS depois; ver "Responsável principal"). Pelo
  id do usuário; cliente sem vínculo de id, pelo nome. Entram também os **meus
  cancelados com churn incompleto** (só pela pendência; sem contato/URs/Health
  e sem "+ Tarefa"), pela mesma regra. Cliente em implantação sem implantador
  não entra no painel de ninguém; a pendência de churn dele fica só na página
  de Churn. **Tarefas não seguem a carteira:** as minhas aparecem na Semana e
  nos contadores, mesmo em cliente de outra pessoa.
- **Tabela única, paginada e ordenável** (2026-12-14, substituiu o "Precisa
  de atenção" com top 10 + "Ver carteira completa" e o switch Urgência |
  Tempo). Título **"Minha carteira · N"**. Todos os clientes da carteira na
  mesma tabela; quem não tem **exceção** (tarefa atrasada ou que vence hoje,
  flag aberta, churn pendente, Health na faixa vermelha, queda de URs de 5%
  ou mais, ou contato vencido não adiado) fica em tom discreto ("em dia").
  Busca por nome (ignora acento e maiúscula) e os filtros da faixa valem
  para a **carteira inteira**, não só para a página.
- **Paginação** no rodapé da tabela: **"Mostrar: 10 | 20 | 40 | 100"**
  (padrão 10, guardado no navegador), "1–10 de 44 clientes" e anterior /
  números / próxima. Filtro, busca e mudança de ordem **voltam para a
  página 1**.
- **Tabela** (Tabela padrão do sistema): **Urgência | Cliente | Último
  contato | Health | URs 30d | Atenção**. Todas menos Atenção **ordenam** ao
  clicar no cabeçalho (segundo clique inverte); a ordem escolhida fica
  guardada no navegador. **Padrão: Urgência.** "Tempo" (o antigo switch) é
  ordenar por **Último contato** (quem salvou "Tempo" antes abre nessa
  ordem). Os rótulos ficam só no cabeçalho.
  - **Urgência:** posição do cliente no **ranking da carteira inteira**
    (1º, 2º, 3º…) pela nota (ver "Nota de urgência" abaixo); empate pelo
    tempo (nunca contatado primeiro, depois maior dias/prazo). **Todo cliente
    tem posição, inclusive nota 0** (2026-12-15): ordenar a coluna ao
    contrário mostra primeiro quem está melhor. A posição é **fixa**: ordenar
    por outra coluna, filtrar ou buscar não muda o número. **Tooltip:** a nota e os fatores que somaram
    ("Nota 45: tarefa atrasada +20 · contato vencido +25"), com "(Black
    Flag: pesa só a flag)" quando houver flag preta. Os fatores vêm do
    backend (`meu_painel_sql.fatores_urgencia`, campo `urgencia_fatores`).
  - **Cliente:** nome completo (quebra a linha, abre a Ficha) e, embaixo,
    "Fase · meu papel" (CSM ou implantador).
  - **Último contato:** "há Nd" / "hoje" / "nunca". Vermelho se passou do
    prazo do grupo; âmbar se faltam 2 dias ou menos ou se nunca houve
    contato; neutro em dia; adiado = "adiado até dd/mm" em cinza.
  - **Health:** selo com o número, na cor da faixa (Configurações > Health
    Score). **Sem score = "—"**: o score parte de 100 e só desconta os
    fatores com dado, e o fator flags sempre tem valor; por isso conta como
    score só quando há pelo menos um fator além de flags (antes, cliente sem
    medição aparecia com 100).
  - **URs 30d:** variação das URs atualizadas em 30 dias. Queda de 20% ou
    mais vermelho, queda menor âmbar, estável neutro, alta verde; sem
    medição = "sem medição".
  - **Atenção:** selos **só das exceções** — "tarefa atrasada Nd" (ou "N
    tarefas atrasadas · Nd", vermelho), "tarefa hoje" (âmbar), "flag <nível>
    Nd" (cor pela gravidade: amarela, vermelha, preta) e "churn sem
    motivo/boleto" (âmbar). Contato, Health e URs não são selos (são as
    colunas). À direita, as ações **"+ Tarefa"** (abre o modal **Nova
    tarefa** com o cliente fixo — desde 2026-12-14, a pedido da usuária, no
    lugar do formulário curto na célula) e **contato** (o mesmo
    botão da tela de Contatos, com nota e desfazer; sem o ponto de status,
    que a coluna já mostra) — aparecem no hover da linha e ficam sempre
    visíveis no foco do teclado e em tela de toque.
  - **Expandir** (clique na linha): minhas tarefas abertas do cliente (por
    prazo), cada uma com concluir (checkbox → Finalizar com Concluída
    marcada), abrir e o menu **Prazo** (Hoje / Amanhã / Escolher data); a
    flag aberta (abre a tratativa); o último contato (quem e nota);
    "Completar churn" quando houver; "Abrir Ficha".
- **Nota de urgência** (base da coluna Urgência): de 0 a 100 (soma limitada a 100):
  tarefa atrasada 20 · flag amarela 10, vermelha 25, preta 25 · contato
  vencido até 25 (proporcional a dias/prazo, cheio com 2× o prazo; nunca
  contatado = 25) · queda de URs até 15 (a partir de 5%; cheio com 20%) ·
  Health na faixa vermelha 15 · churn pendente 10. **Regra da Black Flag:**
  com flag preta aberta, contato vencido, queda de URs e Health baixo **não
  somam** (a flag já representa o problema) — só a flag e a tarefa
  atrasada; selos e colunas continuam aparecendo. Empate pelo tempo.
  **Tarefa urgente** (2026-12-14) atrasada ou que vence hoje soma **+10**
  além dos 20 da tarefa atrasada (também com Black Flag); o selo vira
  **"tarefa urgente"** no lugar de "tarefa atrasada"/"tarefa hoje".
- **Aba Semana** (2026-12-14): só as **minhas tarefas abertas**
  (responsável = eu), sem colunas de Health, URs ou contato. Usa as tarefas
  que a tela já carrega e a nota de urgência da carteira (sem requisição
  nova).
  - **Duas colunas:** à esquerda (mais larga) **"Hoje"** — bloco
    **"Atrasadas"** primeiro (todas, inclusive sem cliente; em vermelho,
    "Atrasada há N dias"), depois **"Vencem hoje"**; o título mostra "· N
    atrasadas". À direita **"Próximos dias"** —
    Amanhã, depois um bloco por dia até domingo (só os dias com tarefa),
    **"Próximas"** (depois de domingo, por dia, recolhido) e **"Sem prazo"**
    (recolhido). Num domingo, "Amanhã" (segunda) entra nos próximos dias e
    o resto vai para Próximas. Em tela estreita as colunas empilham (Hoje
    primeiro).
  - **Por cliente** dentro de cada dia: nome do cliente pequeno como
    subtítulo (abre a Ficha). Tarefas sem cliente ou de cliente fora da
    minha carteira ficam em **"Sem cliente / outros clientes"**, no fim do
    dia.
  - **Ordem dos grupos** (2026-12-14): quem tem tarefa atrasada primeiro;
    depois a urgência da tarefa mais urgente do grupo (urgente > alta >
    normal); depois o maior atraso; depois a nota de urgência da Carteira
    (mais crítico sobe); depois o nome. Dentro do grupo: atrasadas, depois
    urgência, depois prazo.
  - **Ações** (no hover; visíveis no foco do teclado e no toque): concluir
    (checkbox → Finalizar com Concluída marcada; a tarefa fica riscada um
    instante antes de sair), **Abrir** (detalhes) e **Prazo** (Hoje /
    Amanhã / Sexta / Escolher data). Mudou o prazo, a tarefa vai para o dia
    novo e os indicadores atualizam, sem recarregar a página. Sem arrastar
    entre dias (opcional, não feito).
  - **Ajustes CS, Etapa 1 (2026-12-14):** no topo de "Hoje", a linha
    **"Também pedem atenção: N clientes →"** (clientes da carteira com
    motivo de atenção que não é tarefa: flag, contato vencido, queda de
    URs, Health vermelho, churn pendente; some com N = 0) abre a Carteira
    na ordem de urgência. No bloco Atrasadas, **"Mover todas para…"** (Hoje
    / Amanhã, com confirmação). Cliente com uma tarefa só na seção não
    vira grupo: o nome aparece no card. **Concluir com um clique** no
    checkbox, com aviso e **"Desfazer"** por alguns segundos.
  - **Selo "tarefa atrasada" / "tarefa hoje" da Carteira** é clicável: abre
    a Semana com os grupos daquele cliente destacados e rolados à vista
    (abre "Próximas"/"Sem prazo" se as tarefas dele estiverem lá).
- Rota `GET /api/meu-painel/carteira` (`meu_painel_sql.carteira`), só
  leitura, uma requisição para a lista toda; dispara antes a rotina diária
  do Health, como a Ficha.
- **Pendência:** a tela de contatos ainda monta a carteira **só pelo nome**
  (csm_nome/implantador_nome); deve passar a usar o mesmo critério da
  carteira (id do usuário, nome como alternativa).

## Dashboard

Acesso rápido às três grandes áreas: Controle de Implantação, Controle de
Migração e Ferramentas Auxiliares. Desde 2026-12-08 fica em `/dashboard`
(a tela inicial passou a ser o Meu painel).

**Indicadores (2026-12-16, primeira versão, vai sendo ajustada):** seis
cards no topo, no lugar dos 4 tiles antigos (implantação/migração ativos,
veículos migrados, marco atrasado). Cada card: título com a meta, número
grande, variação %, linha de evolução com a meta tracejada (passar o mouse
mostra o ponto) e mini-indicadores. Faixa no topo: verde bate a meta,
laranja não bate. Dado de `GET /api/dashboard/indicadores`
(`indicadores_dashboard.py`, cache de 5 min); um card com erro não derruba
os outros. Só lê o que já existe — nada novo é gravado.

| Card | Valor | Meta | Evolução | Mini-indicadores |
|---|---|---|---|---|
| Cobertura de base mensal | % dos clientes ativos com contato "falei" no mês até hoje | Configurações de contatos (cobertura mensal) | dia a dia no mês | Hoje; Semana (meta semanal) |
| TTFV médio | média dos últimos 12 meses (regra do Dashboard de Implantação) | 14 dias | média de 12 meses no fim de cada mês | Dentro da meta (%); Clientes medidos |
| Health score médio | média dos scores calculados pelo sistema no dia mais recente completo | verde do Health Score (80) | dia a dia, 90 dias | média por fase (com a meta da fase, se houver) |
| Red flags | red flags abertas agora (clientes ativos) | < 10 | degraus: um ponto só quando o total muda (ver abaixo) | Yellow e Black abertas, com % |
| Tempo de migração | média (fim − início) das migrações finalizadas nos últimos 12 meses | < 90 dias | média de 12 meses no fim de cada mês | veículos confirmados no SSX hoje / no mês / no ano |
| Tempo de implantação | média (entrada → switch "Implantado") dos últimos 12 meses | < 60 dias | média de 12 meses no fim de cada mês | Em implantação; Implantados no mês / no ano |

- Variação: contra 30 dias atrás; na cobertura, contra o mesmo dia do mês
  anterior; nos mini-indicadores de período, contra o período anterior igual
  (ontem, mês passado até o mesmo dia, ano passado até o mesmo dia). Verde =
  melhorou (para tempos e flags, cair é melhorar).
- **Red flags (regras do João, 2026-12-16):** a linha não repete valor por
  dia: ganha um ponto só quando entra ou sai uma red flag (abertura,
  encerramento ou mudança de nível) e o último valor segue até "agora".
  Começa em 16/12/2026 14:45 (reset; antes disso não aparece). A % do número
  e a de Yellow/Black comparam com o início do mês; no mês do reset, com o
  valor do reset (por isso começou em 0%). Sem base (começou com 0), mostra
  "—". Tudo sai dos eventos das flags (`flag_eventos`, com data e hora); flag
  nunca é apagada, então dá pra reconstruir qualquer momento a partir de
  agora. Clicar no número (red) ou nos quadros Yellow/Black abre na hora a
  lista dos clientes (as listas já vêm na resposta da API): cliente,
  IdCentral, aberta em, há quantos dias, responsável, status e problema;
  clicar na linha abre a Ficha (sai do Modo TV, se estiver nele).
- Dia de health com menos da metade do volume normal (rotina diária não
  rodou inteira, só fichas abertas) fica fora da linha e do valor.
- Metas de red flags, migração e implantação ainda são fixas no código
  (`META_*` em `indicadores_dashboard.py`); as outras vêm das Configurações.
- Cliente cancelado (churn) não entra em cobertura nem em flags.
- A tela tem só os seis cards. Em 2026-12-23 saíram "Flags de atenção · sua
  carteira", "Veículos por status (Migração)", "Seus clientes sem contato" e
  "Seus clientes com queda de URs".
- O gráfico fica sempre dentro do quadro, em qualquer zoom do navegador (a
  altura é travada pela grade; o que passar da borda é cortado, e a dica do
  ponto não sai do quadro).
- **Modo TV** (botão no topo da tela): só os seis cards, em tela cheia do
  navegador e por cima de tudo (menu lateral e barra do topo somem), numa
  grade 3×2 que cresce com a janela. Atualiza sozinho a cada 5 min. Esc ou
  "Sair do Modo TV" (aparece ao mexer o mouse; parado, o cursor some) voltam.
- **Modo noturno** (botão ao lado do Modo TV e na barra do Modo TV): alterna
  o tema claro/escuro do app inteiro, o mesmo da barra do topo.

## Padrão dos dashboards das áreas

Desde 2026-12-28, Implantação, Onboarding, Ongoing, Migração e CRM seguem a
mesma ordem: indicadores no topo (rótulo, número e uma linha de apoio), depois
painéis com números secundários, tabelas e gráficos. Indicador clicável abre a
lista; linha de tabela de clientes abre a Ficha. O Dashboard inicial (TV) tem
visual próprio e fica fora do padrão.

## Dashboard de Ongoing (`/ongoing/dashboard`)

Desde 2026-12-23, três indicadores com as mesmas contas do Dashboard inicial, só
com clientes ativos em Ongoing (cache de 5 min). Visual no padrão dos dashboards
das áreas. Só o Health tem gráfico (evolução de 90
dias com a meta tracejada), dentro do próprio card:

- **Cobertura de base total:** % dos clientes ativos em Ongoing (de todos os
  CS) com contato "falei" no mês até hoje. Meta = cobertura mensal das
  Configurações de contatos. Apoio: "X de Y clientes" e a meta.
- **Health score médio:** média dos scores do dia mais recente completo dos
  clientes que estavam em Ongoing nesse dia. Meta = a da fase Ongoing nas
  Configurações do Health; sem ela, o verde (80). Apoio: clientes
  medidos e a meta.
- **Red flags:** red flags abertas agora, com Yellow e Black embaixo. Clicar
  em qualquer um dos três números abre a lista de clientes. Sem meta: a de < 10 vale
  para a base inteira.

## CRM

Novo grupo no sidebar, com 3 sub-telas (`/crm/dashboard`, `/crm/clientes`,
`/crm/churn`). Visão de cliente que cruza todos os estágios de uma vez (ao
contrário de Implantação/Migração, que olham só o processo específico).

- **Dashboard CRM** (`/crm/dashboard`): visão geral de TODOS os clientes
  ativos, independente da fase. Dado vem de `/api/dashboard-crm`
  (`clientes_sql.estatisticas_dashboard_crm`, cache de 5 min). Desde
  07/12/2026 mostra:
  - **Tiles:** Clientes ativos, Valor total em contrato e Ticket médio
    (valor em contrato ÷ clientes ativos; "–" sem clientes).
  - **Carteira por fase:** um bloco por fase (Implantação, Onboarding,
    Ongoing), largura proporcional à quantidade, com o número e o "% da
    carteira". Em implantação conta como Implantação e sai de Onboarding.
  - **Carteira por CS:** barra por responsável principal dividida nas 3 fases
    (top 8), igual ao filtro "Responsável" da CRM → Clientes: durante a
    implantação, o implantador. Os clientes em implantação sem implantador
    formam a linha "Sem implantador".
  - **Carteira por Comercial:** barra de uma cor por comercial (top 8).
  - Clientes **sem CS** (CS do cadastro vazio) ou **sem comercial** não
    entram nos rankings: viram um aviso amarelo no topo do card, com "Ver
    clientes".
  - **Mapa por estado:** abas Todas (padrão, lembrada entre aberturas),
    Implantação, Onboarding e Ongoing; bolhas na cor da fase. Ao lado, o
    total, em quantos estados, os 6 estados com mais clientes (com %) e
    quanto somam os demais.
  - Todo clique (fase, CS, comercial, aviso, bolha, estado da lista) abre a
    CRM → Clientes já filtrada. A lista de Clientes ganhou o filtro "Sem
    comercial", como já havia o "Sem CSM".
- **Clientes** (`/crm/clientes`): lista única com todos os clientes de
  qualquer estágio (reaproveita `/api/clientes`, já usado por outras telas) —
  nome, IdCentral, CS responsável, Comercial responsável e etapa atual, com
  busca por nome/IdCentral e filtro por etapa/CS/Comercial. Clicar na linha
  abre a Ficha do cliente (mesma função `irParaFicha` das outras listas).
  Onboarding e ongoing aparecem aqui só como o nome da etapa — ainda não têm
  um controle próprio (equivalente ao Controle de Implantação) por trás; ver
  decisão acima e `docs/HISTORICO_DECISOES.md`.
  Em React desde 17/12/2026, com os mesmos filtros, colunas e ordenação
  (clicar no cabeçalho; sem coluna escolhida, a ordem que vem da API). Os
  filtros ficam guardados ao sair e voltar, até recarregar a página. A
  tabela passou a mostrar a contagem ("N de M clientes"), como as outras
  tabelas padrão. O "+ Adicionar cliente" não aparece para o perfil
  Visualização (que não pode salvar o cliente). O modo "Transferir
  responsável" (botão ⇄, que mostra os checkboxes) continua só para admin e,
  desde 23/12/2026, é igual em Ongoing → Clientes em Ongoing.
- **Churn** (`/crm/churn`): lê só do banco (tabela `cliente_churn`, sem
  cache) desde 06/12/2026. Até essa data juntava também a aba "CHURNS" da
  planilha de CS; a aba foi importada uma vez para o banco, cada linha como
  cliente cancelado (ID central provisório `churn-planilha-<linha>`,
  registrado por "Importação da aba CHURNS"; ver
  `docs/HISTORICO_DECISOES.md`). A planilha não é mais lida pela tela:
  cancelamento novo se registra pela Ficha. Cliente com churn sai das listas e contagens de cliente ativo
  (Controle de Implantação, listas de fase, CRM → Clientes, Dashboard CRM,
  cards de Implantação, carteira na Equipe); a busca global e a Ficha
  continuam achando ele. O churn é registrado pela Ficha (ver "Registro de
  churn (cancelamento)" abaixo).

  **Tela em React desde 06/12/2026** (piloto da Fase 3,
  `docs/PLANO_MIGRACAO_REACT.md`), com gráficos Recharts (tooltip ao passar
  o mouse). Busca os dados de novo toda vez que abre.
  - **Filtros** (revistos em 11/12/2026):
    - **Período** num controle só: atalho (Mês atual, Últimos 3/6/12 meses,
      Esse ano, Ano passado, Tudo) e o intervalo "de mês/ano até mês/ano",
      sempre coerentes (escolher o atalho preenche o intervalo; mexer no
      intervalo acha o atalho ou vira "Personalizado"). Atravessa a virada
      do ano (em janeiro, "Últimos 3 meses" = nov–jan). Padrão: Esse ano
      (até dezembro, para as saídas previstas aparecerem).
    - **Na barra (desde 11/12/2026, Etapa 2 da tabela padrão):** Cliente
      (busca), Fase, Persona e **Pendência** (novo: sem motivo ou boleto da
      Ficha, só sem motivo, só sem boleto, antigos da planilha — os mesmos
      recortes dos links do aviso de pendências).
    - **No funil da coluna da tabela:** **Motivo, CSM, Vendedor e Tempo de
      casa** saíram da barra e ficam no ícone de funil do cabeçalho da
      coluna. O painel tem busca, a lista de valores com a contagem no
      período e "Limpar"; é escolha única: clicar num valor já aplica e
      fecha. Esc, clique fora, rolar a página ou redimensionar fecham. O
      funil fica preenchido quando a coluna está filtrada. O filtro do funil
      vale para a tela inteira (KPIs, gráficos e tabela), como antes, e
      aparece nos filtros ativos do topo.
    - **Opções:** Motivo usa as mesmas categorias do gráfico (os da lista,
      "Não informado" e "Sem motivo"). As opções vêm com a contagem no
      período e só com quem tem cancelamento nele; quem está selecionado
      continua na lista, com 0. Campo vazio aparece como "Sem valor" e
      também é filtrável. Tempo de casa usa as faixas 0–3, 3–6, 6–12,
      12–24, 24+ meses (também liga pelo gráfico).
    - **Filtros ativos:** linha com um chip removível por filtro diferente
      do padrão e "Limpar filtros" (volta para Esse ano, sem filtro).
    - **Na URL:** período e filtros ficam na query string
      (`/crm/churn?periodo=ultimos3&motivo=…`; intervalo à mão =
      `?de=AAAA-MM&ate=AAAA-MM`; padrão = sem query). Atalho vai pelo
      nome, então um link de "Últimos 3 meses" recalcula no dia em que é
      aberto. Um link traz a mesma visão, e voltar da Ficha (Voltar do
      navegador, da lateral ou "Clientes" do breadcrumb) mantém os filtros.
  - **KPIs** (revistos em 11/12/2026): 4 cartões, cada um com um ⓘ que
    explica o número (o antigo parágrafo acima dos KPIs saiu; o texto dele
    está nos ⓘ):
    - **Cancelamentos** (saídas até hoje; "+N previstas (ainda não
      contam)" quando há saída futura).
    - **Taxa de churn** (ver abaixo).
    - **Receita mensal perdida** (antes "Valor total dos boletos"): soma
      do boleto mensal de quem cancelou; "N sem boleto (contam R$ 0)".
    - **Tempo médio de casa**, com "Mais antigo: nome · N meses" como linha
      do cartão (deixou de ser cartão próprio).
    - **Comparação:** cada cartão mostra a variação (seta, ±, %, "vs
      <período>") contra o período anterior de mesmo tamanho e, se o
      período tiver menos de 12 meses, contra o mesmo período do ano
      anterior. Contagens comparam até o mesmo dia (em 06/12, "Esse ano" =
      01/01–06/12 contra 01/01–06/12 do ano anterior), com os mesmos
      filtros. Subir é piora (vermelho) em cancelamentos, taxa e receita;
      tempo de casa não tem cor de bom/ruim. "Tudo" não tem comparação.
  - **Pendências** (aviso acima dos KPIs): "N cancelamentos sem motivo · M
    sem boleto", contando **só os registrados pela Ficha** (sem motivo da
    lista; boleto não informado — boleto R$ 0 conta como informado), no
    período e nos filtros atuais, inclusive saídas previstas. Os antigos
    importados da planilha não acendem o aviso (são histórico): aparecem só
    no ⓘ ("Além disso, N antigos da planilha…") e continuam filtráveis.
    Clicar liga o filtro **Pendência** (chip, URL, tira a taxa). Na
    tabela, o que falta aparece sempre como selo na linha ("Sem motivo",
    "Sem boleto").
  - **Taxa de churn** = cancelados no período ÷ base ativa no início do
    período (rota `/api/churn/base-mensal`), com a média das taxas mensais.
    Base no início do mês = clientes com entrada antes do mês e sem
    cancelamento, ou com saída no mês ou depois; cliente sem data de
    entrada conta desde sempre (a tela diz quantos). A taxa só aparece com
    o período inteiro a partir do **corte: jan/2025**, confirmado em 23/12/2026 (antes
    dele, só a contagem, com aviso; vale também para "Últimos 12 meses" e
    "Ano passado") e sem filtro de cliente, tipo, tempo de casa, CSM,
    vendedor ou persona
    (a base é a carteira inteira). Com filtro de **motivo** a taxa aparece
    como a **fatia da taxa total** causada por ele ("Taxa de churn · só
    <motivo>", cancelados por esse motivo ÷ base inteira; as fatias somam a
    taxa total). Mês em andamento = parcial:
    entra na taxa do período e no gráfico (com aviso), mas fica fora da
    média mensal, que é só dos meses fechados. A **comparação** da taxa é
    pela média mensal de cada período, por mês inteiro (a fórmula não
    muda); "Mês atual" não tem mês fechado e fica sem comparação ("Sem
    comparação: o período não tem mês fechado"); período anterior antes do
    corte mostra "sem base antes de <corte>".
  - **Saída futura** ("cancelamento anunciado"): aparece na tabela com
    "(prevista)", mas não conta em KPI, gráfico nem taxa até a data chegar.
  - **Gráficos** (reorganizados em 11/12/2026), em duas seções:
    - **Tendência:** um cartão largo com abas Cancelamentos (padrão),
      Receita perdida (soma dos boletos) e Taxa, uma medida por vez, cada
      uma no seu eixo. Meses do período; período com menos de 12 meses
      mostra os 12 últimos até o fim dele. **Clicar num mês** filtra a tela
      só por ele; clicar de novo volta ao período de antes.
    - **Perfil dos cancelamentos:** **Motivo** em destaque (cartão maior;
      uma barra por motivo da lista, do maior para o menor, mais "Não
      informado" para os importados sem motivo e "Sem motivo" para os da
      Ficha ainda sem motivo da lista — o mesmo termo no gráfico, no filtro,
      nos chips, no selo da tabela, no aviso e na aba Churn da Ficha; link
      antigo com `motivo=Sem categoria` é lido como "Sem motivo"), Tempo de casa e **Fase** empilhados ao lado do
      Motivo; embaixo, em linha, Persona, **Comercial** e **CSM**. Fase
      mostra sempre Implantação, Onboarding e Ongoing, nessa ordem (o filtro
      e o chip também se chamam "Fase"; na URL continua `tipo=`).
      Implantação só aparece nos registros feitos pela Ficha: os antigos da
      planilha só têm Onboarding/Ongoing.
    - **Clicar numa barra** liga o filtro dela na tela inteira (KPIs,
      tendência, tabela, outros gráficos); clicar de novo tira. Cada
      gráfico de barras ignora o próprio filtro (mostra todas as barras e
      destaca a escolhida: as outras esmaecem, a escolhida ganha contorno e
      "✓").
    - **Teclado:** cada gráfico é uma parada do Tab; setas, Home e End
      andam entre barras/meses; Enter ou Espaço escolhem. Abas da
      tendência com setas.
    - A aba da tendência fica na URL (`?tendencia=taxa`), mas não conta
      como filtro.
  - **Tabela "Clientes cancelados":** contagem "N cancelamentos · M
    previstas" acima. Colunas: Cliente (Fase e Persona como etiquetas
    embaixo do nome), Saída (selo "Prevista" se futura), Tempo de casa,
    Motivo, CSM, Vendedor e Boleto (R$ 0 aparece como "R$ 0,00").
    - **Selos de pendência:** "Sem motivo"/"Sem boleto" em âmbar nos
      registros da Ficha; nos importados da planilha, "Não informado"/"Sem
      boleto" em cinza (histórico).
    - **Completar:** aparece sempre nas linhas da Ficha com pendência (não
      só com o filtro ligado) e abre a aba Churn da Ficha; o perfil
      Visualização não vê o botão (só a seta ›).
    - **Linha expansível:** a seta à esquerda mostra Entrada, Registrado
      por e os textos preenchidos (Detalhe do motivo, Motivo Cliente / CSM /
      Financeiro / Comercial) ou "Sem detalhes registrados." Clicar no resto
      da linha (ou Enter) abre a Ficha.
    - **Ordenação:** clicar no cabeçalho ordena (de novo inverte); vazios
      ficam no fim nos dois sentidos. Padrão: saída mais recente primeiro.
      A ordem fica na URL (`?ordem=boleto-desc`), sem contar como filtro.
    - Sem paginação: o cabeçalho fica fixo ao rolar a página.
  - **Exportar Excel:** exporta as linhas da tabela na ordem da tela pela
    rota `/api/churn/exportar`. Nome do arquivo com o período
    (`churns_2026-01_a_2026-12.xlsx`, `churns_2026-03.xlsx`,
    `churns_tudo.xlsx`) e `_filtrado` se há filtro além do período.

  Inspirada na tela Churn de outro projeto
  interno (ver `docs/HISTORICO_DECISOES.md`) — sem o botão de análise por IA
  nem edição de motivo/persona/boleto (que escreveriam na planilha), fora do
  escopo combinado nesta rodada.

### Registro de churn (cancelamento) — Ficha (2026-12-05)

- **Registrar (modal curto, 2026-12-07):** "⋯" do cabeçalho da Ficha →
  "Registrar cancelamento" (último item, vermelho). Não aparece pro perfil
  Visualização nem pra cliente já cancelado. O modal serve SÓ pra registrar:
  data de saída (padrão hoje) e motivo do cancelamento obrigatórios, fase
  automática e travada, e "Detalhe do motivo" (texto livre, opcional). Em
  React desde 16/12/2026 (mesmas regras; abre com o foco no motivo). O
  motivo é escolhido numa lista com os 12 motivos da aba CHURNS da planilha
  de CS (2026-12-06; antes era texto livre). Cancelamento registrado antes da
  lista fica "sem categoria" (o texto antigo foi para o detalhe) até alguém
  escolher o motivo ao editar. A **fase** ("tipo" na página Churn) é
  preenchida sozinha com a fase do cliente no momento do registro
  (Implantação se ainda está implantando, senão Onboarding/Ongoing) e não se
  edita. Ao salvar, a Ficha recarrega na aba Churn. Se o modal for chamado
  pra um cliente que já tem churn, vai direto pra aba Churn.
- **Aba Churn (2026-12-07; React desde 2026-12-22, `frontend/src/telas/ficha/churn/`):** só pra cliente
  cancelado, em primeiro lugar (antes de Visão geral), URL
  `/cliente/<id>/churn`. Cliente cancelado abre a Ficha nela quando nenhuma
  aba é pedida (vindo de uma lista ou `/cliente/<id>` sem segmento); uma aba
  pedida na URL é respeitada. Visual em tom de vermelho (aba, faixa de
  resumo, categoria do motivo); blocos por área neutros. De cima pra baixo:
  - aviso amarelo de pendências ("Falta: valor do boleto, motivo");
  - faixa de resumo: data de saída (futura: "Sai em … · faltam N dias"),
    fase no cancelamento, tempo de casa em meses (entrada → saída), CSM,
    comercial e valor do boleto;
  - motivo: categoria em destaque ("Sem motivo" se vazia) e o detalhe;
  - visão por área: Cliente, CSM, Financeiro, Comercial ("Não preenchido" +
    "Adicionar", que entra na edição com o campo em foco);
  - origem: se houver flag encerrada como "virou churn", "Veio de uma flag
    aberta em dd/mm/aaaa" com link que abre a flag;
  - rodapé: "Registrado por X em dd/mm/aaaa", **Editar** e **Desfazer
    cancelamento** (pede confirmação; cliente volta a ser ativo, a flag
    **não** reabre, a aba some e a Ficha vai pra Visão geral).
  **Editar** transforma a aba em campos (data de saída, motivo, detalhe, 4
  motivos por área, boleto) com Salvar/Cancelar; rascunho em memória, sair
  da aba com alteração não salva pede confirmação. Salva pela mesma rota do
  modal (`PUT /api/clientes/<id>/churn`). Perfil Visualização só vê, sem
  botões nem "Adicionar".
- **Tag do cabeçalho:** "Cancelado em dd/mm/aaaa" (tooltip com fase e
  motivo) leva direto pra aba Churn, sem menu. Cliente cancelado não mostra
  o "Sinalizar" da flag.
- **Flags:** registrar o cancelamento encerra a flag aberta como "virou
  churn". Ao encerrar uma flag com o desfecho "Virou churn" (Ficha ou página
  Flags), o modal de cancelamento abre em seguida (só se o cliente ainda
  está ativo); dá pra fechar sem registrar.
- **Histórico da Ficha** (origem "Churn"): "Cancelamento registrado (saída
  em dd/mm/aaaa)", "Cancelamento editado" (só os campos que mudaram) e
  "Cancelamento desfeito — cliente voltou a ser ativo".
- **Cancelado nunca está atrasado** (2026-12-05): some a tag "Atrasado", o
  alerta e o segmento vermelho do Progresso, o bloco de motivo de atraso e o
  prazo/atraso dos marcos na aba Onboarding. Nos dashboards, o cliente
  cancelado sai do que é situação atual: objetivos atrasados e pendentes,
  clientes sem objetivo, impedimentos ativos e "clientes mais atrasados",
  alerta de ativação (30 dias sem valor percebido), envelhecimento da
  carteira, flags do painel inicial e migrações ativas/em andamento. O que
  ele já concluiu continua nas métricas de histórico (objetivos concluídos,
  tempos, impedimentos resolvidos, tempo médio de implantação, iniciadas no
  período, veículos migrados). Tarefas do cliente cancelado seguem normais
  (com atraso e aviso). Desfazer o cancelamento traz tudo de volta.

## Ficha do cliente — navegação (2026-12-04)

- **Lateral só com navegação global**, igual em todas as telas: abrir um
  cliente não muda a lateral. Fica destacada a lista de onde a Ficha foi
  aberta (Ficha aberta por link direto = CRM → Clientes), e o "Clientes" do
  breadcrumb volta pra essa lista. Não há mais o bloco "Contexto
  operacional" nem o "Voltar" da lateral na Ficha.
- **Cabeçalho:** nome, IdCentral e tags; lápis (editar cadastro); **"⋯"**
  (mais ações: Copiar link da ficha, Copiar IdCentral e, por último e em
  vermelho, "Registrar cancelamento" — ver "Registro de churn" acima); **"Adicionar"** (Nova tarefa, Adicionar acontecimento,
  Iniciar migração — só sem migração ativa, Novo projeto). "Adicionar" não aparece pro
  perfil Visualização. Item que ainda não funciona não aparece.
- **Abas, um nível só** (dentro de uma aba não há outras abas, só filtros e
  troca de visualização), nesta ordem (etapa 6): Visão geral ·
  Implantação (só quem tem implantação) · Onboarding (os 5 marcos; quem usa
  marcos) · Ongoing (quando o cliente for pra Ongoing — ainda não existe,
  oculta) · Migração (quem tem ou teve) · Projetos (todo cliente
  cadastrado, com a contagem de ativos: "Projetos (2)" — ver seção
  "Projetos do cliente") ·
  Histórico · Financeiro · Informações. Máximo de 9 abas.
- **Barra de abas:** formato de aba de navegador (a usuária preferiu ao
  estilo só-texto com sublinhado), padding reduzido: ~97–123px por aba (as
  9 cabem em 1366px com a lateral aberta). Se não couberem, as últimas vão pro menu **"Mais ▾"** no fim
  da barra; com a aba ativa lá dentro, o botão mostra o nome dela.
  Recalcula ao mudar a janela ou abrir/recolher a lateral.
- **URL por aba:** `/cliente/<IdCentral>/<aba>` (`visao-geral`,
  `informacoes`, `implantacao`, `onboarding`, `ongoing`, `migracao`, `projetos`,
  `financeiro`, `historico`); `/marcos` (antiga) abre Onboarding. Voltar do
  navegador troca de aba. A regra de quais abas aparecem existe no servidor
  (`_abas_ficha_do_cliente`, app.py) e no JS (`abasFichaDoCliente`) —
  mudar as duas juntas.
- **Histórico:** seletor [Timeline | Detalhado].
  - *Timeline:* "Caminho do cliente", com filtro de Tags.
  - *Detalhado:* história completa — acontecimentos registrados,
    automáticos de migração, chamados/atendimentos do SSXDesk, avaliações
    NPS da Wootric e notas — em formato chat: mais antigo em cima, mais
    recente embaixo, abrindo já no fim. Ocupa a altura da janela e só a
    lista rola. Caixa de escrita fixa no rodapé (1 linha, cresce até ~5):
    [Registrar acontecimento] (abre o modal com o texto digitado na
    descrição) e [Salvar nota] (Ctrl+Enter). Filtros numa linha só, junto
    do [Timeline | Detalhado] (2026-12-15): tipo com contador — Tudo ·
    Equipe · Acontecimentos · Notas · Tarefas · Outras áreas. "Equipe" =
    acontecimentos + notas; "Acontecimentos" = registrados + automáticos;
    "Outras áreas" = chamados e atendimentos do SSXDesk, ocorrências do
    Radar e NPS; Tudo = Equipe + Tarefas + Outras áreas (os números fecham).
    Select "Suporte: todos / Chamado / Atendimento / Acontecimento
    registrado" só em Tudo ou Outras áreas **e** quando o cliente tem
    registro do Suporte (escondido, não filtra). Setor (Todos, CS =
    CS+Implantação+Migração, Treinamento, Suporte, Comercial, Financeiro,
    NPS), Tags (mesmo filtro da Timeline), **Período** (todo o período,
    30 dias, 90 dias, este ano — só no Detalhado), Atualizar e ⓘ. Os
    filtros ficam guardados enquanto a Ficha for do mesmo cliente e voltam
    ao padrão ao trocar de cliente. O cabeçalho do cliente é igual em todas
    as abas.
  - *Lista* (2026-12-15): acontecimento e nota mantêm cartão e balão; a
    descrição do acontecimento mostra até 2 linhas (clique abre inteira).
    A data sai do cartão (o divisor do dia já mostra; o de hoje diz
    "Hoje, dd/mm/aaaa"); onde há hora (notas, tarefas) a hora fica.
    Acontecimento tem hora (`registrado_em`, 2026-12-15) e entra nessa
    ordem junto das notas. No modal, "Data e hora": a hora é opcional e
    vem com a hora atual ao criar (ao transformar uma nota, a hora da
    nota); dá para mudar ou apagar, também ao editar. Sem hora (apagada ou
    acontecimento antigo), fica no topo do dia; se veio de nota e não tem
    hora, vale a da nota.
    Tarefas e Outras áreas viram **uma linha compacta**, sem borda:
    etiqueta da área, resumo, responsável e a ação de sempre (abrir
    tarefa, "Ver e comentar"); chamados, atendimentos e NPS abrem a
    descrição ao clicar. Dois ou mais atendimentos de chat do mesmo dia
    viram "N atendimentos de chat" (abre ao clicar); chamados não agrupam
    e o contador soma cada atendimento. Ocorrência do Radar mostra só
    etiqueta, participantes e nota (lidos do texto: depois de
    "Participantes:" e de "NOTA:" até "Relatório"; nota vazia = "Sem
    nota"; fora desse formato, tipo + começo da descrição); o número fica
    no `title` da linha e no modal, com um "#" só; o relatório completo
    continua em "Ver e comentar".
  - *Tarefa* (2026-12-10): momentos das tarefas **vinculadas ao cliente**
    — Criada, Concluída (com a descrição opcional), Cancelada (com
    "Motivo: …"), Reaberta, Vinculada ao cliente e Desvinculada do cliente.
    Rótulo "Tarefa" com ícone e cor própria, na ordem de data e hora
    (mostra a hora), só leitura: não entra na Timeline nem em
    "Acontecimentos", sem lápis, e edição comum (título, prazo, em
    andamento) não aparece. Clicar no título abre os detalhes da tarefa
    só se a pessoa ainda a vê (vinculada a este cliente, pública, ou ela
    criou ou é a responsável); senão o item fica sem link, com "(sem
    acesso)". Tarefa excluída fica sem link, com "(tarefa excluída)". Tarefa
    desvinculada depois **continua** com os itens antigos no Histórico do
    cliente (o registro é do que aconteceu enquanto estava vinculada).
    Motivo/descrição só existem para encerramentos a partir de 2026-12-10;
    tarefa criada sem cliente e vinculada depois mostra "Vinculada ao
    cliente" (não "Criada"). Sem setor (não some no filtro de setor); com
    o filtro de Tags "(Sem tag)" desmarcado, some como acontecimento sem
    tag. Atualiza sozinho quando uma tarefa muda (`tarefas:mudou`).
  - *Nota* (no banco, "comentário") entra no chip da **área atual de quem
    escreveu** (cadastro do usuário); autor sem área só aparece em "Todos".
    No filtro de Tags a nota se comporta como "(Sem tag)": só some se
    "(Sem tag)" for desmarcado (antes desmarcar qualquer tag escondia todas).
  - **Painel "Anotações (N)"** (botão ao lado do lápis, em qualquer aba;
    era "Notas" até 2026-12-15 — N continua sendo o total de notas):
    gaveta por cima do conteúdo (~380px; tela inteira no celular), fundo
    escurecido; fecha com X, Esc ou clique fora (Esc num modal aberto por
    cima fecha só o modal). Painel do dia: **notas e acontecimentos**
    juntos, em ordem de data e hora (sem chamados, NPS, Radar nem tarefas),
    com seletor **Hoje | 7 dias** (abre em Hoje; 7 dias = hoje e os 6
    anteriores, data local, divisor por dia). Sem nada no período: "Nada
    anotado hoje" + data do último registro + atalhos "Ver 7 dias" / "Ver
    histórico completo". Caixa de escrita no rodapé, já com o cursor:
    [Acontecimento] (abre o modal com o texto; ao registrar, limpa o campo)
    e [Salvar nota] (Ctrl+Enter). "Ver histórico completo" fecha o painel e
    abre Histórico > Detalhado. Nota = balão azul-claro igual nos dois
    lugares; ações (editar, transformar em acontecimento, excluir) como
    ícones no canto do balão ao passar o mouse (no celular, menu "⋯").
    Acontecimento tem lápis, **lixeira** (excluir, com confirmação) e, se
    veio de nota, "Voltar a ser nota" — o mesmo no Detalhado.
    Rascunho fica guardado enquanto estiver na mesma ficha.
    Visualização só lê. Abrir/fechar não muda o layout da aba. Desligável
    com `NOTAS_PAINEL_ATIVO=0` (o botão some).

## Dashboard de Implantação

Sub-tela própria do grupo "Implantação" no sidebar (`/implantacao/dashboard`),
separada do Dashboard geral (tela inicial). Central de gestão da responsável
pelo Controle de Implantação: camada analítica sobre os processos que já
existem (Ficha do cliente, Objetivos de Implantação, marcos), sem criar
controle paralelo.

**Filtro de período** (mês atual/trimestre atual/ano atual/personalizado/tudo)
no topo da tela. Cada indicador usa a data que faz sentido pra ele —
implantações iniciadas usa `data_entrada`, objetivos/implantações concluídas
usam a data de conclusão correspondente; "objetivos atrasados" é sempre um
corte do presente (hoje vs. data prevista), não é afetado pelo período.

KPIs:

- Carteira: clientes em implantação ativos, implantações iniciadas no
  período. Marco deixou de ser parâmetro de Implantação (passa a ser de
  Onboarding, ver `docs/HISTORICO_DECISOES.md`) — "implantações concluídas
  (marcos)" e "clientes com marco atrasado" saíram deste dashboard.
- **TTFV (Time to First Value)** — KPI principal da responsável por
  Implantação (tile em destaque, substituiu "Clientes sem objetivo
  cadastrado"): dias entre `Cliente.data_entrada` e a conclusão do primeiro
  objetivo ESPECÍFICO do cliente (nunca o universal "Implantação"). Meta:
  14 dias — mostra também % de clientes dentro da meta. Independente da
  regra de "implantação concluída" (por marcos ou por todos os objetivos):
  mede velocidade até o primeiro resultado, não o fim do processo. Origem:
  `objetivos_sql.estatisticas_dashboard_implantacao`.
- Tempo e duração: tempo médio de implantação das concluídas (`data_entrada`
  → `concluido_em` do cliente, só marcos), tempo médio/mediano de conclusão
  de objetivo, objetivos atrasados (prazo individual vencido), ranking dos
  objetivos com maior tempo médio de conclusão.
- Objetivos de Implantação (ligado direto à aba Implantação da Ficha do
  cliente): total concluído, progresso médio por cliente, ranking dos
  objetivos mais recorrentes (usados/concluídos/pendentes/atrasados/% de
  conclusão/tempo médio) — origem:
  `objetivos_sql.estatisticas_dashboard_implantacao`. Objetivo concluído
  antes da data de conclusão existir (legado) conta na quantidade mas fica
  fora das médias de tempo — a tela avisa quantos são.
- **"Implantação concluída (por objetivos)"**: métrica própria desta tela —
  cliente com pelo menos 1 objetivo e todos concluídos. É DIFERENTE do
  "implantado" oficial, que desde 2026-12-01 é só o switch "Implantado"
  (marcos são do onboarding e não concluem implantação) — ver
  `docs/HISTORICO_DECISOES.md`.
- Envelhecimento da carteira: clientes ativos agrupados por dias em
  implantação (até 15 / 16–30 / 31–60 / 61–90 / mais de 90) — classificação
  de tempo, não indica atraso por si só.

**Objetivo universal fora do ranking**: "Ranking dos objetivos mais
recorrentes", "Objetivos com maior tempo médio de conclusão",
"Clientes com objetivo cadastrado" e "Implantação concluída (por
objetivos)" nunca contam o objetivo universal "Implantação" — ele tem
métrica própria e separada (concluído/atrasados) logo abaixo do ranking,
sem se misturar com os objetivos específicos contratados.

**Drill-down dos tiles do topo**: "Objetivos atrasados" e "Implantações
concluídas (por objetivos)" são clicáveis — abrem a lista correspondente,
clicar no registro abre a ficha.

**Drill-down de impedimentos**: clicar numa linha de "Por responsabilidade"
ou de "Maiores categorias de impedimento" abre um modal com os impedimentos
daquele filtro (cliente, objetivo, categoria, status, data de início) —
clicar num registro abre a ficha do cliente.

**Drill-down do ranking de objetivos**: clicar num objetivo do "Ranking dos
objetivos mais recorrentes" ou de "Objetivos com maior tempo médio de
conclusão" abre um modal com os clientes que usam aquele objetivo (status:
concluído/atrasado/em andamento) — clicar no cliente abre a ficha dele
direto.

**Impedimentos e gargalos** (novo bloco): impedimentos ativos, tempo médio
de resolução (só impedimentos já resolvidos), ranking por responsabilidade
(cliente/Systemsat/terceiro) e por categoria, e lista de clientes com mais
dias de impedimento ATIVO agora (soma por cliente dos dias mesclados de
cada objetivo com impedimento em aberto — não conta impedimento já
resolvido, que é histórico, não atraso atual). Clicar num cliente da lista
abre a ficha dele.

**Ativação e prevenção de churn** (recalculado em cima do checklist, já que
`cliente_ativacao` não existe mais): taxa de ativação, tempo médio e lista
de clientes perto do vencimento (`data_entrada + 30 dias`, calculado na
hora) sem ter marcado a sub-atividade "Primeiro valor percebido" do
objetivo universal — ver `docs/HISTORICO_DECISOES.md`.

Consulta sem período fica cacheada 5 min (mesmo racional do `/api/dashboard`,
ver `docs/DOCUMENTACAO_TECNICA.md`), invalidada automaticamente por qualquer
escrita em `/api/`; consulta com período não é cacheada.

### Prazo e conclusão do objetivo (aba Implantação da Ficha do cliente)

Cada objetivo tem um prazo individual opcional, em dias (ex.: Rastreamento
básico 5 dias, Telemetria 10 dias) — a data prevista de conclusão é
`criado_em + prazo_dias`, calculada na hora, nunca guardada. A conclusão do
objetivo (checkbox "Concluído" + data de conclusão) é **sempre manual e
independente das sub-atividades**, mesmo quando o objetivo tem sub-atividades
cadastradas — elas continuam servindo de checklist de apoio na Ficha, mas não
determinam mais a conclusão do objetivo nem entram em nenhum KPI do Dashboard
de Implantação. A data de conclusão é preenchida automaticamente ao marcar
"Concluído" (se ainda vazia) e pode ser editada livremente depois; os
indicadores de duração/prazo do dashboard sempre recalculam a partir do valor
atual desse campo. Ver `docs/HISTORICO_DECISOES.md` para o antes/depois dessa
regra.

## Controle de Marcos (ex-Controle de Implantação)

Desde 2026-12-01 fica no grupo **Onboarding** do menu, junto com o
Dashboard de Implantação e o Dashboard de Onboarding (blocos de marcos:
atraso, onboarding parado, tempo nos marcos, funil). Não há lista separada de
"Clientes em Onboarding": a visão em lista do Controle de Marcos tem a
coluna "Fase" (Implantação/Onboarding/Ongoing). O Kanban tem
a coluna "Concluídos" para quem fechou os 5 marcos ("Marcos concluídos" —
não significa implantado; a passagem pra Ongoing é manual).

- Cadastro de clientes em implantação: ID Central, dados do cliente,
  responsável (CSM), consultor comercial, etc.
- Linha do tempo (histórico) do cliente, na aba Histórico da Ficha: eventos
  manuais, ações de auditoria e tarefas aparecem numa mesma timeline. (O
  antigo modal em tela cheia, para cliente sem IdCentral, saiu em
  22/12/2026: o IdCentral é obrigatório, então todo cliente tem Ficha.)
- **Histórico → Detalhado: nota × acontecimento** (estrutura da aba em
  "Ficha do cliente — navegação"):
  - *Acontecimento* (modal com Título, Setor, Tag, Data, Responsável e
    Descrição): entra na Timeline e atualiza a "última ação" do cliente.
  - *Nota* (antes chamada "comentário" na tela): anotação interna, **não
    vira acontecimento** — aparece só no Detalhado e no painel de
    Anotações, com autor, dia e hora, e não mexe na Timeline nem na "última
    ação". Só quem escreveu ou um admin **edita** (lápis no balão; marca
    "(editado)" com quem/quando, igual ao acontecimento) e exclui; perfil
    visualização só lê.
  - *Transformar em acontecimento* (2026-12-15): troca a nota pelo
    acontecimento, **sem duplicar**. O modal abre com título = primeira
    frase da nota (até 80 caracteres, editável), descrição = texto, data =
    **dia da nota**, responsável = **autor da nota**, setor = área do autor
    (se for um setor da lista). A nota não é apagada: fica ligada ao
    acontecimento (`cliente_comentarios.evento_id`) e deixa de aparecer
    como nota; o acontecimento mostra "veio de uma nota" (autor e hora no
    `title`) e fica, no mesmo dia, na hora da nota. Clique duplo não cria
    dois (o servidor responde 409). **Voltar a ser nota** (com
    confirmação): título, setor e tag são descartados; a descrição (ou, se
    vazia, o texto original) volta como nota, e a "última ação" é
    recalculada. Excluir um acontecimento (lixeira no cartão, no Detalhado
    e nas Anotações) pede confirmação; se veio
    de nota, avisa e a nota reaparece. Tudo atualiza na hora em painel, contador, Detalhado
    e Timeline. Duplicados antigos (nota e acontecimento com o mesmo
    texto): `scripts/migracoes_unicas/ligar_notas_duplicadas.py`.
- Motivo de atraso: campo explícito quando a implantação não está andando.
- Objetivos de Implantação com sub-atividades: administradores gerenciam
  modelos em Configurações → Templates → Objetivos de implantação; analistas e
  administradores podem copiar um modelo ou criar objetivos personalizados
  na Ficha do cliente. Cada cópia é independente do modelo, e a conclusão
  das etapas determina o progresso do objetivo. Objetivos legados sem etapas
  continuam podendo ser concluídos diretamente.
- **Objetivo universal "IMPLANTAÇÃO"**: todo cliente novo com Implantação
  recebe automaticamente, na criação, uma cópia do template fixo
  "IMPLANTAÇÃO" (`ObjetivoTemplate.universal=True`) — régua básica que todo
  cliente percorre, independente dos objetivos específicos contratados. Não
  pode ser excluído (nem o template, nem a cópia na ficha do cliente), só
  editado. Não entra na futura regra de "todos os objetivos específicos
  concluídos" nem substitui a regra oficial de implantação (marcos). Aparece
  em TODO cliente de Implantação, inclusive os cadastrados antes dessa
  mudança — backfill preguiçoso ao abrir a ficha pela primeira vez depois
  dela (ver `docs/HISTORICO_DECISOES.md`).
- Lista de clientes implantados (separada da lista "em andamento"). Desde
  2026-12-01 "implantado" é **só o switch "Cliente implantado?"** (saída do
  implantador), em todo o sistema; os marcos são progresso do onboarding,
  controlados pelo CS, e não definem mais quem é implantado. Ver
  HISTORICO_DECISOES.md.
- Coluna **Implantador** (era "Responsável", 2026-12-09) na tabela da
  Implantação, na lista de implantados e no card da aba Implantação da
  Ficha: mostra sempre o implantador do
  cliente, mesmo depois de implantado — não troca para o CS atual. Sem
  implantador cadastrado, "-". Os cards do kanban de marcos mostram os dois
  (2027-01-02): **"Responsável"** (o principal: implantador na implantação) e
  **"CS"** (quem acompanha os marcos). A barra tem um filtro para cada um, e a
  tabela "Onboarding parado" do Dashboard de Onboarding, as duas colunas.
- Importação de clientes em lote por planilha (preview antes de confirmar).
- Credencial da SSX do cliente, para autenticar operações na plataforma em
  nome dele quando necessário.
- E-mail de boas-vindas (na aba "Ações" da Ficha desde 2026-12-08).
- Aba "Financeiro" da Ficha (era sub-aba da Visão Geral; substituiu "Progresso &
  Marcos" em 2026-12-01): só leitura, agrupa Valor de contrato (cadastro) e
  Último boleto / Consumo / Delta uso x paga (planilha de CS), mais a "Linha
  do tempo dos boletos" (colunas "43 - 1" … "54 - 12" da aba Onboarding; mês
  atual contado da data de entrada). O progresso dos marcos continua no
  painel "Visão Geral".
- **Progresso dos marcos na Visão Geral** (2026-12-08): versão compacta,
  com uma barra fina de 5 segmentos (feito = verde, atual = azul, atual
  atrasado = vermelho), a contagem "N de 5" e uma linha com o nome do marco
  atual + prazo ("vence em X dias" / "atrasado há X dias") e o link "Abrir →"
  para a aba Onboarding. Aparece **só em Implantação e Onboarding**; com o
  cliente em Ongoing o bloco some (o card "Progresso" só aparece se houver
  Migração).
- **Coluna esquerda da Visão Geral** (2026-12-08): Tarefas → Chamados
  abertos → Avaliações NPS. O card de NPS aparece sempre; sem nenhuma
  avaliação mostra "Cliente nunca avaliou".
- **Visão Geral com cards padronizados** (2026-12-09): todos os cards da
  Visão Geral seguem o mesmo modelo: título com contador opcional à
  esquerda, ações à direita (ex. "+ Nova tarefa"), corpo, e rodapé de links
  quando houver (ex. "Ver mais N pendentes", "Ver todas as tarefas do
  cliente", que abre a Central filtrada pelo cliente com todos os status).
  Ordem: flag (se houver) → contatos → Progresso (marcos/migração, só em
  Implantação/Onboarding ou com Migração) → duas colunas [Tarefas, Chamados
  abertos, Avaliações NPS] | [Health Score, URs, Dados cadastrais,
  Operacional] → Evolução. Tarefas mostra as 4 primeiras pendentes. O card
  de Chamados abertos passa a aparecer sempre: sem chamado mostra "Nenhum
  chamado em aberto." (antes sumia). Regras e textos dos cards não mudaram.
- **CNPJ e endereços na ficha cadastral** (Informações, 2026-12-08): campos
  manuais, todos opcionais, sem fonte automática (planilha de CS e API da
  SSX não trazem endereço). CNPJ fica em "Identificação" (valida os dígitos
  verificadores). A seção "Localização" virou **"Endereço"**: CEP,
  logradouro, número, complemento, bairro, estado e cidade. O **endereço de
  correspondência** é opcional: na edição aparece o botão "+ Adicionar
  endereço de correspondência" (com cidade/estado próprios) e "Remover
  endereço de correspondência" apaga tudo dele; na leitura a seção só
  aparece se tiver algum campo preenchido. Mudanças vão para o histórico da
  Ficha.
- **"Objetivo" na Ficha = objetivos de implantação** (2026-12-08): o campo
  livre "Objetivo" saiu da ficha cadastral (Informações) e do resumo
  "Dados cadastrais" da Visão Geral. No lugar, "Objetivos de implantação"
  (só leitura) lista os títulos dos objetivos da aba Implantação,
  **excluindo o objetivo universal "IMPLANTAÇÃO"**; sem nenhum, mostra
  "Nenhum objetivo de implantação cadastrado". Saiu também da completude do
  cadastro. A coluna `clientes.objetivo` continua no banco, intocada (a
  edição da ficha reenvia o valor salvo).
- **Aba "Ações" da Ficha** (2026-12-08, URL `/cliente/<id>/acoes`): sempre
  visível, última aba. Desde 2026-12-23 é o lugar de gerar **mensagens
  padrão** para o cliente, por tópico. Cada mensagem tem um canal fixo e
  texto próprio; o botão da linha abre o modal dela.
  - **Implantação:** E-mail de boas-vindas (e-mail), Mensagem de boas-vindas
    (WhatsApp), Orientações sobre a Universidade (WhatsApp), Finalização e
    CSAT (e-mail). **Migração:** Orientações sobre a migração (e-mail).
    **Onboarding:** Conclusão de marco (WhatsApp).
  - **O sistema não envia nada.** Monta o texto; a pessoa revisa, copia e
    envia. No e-mail: "Copiar e abrir o Gmail" (copia a mensagem e abre só
    com destinatário e assunto), "Copiar assunto" e "Copiar mensagem". No
    WhatsApp: "Abrir no WhatsApp" (conversa com o decisor, texto já
    preenchido) e "Copiar mensagem"; sem WhatsApp do decisor no cadastro,
    só copiar.
  - **Preenchimento:** e-mail do cliente (campo "E-mail do cliente" em
    Informações → Relacionamento; dá para trocar no modal, sem mudar o
    cadastro), primeiro nome do decisor (sem ele, saudação sem nome), nome
    do cliente, usuário logado e, na Conclusão de marco, o
    último marco concluído. Os avanços são opcionais: vazios, o bloco some.
  - **O que falta** aparece entre colchetes (ex.: `[E-MAIL DO CLIENTE]`), e
    copiar ou abrir pede confirmação. O destinatário vazio só conta como
    pendência se o e-mail aparecer no texto (boas-vindas).
  - **Edição à mão é preservada:** depois dela, mudar um campo só troca o
    marcador que ainda estiver no texto. "Refazer texto" volta ao padrão.
  - Nenhum texto padrão de WhatsApp leva senha.
  - **Meus templates** (2026-12-23), última seção: templates de e-mail ou
    WhatsApp que cada pessoa cria para si e usa em qualquer cliente. **Só
    quem criou vê, edita, duplica e exclui**, nem admin vê os dos outros. O
    perfil de visualização não vê a seção. "Criar template" fica no topo do
    painel, à direita.
    - **Campos:** nome (até 100, sem repetir entre os da pessoa), canal,
      assunto (só e-mail, até 200) e mensagem (até 5.000), com prévia do
      cliente aberto.
    - **Variáveis:** `{contato}` (primeiro nome do decisor), `{empresa}` e
      `{usuario}`. Sem decisor, entra `[NOME DO CONTATO]`, que conta como
      pendência. Variável desconhecida só gera aviso e fica como está.
    - **"Salvar como meu template"**, no "⋯" das mensagens padrão, abre o
      formulário com aquele texto e as variáveis no lugar dos dados. Não
      existe no E-mail de boas-vindas (tem senha) nem na Conclusão de marco
      (depende de marco e avanços).
    - Usar um template abre o mesmo modal das mensagens padrão; o que se muda
      ali vale só para aquele envio.
- Sincronizar Planilha lê as abas **Onboarding** e **ongoing** (Onboarding tem
  prioridade; ongoing cria clientes em Ongoing, já implantados, sem trilha de
  implantação). Ver HISTORICO_DECISOES.md.
- Sincronizar Planilha: **IdCentral** = nome SSX_ (1ª coluna da aba
  Onboarding); **Código IdCentral** = número da coluna "Id central". Cliente
  existente é encontrado pelo IdCentral ou, se não, pelo Código.
- Sincronizar Planilha atualiza também os marcos (2026-12-01): colunas
  "37 - Marco 1" … "41 - Marco 5" da aba Onboarding; "OK" = concluído, data
  ou vazio = pendente. A planilha manda (marco sem "OK" é reaberto). Marco
  concluído pela planilha fica sem data de conclusão e não cria evento na
  Timeline; marco reaberto remove o evento, como no checklist.
- Sincronizar Planilha também detecta mudança de boleto (último boleto e
  "43 - 1" … "54 - 12") e de qualquer outra coluna guardada em
  dados_planilha, mesmo sem mudança nos campos do cadastro (antes a linha só
  era regravada junto com outra mudança).
- Documentos do cliente (aba "Informações" da Ficha): PDF da
  ficha de entrada assinada e do contrato, um de cada por cliente (enviar de
  novo substitui o anterior). Guardado em tabela própria (`cliente_documentos`),
  não na linha do cliente — mantém a consulta do cadastro leve mesmo com
  PDFs anexados (ver `docs/DOCUMENTACAO_TECNICA.md`).
- Ficha cadastral (aba "Informações" da Ficha, antes sub-aba da Visão Geral):
  cadastro do cliente no formato CRM/ERP, com as mesmas seções e campos do
  formulário de cadastro (inclusive Fase de vida, em Identificação) — Identificação, Relacionamento, Contrato & momento,
  Localização — mais Situação da implantação (calculada, só leitura) e
  Indicadores da planilha de CS (só leitura, com a fonte indicada). Lateral
  com contatos rápidos (WhatsApp), completude do cadastro (12 campos
  principais, só informativo — nenhum é obrigatório além do IdCentral),
  Documentos e Credencial SSX (a credencial fica só aqui, não aparece mais
  na Visão geral). Abre em modo leitura; o botão "Editar" põe a
  página inteira em modo edição e "Salvar alterações" grava tudo de uma vez
  (sem edição por campo/seção). IdCentral e Código IdCentral continuam só
  para administrador. "Migração" aparece só leitura (em andamento ou
  nenhuma) — não é mais campo do cadastro. Sair da aba/cliente com alteração não salva
  pede confirmação (desde 23/12/2026 também pelo Voltar do navegador). A descrição da implantação continua na aba Implantação.

### Jornada de ativação (primeiros 30 dias) — virou checklist do objetivo universal

Não existe mais como controle separado (`cliente_ativacao` foi removida —
ver `docs/HISTORICO_DECISOES.md`). As métricas da jornada viraram
sub-atividades com data do próprio checklist do objetivo universal
"Implantação", reaproveitando `ClienteObjetivoItem.concluido_em` (carimbado
ao marcar a etapa como feita, igual qualquer outra sub-atividade):

- "Orientar sobre o primeiro acesso" → data do primeiro acesso.
- "Iniciou os treinamentos" (antes "Realizar treinamento inicial") → data do
  primeiro treinamento.
- "Finalizou esteira de treinamentos" → data de conclusão da capacitação.
- "Primeiro valor percebido" → inclui teste com equipamento de demonstração.

Não existe mais campo de "situação de ativação", "motivo pelo qual não
iniciou" nem "próxima ação de ativação" como campos próprios — atraso real
(bloqueio externo) é registrado como impedimento do objetivo (seção
seguinte), e a "próxima ação" é, na prática, a próxima sub-atividade não
concluída do checklist. "Primeiro vencimento" também não é mais campo
nenhum — quando precisar, é sempre `data_entrada + 30 dias`, calculado na
hora.

### Descrição da implantação (2026-12-23)

Card na aba Implantação da Ficha com o **resumo da reunião de kickoff**: quem
é o cliente e o que ele quer alcançar. Texto livre, até 4000 caracteres, sem
modelo nem campos separados.

- **Leitura** (padrão quando há texto): "Atualizada por NOME em DD/MM/AAAA"
  (dia em Brasília; sem registro no histórico, não aparece) e "Editar". Linha
  em branco separa parágrafos, quebra simples é mantida e linhas seguidas
  começando com "- " ou "• " viram lista. Acima de cerca de 10 linhas recolhe,
  com "Ver tudo" / "Ver menos".
- **Edição:** o campo cresce com o texto. "Alterações não salvas" só quando o
  texto mudou; contador a partir de 3500 caracteres. "Cancelar" com alteração
  pede confirmação. Erro ao salvar aparece no card, sem perder o texto.
- **Vazio:** convite e botão "Escrever resumo".
- **Perfil Visualização:** só leitura, sem botões.
- **Sair da aba ou do cliente** com alteração na descrição, no diagnóstico ou
  nos objetivos faz uma pergunta só; desistir de sair não perde nada. O Voltar
  do navegador entre abas não pergunta, mas guarda os rascunhos, e a pergunta
  vem ao sair do cliente.
- **Salvar texto igual** não grava nem registra ação. Texto alterado guarda a
  versão anterior na auditoria; no Histórico da Ficha não aparece o texto.

### Diagnóstico de prontidão

Card "Diagnóstico de Implantação" na aba Implantação da Ficha, entre a
descrição e os Objetivos (revisto em 2026-12-23): 6 perguntas sobre as
condições iniciais do cliente (equipamentos, chips, operação definida,
clientes para iniciar, equipe para treinar, estrutura para operar), cada uma
Sim/Não/Não avaliado, mais observações livres. Não é um checklist de tarefas:
é uma fotografia das condições do cliente, atualizável a qualquer momento.

- **Classificação** (calculada, nunca guardada): "Pronto para iniciar" (6
  Sim), "Não preparado para iniciar" (6 Não), "Parcialmente preparado" (as 6
  respondidas, com mistura), "Avaliação incompleta" (de 1 a 5 respostas, mesmo
  que haja Não) ou "Não avaliado" (nenhuma). Falta de dado não conta como
  negativo.
- **Nota de 0 a 10** (proporção de "Sim"): só com as 6 respostas. Antes disso
  aparece "X de 6 respondidas". Serve de apoio pro CS num eventual churn,
  mostrando com um número que as condições de entrada já eram frágeis.
- **Fechado** (padrão): nota, classificação e as 6 respostas com ícone e texto
  curto, na ordem Não, Não avaliado, Sim; depois as observações e "Avaliado
  por NOME em DD/MM/AAAA" (dia em Brasília).
- **Edição:** uma linha por pergunta, com "X de 6 respondidas" atualizando na
  hora. Salvar fecha. "Cancelar" com alteração pede confirmação; erro ao salvar
  aparece no card, sem perder as respostas.
- **Não avaliado:** convite e "Avaliar cliente"; observações salvas aparecem.
- **Falha ao carregar:** mensagem e "Tentar de novo", sem permitir editar.
- **Perfil Visualização:** só leitura.
- **Sair da aba ou do cliente:** entra na mesma pergunta única da descrição e
  dos objetivos (ver "Descrição da implantação").
- **Histórico:** mostra só as respostas alteradas ("Chips: Não → Sim"). A
  auditoria guarda também as observações, antes e depois. Salvar sem mudança
  não grava, não registra e não troca o autor nem a data.

O campo "Score de implantação" no topo da aba segue a mesma regra da nota e
atualiza ao salvar.

### Impedimentos de objetivo

Cada objetivo específico (não o universal) pode ter impedimentos — bloqueios
externos que atrasam a execução sem ser culpa da equipe (ex.: cliente sem
chip pro equipamento). Um impedimento tem categoria (lista fixa por
responsabilidade — cliente/Systemsat/terceiro, ver `impedimentos_sql.
CATEGORIAS`), descrição, data de início, status (ativo/resolvido), data de
resolução, impacto e próxima ação. Nunca é excluído — só editado ou
resolvido/reaberto —, pra preservar o histórico de atraso.

O prazo do objetivo nunca é sobrescrito: a Ficha mostra o prazo original
(`prazo_dias`) e, quando há dias de impedimento, um **prazo ajustado**
(`prazo_ajustado_dias` = original - dias de impedimento, calculado na hora,
nunca guardado) ao lado — impedimentos que se sobrepõem no tempo não
descontam o mesmo dia duas vezes. Toda criação/resolução de impedimento gera
auditoria e evento na timeline do cliente (setor "Implantação"), igual à
conclusão de objetivo.

## Controle de Migração

- **Criar migração:** "+ Adicionar migração" no Controle de Migração abre
  uma busca de clientes **já cadastrados** (nome ou IdCentral) — não existe
  mais criar cliente pela Migração. Cliente com migração ativa aparece
  desabilitado. A migração nasce na etapa Análise e o resto (plataforma,
  planilha, acesso à origem) é preenchido na aba Migração da Ficha. Também dá
  pra criar pela Ficha ("Iniciar migração", quando não há ativa). O campo
  "Possui Migração?" saiu do formulário do cliente.
- **Controle de Migração (Kanban/lista):** só migrações **ativas**. "Excluir"
  no Controle = cancelar a migração (nunca apaga o cliente). Clicar no card
  (ou na linha da lista) abre a Ficha do cliente **direto na aba Migração**
  (`/cliente/<IdCentral>/migracao`, 2026-12-14).
- **Colunas do Kanban (2026-12-14):** Análise / Coleta de Dados → Aguardando
  envio de Comandos → Comando enviado → Conferência e Reenvio, mais
  **Paralisada**. A movimentação é **manual**: arrastar o card para outra
  coluna (a etapa não muda mais pelo modal de configuração). Arrastar para
  Paralisada abre um campo obrigatório "Por que a migração está paralisada?".
  Etapas antigas (Importação, Envio de Comandos, Validação / Concluído) são
  lidas na coluna equivalente (Aguardando envio, Comando enviado, Conferência).
- **Card:** nome do cliente, CSM, tempo na etapa ("Na etapa há N dias",
  contado de quando entrou na coluna; migrações antigas contam do início),
  barra de progresso com placas migradas/total (mesma conta da aba Migração
  da Ficha: "Migrado" sobre o total, sem Cancelado/Sem rastreador), plataforma
  de origem ("-" se não cadastrada) e, na Paralisada, o motivo. A barra de
  cima mostra Total, Em andamento, Paralisadas, Placas migradas e Sem CSM.
- **Dashboard de Migração** (`/migracao/dashboard`, 2026-12-15): quatro
  cards com a quantidade de migrações por situação — **Em andamento** (ativas
  fora da coluna Paralisada), **Paralisadas** (ativas na Paralisada),
  **Canceladas** e **Finalizadas** (concluídas, com ou sem pendências). Cada
  tentativa conta: um cliente que tentou duas vezes aparece nas duas situações.
  Clicar no card abre um modal com as empresas (IdCentral, empresa, CSM e o
  dado da situação: etapa/plataforma/início, motivo e data da paralisação,
  motivo e data do cancelamento ou resultado e data da finalização), com
  busca; clicar na empresa abre a Ficha na aba Migração. Rota:
  `GET /api/migracao/dashboard`.
  **Tempo médio de migração** (2026-12-15): card abaixo, com a média em dias
  corridos (data final − data inicial) das migrações **finalizadas** cuja
  data final cai no ano corrente (canceladas não entram). Finalizada do ano
  sem data inicial (ou com início depois do fim) fica fora da média e o card
  avisa quantas são. Clicar abre as empresas da conta com início, fim e
  duração, da mais demorada para a mais rápida.
  **Gráficos** (2026-12-15): área própria no fim do dashboard, onde entram
  os gráficos da Migração. Primeiro: **pizza por plataforma de origem**,
  contando todas as tentativas (em andamento, paralisadas, canceladas e
  finalizadas); migração sem plataforma preenchida fica fora do gráfico e do
  total (o subtítulo diz quantas ficaram de fora). Mostra até 7 fatias, da
  maior para a menor; o resto junta em "Outras". A legenda traz quantidade e
  %; passar o mouse mostra o detalhe e clicar (na fatia ou na legenda) abre
  as empresas daquela plataforma com a situação de cada tentativa. Calculado
  na tela a partir do mesmo `GET /api/migracao/dashboard`.
- **Responsável pela migração** (2026-12-15): quem OPERA a migração
  (geralmente João ou Duda), separado do CSM do cliente — clientes de ongoing
  também migram e o CSM não é quem executa. Campo "Responsável pela
  migração" nas Configurações de Migração (qualquer usuário ativo), guardado
  na tentativa (`migracoes.responsavel_operacional`, nome do usuário). O card
  do Kanban mostra "CSM: ..." e "Responsável: ..." (ou "Sem responsável pela
  migração"); a Lista ganhou a coluna. No Controle, o filtro "Responsável"
  passou a ser esse (com a opção "Sem responsável") e o do CSM virou "CSM".
  Desde 2026-12-16 o filtro lista só os nomes já vinculados a alguma
  migração (não todos os usuários ativos).
- **Empresa fora do CRM** (2026-12-15): migração sem cliente (`cliente_id`
  nulo, nome em `nome_empresa`) — histórico importado de empresas que não
  estão mais no CRM. Aparece no Controle (card com o selo "Fora do CRM", sem
  CSM, não conta em "Sem CSM") e no Dashboard de Migração. O clique não abre
  Ficha: abre um resumo com o aviso "Esta empresa não está no CRM. Os dados
  desta migração ficam só no controle de Migração." e, se ainda estiver ativa,
  os botões Finalizar e Cancelar. Arrastar no Kanban funciona igual. Sem
  Timeline (não há cliente). Rotas: `POST /api/migracoes/<id>/etapa`,
  `.../finalizar` e `.../cancelar` (só para migração sem cliente).
- **Importação do histórico** (2026-12-15):
  `scripts/migracoes_unicas/importar_migracoes_planilha.py` (prévia por
  padrão, `--aplicar` grava). Vínculo pelo número do IdCentral
  (`Cliente.codigo_idcentral`) ou, sem IdCentral, pelo nome exato
  (inclusive clientes de churn); sem vínculo = fora do CRM. Apaga as
  migrações já cadastradas, menos as da DPS Control, e cria acontecimentos de
  Migração na Timeline com as datas da planilha.
- **Timeline:** tudo da migração vira acontecimento no setor e tag
  **Migração**, em verde-limão: migração iniciada, cada mudança de coluna
  ("Migração: <etapa>", com a etapa anterior), "Migração paralisada" (com o
  motivo), "Migração retomada: <etapa>", "Migração finalizada" (resultado,
  resumo e pendências) e "Migração cancelada" (motivo).
- **Planilha externa (Google Sheets) é só leitura** para o painel (decisão de
  2026-12-14, por enquanto): o painel lê dela (importar veículos, % do
  Kanban) e não grava conteúdo nela. As únicas ações no Drive continuam sendo
  criar a cópia do modelo e, ao finalizar, renomear/mover para Finalizadas.
- **Aba Migração da Ficha — sub-abas Ativa | Histórico.** Só aparece pra
  cliente que tem ou já teve migração (quem nunca teve começa pelo
  "+ Adicionar migração" do Controle):
  - *Ativa:* a migração em andamento (veículos, informações, planilha,
    importar, finalizar/cancelar). Tudo que o cliente mandar enquanto ela
    está ativa entra nela. Sem ativa: "Nenhuma migração ativa no momento" +
    "Iniciar migração".
  - *Histórico:* um card por migração encerrada (concluída ou cancelada):
    plataforma de origem, período, quem encerrou, planilha usada, números de
    veículos (válidos, comunicando, não comunicando, sem rastreador,
    progresso) **congelados no encerramento**, e o relatório de finalização
    (ou o motivo do cancelamento). "Ver veículos" abre a lista só leitura.
- **Formulário de finalização:** Resultado (Concluída / Concluída com
  pendências), "O que aconteceu" (obrigatório), Pendências/problemas
  (obrigatório se "com pendências") e Data de término (padrão hoje). Quem
  finalizou, plataforma, planilha e números são automáticos. Cancelar pede só
  o motivo (opcional) e também vai pro Histórico.
- **Migração encerrada é só leitura:** o backend recusa qualquer alteração
  (veículos, modelos, planilha, verificação, informações).
- Ficha do cliente com aba de planilha de veículos: upsert por
  Cliente + Veículo, edição em lote, envio de comando por linha.
- Modelos de comando por fabricante/modelo de rastreador, vinculados ao
  processo de migração do cliente; editar o modelo já atualiza o comando dos
  veículos cadastrados com aquele equipamento.
- Verificação de comunicação dos veículos usa a identificação `IdTracker` da
  SSX (`Tracker` nas listas de atualizados/desatualizados), comparada com o
  campo `ID do equipamento` da ficha, sem usar código de integração ou placa.
  Veículos sem ID do rastreador não são correspondidos nem confirmados; ao
  atualizar a lista, confirmações antigas desses veículos são removidas.
- Veículos sem `ID do equipamento` recebem automaticamente o status
  `Sem rastreador`; quando um ID é preenchido, voltam para `Aguardando`.
  `Cancelado` é preservado. Os status `Sem rastreador` e `Cancelado` não
  entram nos totais, no percentual de progresso nem no resumo por modelo da
  migração, mas continuam visíveis e filtráveis na lista de veículos.
- **Veículos entram só pela planilha** que o time envia (importação da
  aba "Migração"). Não existe mais "Sincronizar com SSX" (puxar veículos da
  plataforma): misturava veículos de outras migrações e o que o cliente
  cadastrou sozinho. A conferência é feita pela **Verificação de
  comunicação** (só consulta a SSX e marca os veículos da própria
  migração).
- A planilha de veículos exibe até 100 linhas por página, preservando busca
  e filtros entre páginas para reduzir travamentos em bases grandes. A
  seleção (e o "Enviar" das marcadas) vale para a página aberta.
- Na planilha de veículos, cada campo grava ao sair da célula; Cliente e
  Veículo juntos criam ou renomeiam a linha. Escolher o modelo do
  equipamento preenche e grava o comando do modelo (com a porta).
- Criação/consulta de planilha de migração no Google Drive por cliente
  (link salvo em `link_planilha`), e importação do que foi preenchido nela.
- Autenticação na SSX em nome do cliente (sessão de uso avulso ou vinculada
  à credencial salva).
- Finalizar (com formulário) ou cancelar a migração — as duas levam ao
  Histórico.

## Projetos do cliente (2026-12)

Apoio pontual a um cliente pra montar uma operação com um cliente final
dele: integração/API com terceiro (ex.: espelhamento pra gerenciadora de
risco), entrega de desenvolvimento, configuração etc. Objetivo: não deixar
projeto morrer (cobrar quando para), ter tudo registrado dentro do
cliente, com histórico permanente.

- **Regras de negócio:**
  - Pertence ao cadastro único do cliente e é **separado da jornada**
    (Implantação/Onboarding/Ongoing).
  - Um cliente pode ter **vários projetos ativos ao mesmo tempo**
    (diferente da Migração, uma ativa por vez).
  - Status ativos: Planejado, Em andamento, Paralisado. Encerrados:
    Concluído, Cancelado — vão pro Histórico e ficam **só leitura**
    (o servidor recusa qualquer escrita) até alguém **Reabrir** (volta
    como Em andamento).
  - Paralisar exige **"Por que parou"**.
  - Nada se apaga no uso normal: em vez de excluir, **cancela** (motivo
    opcional). Excluir só o perfil adm, pra cadastro feito por engano.
  - Projeto novo nasce com 3 etapas: Levantamento inicial, Configuração
    do projeto, Validação com o cliente (dá pra renomear, excluir e
    adicionar). Cada etapa: Pendente / Em andamento / Concluído, data e
    observação.
  - **Progresso** = etapas concluídas ÷ total.
  - **Sem movimentação**: projeto ativo sem nenhuma mudança (no projeto
    ou nas etapas) há mais de **15 dias**. **Prazo vencido**: ativo com
    prazo anterior a hoje.
- **Rastreabilidade:**
  - *Histórico do projeto* (no detalhe): toda criação, edição, mudança
    de etapa, encerramento e reabertura, com quem, quando e o antes →
    depois de cada campo.
  - *Timeline do cliente* (aba Histórico, setor CS): os marcos viram
    acontecimentos — Novo projeto (tag "Novo projeto"), iniciado,
    paralisado (com o motivo), retomado, concluído, cancelado, reaberto.
- **Ficha → aba Projetos** (`/cliente/<IdCentral>/projetos`; com
  `?projeto=<id>` abre direto um projeto): seletor [Ativos | Histórico (N)],
  cartões e "+ Novo projeto" (também no menu "Adicionar" do cabeçalho).
  Clicar no cartão abre o detalhe: cards Progresso / Etapas / Prazo (e
  Sem movimentação, se for o caso), Dados do projeto (Título, Estado
  atual, Quantidade de placas, Hardware, Prazo, O que falta, Por que
  parou, Anotações gerais), Acompanhamento por etapas e Histórico do
  projeto. Ações: Concluir, Cancelar; encerrado: Reabrir; adm: Excluir.
  Perfil Visualização só lê.
- **CRM → Projetos** (`/crm/projetos`): todos os projetos de todos os
  clientes. KPIs (sobre a lista filtrada): Projetos filtrados, Em
  andamento, Paralisados, Concluídos, Sem movimentação, Prazo vencido.
  Filtros: busca (projeto, cliente ou IdCentral), fase do cliente,
  Responsável (principal), Comercial e Status (Todos, Ativos, cada status, e os alertas Sem
  movimentação / Prazo vencido). Cartão com cliente, fase,
  Responsável, Comercial, prazo (vermelho se vencido), placas, progresso e o selo
  "Sem movimentação há N dias". Clicar abre a Ficha na aba Projetos com
  o projeto aberto (não há detalhe duplicado no CRM). "+ Novo projeto"
  pede primeiro o cliente (mesmo padrão do "+ Adicionar migração").
  Em React desde 17/12/2026, com o mesmo comportamento: filtros guardados
  ao sair e voltar (até recarregar a página), e o "+ Novo projeto" some
  para o perfil Visualização. O texto "há mais de N dias" do KPI Sem
  movimentação, que antes só aparecia ao passar o mouse, virou o ícone ⓘ
  ao lado do rótulo. A janela de escolher o cliente fecha pelo X (como os
  outros modais React), não mais pelo botão "Fechar".

## Tarefas

- Tarefas com responsável, prazo, status (Pendente, Em andamento,
  Concluída, Cancelada), visibilidade (pública/privada) e vínculo opcional a
  um cliente. Encerrar pede o desfecho (Concluída ou Cancelada; Cancelada
  exige o motivo). Uma tarefa já encerrada pode trocar de desfecho direto
  (Concluída ↔ Cancelada), sem reabrir.
- O mesmo card, os mesmos modais (nova/editar, detalhes, finalizar) e a
  mesma Central em todo lugar: Meu painel, Minha conta, perfil da Equipe,
  Ficha e Quadro. Qualquer mudança atualiza na hora as outras listas abertas
  na tela (2026-12-10).
- **Painel de Tarefas** (Minha conta, perfil da Equipe e Ficha): só as
  pendentes, com "+ Nova tarefa" e um link para a Central.
  - Minha conta: "Minhas tarefas" e "Tarefas delegadas" (criei pra outra
    pessoa); link "Abrir central de tarefas".
  - Ficha: as 4 primeiras pendentes do cliente, "Ver mais N pendentes" e
    "Ver todas as tarefas do cliente".
- Toda criação/edição/conclusão gera entrada na linha do tempo do cliente
  vinculado (quando houver) e no log de auditoria.

### Urgência (2026-12-14)

- **Três níveis:** Normal (padrão), Alta e Urgente — não é escala numérica
  (ver HISTORICO_DECISOES). Coluna `tarefas.urgencia`; tarefas antigas
  ficaram Normal. A API (`POST`/`PUT /api/tarefas`) aceita só `normal`,
  `alta` ou `urgente` (outro valor = erro 400); no PUT, omitir o campo
  mantém a urgência atual.
- **Formulário completo:** campo "Urgência" (controle segmentado Normal |
  Alta | Urgente, já em Normal) entre a Descrição e o Prazo; na edição
  mostra o valor atual.
- **Prazo padrão (componente CampoPrazo, 2026-12-14):** todo formulário de
  tarefa (modal completo e adicionar rápido) usa o mesmo campo de prazo,
  sempre com os atalhos **Hoje / Amanhã / Sexta / Escolher data**; o campo
  de data só aparece em "Escolher data" (ou quando o prazo atual não bate
  com nenhum atalho, como na edição de uma data qualquer). Tarefa nova já
  nasce com prazo **hoje**; na edição, o atalho do prazo atual vem marcado.
- **Adicionar rápido:** só um botão "Urgente" (liga/desliga) ao lado dos
  atalhos de prazo; desligado = Normal. "mais opções" leva o valor para o
  modal.
- **Exibição só quando não é Normal:** selo **"Alta"** (âmbar) ou
  **"Urgente"** (vermelho) ao lado do título no card (todas as listas,
  inclusive a Semana). Os **detalhes** da tarefa mostram a urgência e
  permitem mudar ali mesmo (tarefa aberta, quem pode operar). A mudança
  entra no Histórico da Ficha/auditoria como as outras edições ("Urgência").
- **Ordem:** a Semana e a Carteira usam a urgência (ver Meu painel). Quadro
  e listas de tarefas não têm escolha de ordenação (ordem fixa por prazo),
  então continuam como estavam.
- **Importação da Minha rotina do kanban** (se um dia for feita): nota
  1–6 → Normal, 7–8 → Alta, 9–10 → Urgente.

### Adicionar rápido (2026-12-14)

- **Formulário curto** para criar tarefa de um cliente sem abrir o modal.
  Ficava no botão **"+ Tarefa"** do cabeçalho da Ficha, que **saiu em
  2026-12-15** (repetia o "Adicionar > Nova tarefa", que abre o modal
  completo). O "+ Tarefa" da linha da Minha carteira usava este formulário
  na própria linha; desde 2026-12-14 abre o modal completo. Hoje o
  formulário curto não aparece em nenhuma tela (o componente continua no
  código).
- Campos: **Título** (foco automático) e **Prazo** (já com hoje; atalhos
  Hoje, Amanhã e Sexta, mais o campo de data). "Sexta" = a sexta desta
  semana; numa sexta, a da semana seguinte (não repete o "Hoje"); no sábado
  e no domingo, também a da semana seguinte.
- Cliente e responsável (quem está logado) já vêm definidos. **Enter
  salva, Esc cancela.** "mais opções" abre o modal completo (Nova tarefa)
  com o título e o prazo já digitados.
- Mesmas regras do modal: mesma rota (`POST /api/tarefas`), **privada** por
  padrão, aparece na Ficha e no Histórico do cliente igual às outras.
- **Mudar só o prazo** (2026-12-14): menu "Prazo" (Hoje / Amanhã / Escolher
  data — "Sexta" desde a aba Semana) nas tarefas da Carteira e da Semana;
  usa a edição normal da tarefa, sem mexer na visibilidade.

### Histórico da tarefa (2026-12-14)

- Seção recolhível **"Histórico da tarefa"** nos detalhes, acima dos
  comentários: cada passo do log (criou, editou com "campo: de → para",
  em andamento/pendente, concluiu, cancelou, reabriu, vinculou/desvinculou),
  com autor, data e hora. Comentários não entram (têm bloco próprio).
- No Histórico → Detalhado da Ficha cada tarefa aparece em **uma linha só**
  ("Criada em X · <último momento> em Y por Z"); o passo a passo fica aqui.

### Comentários (2026-12-10)

- Bloco **"Comentários"** no fim dos detalhes da tarefa: lista do mais
  antigo ao mais novo (autor, data e hora, "(editado)") e um campo com o
  botão "Comentar" (Ctrl+Enter também envia). Tarefa encerrada continua
  aceitando comentário. Perfil de visualização só lê.
- **Quem comenta:** quem vê a tarefa — quem criou, o responsável, todos se
  ela for pública, quem acessa a Ficha se ela tiver cliente, e admin.
- **Notificação:** quem criou e o responsável, menos quem escreveu.
- **@menção:** o mesmo autocomplete do Feed, mas só com quem vê a tarefa.
  Em tarefa privada, só quem criou e o responsável, com a dica "Torne a
  tarefa pública para chamar outras pessoas"; em pública, qualquer pessoa.
  Quem é marcado (e ainda não foi avisado como criador/responsável) recebe
  "te marcou num comentário de tarefa". O servidor confere de novo quem
  pode ser marcado.
- **Editar e apagar:** o autor edita e apaga o próprio; admin apaga
  qualquer um. Editar não notifica de novo. Apagar não some: fica
  "Comentário removido por X em data hora" (o texto continua guardado e vai
  para o log de auditoria, como a criação e a edição).
- **No card**, só o contador: ícone de balão + número na linha de baixo,
  quando há comentário (os removidos não contam). O texto nunca aparece no
  card.

### Central de tarefas

Modal com as tarefas em que sou responsável e as que criei (com filtro de
cliente, todas as tarefas daquele cliente):
- Abas **Minhas · Delegadas · Todas**, cada uma com a contagem já com os
  filtros aplicados.
- Status em chips de múltipla escolha (padrão: Pendente + Em andamento),
  filtros de **Cliente** e de **Pessoa** (quem aparece como responsável ou
  como quem criou, fora você; com a lista só sua, são as tarefas entre você
  e ela) e busca pelo título (sem acento nem caixa). Cliente ou pessoa
  escolhidos viram chip removível, como abaixo (2026-12-10).
- Encerradas agrupadas no fim; as abertas por urgência (Atrasadas, Hoje,
  Próximos 7 dias, Depois).
- Filtro de origem vira chip removível no topo: **"Cliente: X ×"** (aberta
  pela Ficha) e **"Pessoa: Y ×"** (aberta pelo perfil da Equipe: só as
  tarefas entre mim e a pessoa, as que passei e as que recebi). Nos dois
  casos a Central abre em "Todas" e com todos os status, encerradas
  incluídas.

## App Personalizado

Item próprio no sidebar (ícone de celular), entre Migração e Ferramentas
Auxiliares, em `/app-personalizado`. Criado em 07/12/2026 ainda **vazio**
(tela "em construção"): o conteúdo vai ser definido e desenvolvido depois.

Kanban de controle dos **aplicativos personalizados vendidos**. Substitui o
sistema antigo de apps (dados importados uma vez em 08/12/2026; dali em
diante tudo é feito aqui). Regras em `app_personalizado_sql.py`.

**Colunas** (código → rótulo): `formulario` Formulário respondido →
`pronto_desenvolvimento` Pronto para desenvolvimento → `em_desenvolvimento`
Em desenvolvimento → `em_revisao` Em revisão (nova; no sistema antigo era
"Enviado para a Loja") → `recusado_loja` Recusado pela loja →
`app_entregue` App entregue. Movimento **livre** entre as colunas.

**Card único x um por plataforma:** até "Pronto para desenvolvimento" o
cliente tem UM card; ao entrar em "Em desenvolvimento" ele vira dois (iOS e
Android), com o mesmo `platform_group_id`. Voltando pra antes, os dois
juntam de novo. O `platform_group_id` identifica o cliente no kanban.

**Por coluna:** Formulário respondido tem um comentário (texto único,
`pending_comment`). Em desenvolvimento tem prioridade **por cliente**, de 1
até o número de clientes na coluna (iOS e Android do mesmo cliente
compartilham). Recusado pela loja tem o motivo (`refusal_reason`). App
entregue tem "Chave virada", "Publicado na loja" e o link; o filtro "Sem
virada" mostra os entregues sem chave virada.

**Em todas:** Editar, Info (histórico de movimentações, tabela
`app_kanban_movimentos`, começa vazio — o sistema antigo não exportava) e
Dados (checklist por cliente em `app_kanban_dados`: nome do app, logomarca,
descrição curta, descrição longa, site online, política de privacidade —
contam no "x/6"; loja própria + nome do app na loja + qual loja são
informativos; começa vazio). Visão kanban ou lista; XLSX por coluna com
todos os campos.

**Gerar pendências:** o que falta do checklist de Dados de cada cliente.
**Relatório:** todos os apps por etapa, os 5 últimos publicados (pela data
de publicação registrada, com link) e os que ainda não têm chave virada.

**Timeline do cliente (08/12/2026):** toda movimentação de card ligado a um
cliente vira acontecimento na Timeline da Ficha, setor **CS**, tag **App
Personalizado** (rosa choque, `#FF1493`; também disponível pra
acontecimento manual), título começando por "App Personalizado:"
(`origem_tipo = 'app_personalizado'`,
`origem_id` = grupo): card criado, mudança de coluna (avisando quando divide
em iOS/Android ou junta), chave virada (e desmarcada), publicado na loja
(com o link) e desmarcado, recusado pela loja (com o motivo), card ligado ao
cliente e card excluído. Prioridade, comentário, checklist e edição de
CSM/comercial/início não vão pra Timeline (ficam só no kanban). Card sem
cliente ligado não registra (não há Ficha); o que aconteceu antes da ligação
não é copiado depois. Atualiza a "última ação" do cliente.

**Clique no card:** abre a Ficha do cliente (o "Voltar" da Ficha retorna ao
kanban). Card sem empresa ligada abre o "Ligar empresa". Na lista, o nome
do cliente é o link.

**Ligação com o cadastro:** cada card tem `cliente_id` (empresa do cadastro
de clientes). Card novo ("Adicionar Empresa") é criado a partir de um
cliente do cadastro, não mais nome livre. Na importação, a ligação é feita
pelo nome (sem acento/maiúscula/espaços extras); nome sem cliente ou com mais
de um fica sem ligação e é listado, pra ligar à mão.

**Importação única** (o CSV tem dados de clientes e fica fora do git):
`python -m scripts.migracoes_unicas.importar_app_kanban_cards <arquivo.csv>`
(prévia) e depois com `--aplicar`. Traduz as etapas antigas
(`revisao_dados` → pronto_desenvolvimento, `desenvolvimento` →
em_desenvolvimento, `teste_liberacao` → recusado_loja) e junta os cards de
quem estava dividido antes de "Em desenvolvimento" (caso ENG E TEC). Erros
(tipo, etapa ou plataforma desconhecida, id repetido) impedem a gravação;
avisos (loja publicada sem URL, duas URLs no mesmo campo) são gravados como
vieram. Rodar de novo não duplica nem desfaz ligação manual com cliente.

## Ferramentas Auxiliares

### Central de Importação SSX (Conversores)

Converte uma planilha de origem (de outra plataforma, estrutura qualquer)
para o layout oficial de importação da SSX, ou importa direto pela API.
Fluxo padrão, igual em todos os conversores (ver `docs/DOCUMENTACAO_TECNICA.md`
para o detalhe técnico do padrão):

1. Carregar a planilha de origem.
2. Mapear as colunas de origem para os campos oficiais da SSX.
3. Editar manualmente, excluir ou adicionar linha na tabela resultante.
4. Limpar linhas vazias.
5. Aplicar transformações em massa (ex.: limpar/validar CPF-CNPJ, gerar
   e-mail/senha, preencher campos padrão).
6. Validar contra as regras oficiais da SSX.
7. Verificar duplicidade contra a base já existente.
8. Exportar o arquivo pronto (ou, quando o cadastro não tem arquivo de
   importação na SSX, importar direto pela API).

Conversores disponíveis e status:

| Conversor | Status |
|---|---|
| Clientes → SSX | Implementado |
| Veículos → SSX | Implementado |
| Rastreadores → SSX | Implementado |
| SIM Cards → SSX | Implementado |
| Unidades Organizacionais → SSX | Implementado (só API, sem arquivo de importação) |
| Áreas (CSV) → SSX | Implementado |
| Áreas (KML) → SSX | Implementado (`conversorkml.py`) |
| Viagens → SSX | Em construção (placeholder, sem funcionalidade) |
| Abastecimento → SSX | Em construção (placeholder, sem funcionalidade) |
| Colaboradores → SSX | Em construção (placeholder, sem funcionalidade) |

### Operações em massa

Na operação de exclusão, a lista da SSX pode ser filtrada por texto em cada
coluna. Para veículos, a tabela mostra identificação, nome do cliente, ID do
rastreador (`IdTracker`) e código de integração. A seleção em massa alcança
somente os elegíveis que correspondem aos filtros; Shift+clique seleciona ou
desmarca o intervalo visível entre duas linhas, preservando a seleção fora
dos filtros.

### Validador de Planilha de Importação

Valida uma planilha já no layout oficial da SSX contra as regras de cada
tipo de cadastro (cliente, veículo, rastreador, SIM card, UO, área),
reaproveitando as mesmas regras de validação usadas pelos Conversores
(`validador_importacao/`).

### Sincronizar Planilha

Compara a base da plataforma com uma planilha enviada (preview das
diferenças) e aplica as mudanças aceitas.

### Envio de Comandos

- Gerador de comando por modelo de rastreador, ou comando livre.
- Autenticação e consulta de saldo antes do envio.
- Envio individual ou em massa via SMS Market, com acompanhamento de status
  (job em background).

### Quebra-String

Interpreta pacotes brutos enviados pelo rastreador (parser por protocolo,
ex.: GT06) para apoiar diagnóstico/configuração.
Inclui relatórios ST300 do Suntech ST310U e ST340UR em texto e Zip. Além de
status, emergência, evento, alerta e keep-alive, o parser interpreta os campos
opcionais de RPM/iButton e localização celular, detalhes de excesso de
velocidade e DPA, e as métricas econômicas do relatório de viagem (HTE). O
ST340UR também inclui dados de dispositivo RS232 (UEX) e seu mapeamento de
entradas/saídas. Inclui também o protocolo ASCII do Absolut (RST), com a base
de tracking, bits de informações adicionais e as mensagens de evento do
rastreador (sensor, bateria, antifurto, macro/formulário, evento embarcado,
viagem/estacionamento). O "Padrão GT06" cobre, além do GT06 clássico
(0x01/0x12/0x13/0x15/0x16/0x1A/0x80), as variantes CRX1 e CRX3 da Concox:
login com modelo/fuso (CRX3), localização 0x22 com ACC/modo de envio/
odômetro, alarme 0x26 com tabela de alarmes estendida (inclui bateria
baixa, violação, porta, SIM trocado etc.), resposta de comando 0x21 e
transmissão de informação 0x94 (cabeçalho 79 79, 2 bytes de tamanho),
LBS múltiplas bases 0x28 e checagem de horário 0x8A. Os protocolos já
suportados permanecem disponíveis.
Comportamento do CRX1 (não é formato de pacote, mas ajuda no diagnóstico):
com o veículo parado — ACC ligado ou desligado — o equipamento não envia
0x12 (filtra dados sem movimento); só envia 0x12 quando há movimento,
usando o intervalo configurado para o estado do ACC no momento. ACC
desligado + movimento também dispara um alarme de vibração (0x16),
como indício de furto. "Modo sleep" é ACC desligado + parado (economia
de GPRS). Ou seja, a ausência de 0x12 durante longos períodos não é
necessariamente falha de comunicação.
O "Padrão GT06" também cobre a localização estendida 0x32 dos rastreadores
Nonus N2/N4 (mesmo pacote 78 78 + CRC-ITU do GT06/Concox, com o mesmo bloco
GPS+LBS do 0x22 e os mesmos campos ACC/modo de envio/reenvio/odômetro, mas
com três campos a mais no fim: tensão principal, tensão da bateria interna
e soma de minutos com ACC ligado — exibido como horímetro).
A cada novo protocolo adicionado, atualizar também a lista "Equipamentos
disponíveis" (`EQUIPAMENTOS` em
`frontend/src/telas/ferramentas/quebra-string/QuebraString.tsx`).
Inclui também o protocolo AVL da Teltonika (famílias FMB9XX/FMB130/FMM130/
FMC130): pacote de login (IMEI em ASCII, sem preamble) e pacote AVL em
Codec 8/Codec 8 Extended (preamble, CRC-16/IBM, data/hora, GPS, bloco de
elementos de I/O — cada I/O do registro vira uma linha própria na tabela,
com nome/conversão pelos AVL IDs documentados: entradas/saídas digitais e
analógicas, odômetro/combustível/CAN, acelerômetro, sensores BLE (temperatura/
bateria/umidade), geofence (as 50 zonas de evento), condução econômica,
viagem (trip), colisão, jamming, dados de OBD-II, entre outros). IDs sem
mapeamento aparecem como "IO <id>" com o valor bruto. Também decodifica
comandos/respostas em Codec 12 (ex.: `getinfo`, `#GET VERSION`) — mesmo
preamble e CRC do Codec 8, mas com texto ASCII no lugar de registro AVL.
Inclui também o protocolo X3Tech (rastreadores XT40-TM e NT40-6F em modo
"NT20", protocolo próprio da X3Tech — distinto do modo GT06 que esses
mesmos equipamentos também suportam via comando SETLOCX12#): login (0x01),
localização (0x12), heartbeat (0x13), alarme (0x16), os frames novos 0x22
(localização com tensão principal/bateria, hodômetro e horímetro) e 0x25
(mesmo frame 0x22 + identificação de motorista por iButton/RFID), IMSI
(0x90) e ICCID/transmissão geral de informação (0x94). **Importante**: o
X3Tech reaproveita o mesmo formato de pacote do GT06/Concox (78 78/79 79 +
CRC-ITU, inclusive os mesmos números de protocolo 0x01/0x12/0x13/0x16/0x94),
mas com tabela de alarmes e, nos frames 0x22/0x25, layout de campos
totalmente diferentes — não dá pra diferenciar os dois fabricantes só pelo
conteúdo do pacote. Por isso o Quebra-String tem o campo "Protocolo"
(padrão "Automático"), que força a decodificação por um protocolo
específico em vez da detecção automática; é obrigatório escolher "X3Tech"
nele pra ler corretamente um pacote X3Tech (a detecção automática sempre
tenta GT06/Concox primeiro nesse formato de pacote).

### Área de Importação e Consulta

- Autenticação na SSX para a central alvo.
- Importação genérica por tipo de cadastro (`/api/import/*`).
- Consultas/listagens com exportação para Excel.
- Deletar veículos em massa e Associar rastreadores em massa (por planilha
  de códigos de integração).

## Flags (quadro do CRM)

Quadro em CRM → Flags (`/crm/flags`). Cada cartão é uma ocorrência de flag
de um cliente; arrastar entre colunas muda o status. O quadro é em React
desde 16/12/2026, com o mesmo visual e comportamento (filtros guardados ao
sair e voltar, até recarregar a página); os modais da flag (detalhe,
anexos, encerrar, nova flag, churn) são os mesmos da Ficha. Todos eles
também são React desde 16/12/2026, com as mesmas regras; fecham no "X" do
canto (ou Esc), como os outros modais React. Na nova flag, o cliente é
escolhido numa busca pesquisável (nome ou IdCentral). Colunas, na ordem
(desde 2026-12-10):

1. Nova Flag
2. Plano de ação feito
3. Em tratativa
4. Encaminhado ao comercial
5. Coordenação/Gerência de CS
6. Futuro Churn
7. Resolvida

- **Futuro Churn** é só uma coluna de acompanhamento: não registra
  cancelamento. Churn continua sendo o desfecho "Virou churn" ao encerrar
  (ou o registro de cancelamento na Ficha).
- **Resolvida:** arrastar para ela abre o encerramento (resolução +
  desfecho). A flag encerrada fica **7 dias** no quadro e depois sai dele.
  Ela não é apagada: continua na Ficha do cliente (Timeline e Detalhado),
  com toda a linha do tempo.
- **Anexos (2026-12-15):** o detalhe da flag tem a seção "Anexos", logo
  abaixo de Problema/Plano de ação. Aceita imagem (JPG, PNG, WEBP, GIF),
  PDF, Excel, Word, CSV e TXT, até **5 MB** cada e **10 por flag**. Anexa
  pelo botão "Anexar arquivo" (vários de uma vez) ou colando um print
  (Ctrl+V) em qualquer lugar do detalhe. Imagem é reduzida no navegador
  (lado maior até 1600px) antes de enviar; GIF vai como está. Imagem
  aparece em miniatura; os outros, com ícone. Clicar na imagem abre um
  visualizador por cima do detalhe (imagem grande, "Baixar", "Abrir em nova
  aba"; fecha no Esc, no "Fechar" ou clicando fora). Os outros arquivos abrem
  em outra aba (PDF no navegador, o resto baixa); "Baixar" força o download.
  Só em flag **aberta** e para quem pode operar; **remover** só quem
  enviou ou adm, com confirmação. Na flag encerrada os anexos ficam só
  para ver (a seção some se não houver nenhum). Anexar e remover entram
  na linha do tempo da flag ("Anexou X" / "Removeu o anexo X") e, por ela,
  no Detalhado da Ficha. Não existe anexo no formulário de abertura
  ("Sinalizar"/"Nova flag"), para a abertura continuar rápida.
- **Retirar do quadro:** quem pode operar retira uma flag encerrada do
  quadro na hora, sem esperar os 7 dias, pelo botão "Retirar do quadro" no
  cartão da Resolvida ou no detalhe da flag (pede confirmação). Ela também
  continua na Ficha, e a linha do tempo registra a retirada.
- **Busca rápida:** o campo "Buscar" (primeiro da barra de filtros) filtra
  o quadro enquanto se digita, por nome do cliente (sem diferenciar acento
  nem maiúscula) ou IdCentral, e soma com os outros filtros.
- **Cartão enxuto (2026-12-10):** mostra cliente, nível, dias em flag/no
  status, responsável e prazo. O texto do problema não aparece mais no
  quadro: fica só no detalhe, que abre ao clicar no cartão. Cliente em
  implantação mostra também "CS (apoio)", abaixo do responsável.
- **Responsável da flag (2027-01-02):** é o responsável principal do cliente.
  O filtro "Responsável" do quadro usa esse nome ("Sem implantador" também).
  - A flag **aberta** acompanha qualquer troca: edição na Ficha, switch
    "Implantado", mudança de fase, Sincronizar Planilha e Transferir carteira.
    Cada troca vira **uma** linha na linha do tempo da flag ("Responsável: de →
    para"), com quem fez e o motivo.
  - Transferir o **CS** de cliente em implantação **não** toma a flag;
    transferir o **implantador** leva.
  - CS novo entra como acompanhante da flag aberta; ninguém é removido.
  - Flag **encerrada** mantém o responsável da época.
- As colunas "Precisa escalonar" e "Fora do setor" saíram em 2026-12-10.
  As flags abertas nelas foram para "Em tratativa", com o registro dessa
  mudança na linha do tempo de cada flag (autor "Sistema"). O histórico
  antigo continua mostrando os nomes antigos.

## Feed

Mural interno de comunicados da equipe: posts, curtidas e comentários.
Serve para avisos e alinhamentos que não cabem numa tarefa nem num cliente
específico. Publicação e comentário podem marcar outro usuário com `@`
(autocomplete) — quem é marcado recebe notificação (ver "Notificações").

- Publicação não é vinculada a cliente (o seletor de cliente foi removido em
  2026-11-26; posts antigos com cliente continuam no banco, mas o nome do
  cliente não aparece mais no card).
- Publicação pode ter até 4 imagens (JPG, PNG, WEBP ou GIF), pelo botão
  "Imagem" ou colando (Ctrl+V) no campo de texto. Texto fica opcional quando
  há imagem. As imagens são redimensionadas no navegador (lado maior até
  1600px) antes de enviar; GIF vai como está. Clicar abre em tamanho real.
- Visual de grupo/canal (desde 2026-12-02): cabeçalho "Mural da equipe",
  avatar colorido por pessoa, horário relativo ("há 5 min", "ontem às
  14:20"; a data completa aparece ao passar o mouse), separadores por dia
  (Hoje / Ontem / data), barra Curtir/Comentar e comentários em balão.
  Ctrl+Enter publica.
- A tela é feita em React desde 2026-12-10, com o mesmo visual e o mesmo
  funcionamento de antes. A lista não se atualiza sozinha: recarrega ao
  abrir o Feed ou no botão de atualizar do cabeçalho.

## Notificações (sininho)

Sininho e página são React desde 2026-12-17, com o mesmo comportamento.

Sem pop-up/toast — só um contador de não lidas no sininho da topbar. O
painel do sininho mostra só as 10 mais recentes, numa lista de altura fixa
com rolagem. Embaixo fica sempre visível o "Ver todas as notificações", que
abre a página Notificações (`/notificacoes`). A página traz todas, agrupadas
por dia (Hoje, Ontem, data), com filtro Todas / Não lidas e "Carregar mais"
(30 por vez, das mais novas pras mais antigas). Cada notificação é marcada
como lida ao ser clicada (ou todas de uma vez, pelo botão "Marcar todas
como lidas", no painel e na página). Gera notificação quando:

- Alguém cria uma tarefa pra você (responsável).
- Uma tarefa que você criou (delegou) é concluída ou cancelada pelo
  responsável — o texto traz o título da tarefa.
- O desfecho de uma tarefa que você criou é trocado direto (Concluída ↔
  Cancelada): "Tarefa “X” mudou de Concluída para Cancelada por Fulano".
  Só quando o desfecho muda de verdade (2026-12-10).
- Uma tarefa sua (responsável) está a 3 dias, a 1 dia, no dia do
  vencimento, ou já passou do prazo sem estar concluída.
- Um cliente seu (você é o responsável principal) responde uma avaliação de
  NPS (Wootric). Cliente em implantação sem implantador: avisa os supervisores
  da fase Implantação e, se não houver, os de Onboarding; nunca o CS.
- Alguém te marca com `@` numa publicação ou comentário do Feed.
- Alguém comenta numa tarefa que você criou ou da qual é responsável, ou te
  marca com `@` num comentário de tarefa — o texto traz o título da tarefa.
- Alguém comenta ou curte uma publicação sua no Feed.
- O Radar (Treinamento) avisa que um cliente seu foi suspenso na trilha de
  treinamento, saiu da suspensão, entrou em risco de churn ou saiu dele
  (2026-12-14). Recebem o CSM do cliente e, enquanto o cliente não foi
  implantado, também o implantador. Clicar abre a Ficha do cliente (vale
  também pra notificação de NPS).

Quem gera o evento nunca recebe notificação do próprio evento (ex.: criar
tarefa pra si mesmo, curtir o próprio post).

Clicar numa notificação de tarefa abre os detalhes da tarefa (com os
comentários no fim). Procura entre as suas e, se não achar, entre as
públicas (quem foi marcado num comentário). Se ela não
existe mais (ou não está mais com você), aparece "Essa tarefa não existe
mais ou não está com você." e a Central de tarefas abre.

## Equipe → Pessoas (página de cada funcionário)

Tela em React desde 2026-12-17, com o mesmo comportamento (inclusive a
bolinha de online e a @menção, que também viraram React).

Grupo "Equipe" do menu lateral, página "Pessoas" (`/equipe`): grade com todos os usuários (foto ou
iniciais, nome, cargo e área/subárea), com busca por nome, área, subárea
ou cargo. Clicar abre a página da
pessoa (`/equipe/<usuario_id>`); clicar no nome do autor de uma publicação
do Feed (ou de um comentário), ou num `@nome` marcado num post/comentário,
também leva pra lá.

A página é interna: qualquer usuário logado vê, mas não fica aberta na
internet. Mostra:
- Contato: aniversário, celular (com link de ligação e de WhatsApp) e
  e-mail. Os dados vêm de "Minha conta"; o que estiver vazio aparece como
  "Não informado".
- Clientes da carteira: onde a pessoa é Responsável (CS) e/ou Consultor
  Comercial. Clicar abre a Ficha.
- Tarefas: o mesmo painel da Minha conta, com "Você passou pra X" e "X
  passou pra você" (só pendentes). "+ Nova tarefa" já vem com a pessoa como
  responsável. Não há mais "Mostrar concluídas": o histórico fica em "Ver
  todas as tarefas entre vocês", que abre a Central filtrada pela pessoa
  (2026-12-10). Na própria página esse bloco some, porque as suas tarefas
  ficam em Minha conta.

## Equipe → Quadro de tarefas

Página "Quadro de tarefas" (`/equipe/tarefas`): kanban com as tarefas
marcadas como **públicas**, para os supervisores acompanharem a equipe.
Qualquer usuário logado vê. As colunas são Pendentes, Em andamento,
Concluídas e Canceladas. Arrastar o cartão muda o status, e só o **responsável** pela
tarefa consegue mover o cartão dela (na rota de "em andamento" essa trava
também vale no servidor); nos outros cartões o motivo aparece ao passar o
mouse. Como alternativa ao arrastar (teclado, notebook), o cartão do
responsável tem o seletor **"Mover para…"** (2026-12-10).
- Para Concluídas: abre o Finalizar com Concluída marcada (um Enter conclui).
- Para Canceladas: abre o Finalizar com Cancelada marcada e pede o motivo.
- Entre Concluídas e Canceladas a troca é direta, sem reabrir.
- Desistir do modal não muda nada: o cartão continua na coluna de origem.
- Para Pendentes ou Em andamento: muda na hora (reabre se estava encerrada).

Clicar no cartão abre os detalhes da tarefa. Há filtros por Área (a área
atual do responsável, do cadastro dele), por Responsável e por quem criou a
tarefa (os dois com busca por nome), com a contagem "X de Y tarefas"; o
selo de cada cartão mostra o prazo ou o status, em vermelho quando
atrasada.
O botão "Nova tarefa" abre o mesmo formulário de tarefa do resto do app.

No formulário de tarefa, o switch **Pública** vem **desligado** nas tarefas
novas (a partir de 2026-12-10; antes vinha ligado). Desligado, a tarefa fica
privada: só aparece para o responsável, para quem criou e na Ficha do
cliente. Ligado, aparece também no Quadro da Equipe. As tarefas criadas antes de
2026-12-02 ficaram privadas.

## Minha conta / Gerenciar usuários

Configurações (usuários, perfis de acesso, templates, integrações, contatos
ativos, Health Score, últimas atualizações) e Minha conta são React desde
2026-12-17, com o mesmo comportamento. Diferenças pequenas: erros de
validação do modal de usuário aparecem dentro do modal (antes era um
alerta), e "Transferir carteira" fora do modal de usuário abre num modal
com o X de fechar.

- Tela de login (`/login-app`, redesenhada em 2026-12-11): fundo azul com a
  chamada "Painel de Controle do CS", foto do mapa do Brasil com o caminhão e
  cartão "Bem-vindo(a)!" à direita, com a logo oficial da Systemsat. O acesso é
  só por usuário (não por e-mail). O olho no campo Senha mostra/oculta a senha;
  "Precisa de ajuda?" orienta a falar com um administrador, que redefine a
  senha ou cria o usuário. No celular aparecem só a logo e o cartão. No
  primeiro acesso do sistema (banco sem usuários) o mesmo cartão pede o
  usuário administrador e a confirmação da senha.
- Perfil do próprio usuário (nome, foto, telefone, aniversário), troca de
  senha, tema claro/escuro.
- Nome de exibição (2026-12-15): a própria pessoa edita em Minha conta
  (o admin também, em Equipe). É o nome mostrado no topbar (senão Nome +
  Sobrenome, senão o login), nos clientes e nos filtros. Ao trocar, o nome
  muda em todos os clientes ligados à pessoa pelo código — a carteira não
  muda. Não pode ficar vazio (se já existia) nem repetir o de outro usuário.
- Senha definida ou restaurada por um admin é provisória. Ao entrar com ela,
  a pessoa cai na tela "Alterar senha" (fundo escuro com grade, o do login antigo) e só acessa a
  plataforma depois de definir uma senha nova (mínimo 4 caracteres, diferente
  da provisória). A seta de voltar sai e retorna ao login.
- Perfis de acesso: `adm`, `analista`, `visualizacao`.
- Cadastro do usuário (modal em seções, 2026-12-05):
  - **Identificação:** nome, nome de exibição, login, senha, área
    (`Comercial`, `Suporte`, `Treinamento`, `CS`, `Financeiro`), cargo
    (`Analista`, `Supervisor`, `Gestor`, só informativo) e Ativo.
  - **Supervisão** (só área CS com cargo Supervisor): fases supervisionadas (Implantação,
    Onboarding, Ongoing). Só sugere acompanhante nas Flags; não dá permissão.
  - **Carteira de clientes:** a área decide a lista. CS com carteira entra
    como CSM (fase do cliente) e Implantador (fase Implantação), nas fases
    marcadas (mínimo 1). Comercial com carteira entra como Consultor
    Comercial, sem fase. Outras áreas não têm carteira. Ao escolher a área,
    a carteira vem pré-marcada (CS/Comercial ligada, demais desligada),
    editável.
  - **Perfil de acesso** (painel próprio do modal desde 2026-12-09, em
    segundo lugar, também ao criar): **Perfil de ações** (`adm`, `analista`,
    `visualizacao`) — é o que define o que a pessoa pode FAZER — e **Abas
    permitidas** (ver "Perfis de acesso por aba" abaixo).
  - Desligar a carteira, desmarcar uma fase, trocar a área ou desativar
    alguém que ainda é responsável por clientes ativos é **bloqueado** e a
    tela lista os clientes a reatribuir.
  - Listas de responsável no cliente: CSM = CS ativos com carteira na fase
    do cliente; Implantador = CS ativos com carteira em Implantação;
    Consultor Comercial = Comercial ativos com carteira. Responsável atual
    que deixou de ser elegível continua aparecendo, marcado "⚠ (não
    elegível)". Responsável de tarefa: qualquer usuário ativo. Migração:
    continua listando a área CS inteira.
  - Filtros por responsável (Implantação, CRM, listas por fase, NPS,
    Projetos, Flags; CS e Comercial) listam quem tem carteira hoje, quem é
    responsável hoje e quem já foi (trocas registradas no histórico). A
    Churn é exceção desde 11/12/2026: lista só quem tem cancelamento no
    período, com a contagem.
  - A antiga subárea foi removida (2026-12-05).
- Usuário pode estar ligado a um nome da lista de Responsável (CSM) dos
  clientes.
- Configurações (só admin, pelo menu do avatar) abre primeiro uma tela com
  três cartões: Usuários, Templates e Integrações (`/configuracoes`). Cada
  um abre seu painel (`/configuracoes/admin`, `/templates`,
  `/integracoes`), e "Voltar" de um painel retorna aos cartões.
  Templates (antes "Templates de Objetivos", 2026-12-09) abre uma escolha
  com dois cards (`/configuracoes/templates`), cada um levando à sua área:
  Objetivos de implantação (`/configuracoes/templates/objetivos`) e Perfis
  de acesso (`/configuracoes/templates/perfis-acesso`). "Voltar" de uma área
  retorna à escolha.
  Integrações (2026-12-09) segue o mesmo padrão: escolha com quatro cards
  (`/configuracoes/integracoes`), cada um com sua área: URs
  (`/configuracoes/integracoes/urs`, botão "Importar URs"), Bases SSX sem
  cliente (`/configuracoes/integracoes/bases-sem-cliente`, vincular base a
  cliente) e API (`/configuracoes/integracoes/api`, com as abas
  Documentação e Chaves) e Radar (`/configuracoes/integracoes/radar`,
  2026-12-14). Endereço de área inexistente volta para a escolha;
  "Voltar" de uma área retorna à escolha.
- **Configurações → Integrações → API** (só admin), duas abas com endereço
  próprio; abrir `/configuracoes/integracoes/api` cai em Documentação:
  - **Documentação** (`/configuracoes/integracoes/api/documentacao`): se a
    API está ligada e os nomes dos sistemas com acesso (nunca as chaves),
    as rotas e filtros, como mandar a chave, a tabela de campos devolvidos
    (lida do próprio código, nunca desatualiza), os códigos de erro, um
    exemplo de `curl` com botão Copiar e como dar/cortar acesso.
  - **Chaves** (`/configuracoes/integracoes/api/chaves`): lista com
    sistema, início da chave (ex.: `k7HqZ2…`), quem criou, quando, último
    uso e situação (ativa/revogada). "Criar chave": informa-se o nome do
    sistema e o sistema gera a chave, que aparece **uma única vez**, com
    botão Copiar e aviso de que não será mostrada de novo (some ao clicar
    "Já copiei, fechar" ou ao sair da aba). Não pode haver duas chaves
    ativas com o mesmo nome. "Revogar" (com confirmação) corta o acesso na
    hora, sem reiniciar o servidor; a chave revogada continua na lista,
    para o histórico, e o nome fica livre para uma chave nova. Criar e
    revogar ficam na auditoria. O último uso é atualizado no máximo a cada
    5 minutos.
  - **Transição:** chaves da variável `API_EXTERNA_CHAVES` do Render
    aparecem na lista como "da variável do Render (somente leitura)", sem
    Revogar e sem último uso; continuam funcionando até serem tiradas da
    variável. Se o mesmo nome estiver na variável e na tela, **as duas
    chaves funcionam**, e a tela avisa nas duas linhas.
  - A API fica ligada com pelo menos uma chave ativa (na tela ou na
    variável); sem nenhuma, responde 503. Se a chave revogada era a última
    ativa, a próxima chamada com ela recebe 503 (API desligada) em vez de
    401 — nos dois casos, sem acesso.
  - Regras da API: só leitura; lista só clientes ativos, a não ser com
    `incluir_churn=1`; a busca por ID Central encontra também cliente
    cancelado (vem com `em_churn: true`); a chamada deve partir do servidor
    do outro sistema, nunca do navegador.
- A tabela de usuários ordena por qualquer coluna (Usuário, Tipo de acesso,
  Área, Cargo, Supervisão e carteira, Clientes, Responsável): clique no cabeçalho alterna entre
  crescente e decrescente. Valores vazios ficam sempre no fim.
- Controle de usuários ativos (2026-12-02, só admin, em Configurações >
  Usuários):
  - Coluna **Último acesso**: "Online agora", "há 12 min", "há 3 dias" ou
    "Nunca acessou" (a data completa aparece ao passar o mouse). Serve pra
    ver quem não está usando a ferramenta.
  - Switch **Ativo**: usuário desativado não consegue entrar (mensagem
    "Este usuário está desativado"), perde a sessão aberta em até ~1 minuto e
    some dos seletores de responsável/consultor, das menções `@`, da tela
    Equipe e do post de aniversário. Nada é apagado: tarefas, posts e
    auditoria continuam com o nome dele. Não é possível desativar a si mesmo
    nem o último administrador ativo. Desativar é o caminho indicado para
    quem saiu da empresa (Excluir continua existindo, mas apaga o login).
- **Online agora** (visível para todos): bolinha verde no avatar (Feed e
  comentários) e anel verde na tela Equipe para quem deu sinal nos últimos 3
  minutos; o cabeçalho do Feed mostra "N online" (nomes ao passar o mouse).
  O navegador avisa o servidor a cada 60s enquanto a aba está visível.

## Perfis de acesso por aba (etapa 1, 2026-12-09)

- **O que controla:** quais telas do menu lateral cada usuário vê. As ações
  dentro de cada tela (ver/editar/excluir) continuam no Perfil de ações
  (`adm`/`analista`/`visualizacao`) até a etapa 2.
- **Template** = conjunto nomeado de abas liberadas (ex.: "CS - Ongoing"),
  em Configurações → Templates → Perfis de acesso (só admin). Tem nome
  único, descrição e área opcionais (a área só organiza e sugere).
- **Usuário ligado ao template:** mudar o template muda o acesso de todos
  que seguem ele (o salvar pede confirmação "Isso muda o acesso de N
  usuários"). Excluir template com usuário ligado é bloqueado e lista quem
  usa.
- **Personalizar:** no modal do usuário, mexer em qualquer checkbox faz ele
  virar "Personalizado (baseado em X)" e parar de seguir o template (aviso:
  "Este usuário vai deixar de seguir o template X."). "Voltar a seguir o
  template" desfaz. Desmarcar tudo = personalizado sem nenhuma aba (só as
  sempre liberadas) — diferente de seguir o template. Escolher outro
  template no select também volta a seguir (o escolhido).
- **Quais abas a pessoa vê** (uma regra só, no backend):
  1. Perfil de ações Administrador → todas, sempre;
  2. Personalizado → as dele;
  3. Com template → as do template;
  4. Sem nenhum dos dois → todas, menos as áreas de Configurações ("Padrão"
     — ninguém perdeu acesso no deploy; os templates são atribuídos aos
     poucos).
- **Sempre liberadas** (fora da lista): Meu painel, Minha conta,
  Notificações e a Ficha do cliente.
- **Configurações por área** (2026-12-09): Templates de objetivos, Contatos
  ativos, Health Score, Integrações (URs, bases sem cliente e API, inclusive
  criar/revogar chaves) e Últimas atualizações são marcáveis no perfil de
  acesso; quem tem a área entra e edita nela, mesmo sem ser admin. O menu do
  avatar mostra "Configurações" para quem tem pelo menos uma área, e a tela
  de escolha mostra só os cards liberados. **Usuários** e **Templates →
  Perfis de acesso** continuam só para admin (quem tivesse essas áreas
  poderia se dar qualquer acesso). Só vêm marcadas explicitamente: o
  "Padrão" (sem template) não inclui Configurações.
- **Aba nova** que entrar no sistema não fica liberada em template nenhum
  (só para quem tem acesso total e para admin) — precisa ser marcada nos
  templates.
- **Onde vale:** o menu lateral mostra só as abas liberadas (grupo sem
  nenhuma some inteiro); abrir uma tela não liberada pela URL, pelo
  voltar/avançar ou por link interno leva ao Meu painel. Mudança de
  template vale no próximo carregamento da página (F5), sem relogar.
- **Ainda não vale:** os dados por trás das telas (APIs) não são barrados
  nesta etapa — pendência da etapa 2.
- Ferramentas Auxiliares é liberada por página: Central de Importação SSX
  (inclui os conversores, a Importação/Consulta e os Atalhos, que vivem
  dentro dela), Envio de Comandos, Quebra-String e Validador de Planilha. A
  visão geral de Ferramentas abre para quem tem pelo menos uma e mostra só
  os cards liberados; sem nenhuma, o grupo some do menu. Sincronizar
  Planilha continua só para admin.
- Ao criar usuário, o template cuja área bate com a área escolhida em
  "Dados do usuário" é sugerido (só sugere).
- Lista de Configurações → Usuários: coluna **Abas** com o template,
  "Personalizado" ou "Acesso total" (admin aparece como "Acesso total").

## Auditoria e histórico (transversal a todos os módulos)

- Toda ação de escrita relevante (criar/editar/excluir/concluir/reabrir)
  gera um registro de auditoria **imutável** — não existe rota de editar ou
  excluir um log de auditoria, em nenhum perfil.
- O histórico do cliente (timeline) reúne três origens: eventos manuais
  (editáveis só pelo autor ou um admin), ações de auditoria e tarefas
  (ambas não editáveis diretamente — só mudam via o processo que as gerou).
- Concluir um objetivo de Implantação e concluir um marco geram, além do
  registro de auditoria de sempre, um evento automático na timeline (setor
  "Implantação"). O evento do objetivo fica vinculado ao objetivo de origem e
  é removido quando ele é reaberto. Os eventos de marcos também são removidos
  quando o marco é reaberto; o evento geral de implantação concluída é
  removido se algum marco deixar de estar concluído.
- Projetos do cliente: o log de auditoria (entidade "projeto") é a linha
  do tempo do próprio projeto; os marcos (criado, iniciado, paralisado,
  retomado, concluído, cancelado, reaberto) viram acontecimentos na
  Timeline do cliente, setor CS. Esses acontecimentos não são removidos
  ao reabrir — o rastro é permanente.

## URs por cliente (2026-12-07)

Fonte: planilha Google de log de URs (abas "atualizados" e "D"). As abas são
logs diários que só trazem as bases que variaram no dia. Por isso tudo é
guardado, e a última medição de cada base vale até chegar uma nova.

- **Ligação com o cliente:** campo **Base SSX** do cliente (ex.:
  `SSX_WEBTRAC`), gravado em maiúsculas e único. Fica na Ficha → Informações,
  e só admin edita (mesma regra do Código IdCentral).
- **Base sem cliente:** as linhas são gravadas mesmo assim, sem cliente, e
  aparecem em Configurações → Integrações → Bases SSX sem cliente
  (`/configuracoes/integracoes/bases-sem-cliente`). O botão "Vincular" busca um cliente **existente**, preenche o
  Base SSX dele e liga todas as linhas da base. Nunca cria cliente. Um
  cliente que já tem outra base é recusado; para trocar, edita-se na Ficha.
  Trocar ou apagar o Base SSX na Ficha também religa ou solta as linhas.
- **Importação automática:** abrir a Ficha de um cliente dispara, em segundo
  plano, uma importação das datas novas se a última tem mais de 6 horas
  (tentativa falha espera 30 min para tentar de novo). Não entra na auditoria.
- **Importação manual:** botão "Importar URs" em Configurações
  → Integrações → URs (`/configuracoes/integracoes/urs`), só admin, ou `flask importar-urs`). A primeira traz o
  histórico inteiro; as seguintes, só as datas a partir da última já
  importada (`--completo` reimporta tudo). Rodar de novo não duplica.
- **Ficha → Visão Geral, card "URs":**
  - Comunicação: atualizadas (total − desatualizadas), desatualizadas e %,
    com "medido em dd/mm".
    A planilha às vezes traz desatualizadas negativo (mais atualizadas que o
    total, ex.: URs apagadas no dia). O card mostra o negativo como veio, em
    vermelho, com o aviso "possível exclusão de URs nessa data" (decisão da
    usuária: refletir, não esconder).
  - Base: total de URs e variação em 7 dias (↑/↓).
  - Medição com mais de 7 dias: data em cinza e "sem variação desde dd/mm".
  - Sem nenhum dado: "Sem medição de URs".
- **Crescimento da base x real** (mesmo card, período 7/30/90 dias ou
  "Tudo" — desde a primeira medição —, padrão 30; só dados de comunicação).
  O MESMO seletor vale para o gráfico "Evolução de URs" da seção Evolução:
  - Base = Δ total; Real = Δ atualizadas hoje; Sem comunicação = Base − Real.
  - Barra verde (real) e âmbar (sem comunicação), com o % real.
  - Se Sem comunicação for negativo, aparece "Voltaram a comunicar +N".
  - Se a medição de início é anterior ao período, a data de início fica em
    cinza.
  - Situação: dados insuficientes / sem variação relevante (as duas
    variações < 5) / crescimento / recuperação / queda.
  - Termo: sempre "sem comunicação", nunca "vazio" (uma UR desatualizada
    pode ser veículo parado ou rastreador com defeito).
  - Ainda sem alerta/flag automático: `urs_sql.calcular_crescimento` fica
    isolada para alimentar o alerta depois.

## Integração com o Radar — Treinamento (2026-12-14)

O Radar é o sistema do Treinamento. A integração traz pra Ficha o que o
Treinamento registra lá; nada além do aviso é automático: o Radar não abre
flag nem registra churn — quem decide é o CSM.

- **Avisos no Histórico:** quando o Radar avisa que o cliente foi
  **suspenso na trilha de treinamento**, **saiu da suspensão**, entrou em
  **risco de churn** ou **saiu do risco**, entra um acontecimento no
  Histórico (Timeline e Detalhado) com setor **Treinamento** e tag
  "Treinamento" (suspensão) ou "Risco de cancelamento" (risco de churn),
  com a pendência informada pelo Treinamento quando houver. O chip
  "Treinamento" do filtro de setor mostra/esconde esses acontecimentos nas
  duas visões. Esses avisos **não contam como "última ação"** do cliente
  (não tiram o cliente de "parado"), porque não são ação do CS. Junto vai
  a notificação no sininho (ver Notificações).
- **Não entram:** cancelamento (é o CS que avisa o Treinamento), entrada e
  saída de Ongoing e esteira concluída ficam só registrados no log da
  integração, sem efeito.
- **Tags no cabeçalho da Ficha:** "Suspenso no treinamento" e "Risco de
  churn (Treinamento)" enquanto o Radar disser que é assim; somem sozinhas
  quando o Radar encerrar.
- **Card "Ocorrências do Radar"** (Visão Geral, coluna da esquerda, abaixo
  do NPS): número de ocorrências e a mais recente. Aparece **sempre**, mesmo
  sem ocorrência ("Nenhuma ocorrência do Treinamento."); sem Código
  IdCentral avisa "Sem Código IdCentral — não dá pra consultar o Radar" (é
  por ele que o Radar é consultado) e, sem a integração configurada,
  "Integração com o Radar não configurada". "Ver todas" abre um modal com a
  lista (número, tipo, departamento, data, responsável, descrição) e, em
  cada ocorrência, as atualizações em linha do tempo e o campo
  **"Registrar atualização"** (até 2000 caracteres, com contador), que
  manda o texto pro Radar com o nome de quem escreveu. Quem não pode
  operar (perfil visualização) só lê. Se o Radar não receber, a
  atualização fica guardada como "Não chegou ao Radar", com **"Tentar de
  novo"** (não duplica lá). As ocorrências novas aparecem ao abrir a Ficha
  de novo (a busca no Radar roda em segundo plano).
- **Ocorrências no Histórico → Detalhado:** toda ocorrência do Radar entra
  no Detalhado (em "Tudo" e no chip Treinamento; não na Timeline nem em
  "Acontecimentos"), na data da ocorrência, com tipo, descrição e quantas
  atualizações tem. "Ver e comentar" abre o modal só daquela ocorrência,
  com as atualizações e o "Registrar atualização" (mesma regra do card).
- **Nunca cria cliente:** IdCentral do Radar sem cliente com esse Código
  IdCentral fica "sem vínculo" (lista em Configurações → Integrações →
  Radar). Preenchido o Código IdCentral, os próximos avisos já vinculam.
- **Configurações → Integrações → Radar** (só admin): se a chave da API e
  o segredo do webhook estão configurados, a URL do webhook pra cadastrar
  no Radar (com Copiar), o último evento recebido, a contagem dos últimos
  14 dias (processados, ignorados, sem vínculo, com erro), a lista de
  IdCentral sem vínculo e o botão **"Buscar eventos perdidos"** (o Radar
  guarda 30 dias; repetir não duplica). A mesma busca roda sozinha, no
  máximo a cada 15 minutos, quando alguém abre uma Ficha ou o Meu painel.

## Ficha → Visão Geral, seção "Evolução" (2026-12-08)

Abaixo dos cards da Visão Geral, um gráfico por bloco (card padrão), título à
esquerda e legenda/subtítulo à direita. Cada gráfico carrega sozinho e tem o
próprio estado vazio ("Sem histórico ainda"), sem quebrar a tela.

- **Evolução de URs** (`ur_comunicacao`): linhas "Total da base" e
  "Atualizadas", área âmbar entre as duas = sem comunicação. Mesma conta do
  card URs: atualizadas = total − desatualizadas (o "desatualizadas/total" da
  planilha), sem comunicação = desatualizadas. Correção de 2026-12-08: antes
  usava a coluna "atualizadoshoje", que não é contagem da base e passava do
  total. Desatualizadas negativo (planilha) = atualizadas limitada ao total e
  sem comunicação 0. Linha em DEGRAU: a planilha só registra dias com variação, então
  o valor vale até a próxima medição (sem interpolar); a linha começa na
  abertura do período (com a última medição anterior) e vai até hoje. Bolinha
  só nas medições reais. Tooltip: data, total, atualizadas, sem comunicação
  e % desatualizadas (o mesmo % do card URs); num ponto de degrau, avisa
  "valor medido em dd/mm". Período = seletor do card URs (7/30/90/Tudo).
- **Evolução financeira**: barras = boleto mensal, linha = valor mínimo,
  últimos 12 meses no eixo (mês sem valor aparece, sem barra). Tooltip em R$.
  Fontes, por mês:
  - registro real (`cliente_financeiro_mensal`, um por cliente por mês): cada
    Sincronizar Planilha grava o mês corrente de TODOS os clientes da planilha
    (último boleto e valor mínimo). Histórico real começa no 1º sync depois do
    deploy;
  - estimado pelo mês de contrato: boletos do 1º ao 12º mês da planilha,
    posicionados pela data de entrada; barra mais clara e tooltip "estimado
    pelo mês de contrato (Nº mês)". Só boleto (não há mínimo por mês).
  Quando houver registro real do mês, vale ele. Subtítulo mostra o mínimo atual.
- **Evolução do Health Score**: pontuação por data
  (`cliente_health_registro`), linha tracejada com a meta da fase atual
  quando houver meta configurada; fase e meta no subtítulo. A "Saude" antiga
  da planilha aparece como ponto cinza (histórico anterior).

## Health Score (2026-12-08)

Calculado pelo sistema; substitui a coluna "Saude" da planilha de CS. Unidade:
pontos (0–100). Começa em 100, cada fator desconta, mínimo 0.

| Fator | Medida | Desconto padrão |
|---|---|---|
| Perda de URs | queda do total da base em 30 dias | 5–10% → −10; > 10% → −20 |
| URs desatualizadas | % da última medição | 20–40% → −10; > 40% → −20 |
| Consumo x mínimo | URs (última medição) × valor unitário ÷ valor mínimo | < 100% → −10; < 70% → −20 |
| Chamados abertos | última contagem do SSX Desk | −3 por chamado, máx. −15 |
| Flags | ocorrências abertas nos últimos 12 meses, qualquer status | −5 por flag, máx. −15 |
| Marcos atrasados | marcos vencidos e não concluídos | −10 por marco, máx. −20 |

- Limites das faixas inclusivos onde está "5–10%" (5% e 10% → −10).
- **Fator sem dado não desconta** e aparece como "sem dados": sem 2 medições
  de URs; sem medição; sem valor unitário por UR ou sem valor mínimo; chamados
  nunca contados; sem data de entrada (marcos).
- Marcos: só para cliente com trilha de marcos (mesma regra do resto do
  sistema); cliente cancelado nunca tem marco atrasado. Vencimento = data de
  entrada + prazo do marco (7/21/60/120/180 dias).
- **Valor unitário por UR:** campo novo da ficha cadastral (Contrato &
  momento), editável. NÃO é pré-preenchido com o "Valor médio por Placa" da
  planilha (aquele é boleto ÷ URs: o fator ficaria circular).
- **Valor mínimo:** o do registro financeiro mensal mais recente; sem
  registro, o da linha da planilha de CS ("58- Minimo"), como reserva.
- **Chamados:** contagem guardada por cliente, atualizada ao abrir a Ficha e
  pela rotina diária. Se a API do SSX Desk falhar, fica a última contagem; o
  "por que" mostra a data da contagem.
- **Ficha → Visão Geral, card "Health Score"** (topo da coluna da direita):
  score com cor por faixa (≥ 80 verde, 60–79 âmbar, < 60 vermelho), fase (e
  meta, se houver), e o "por que": só os fatores que descontaram, ex.
  "−20 URs desatualizadas (46%) · −10 Marco atrasado (Quick Win…, venceu
  02/12)". Fatores sem dados em cinza no final.
- **Configurações → Health Score** (só admin): faixas, descontos e máximos de
  cada fator, faixas de cor e meta por fase (Implantação/Onboarding/Ongoing,
  vazia por padrão). Mudança auditada.
- **Quando recalcula** (1 registro por cliente por dia; recalcular no mesmo dia
  substitui): fim da importação de URs, Sincronizar Planilha (todos os
  clientes da planilha, depois do registro financeiro do mês), mudança de
  flag, de marcos, do cadastro ou de churn, contagem de chamados que mudou,
  abrir a Ficha, e a rotina diária (todos os clientes ativos).
- **Histórico anterior:** a "Saude" da planilha foi importada uma única vez
  como registro de origem "planilha" (comando `flask importar-saude-planilha`).
  Daqui para a frente vale o calculado.

## Controle de contatos ativos (2026-12-07)

Registro diário e rápido de "falei com o cliente hoje", com histórico (cada
contato é uma linha). Substitui o botão de telefone do sistema antigo, que só
gravava a data do último contato na planilha (colunas K/L).

- **O contato é do cliente, não da pessoa:** registrado por qualquer pessoa
  da equipe, inclusive o CS na implantação, conta para o responsável. Guarda
  e mostra quem registrou. **Um registro por pessoa por cliente por dia** (dia de Brasília;
  desde 14/12/2026 — antes era um por cliente por dia): na implantação, CSM
  e implantador registram cada um o seu, com a própria nota. Para status,
  último contato e cobertura o cliente conta uma vez (vale o contato "falei"
  mais recente de qualquer pessoa).
- **Canal e resultado** (14/12/2026): cada registro tem canal (Ligação,
  WhatsApp, E-mail, Reunião) e resultado ("Falei com o cliente" ou "Sem
  resposta"). **"Sem resposta"** fica no histórico como tentativa, mas não
  zera o prazo, não muda o último contato (status/urgência), não conta na
  cobertura semanal/mensal nem na foto da semana e não encerra adiamento.
  Só "Falei com o cliente" faz essas coisas. Registros importados da
  planilha antiga contam como Ligação / Falei.
- **Data do registro:** de hoje até 7 dias atrás; nunca futura (validado
  também no servidor).
- **Fora da Timeline.** Não usa a tag "Contato ativo" dos acontecimentos.
  Na Ficha aparece o botão e o popover "Últimos contatos" e, **desde
  15/12/2026, o contato com comentário (nota) entra no Histórico →
  Detalhado e no painel de Anotações como nota** (setor = área de quem
  registrou; selo "Contato · canal · resultado"; vale também "Sem
  resposta"). Ali é só leitura: editar/excluir/transformar não aparecem —
  muda pelo modal de contato. Contato sem comentário continua fora.
- **Só clientes ativos** (cliente com churn sai do controle).
- **Grupo:** Implantação enquanto a implantação não foi concluída; senão a
  fase de vida (Onboarding/Ongoing).
- **Carteira:** cada cliente está numa só, a do responsável principal
  (2027-01-02): implantador na implantação, CS nos outros grupos. Em
  implantação sem implantador fica em "Sem implantador"; fora dela e sem CS,
  em "Sem responsável". Vale para lista, filtro, métricas, cobertura, adiados e
  queda de URs.
- **Prazo:** prazo do grupo (Configurações), se preenchido; senão o prazo
  padrão (10 dias). Prazo por porte: ainda não.
- **Dias** = hoje − último contato "falei"; sem registro = "Nunca".
- **Status / cor do botão:**
  - cinza = contato feito hoje;
  - verde = dias abaixo de 70% do prazo;
  - amarelo = de 70% até o prazo;
  - vermelho = acima do prazo;
  - vermelho escuro = acima de 3× o prazo, ou "Nunca".
  - "Em dia" = dias ≤ prazo (cinza, verde e amarelo).
- **Botão de contato** (o mesmo componente em todas as telas: cabeçalho da
  Ficha, painel do Dashboard, página Contatos e carteira do Meu painel;
  modal desde 14/12/2026):
  - visual: a cor do status fica só num ponto de 8px, nunca no fundo. O
    ícone mostra o canal do último contato (telefone, balão, envelope,
    grupo); com contato "falei" hoje vira **✓ verde** (sem o ponto), em
    todas as telas. Na Ficha, botão dividido no padrão do "Notas" (ordem no
    cabeçalho: lápis, Contato, Notas, "⋯", Adicionar): ponto + ícone +
    "Contato · há X dias" ("Contato · nunca"; com contato hoje, ✓ + "Contato
    hoje" em verde) e, à direita, um chevron que abre "Últimos contatos". Nas
    listas e painéis, versão compacta (quadrado só com o ícone e o ponto). O
    tooltip mostra dias, prazo e o canal do último contato;
  - **o clique não registra direto: abre o modal "Registrar contato ·
    <cliente>"**, centralizado, com: Canal (botões com ícone, WhatsApp
    primeiro; já vem o último canal que o usuário usou neste navegador, ou
    WhatsApp), Resultado
    ("Falei com o cliente", padrão, ou "Sem resposta"), Data (Hoje, padrão;
    Ontem; Escolher, até 7 dias atrás) e Nota opcional (até 280 caracteres,
    com contador). O foco já vem em **Registrar**: o caso comum é clique +
    Enter. Enter (fora da nota) registra, Ctrl+Enter na nota registra, Esc
    fecha;
  - o modal fecha na hora e o botão já se atualiza; se o servidor recusar,
    o botão volta como estava e o modal reabre com os dados e a mensagem de
    erro;
  - **já registrei hoje:** o modal abre preenchido com o meu registro, com
    **Salvar** e **Desfazer** (exclui). Só quem registrou ou um admin edita
    ou exclui, e só registros dos últimos 7 dias;
  - **outra pessoa registrou hoje e eu não:** o modal abre normal, com a
    linha "Beto já registrou contato hoje (WhatsApp)" no topo;
  - "Últimos contatos" (até 10, inclusive os "Sem resposta"): data, ícone do
    canal, quem registrou, tag "Sem resposta" e a nota. Registro importado
    aparece como "Planilha antiga". Abre só por clique: na Ficha pelo
    chevron; na versão compacta pelo link "Ver últimos contatos" dentro do
    modal (o popover por hover saiu porque atrapalhava na tabela);
  - perfil Visualização só vê o tooltip (botão desabilitado).
- **Página CRM → Contatos** (tabela padrão desde 11/12/2026, Etapa 3):
  lista de clientes ativos (sem os adiados, que ficam em "Adiados (N)").
  Clicar no nome abre a Ficha; o botão de contato e o Adiar de cada linha
  funcionam sozinhos (a linha não é clicável).
  - **Colunas:** Contato, Cliente (IdCentral embaixo; fatores da urgência
    quando a ordem é Urgência), Urgência (badge com a nota; aparece sempre),
    Responsáveis, Grupo, Último contato (quem/planilha embaixo), Dias, Prazo,
    Última nota e Adiar.
  - **Ordenação:** clicar no cabeçalho de Cliente, Urgência, Responsáveis,
    Grupo, Último contato, Dias ou Prazo ordena (de novo inverte); vazios
    ficam no fim. Dias ordena pelo número de dias (Nunca, sem dias, no fim).
    O switch **Urgência | Tempo** continua (vale também para o painel do
    Dashboard): Urgência = maior nota primeiro; Tempo = ordem por atraso
    (dias ÷ prazo, Nunca primeiro, empate pelo nome), sem coluna — nenhum
    cabeçalho fica marcado. Ordenando por outra coluna, nenhum botão do
    switch fica marcado e o painel continua em Urgência. A ordem fica no
    navegador (mesma chave de antes; a escolha antiga continua valendo).
  - **Filtros (modelo antigo desde 15/12/2026 — o funil por coluna saiu,
    a pedido):** barra acima da tabela com Buscar (nome/IdCentral),
    Responsável (inclui "Sem implantador" e "Sem responsável"), Grupo e Status ("Precisam de
    contato" = amarelo, vermelho e vermelho escuro), um valor por campo
    ("Todos" = sem filtro). Responsável padrão = usuário logado, se ele tem
    carteira; "ver fila completa" do painel e o clique na Cobertura de Base
    chegam com os filtros aplicados. A tabela segue o padrão visual das
    tabelas (cabeçalho 44px, moldura, ordenação).
  - **Adiados (N):** conta os adiados com os filtros atuais; a lista do
    link traz só os do responsável escolhido.
- **Aba Cobertura de Base** (na página Contatos; antes "Supervisão", só
  para admin/supervisor — desde 15/12/2026 aparece para todos os usuários):
  - uma tabela por grupo (tabela padrão, só visual, sem ordenação):
    Responsável | Carteira | % em dia | Contatados na semana | % semana |
    % mês | Meta, com linha TOTAL;
  - cards de resumo por grupo e Geral; seletor das últimas 12 semanas;
  - clicar no responsável (ou em "Sem implantador") abre a lista dele naquele
    grupo;
  - TOTAL e Geral contam cliente distinto; cada cliente aparece em uma linha só;
  - "Meta: Atingida" = as três métricas na meta ao mesmo tempo; cada
    percentual também fica verde/vermelho contra a sua meta.
- **Métricas:**
  - % em dia (hoje) = clientes dentro do prazo / carteira;
  - cobertura semanal (segunda a domingo) = clientes distintos com contato
    "falei" na semana / carteira; cobertura mensal, idem no mês;
  - metas iniciais: em dia 90%, semana 25%, mês 90%.
- **Semana fechada (foto):** o app não tem agendador, então a foto da semana
  anterior (carteira, contatados e % em dia por responsável e grupo) é
  gravada no primeiro acesso às telas de contatos depois que a semana fecha.
  Só a última semana fechada; semana que ninguém abriu fica sem foto. Ao ver
  uma semana fechada, carteira/contatados/% em dia vêm da foto; a % do mês é
  recalculada até o domingo daquela semana, com a carteira de hoje. Base para
  o ranking futuro. Aparecem só as linhas da foto.
  - **Fotos da regra antiga (2027-01-02):** as fotos não são refeitas. Nas
    semanas fechadas antes da mudança, o cliente em implantação conta para o
    implantador e para o CS, enquanto a % do mês usa a regra atual. A tela
    mostra um aviso nessas semanas.
- **Ordenação Urgência | Tempo** (2026-12-08): controle segmentado na
  página Contatos; padrão Urgência; a escolha fica no navegador. Tempo = Nunca → dias/prazo, decrescente.
    Na página, desde 11/12/2026 o switch convive com a ordenação por coluna
    (ver "Página CRM → Contatos").
  - **Nota de urgência (0–100)**, calculada no backend
    (`contatos_sql.urgencia_cliente`, em lote para a lista toda):
    `nota = Σ(peso × valor) / Σ(pesos dos fatores COM dado) × 100`.
    Fator sem dado sai do numerador e do denominador (não pune nem favorece).
  - Fatores (valor de 0 a 1):
    - **tempo** = min(dias sem contato / prazo, 2) / 2; Nunca = 1.
      Rótulo: "Nunca contatado" ou "12 dias (prazo 10)".
    - **queda_urs**: medição de crescimento real das URs atualizadas da
      Ficha (janela de 30 dias), em % das atualizadas no início da janela.
      Crescimento >= 0 vale 0; queda vale linear até 1 em 20% ou mais.
      Sem 2 medições (ou início 0) = sem dado. Rótulo: "URs −15%".
    - **flag**: flag aberta — Yellow 0,4, Red 0,7, Black 1,0; sem flag = 0.
      Rótulo: "Flag vermelha".
    - **health_score**: preparado, mas inativo (sem fonte ainda; sempre
      "sem dado", peso 0).
  - Pesos em Configurações → Contatos ativos (0 a 100): tempo 40, queda de
    URs 30, flag 30, health score 0.
  - Fator novo (NPS detrator, chamados abertos) = uma fonte em
    `contexto_urgencia`, uma entrada em `FATORES` e o peso em
    `CONFIG_PADRAO`.
  - Linha igual nas duas ordens (dias + "Quem · nota" sempre visíveis,
    decisão da usuária em 2026-12-08). O modo Urgência só acrescenta a nota
    em badge ao lado dos dias (>= 70 vermelho, 40–69 amarelo, < 40 neutro;
    tooltip com a conta, ex. "Tempo 40% × 1 · URs 30% × 0.75 · Flag 30% ×
    0.7") e, numa linha embaixo, até 3 chips dos fatores que mais pesaram.
    No painel,
    o modo Urgência é uma lista só (sem os grupos Nunca/Atrasados/Vencendo);
    a fila é a mesma nas duas ordens.
- **Adiar (soneca)** (2026-12-08): na linha (painel e página), "Adiar" →
  3 dias / 1 semana / data escolhida (até 180 dias) + motivo obrigatório
  (até 140 caracteres). O cliente sai da fila (painel e lista da página, nas
  duas ordens) e volta sozinho no dia escolhido. Continua contando nas
  métricas (em dia, cobertura). Adiar de novo substitui o adiamento ativo;
  registrar um contato encerra o adiamento. "Adiados (N)" (rodapé do painel,
  topo da página) lista data de retorno, motivo e quem adiou, com "Cancelar
  adiamento". Perfil visualização não adia.
- **Configurações → Contatos ativos** (só admin): prazo padrão, prazos por
  fase (vazio = padrão) e as três metas. Mudança vai para a auditoria.
- **Importação inicial** (script único, fora da Sincronizar Planilha):
  `python -m scripts.migracoes_unicas.importar_contatos_planilha` (prévia) e
  `--aplicar`. Lê as abas Marcos e Ongoing da planilha de CS, coluna B (nome)
  e L (data do último contato), e cria um registro por cliente
  (origem "importado_planilha", sem usuário). Casa pelo nome com clientes
  ativos e lista os que não bateram, para revisão manual. Cliente nas duas
  abas: vale a data mais recente. Rodar de novo não duplica.
- **Ainda não:** ranking/pontos, penalizações, prazo por porte,
  notificação/tarefa automática, ligação com flags/churn, entrada no
  Histórico/Timeline.

## Últimas atualizações (2026-12-08)

- **Onde:** Configurações → Últimas atualizações (card e item na barra
  lateral; URL `/configuracoes/atualizacoes`). Só admin, como o resto de
  Configurações.
- **O que mostra:** uma entrada por deploy, da mais recente para a mais
  antiga: data, título e itens em linguagem de quem usa o sistema (não
  mensagem de commit). No mesmo dia, vale a ordem do arquivo.
- **De onde vem:** `atualizacoes.json`, na raiz do repositório, escrito à mão.
  Todo deploy acrescenta uma entrada no topo (ver CONTRIBUTING.md, seção 4).
  Histórico preenchido desde a v4.0 (23/09/2026); entre a v4.0 e 30/11 não
  há registro.
- **Ainda não (fase 2, planejada):** aviso de novidade para quem ainda não
  viu — só para as atualizações marcadas para avisar, não para todas. Ver
  `docs/HISTORICO_DECISOES.md`.
