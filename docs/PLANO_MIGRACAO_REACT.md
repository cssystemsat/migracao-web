# Plano de organização e migração para React — Central CRC

5 de dez. de 2026 · @Duda — atualizado em 07/12/2026

> **Situação em 06/12/2026**
>
> - **Fase 0:** concluída. A migração para React segue, em **TypeScript**.
> - **Fase 1:** concluída. `script.js` em 23 arquivos de `static/js/`,
>   `style.css` em `static/css/`, `index.html` em `templates/telas/`,
>   `modais/` e `partes/`, e as rotas do `app.py` em Blueprints em `rotas/`
>   (07/12/2026; mapa e provas em `docs/MAPA_FASE1.md`).
> - **Fase 2:** concluída antes de terminar a Fase 1, por decisão de
>   06/12. Os componentes base (`frontend/src/componentes/`) **não**
>   entraram nela (ver "Fase 2 — Fundação React").
> - **Render:** o serviço é nativo Python e já tem Node, fixado com
>   `NODE_VERSION=22.16.0`.
> - **Fase 3:** concluída em 06/12/2026. A aba CHURNS foi importada para o
>   banco, a tela lê só dele e a página de Churn está em React, com
>   Recharts, taxa de churn, os gráficos novos e o exportar. A tela de
>   teste saiu. Falta a avaliação do piloto (ver "Como avaliar o piloto").
>
> As decisões estão no `HISTORICO_DECISOES.md`, nas entradas
> "Organização do código e migração gradual para React", "Fase 2 (fundação
> React) antes de terminar a Fase 1" e "Fundação React: frontend/, build no
> deploy e tela de teste". Ao longo do texto, as notas que começam com
> **Atualização** dizem o que mudou em relação ao plano original.

## Resumo

O Flask continua como backend e o frontend migra para React aos poucos, uma
tela por vez, sem parar a entrega de funcionalidades. Antes da primeira tela
em React, o código atual é reorganizado em arquivos por assunto, sem mudar
comportamento; essa parte vale mesmo se a migração para React não seguir.

O problema que isso resolve: todo o frontend está num `script.js` de 34 mil
linhas e o backend num `app.py` de 10 mil. Arquivos desse tamanho são
difíceis de navegar e geram conflito sempre que duas frentes mexem neles, e
cada tela nova reinventa peças que bibliotecas prontas já resolvem, como os
gráficos da página de Churn.

As fases:

1. **Fase 0, pré-requisitos.** Terminar o churn pela Ficha e definir como o
   trabalho segue. *Concluída.*
2. **Fase 1, organizar o código atual.** Dividir `script.js`, `style.css`,
   `index.html` e `app.py` por assunto, só movendo código. *Concluída
   (07/12/2026).*
3. **Fase 2, fundação React.** Vite, pasta `frontend/`, build no Render e
   componentes base. *Concluída, sem os componentes base.*
4. **Fase 3, piloto.** A página de Churn em React, com Recharts e as
   melhorias combinadas. *Concluída; falta a avaliação.*
5. **Fase 4 em diante, migração tela a tela.** A Ficha fica por último; o
   fim é o React assumir a navegação inteira.

## Onde estamos hoje

O backend já está pronto para servir um frontend separado: quase todas as
rotas devolvem JSON. O que pesa é o tamanho dos arquivos de tela e de rotas.

| Arquivo | Linhas | O que tem |
|---|---|---|
| `static/script.js` | 34.077 | Todo o frontend, em cerca de 110 seções marcadas com `// ---` |
| `app.py` | 10.384 | 303 rotas, das quais 273 em `/api/...` |
| `static/style.css` | 5.873 | Todo o CSS, com variáveis de tema claro e escuro |
| `templates/index.html` | 4.727 | Todas as telas e modais numa página só |
| `models.py` | 1.057 | Modelos SQLAlchemy |

*Contagem do branch main em 05/12/2026.*

> **Atualização (06/12/2026):**
>
> - O `static/script.js` não existe mais. O código está em 23 arquivos em
>   `static/js/` (34.301 linhas no total), e o mapa da divisão está no
>   `docs/MAPA_DIVISAO_SCRIPT.md`.
> - Os outros arquivos continuam inteiros: `app.py` tem 10.399 linhas e
>   303 rotas, `style.css` tem 5.915, `index.html` 4.766 e `models.py`
>   1.058.
> - A suíte Python tem 139 testes. O frontend tem os testes do Vitest em
>   `frontend/`.

O que já funciona bem e a migração aproveita:

- Regras de negócio fora das rotas, nos módulos `*_sql.py` (`clientes_sql`,
  `flags_sql`, `projetos_sql`…).
- Componentes únicos catalogados na `DOCUMENTACAO_TECNICA.md` (abas, botões,
  barra de filtros, escala de espaçamento). Eles viram os primeiros
  componentes React.
- Documentação e histórico de decisões mantidos a cada mudança.
- 117 testes automatizados, incluindo um teste de fumaça que chama todas as
  rotas GET e um retrato das rotas (`tests/rotas_snapshot.txt`).

## Princípios da migração

Cada passo tem que poder ir para produção sozinho, sem deixar o sistema pela
metade.

- **Nada para.** Funcionalidades continuam sendo entregues durante toda a
  migração; nenhuma fase congela o produto.
- **Uma tela por vez.** Cada tela migrada é testada e publicada antes de
  começar a próxima.
- **Organizar não muda comportamento.** Na Fase 1, commits só movem código.
  Correção ou melhoria vai num commit separado.
- **Mesmo visual.** O React usa as classes e as variáveis de `static/css/`;
  quem usa o sistema não percebe qual tela é React.
- **Mesmas rotas.** O React consome as rotas `/api/...` que já existem. Rota
  nova só quando a tela precisar de um dado que ainda não tem.
- **Regra de tela nova.** Depois da Fase 2, tela nova nasce em React. Tela
  existente só migra quando chegar a vez dela no plano.
- **Decisão registrada.** Cada fase concluída entra no
  `HISTORICO_DECISOES.md`, e a `DOCUMENTACAO_TECNICA.md` descreve a
  estrutura nova.

## Fase 0 — Pré-requisitos ✅

A reorganização só começa com o main sem trabalho grande em andamento,
porque ela mexe em todos os arquivos ao mesmo tempo.

1. ✅ Terminar o registro de churn pela Ficha (branch
   `feat/registro-churn-ficha`) e fazer o merge no main.
2. ✅ Decidir se a migração para React segue: a Fase 1 vale de qualquer
   jeito e já começou; a decisão sobre React fica para antes da Fase 2.
   **Decidido: segue.**
3. ✅ Registrar no `HISTORICO_DECISOES.md` a entrada "Organização do código
   e migração gradual para React". Ela substitui a decisão de 26/11 de não
   usar biblioteca de gráfico.
4. ✅ Sem PR enquanto só uma pessoa desenvolve: commits direto no main, com
   testes e conferência no navegador antes de cada push. A exceção fica
   registrada no `CONTRIBUTING.md`.
5. ✅ Decidir JavaScript ou TypeScript para o React. TypeScript pega erro
   antes de rodar e conta no mercado, mas tem curva de aprendizado; dá para
   começar em JavaScript e adotar depois. **Decidido: TypeScript desde o
   início.**

## Fase 1 — Organizar o código atual

> **Status (07/12/2026):** concluída. O `script.js`, o `style.css`, o
> `index.html` e o `app.py` (em Blueprints) estão divididos por assunto. A
> parte de CSS, HTML e Blueprints foi feita depois da Fase 2 (ver "Fase 2
> (fundação React) antes de terminar a Fase 1" no `HISTORICO_DECISOES.md`).

Os arquivos grandes viram vários arquivos por assunto, só movendo código.
Isso já reduz conflito na dupla e deixa claro o que cada tela usa, o que
depois guia a migração.

### script.js em arquivos por assunto ✅

O `script.js` vira `static/js/<assunto>.js`, carregados no `index.html` como
scripts comuns, em ordem. Scripts comuns compartilham as mesmas variáveis
globais, então o código funciona igual sem precisar de ferramenta de build.
As seções `// ---` que já existem marcam os cortes.

| Arquivo | O que entra |
|---|---|
| `nucleo.js` | `el`, `parseJsonResponse`, formatadores de data e moeda, componentes genéricos (combobox, abas, filtros, menus) |
| `navegacao.js` | Roteador (`irParaTela`), sidebar, topbar, busca global, tema |
| `dashboard.js` | Dashboard geral e Dashboard de Implantação |
| `implantacao.js` | Clientes em implantação, kanban, marcos, linha do tempo, importação |
| `migracao.js` | Clientes e veículos em migração, sincronização SSX, comandos |
| `ficha.js` | Cabeçalho, abas, Histórico, notas, tarefas da Ficha |
| `crm.js` | Dashboard CRM, Clientes, NPS, Flags, Churn, Projetos |
| `equipe.js` | Equipe, Feed, notificações, usuários, carteira, configurações, Minha Conta |
| `conversores.js` | Conversores para SSX (KML, clientes, veículos, rastreadores, SIM cards, colaboradores, UO, áreas) e atalhos |
| `ferramentas.js` | Quebra-String, validador de planilha, deletar veículos, associar rastreadores |

Arquivo que passar de umas 3 mil linhas se divide de novo (por exemplo
`ficha-historico.js`).

Ordem de carregamento: `nucleo.js` → `navegacao.js` → arquivos de tela →
`script.js`. No carregamento, cada arquivo só usa o que veio antes dele;
listeners e funções podem chamar qualquer coisa, porque rodam depois. A
partida do app (`rotaInicial` + `irParaTela`) fica sempre no fim do
`script.js`. O mapa completo da divisão fica em
`docs/MAPA_DIVISAO_SCRIPT.md`.

> **Atualização (06/12/2026):**
>
> - A divisão final seguiu o `MAPA_DIVISAO_SCRIPT.md` e ficou um pouco
>   diferente da tabela acima. Também existem `usuarios.js`,
>   `quebra-string.js`, `quebra-string-suntech.js`, a pasta `conversores/`
>   (8 arquivos) e a Ficha em `ficha.js`, `ficha-historico.js` e
>   `ficha-abas.js`.
> - O que sobrou do `script.js` virou `static/js/inicio.js`, carregado por
>   último. É nele que fica a partida do app.
> - O build React entra depois do `inicio.js`.

### style.css e index.html ✅

- **CSS (feito em 06/12/2026):** `static/css/base.css` (variáveis,
  tipografia, componentes) mais um arquivo por assunto, com os mesmos nomes
  dos arquivos de JS, e o `ajustes-gerais.css` por último. Como o
  `style.css` estava em ordem cronológica, as regras mudaram de ordem; a
  prova foi por regras, conflitos de ordem e estilo calculado (ver
  `docs/MAPA_FASE1.md`).
- **HTML (feito em 06/12/2026):** cada tela vira `templates/telas/<tela>.html`
  e cada modal `templates/modais/<modal>.html`, juntados no `index.html` com
  `{% include %}` do Jinja; sidebar e topbar em `templates/partes/`. A página
  renderizada ficou idêntica byte a byte nos 3 perfis.

### app.py em Blueprints — concluído (07/12/2026)

As rotas saíram do `app.py` para Blueprints do Flask por assunto, em
`rotas/` (`paginas`, `usuarios`, `equipe`, `clientes`, `implantacao`,
`crm`, `dashboard`, `migracao`, `ferramentas` e `conversores/<tipo>`), com
as mesmas URLs. O `app.py` ficou com configuração, login, os hooks globais
e o registro dos Blueprints (10.444 → 299 linhas). Mapa e provas em
`docs/MAPA_FASE1.md`.

**Cuidado:** Blueprint muda o nome interno das rotas (`criar_cliente` vira
`clientes.criar_cliente`). Os `url_for(...)` e o `tests/rotas_snapshot.txt`
precisam acompanhar, e o teste de fumaça confirma que nenhuma URL sumiu.

### Como fazer sem quebrar

1. Um assunto por vez, começando pelo `nucleo.js`.
2. Commit só de mover. Na revisão, `git diff --color-moved` mostra que nada
   foi alterado.
3. A cada assunto, antes do push: rodar a suíte de testes e abrir as telas
   daquele assunto no navegador.
4. Atualizar a seção "Organização de pastas e scripts" da
   `DOCUMENTACAO_TECNICA.md`.

## Fase 2 — Fundação React ✅

> **Status (06/12/2026):** concluída e publicada.
>
> - A tela de teste fica em `/ferramentas/teste-react`.
> - Os detalhes estão em "Telas React (frontend/)" na
>   `DOCUMENTACAO_TECNICA.md`.
> - Os **componentes base** (`frontend/src/componentes/`) não foram feitos
>   nesta fase.

O React entra como "ilhas": cada tela migrada é desenhada pelo React dentro
da `<section>` que ela já ocupa no `index.html`. O roteador atual continua
decidindo qual tela aparece.

### Estrutura

- `frontend/`, um projeto Vite + React com `package.json` próprio.
- `frontend/src/telas/<tela>/`: um ponto de entrada por tela, que registra
  uma função global de montagem (`window.montarTelaChurn`).
- `frontend/src/componentes/`: as versões React dos componentes do catálogo
  (Botão, Modal, Abas, BarraFiltros, Tabela, Gráfico), com as mesmas
  classes CSS.
- `frontend/src/api.js`: um fetch único que trata erro do mesmo jeito que o
  `parseJsonResponse` de hoje.
- O build gera arquivos em `static/dist/` com um `manifest.json`. Um helper
  no Flask lê o manifest e coloca as tags `<script>` certas no `index.html`.

> **Atualização (06/12/2026): como ficou**
>
> - **TypeScript:** os arquivos são `.ts`/`.tsx`, e o fetch é
>   `frontend/src/api.ts`.
> - **Uma entrada só no build:** `frontend/src/main.tsx` registra todas as
>   funções `window.montarTela<Nome>`. Cada uma carrega a sua tela com
>   `import()`, então o React e a tela só descem quando a ilha monta.
> - **Arquivos por tela:** cada tela tem um arquivo `<Tela>.montar.tsx`,
>   que fica em `frontend/src/telas/`.
> - **Helper no Flask:** `vite_assets.py`, que fica disponível no Jinja
>   como `vite_tags()`.
> - **Componentes base:** a pasta `frontend/src/componentes/` ainda não
>   existe.

### Como uma tela é montada

```js
// script.js (roteador atual)
if (tela === "churn-crm") window.montarTelaChurn(el("tela-churn-crm"));
```

```jsx
// frontend/src/telas/churn/main.jsx
import { createRoot } from "react-dom/client";
import TelaChurn from "./TelaChurn";

window.montarTelaChurn = (container) => {
  container._raiz ??= createRoot(container);
  container._raiz.render(<TelaChurn />);
};
```

> **Atualização (06/12/2026):**
>
> - **Roteador:** `montarIlhaReact(nome, idContainer)` fica no
>   `static/js/navegacao.js`. A lista `ILHAS_REACT_POR_SUB` diz qual
>   sub-tela é React.
> - **Evento de prontidão:** o build é `type="module"` e roda depois dos
>   scripts comuns. Por isso a entrada dispara o evento
>   `ilhas-react-prontas`, e o roteador espera por ele quando a página
>   abre direto na URL da tela.
> - **Raiz do React:** `montarIlha` (`frontend/src/ilhas.tsx`) guarda a
>   raiz num `WeakMap`, no lugar de `container._raiz`.

### Desenvolvimento e deploy

- **Local:** Flask na porta de sempre e `npm run dev` do Vite ao lado, com
  proxy de `/api` para o Flask. A seção "Ambiente local" da
  `DOCUMENTACAO_TECNICA.md` ganha esse passo.
- **Render:** o comando de build passa a rodar `npm ci && npm run build`
  dentro de `frontend/` antes de instalar o Python. O Node precisa estar
  disponível no ambiente do serviço.
- **`.gitignore`:** `frontend/node_modules/` e `static/dist/` ficam fora do
  repositório; o build roda no deploy.
- **Testes:** Vitest + Testing Library para os componentes React, rodando
  junto com a suíte Python antes de cada push.

> **Atualização (06/12/2026):**
>
> - **Render:** o serviço é nativo Python e o Node já vem disponível.
>   - Build Command:
>     `node --version && pip install -r requirements.txt && cd frontend && npm ci --include=dev && npm run build`
>   - Variável `NODE_VERSION=22.16.0`.
>   - O Start Command continua `gunicorn app:app`.
>   - O `--include=dev` garante que o Vite e o TypeScript sejam
>     instalados mesmo com `NODE_ENV=production`.
> - **Local:** o Vite roda na porta 5173 e repassa para o Flask tudo que
>   não é dele (páginas, `/static`, `/api`). O Flask, com
>   `VITE_DEV_SERVER`, aponta as tags para o Vite. O passo a passo está em
>   "Ambiente local", na `DOCUMENTACAO_TECNICA.md`.

A Fase 2 termina quando uma tela de teste simples monta em produção pelo
caminho acima, sem mudar nada para quem usa o sistema.

## Fase 3 — Piloto: página de Churn

> **Status (06/12/2026):** concluída e publicada.
>
> - **Antes do React:** leitura da aba CHURNS pelo cabeçalho, lista de 12
>   motivos na Ficha e import da aba para o banco (124 clientes criados, 2
>   linhas puladas), com `CHURN_LER_PLANILHA = False`.
> - **Tela:** `frontend/src/telas/churn/`, componentes base em
>   `frontend/src/componentes/`, rota nova `/api/churn/base-mensal`.
> - **Em aberto:** a data de corte da taxa (jan/2025) segue "a confirmar".
>
> A descrição da tela está na `DOCUMENTACAO_FUNCIONAL.md` e a estrutura em
> "Telas React (frontend/)" na `DOCUMENTACAO_TECNICA.md`.

A página CRM → Churn é a primeira tela em React. Ela é isolada, só lê dados
e é a que mais ganha com uma biblioteca de gráficos, então mede o custo real
da migração com pouco risco.

### O que a tela passa a ter

- **Gráficos com Recharts**, com tooltip, legenda e animação, no lugar dos
  SVG desenhados à mão.
- **Taxa de churn (%)** no período, cancelados divididos pela base ativa,
  além da contagem.
- **Evolução mês a mês** em linha: cancelamentos e receita perdida (soma dos
  boletos).
- **Cancelamentos por motivo**, que hoje não aparecem.
- **Os gráficos que já existem:** tempo de casa, tipo (fase), persona,
  comercial e CSM.
- **Filtros, tabela e exportar Excel.** Filtros e tabela como hoje; o botão
  de exportar é novo, porque a rota já existe mas a tela nunca o teve.
  Reaproveita `/api/churn` e `/api/churn/exportar`.
- **Clique numa linha abre a Ficha do cliente**, pela função global que já
  existe.

A taxa de churn precisa do tamanho da base ativa por mês. Se nenhuma rota
devolver esse número, o piloto inclui uma rota nova de leitura.

> **Atualização (06/12/2026): escopo combinado para a Fase 3**
>
> **Antes do React, nesta ordem e cada passo num commit separado:**
>
> 1. **Corrigir a leitura da aba CHURNS.** O código lia as colunas pela
>    posição, e duas não batiam com a planilha:
>    - a coluna 18, lida como ID central, é "Soma das perdas por contrato";
>    - a coluna 5, lida como número do decisor, é "ANO".
>
>    A planilha não tem coluna de ID central. A leitura passa a ser pelo
>    nome do cabeçalho.
> 2. **Lista de motivos na Ficha.** O motivo do cancelamento vira uma lista
>    com os 12 motivos da planilha, com um campo de texto ao lado para o
>    detalhe. É uma coluna nova no banco, e a migração é aplicada pela
>    usuária antes do deploy. Os cancelamentos já registrados pela Ficha
>    são categorizados pela usuária.
> 3. **Importar a aba CHURNS para o banco, uma vez só, como clientes
>    cancelados.** Isso substitui a junção entre app e planilha que hoje
>    acontece a cada consulta.
>    - O cliente da planilha é ligado ao cadastro pelo nome normalizado,
>      só neste import.
>    - Os casos duvidosos são mostrados à usuária antes de gravar.
>    - Depois do import, a tela de Churn lê só do banco
>      (`CHURN_LER_PLANILHA = False`).
>
> **Na tela React:**
>
> - **Botão de exportar Excel:** é novo, porque a tela nunca o teve; a
>   rota `/api/churn/exportar` já existe.
> - **Componentes base:** entram junto com o piloto, só os que a tela de
>   Churn usar.
> - **Tela de teste:** a `/ferramentas/teste-react` sai no mesmo trabalho.
> - **Evento `crc:cliente-alterado`:** fica para depois, porque a tela já
>   busca os dados de novo toda vez que monta.
>
> **Taxa de churn:**
>
> - **Base no início do mês M** = clientes com entrada antes de M e sem
>   cancelamento, ou com data de saída em M ou depois. Cliente sem data
>   de entrada conta como se estivesse na base desde sempre, e a tela
>   informa quantos estão assim.
> - **Taxa do mês** = cancelados no mês ÷ base no início do mês.
> - **Taxa do período** = cancelados no período ÷ base no início do
>   período, com a média mensal ao lado (só dos meses fechados; o mês em
>   andamento fica fora dela desde 06/12/2026).
> - **Rota nova de leitura:** devolve a base no início de cada mês.
> - **Confiabilidade:** a taxa só aparece a partir da data em que os
>   cancelamentos estão completos na planilha. Antes dela, a tela mostra
>   só a contagem, com um aviso. **Data de corte: janeiro de 2025, a
>   confirmar** (a usuária ainda não tem certeza de quando a planilha
>   passou a ter todos os cancelamentos). A tela também mostra o corte
>   como "a confirmar".
> - **Mês em andamento:** marcado como parcial.
> - **"Cancelamento anunciado":** só conta quando chegar a data de saída.
> - **"Protestado":** conta como cancelamento na taxa. No import, essas
>   linhas são criadas como clientes cancelados.
>
> **Gráfico por motivo:**
>
> - uma barra por motivo da lista, do maior para o menor;
> - "Não informado" para os cancelamentos sem motivo;
> - "Sem categoria" para os registrados pela Ficha que ainda não foram
>   categorizados.

### Como avaliar o piloto

Ao final, a dupla compara com a tela atual:

- quanto tempo levou, contando a Fase 2;
- se o código ficou mais fácil de ler e de mudar;
- se o deploy e o ambiente local continuaram simples;
- se alguém que usa o sistema notou diferença fora as melhorias.

Com a resposta, decide-se seguir para a Fase 4 ou parar (ver Riscos).

## Fase 4 em diante — Migração tela a tela

As telas migram das mais isoladas para as mais ligadas ao resto, e a Ficha
fica por último. Tela nova nasce em React desde o fim da Fase 2, fora desta
lista.

1. **CRM:** Flags, NPS e Dashboard CRM. São recentes, leem poucas rotas e
   já seguem os componentes do catálogo.
2. **Equipe, Feed e Notificações.** Telas de leitura com pouca ligação com
   a Ficha.
3. **Configurações, usuários e Minha Conta.** Formulários simples, usados
   por pouca gente.
4. **Implantação:** controle, kanban, marcos e Dashboard de Implantação.
5. **Migração:** clientes, veículos e sincronização SSX.
6. **Conversores e ferramentas auxiliares.** Funcionam e mudam pouco; só
   migram quando precisarem de mudança.
7. **Ficha do cliente**, uma aba por vez: Visão geral, Histórico,
   Implantação, Onboarding, Ongoing, Migração, Projetos, Financeiro,
   Informações. O cabeçalho migra junto com a primeira aba.

### Quando a migração termina

Quando a última tela sair do JavaScript antigo:

- o React assume a navegação com React Router, mantendo as URLs de hoje
  (`/crm/churn`, `/ficha/...`);
- os arquivos de `static/js/` e as `<section>` do `index.html` são
  removidos;
- o `index.html` vira só a página que carrega o React;
- o Flask fica só como API, login e servidor dos arquivos do build.

## Regras de convivência

Durante a migração, as telas antigas e as telas em React rodam na mesma
página e conversam por poucas pontes, todas documentadas.

O roteador antigo monta as telas React; as telas React só chamam o lado
antigo para abrir a Ficha e outras ações globais. Os dois lados leem e
gravam pelas mesmas rotas do Flask.

- **Pontes pelo `window`, poucas e listadas.** Do antigo para o React:
  `window.montarTela<Nome>(container)`. Do React para o antigo: funções que
  já existem, como `carregarFichaCliente(idcentral)`. Toda ponte nova entra
  numa lista na `DOCUMENTACAO_TECNICA.md`.
- **Dados sempre frescos.** A tela React busca os dados de novo toda vez
  que é montada, sem depender dos caches do `script.js`
  (`implantacaoClientesCache` e outros).
- **Aviso de mudança por evento.** Quando um lado grava algo que o outro
  mostra (registrar churn, encerrar flag), ele dispara um evento no
  `window` (por exemplo `crc:cliente-alterado`, com o id do cliente) e quem
  estiver na tela recarrega.
- **CSS compartilhado.** O React usa as classes e as variáveis de
  `static/css/`, incluindo o tema escuro. Estilo novo vai para o arquivo de
  CSS do assunto, não para dentro do componente.
- **Permissões iguais.** O perfil do usuário continua vindo do
  `data-usuario-perfil` do `<body>`, e o Flask continua barrando ações do
  perfil Visualização.
- **Testes nos dois lados.** A suíte Python continua cobrindo as rotas; o
  Vitest cobre os componentes React; o teste de fumaça continua abrindo
  todas as rotas GET.

> **Atualização (06/12/2026):** as pontes que já existem são
> `window.montarTela<Nome>(container)` e o evento `ilhas-react-prontas`.
> As duas estão descritas em "Telas React (frontend/)" na
> `DOCUMENTACAO_TECNICA.md`.

## Riscos

O maior risco é a migração parar no meio do caminho e o sistema ficar
dividido entre dois jeitos de fazer tela por muito tempo.

| Risco | Como reduzir |
|---|---|
| Dois jeitos de fazer tela convivendo por muito tempo | Regra "tela nova = React"; revisar o andamento a cada tela migrada |
| Build do frontend quebrar o deploy no Render | Build roda localmente antes do push; comando de build documentado |
| Telas vanilla e React mostrando dados diferentes | Tela React busca os dados de novo sempre que monta; aviso por evento quando algo muda |
| Visual da tela React destoar | Mesmas classes e variáveis de `static/css/`; comparar lado a lado na revisão |
| Pouca experiência com React | Piloto pequeno antes de decidir o resto |
| Conflitos grandes durante a Fase 1 | Commits só de mover, curtos, um assunto por vez |
| Página mais pesada | Cada tela React carrega só o próprio código; Recharts só nas telas com gráfico |

### Seguir ou parar depois do piloto

- **Seguir** se a tela de Churn ficou mais fácil de mudar, o deploy
  continuou simples e a dupla quer continuar.
- **Parar** se o custo foi muito maior que o esperado ou o deploy ficou
  frágil. Nesse caso a Churn pode ficar em React como tela única, ou voltar
  para o JavaScript puro com uma biblioteca de gráficos sem React
  (ApexCharts). A Fase 1 vale de qualquer jeito.

## Próximos passos

- [x] Fazer o merge do registro de churn pela Ficha
- [x] Fase 1: `nucleo.js` e `navegacao.js`
- [x] Fase 1: helpers genéricos para o `nucleo.js`
- [x] Fase 1: `crm.js`
- [x] Commitar o `docs/MAPA_DIVISAO_SCRIPT.md` aprovado
- [x] Pendências do mapa: estado e helpers para o `nucleo.js`, Voltar e
      `irParaFicha` para o `navegacao.js`, botão de Projetos para o `crm.js`
- [x] Fase 1: `dashboard.js`
- [x] Pela ordem do mapa: `implantacao.js`, `migracao.js`, `equipe.js`,
      `usuarios.js`, Quebra-String, `conversores/`, `ferramentas.js` e a
      Ficha (três arquivos)
- [x] O que sobrar do `script.js` vira `static/js/inicio.js`, carregado por
      último
- [x] Fase 1: dividir CSS e HTML; `app.py` em Blueprints *(feito depois
      da Fase 2, por decisão de 06/12; concluído em 07/12)*
- [x] Antes da Fase 2: decidir se segue com React e se é JavaScript ou
      TypeScript, e registrar no `HISTORICO_DECISOES.md` *(segue, em
      TypeScript)*
- [x] Conferir se o Render tem Node (`node --version` no comando de build)
      *(tem; fixado em `NODE_VERSION=22.16.0`)*
- [x] Fase 2: fundação React (`frontend/`, build em `static/dist/`,
      `vite_tags()`, `api.ts`, tela de teste, Vitest)
- [x] Componentes base em `frontend/src/componentes/`, só os que a Churn
      usa (Botão, BarraFiltros, Cartões, Gráficos). *Modal, Abas e Tabela
      entram com a tela que precisar deles.*
- [x] Fase 3: corrigir a leitura das colunas da aba CHURNS
- [x] Fase 3: lista de 12 motivos na Ficha, com campo de detalhe
- [x] Fase 3: importar a aba CHURNS para o banco; a tela passa a ler só do
      banco
- [x] Fase 3: piloto da página de Churn em React (e remover a tela de teste)
- [x] Confirmar a data de corte da taxa de churn *(jan/2025, confirmada
      em 23/12/2026)*
- [ ] Avaliar o piloto e decidir seguir para a Fase 4 ou parar
- [x] Fase 4: CRM → Dashboard CRM em React *(07/12; componentes
      `StatTile`, `BarraDistribuicao`, `RankingSimples` em `Painel.tsx`)*
- [x] Fase 4: Feed (Mural da equipe) em React *(10/12;
      `frontend/src/telas/feed/`; a @menção e a presença continuam no
      `equipe.js` como pontes)*
- [x] Fase 4: CRM → NPS em React *(16/12; `frontend/src/telas/nps/`)*
- [x] Fase 4: CRM → Flags (o quadro) em React *(16/12;
      `frontend/src/telas/flags/`)*
- [x] Fase 4: modal de detalhe da flag (com anexos e visualizador) em
      React *(16/12; `frontend/src/telas/flags/detalhe/`, ponte
      `window.abrirOcorrenciaFlag` com a mesma assinatura)*
- [x] Fase 4: modais encerrar flag + registro de churn em React *(16/12;
      `telas/flags/encerrar/`, `telas/churn/ModalRegistrarChurn.tsx`)*
- [x] Fase 4: modal nova flag em React *(16/12; `telas/flags/nova/`)*
- [x] Fase 4: CRM → Clientes em React *(17/12; `frontend/src/telas/clientes-crm/`;
      modal de novo cliente e de transferência seguem no JS antigo como pontes)*
- [x] Fase 4: CRM → Projetos em React *(17/12; `frontend/src/telas/projetos-crm/`;
      o modal "Novo projeto" segue no `crm.js` porque a Ficha também usa).
      Com isso, todas as páginas do CRM são React.*
- [x] Fase 4: Equipe e Notificações em React, com a @menção e a presença
      *(17/12; `frontend/src/telas/equipe/`, `telas/notificacoes/`,
      `src/mencao.tsx`, `src/presenca.ts`; o `equipe.js` foi apagado e o
      item 2 da lista — Equipe, Feed e Notificações — está completo)*
- [x] Fase 4: Configurações (usuários, perfis de acesso, templates,
      integrações, contatos ativos, Health Score, últimas atualizações) e
      Minha Conta em React *(17/12; `frontend/src/telas/configuracoes/` e
      `telas/minha-conta/`; item 3 da lista completo)*
- [x] Fase 4: Implantação em React: Controle de Marcos (kanban e lista),
      Dashboard de Implantação e Dashboard de Onboarding *(21/12;
      `frontend/src/telas/implantacao/`). O modal do cliente, o checklist
      de marcos, a importação e a linha do tempo seguem no
      `implantacao.js` como pontes, porque a Ficha também usa. Item 4 da
      lista completo.*
- [x] Fase 4: Migração em React: Controle de Migração (Kanban e lista),
      Dashboard de Migração e, junto, Ongoing → Clientes em Ongoing
      *(21/12; `frontend/src/telas/migracao/` e `telas/clientes-fase/`).
      O modal de configuração (engrenagem), a tela de veículos e a
      sincronização SSX seguem no `migracao.js`, porque a Ficha também usa;
      eles migram com a aba Migração da Ficha (item 7).*
- [x] Fase 4: Ferramentas e conversores (item 6). Antecipado a pedido da
      usuária em 21/12, mesmo sem mudança pendente nessas telas. Vai em
      etapas:
  - [x] Etapa 1 *(21/12; `frontend/src/telas/ferramentas/`)*: Envio de
        Comandos, Sincronizar Planilha e o modal do Validador de Planilha.
  - [x] Etapa 2 *(21/12; `frontend/src/telas/ferramentas/conversores/`)*:
        os 7 conversores de planilha (clientes, veículos, rastreadores, SIM
        cards, colaboradores, UO, áreas), num componente só configurado
        por tipo.
  - [x] Etapa 3 *(21/12; `frontend/src/telas/ferramentas/kml/`)*: Conversor
        KML (motor, tela e Edição manual).
  - [x] Etapa 4 *(21/12; `frontend/src/telas/ferramentas/quebra-string/`)*:
        Quebra-String (genérico e Suntech).
  - [x] Etapa 5 *(21/12; `frontend/src/telas/ferramentas/importacao/`)*:
        Central de Importação, Importação/Consulta (login SSX, importação,
        deletar/associar em massa, consultas com a Saída) e Atalhos
        (operações em massa na SSX). Viagens e Abastecimento seguem como
        aviso "Em construção" no template (não há tela para migrar).
- [x] Fase 4: Ficha do cliente (item 7), uma aba por vez. A Visão geral já
      era React (09/12). As abas Churn e Ações, fora da lista do item 7,
      migraram em 22/12. A Visão geral/Informações da ficha sem cadastro
      era código inalcançável (o `/api/ficha` dá 404 sem cadastro desde a
      v4.0) e foi apagada em 22/12.
  - [x] Etapa 1 *(21/12; `frontend/src/telas/ficha/`)*: cabeçalho, aba
        Histórico (Timeline e Detalhado), painel Anotações e o modal "Novo
        acontecimento". Saíram `ficha-historico.js`,
        `ficha-historico-dados.js` e `modais/ficha-chat-evento.html`.
  - [x] Etapa 2 *(21/12; `frontend/src/telas/ficha/implantacao/`)*: aba
        Implantação (resumo, descrição, diagnóstico de prontidão, objetivos
        com impedimentos e o modal "Adicionar objetivo"). Saiu
        `modais/objetivo-adicionar.html`.
  - [x] Etapa 3 *(21/12; `frontend/src/telas/ficha/onboarding/`)*: aba
        Onboarding (checklist dos marcos). Saiu
        `telas/ficha-marcos-reserva.html`. A aba Ongoing não tem conteúdo
        (fica sempre oculta, "ainda não existe"), então não há o que migrar.
  - [x] Etapa 4 *(21/12; `frontend/src/telas/ficha/migracao/`)*: aba
        Migração (Ativa, Histórico e o formulário de finalização). Saiu
        `modais/finalizar-migracao.html`.
  - [x] Etapa 5 *(21/12; `frontend/src/telas/ficha/projetos/`)*: aba
        Projetos (lista, detalhe com dados, etapas e histórico do projeto).
        O cartão passou a ser o `CardProjeto` do CRM → Projetos.
  - [x] Etapa 6 *(21/12; `frontend/src/telas/ficha/financeiro/`)*: aba
        Financeiro (indicadores e linha do tempo dos boletos). Saíram
        junto as barras de abas do JS antigo, que tinham ficado sem uso.
  - [x] Etapa 7 *(21/12; `frontend/src/telas/ficha/informacoes/`)*: aba
        Informações (ficha cadastral com modo edição, documentos e
        credencial SSX).
  - [x] Aba Churn *(22/12; `frontend/src/telas/ficha/churn/`)*: resumo,
        motivo, visão por área, edição inline e desfazer. Saiu
        `static/js/ficha-churn.js`.
  - [x] Aba Ações *(22/12; `frontend/src/telas/ficha/acoes/`)*: lista de
        ações e o modal do e-mail de boas-vindas. Saiu
        `templates/modais/email-boas-vindas.html`.
- [x] Modal de cadastro do cliente *(22/12;
      `frontend/src/telas/cadastro-cliente/`)*: "Adicionar/Editar
      cliente", com a barra lateral da engrenagem da Ficha. Saiu
      `templates/modais/implantacao-cliente.html`. Seguem em JS os painéis
      de Migração e Credenciais da engrenagem, a importação de clientes e
      a linha do tempo do `implantacao.js`.
- [x] Engrenagem da Ficha: painéis de Migração e Credenciais SSX *(22/12;
      `frontend/src/telas/config-ficha/`)*, com a barra lateral comum aos
      três painéis. Saíram `templates/modais/migracao.html`,
      `liberar-planilha.html` e `ficha-credencial.html`. Seguem em JS os
      veículos da migração e a sincronização SSX (`migracao.js`).
- [x] Importação de clientes por planilha *(22/12;
      `frontend/src/telas/implantacao/ModalImportarClientes.tsx`)*. Saiu
      `templates/modais/importar-clientes.html`.
- [x] Saiu a antiga "Linha do tempo" do cliente sem IdCentral *(22/12)*:
      não abria mais, porque o IdCentral é obrigatório. Saiu
      `templates/modais/implantacao-timeline.html`. Do `implantacao.js`
      sobram só pontes e regras que a Ficha usa.
- [x] Tela de veículos da migração, com envio de comandos e verificação de
      comunicação na SSX *(23/12; `frontend/src/telas/migracao/veiculos/`)*.
      Saiu `templates/modais/veiculos-migracao.html`; o `migracao.js` caiu
      de 1.197 para cerca de 90 linhas (rótulos de etapa e as pontes do
      modal de configuração).
- [x] Dashboard inicial *(23/12; `frontend/src/telas/dashboard/`)*:
      indicadores, Modo TV, modo noturno, flags da carteira, veículos por
      status, coluna lateral e a lista dos KPIs. Saíram o
      `static/js/dashboard.js` inteiro e `templates/modais/objetivo-clientes.html`.
- [x] Modal "Novo projeto" *(23/12; `frontend/src/telas/ficha/projetos/`)*,
      a última interface do `crm.js`. Saiu `templates/modais/novo-projeto.html`.
      O `crm.js` ficou com rótulos e pontes que a Ficha usa.

## Parte estrutural (aprovada em 23/12/2026)

Depois das telas, sobram a Ficha (`ficha.js`, `ficha-abas.js`, `urs.js`,
`health.js` e as pontes de `crm.js`, `implantacao.js` e `migracao.js`), a
navegação (`navegacao.js`, `inicio.js`), a casca (barra lateral e do topo,
`usuarios.js`, `ferramentas.js`) e a base (`nucleo.js`). Cada rodada termina
com testes, documentação, commit e publicação separada (com confirmação).

Decisões:
- As URLs continuam exatamente as de hoje (links salvos, notificações,
  e-mails).
- React Router 7 no modo `createBrowserRouter`, que permite bloquear a saída
  de uma tela com alteração não salva (a Ficha precisa).
- Com o roteador, a tela é desmontada ao sair (hoje fica escondida). Os
  filtros guardados no módulo continuam; a rolagem só é guardada onde fizer
  falta.
- Ordem: Ficha primeiro, depois o roteador.

Rodadas:
- [x] 1a. Dados da Ficha em TypeScript, sem ligar nada: as funções que
      montam os dados de cada aba saem do `ficha.js` para módulos TS com
      testes. Feito em 23/12/2026: `frontend/src/telas/ficha/dadosFicha.ts`
      (+ `dadosFicha.test.ts`), reaproveitando `implantacao/marcos.ts`,
      `clientes-crm/dados.ts`, `informacoes/cadastro.ts` e os rótulos de
      flag do `historicoDados.ts`. Ninguém importa ainda; o `ficha.js`
      continua em uso até a 1b.
- [x] 1b. Ficha inteira em React (`TelaFicha`: carregar, cache, abas com o
      "Mais", URL, aviso de alteração não salva, cabeçalho, engrenagem,
      lista de flags). Saem `ficha.js`, `ficha-abas.js`, `urs.js`,
      `health.js`, `migracao.js` e a maior parte de `crm.js` e
      `implantacao.js`. Feito em 23/12/2026: `frontend/src/telas/ficha/tela/`
      (`estadoFicha.ts`, `TelaFicha.tsx`, `BarraAbasFicha.tsx`,
      `ModalListaFlags.tsx`) e `config-ficha/abrirConfig.ts`. Ficaram no
      `navegacao.js`, até a 2a, os shims `podeSairDaAbaFicha`,
      `idcentralFichaAberta`, `fecharPainelNotas` e `nomeCurtoEtapaBusca`.
- [x] 2a. React Router na área de conteúdo, com as mesmas URLs;
      `irParaTela`/`irParaFicha` viram repasses ao roteador. Saem os
      containers `templates/telas/*.html` e as ilhas. Feito em 23/12/2026:
      `frontend/src/roteador/` (`rotas.tsx`, `regras.ts`, `navegar.ts`,
      `TelaFerramentas.tsx`) e `telas/ficha/tela/RotaFicha.tsx`. A casca
      (`navegacao.js`) acompanha a URL por `window.aoMudarRotaApp`; as
      regras de permissão e URL ficam duplicadas (`regras.ts` e
      `navegacao.js`) até a 2b.
- [x] 2b. Casca em React: barra lateral, barra do topo, busca global, tema,
      menu do app e permissões por aba. Saem `navegacao.js`, `inicio.js`,
      `usuarios.js`, `ferramentas.js` e `partes/sidebar.html`/`topbar.html`.
      Feito em 23/12/2026: `frontend/src/casca/` (`Casca.tsx`, `Lateral.tsx`,
      `Topbar.tsx`, `BuscaGlobal.tsx`, `navegacao.ts`, `telas.ts`,
      `itensLateral.ts`, `estadoCasca.ts`, `listasClientes.ts`, `tema.ts`),
      montada no `#app-casca` do `index.html` com os dados de
      `window.CASCA`. Saíram também `crm.js` e `implantacao.js` (só tinham
      os caches das listas, que foram para `casca/listasClientes.ts`). Em
      `static/js/` sobra só o `nucleo.js`.
- [x] 3. Limpeza: sai o `nucleo.js`, as pontes `window.*` viram imports, os
      dados injetados pelo servidor viram um bloco só e o `index.html` fica
      só com a casca. Em duas partes:
  - [x] 3a. Sai o `nucleo.js` (23/12/2026). Colar data e barras de filtro
        foram para `frontend/src/comportamentosPagina.ts`; a sessão avulsa
        da SSX virou store em `sessaoSsx.ts` (sem `window.lerEstadoAuth`/
        `aplicarEstadoAuth`/`atualizarStatus`); saíram a ordenação
        automática de tabelas, o `data-ilha-react` e o evento
        `ilhas-react-prontas`. `static/js/` ficou vazio.
  - [x] 3b. Pontes `window.*` viram imports e os dados injetados viram um
        bloco só (23/12/2026). Ações entre telas em `acoesApp.ts`,
        recargas em `recargas.ts`, valores iniciais em
        `roteador/valoresIniciais.ts`, dados do servidor em `dadosApp.ts`
        (`<script id="dados-app" type="application/json">`). Nenhuma
        função do app fica no `window`.
