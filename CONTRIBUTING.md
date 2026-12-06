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
- Se as duas pessoas criarem migração ao mesmo tempo, o Alembic acusa
  "multiple heads". Quem fizer o merge por último ajusta o `down_revision`
  da sua migração para apontar para a mais recente da `main`.
- **Só uma pessoa aplica migração em produção**, logo antes do deploy, e
  avisa a outra. Combinar quem é antes de cada deploy.

## 5. Testes

- Rode os testes sempre com banco em memória explícito (o `.env` é local,
  mas os testes não devem depender dele):

  ```
  DATABASE_URL=sqlite:///:memory: python -m unittest discover tests
  ```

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

**Para usar produção, de propósito e um comando por vez:**

```
.venv/Scripts/python.exe -m scripts.dev.em_producao <módulo> [args...]
```

Exemplos:

- `... -m scripts.dev.em_producao alembic current` (qual migração está aplicada);
- `... -m scripts.dev.em_producao alembic upgrade head` (aplicar migração, seção 4);
- `... -m scripts.dev.em_producao scripts.migracoes_unicas.<script>`;
- `... -m scripts.dev.em_producao scripts.dev.run_local`: o app em
  http://127.0.0.1:5000 **gravando em produção**. Sem o atalho, o
  `run_local` se recusa a rodar.

O atalho escreve `*** PRODUÇÃO ***` no início, e a variável vale só para
aquele comando. Para testar telas, use o servidor local isolado
(`python -m scripts.dev.servidor_local`, porta 5052; ver
`docs/DOCUMENTACAO_TECNICA.md`, "Ambiente local").
