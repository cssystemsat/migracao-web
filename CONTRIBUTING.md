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
- Nunca commitar: `.env`, `credenciais.json`,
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

- `DATABASE_URL` padrão aponta para **produção** (via `.env`). Rode testes
  sempre com banco local explícito:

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
