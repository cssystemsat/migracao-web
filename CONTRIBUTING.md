# Como trabalhar neste projeto (em dupla)

Antes de qualquer tarefa, leia `DOCUMENTACAO_CENTRAL_PROJETO.md` e a parte de
`docs/` que tem a ver com o que você vai mexer (ver `CLAUDE.md`).

## 1. Branches

- `main` é **produção** (é o que vai pro Render). Ninguém commita direto nela.
- Cada tarefa ganha uma branch saída da `main` atualizada:

  ```
  git checkout main
  git pull
  git checkout -b tipo/descricao-curta
  ```

  Tipos: `feat/` (funcionalidade nova), `fix/` (correção), `refactor/`
  (reorganização sem mudar comportamento), `docs/`, `chore/` (limpeza,
  config).
  Exemplos: `feat/painel-tarefas-componente`, `fix/marcos-onboarding`.
- Branch curta: no máximo poucos dias. Quanto mais tempo aberta, mais
  conflito com o `app.py` e com os arquivos de `static/js/`.
- Antes de abrir o PR, traga as mudanças da `main` para a sua branch
  (`git pull origin main`) e resolva conflitos do seu lado.

> **Exceção temporária (desde 2026-12-05):** enquanto só uma pessoa
> desenvolve, commits vão direto no `main`, sem branch nem PR, sempre com
> os testes passando antes do push
> (`DATABASE_URL=sqlite:///:memory: .venv/Scripts/python.exe -m unittest discover tests`).
> Quando a dupla voltar a trabalhar junto, vale de novo o fluxo de branch +
> PR desta seção e da seção 3.

## 2. Commits

- Mensagem em português, no imperativo ou descritiva, dizendo **o que** muda:
  `Painel de tarefas como componente na Ficha e na Equipe`.
- Um assunto por commit. Não misture refatoração com funcionalidade nova.
- Nunca commitar: `.env`, `.env.producao`, `credenciais.json`,
  `firebase-service-account.json`, `backups/`, logs, prints de debug
  (já estão no `.gitignore` — se algo aparecer no `git status`, confira antes
  de adicionar). Use `git add <arquivo>` em vez de `git add .`.

## 3. Pull Request

- Toda mudança entra na `main` por PR, revisado pela outra pessoa da dupla.
- Descrição do PR: o que mudou, como testar, se tem migração de banco e se
  mexeu em documentação.
- Quem revisa testa localmente telas afetadas antes de aprovar.
- Mudança de regra de negócio/arquitetura atualiza `docs/` **no mesmo PR**.

## 4. Migrações de banco (Alembic)

- Uma migração por mudança de schema, criada na própria branch
  (`alembic revision -m "descricao"`), nunca editando migração já aplicada
  em produção.
- **Antes de criar uma migração, atualize a `main`** (`git pull`) e crie a
  branch a partir dela, para o `down_revision` apontar para a head mais
  recente.
- Se as duas pessoas criarem migração ao mesmo tempo, o Alembic acusa
  "multiple heads". O teste `tests/test_migracoes.py` falha nesse caso.
  Quem fizer o merge por último ajusta o `down_revision` da sua migração
  para apontar para a mais recente da `main`.
- **Migração só vai para produção depois de estar na `main`.** Se o código
  que usa a migração ainda não está pronto, mande **só o arquivo da
  migração** num PR pequeno (ela precisa ser compatível com o código atual,
  como criar tabela ou coluna nova). O `em_producao alembic upgrade`,
  `downgrade` ou `stamp` confere isso sozinho
  (`scripts/dev/checar_migracoes.py`) e cancela se alguma migração local
  não estiver na `origin/main`, estiver diferente dela ou faltar aqui.
  Para conferir sem aplicar: `.venv/Scripts/python.exe -m
  scripts.dev.checar_migracoes`.
- **Só uma pessoa aplica migração em produção**, logo antes do deploy, e
  avisa a outra. Combinar quem é antes de cada deploy.
- **Todo deploy acrescenta uma entrada no topo de `atualizacoes.json`**
  (Configurações → Últimas atualizações): `id` único que nunca muda, `data`
  (AAAA-MM-DD), `titulo` e `itens` escritos para quem usa o sistema.

## 5. Testes

- Rode os testes sempre com banco em memória explícito (o `.env` é local,
  mas os testes não devem depender dele):

  ```
  DATABASE_URL=sqlite:///:memory: python -m unittest discover tests
  ```

- **Nenhum teste chega a serviço real** (`tests/trava_servicos_reais.py`,
  ligada sozinha em toda execução da suíte): conexão para fora da máquina
  (Google Sheets/Drive, SSX, SMS Market, qualquer HTTP) levanta "chamada
  real bloqueada em teste", e o Firestore vira o fake do servidor local.
  Se o código engolir o erro, o teste falha do mesmo jeito. Teste que
  precisa de resposta de serviço usa mock explícito (`patch` de `requests`,
  `build`, `_token_para`...). Localhost segue liberado. O projeto usa
  unittest, não pytest — por isso não há `conftest.py`.

- O que só existe no Postgres (ex.: o append `logs || novos` de
  `jobs_sql.py`) é testado quando `TESTE_POSTGRES_URL` aponta para um
  Postgres **descartável** (nunca o de produção): o teste cria e apaga as
  tabelas lá. Ex.: um cluster temporário com `initdb -A trust` numa porta
  própria e `TESTE_POSTGRES_URL=postgresql://postgres@localhost:55432/teste`.

- **CI (GitHub Actions, desde 2026-12-10)**: `.github/workflows/testes.yml`
  roda a cada push e PR na `main`, em dois jobs paralelos — back-end
  (Python 3.13, `python -m unittest discover tests` com
  `DATABASE_URL=sqlite:///:memory:` e uma `CREDENCIAIS_ENCRYPTION_KEY`
  descartável gerada na hora) e front-end (`frontend/`, Node 22: `npm ci`,
  `npm run typecheck`, `npm test`). O resultado aparece na aba **Actions**
  do GitHub e no ✓/✗ ao lado do commit. O CI sozinho **não bloqueia** o
  deploy automático do Render: um push na `main` sobe mesmo com teste
  vermelho, a menos que o Render esteja configurado para esperar o CI.
  Os testes que dependem de `TESTE_POSTGRES_URL` ficam pulados no CI (não
  há Postgres lá) — rode-os localmente quando mexer em SQL específico do
  Postgres.

## 6. Componentes visuais

Elementos que se repetem (quadro de tarefas, botões, formulários, abas,
cards) são **componentes únicos**. Mudou o visual de um, muda em todos os
lugares, alterando o componente — nunca copiando CSS/JS para uma tela.
Catálogo de componentes: `docs/DOCUMENTACAO_TECNICA.md`.

## 7. Scripts

Scripts manuais ficam em `scripts/` e rodam da raiz:
`python -m scripts.backup_postgres`. Scripts em `scripts/migracoes_unicas/`
podem ser destrutivos — leia o cabeçalho antes de rodar.

## 8. Ambientes: local e produção (desde 2026-12-06)

Dois arquivos na raiz, os dois fora do git (`.gitignore`):

| Arquivo | Ambiente | Quando é lido |
|---|---|---|
| `.env` | **Local** (padrão): SQLite em `%LOCALAPPDATA%\migracao-web-teste\local.db`, chave de criptografia local, SSX Desk e Wootric desligados | Sempre, a menos que se peça produção |
| `.env.producao` | **Produção**: Postgres do Render e as chaves reais | Só com `MIGRACAO_AMBIENTE=producao`, pelo atalho abaixo |

Quem decide é `ambiente.py` (usado por `db_sql.py`, `criptografia.py` e
`migrations/env.py`). No Render nenhum dos dois arquivos existe: as
variáveis vêm do próprio Render.

**Sempre aparece o banco.** O `alembic` e os scripts de `scripts/` mostram
antes de rodar `Banco: LOCAL (SQLite …)` ou `Banco: PRODUÇÃO (postgresql
em <host>/<banco>)`, sem usuário nem senha.

**No local (padrão), sem nada de especial:**

```
.venv/Scripts/python.exe -m scripts.dev.servidor_local        # telas, porta 5052
.venv/Scripts/python.exe -m alembic upgrade head              # migração no banco local
.venv/Scripts/python.exe -m scripts.migracoes_unicas.<script> # script no banco local
```

**Em produção, de propósito e um comando por vez:**

```
.venv/Scripts/python.exe -m scripts.dev.em_producao <módulo> [args...]
```

O comando mostra o banco de produção e pede que se digite `PRODUCAO` (exceto `scripts.dev.run_local` e a leitura do Alembic, desde 2026-12-08).
Qualquer outra resposta, ou rodar sem terminal, cancela sem fazer nada. Só
os comandos de leitura do Alembic (`current`, `history`, `heads`, `show`,
`check`) rodam sem a pergunta. A confirmação vale também para quem definir
`MIGRACAO_AMBIENTE=producao` à mão, sem o atalho.

- `... -m scripts.dev.em_producao alembic current`: qual migração está
  aplicada (só lê);
- `... -m scripts.dev.em_producao alembic upgrade head`: **migração em
  produção** (seção 4);
- `... -m scripts.dev.em_producao scripts.migracoes_unicas.<script>`;
- `... -m scripts.dev.em_producao scripts.dev.run_local`: o app em
  http://127.0.0.1:5000 **gravando em produção**. Sem o atalho, o
  `run_local` se recusa a rodar.

Para testar telas, use o servidor local isolado (ver
`docs/DOCUMENTACAO_TECNICA.md`, "Ambiente local").
