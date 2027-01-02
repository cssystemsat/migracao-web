# Instruções do projeto — migracao-web

Antes de executar qualquer tarefa nova neste projeto:

1. Consultar `DOCUMENTACAO_CENTRAL_PROJETO.md` — propósito do sistema,
   público-alvo, problemas que ele resolve e princípios obrigatórios de
   desenvolvimento. Toda implementação deve respeitar esses princípios.
2. Consultar a documentação complementar pertinente à tarefa:
   - `docs/DOCUMENTACAO_FUNCIONAL.md` — regras de negócio e comportamento de
     cada módulo/tela.
   - `docs/DOCUMENTACAO_TECNICA.md` — arquitetura, stack, integrações e
     padrões técnicos (ex.: padrão dos Conversores).
   - `docs/HISTORICO_DECISOES.md` — decisões já tomadas e por quê, antes de
     alterar algo que pareça inconsistente à primeira vista.
3. Quando uma decisão tomada durante a tarefa for permanente (mudança de
   regra de negócio, de arquitetura ou de escopo), atualizar o documento
   correspondente na mesma rodada de trabalho.
4. Sinalizar ao usuário qualquer conflito ou ambiguidade relevante entre o
   pedido atual e a documentação existente antes de tomar decisões
   irreversíveis (ex.: apagar dados, remover funcionalidade, mudar schema).

## Visual vem de componentes compartilhados — regra da Duda (2027-01-02)

- Mudança pedida em uma tela é feita no componente (`frontend/src/componentes/`)
  e vale para todas as telas que o usam.
- Tela não cria estilo próprio. Exceção só quando a Duda pedir explicitamente, e
  fica registrada no `docs/HISTORICO_DECISOES.md`.

## Como testar — regra da Duda (2027-01-02)

- **Durante o trabalho:** só os testes dos arquivos que mudaram e a checagem de
  tipos.
- **Só visual (CSS, cor, texto):** sem testes de backend. Um print do que mudou
  basta.
- **Só frontend:** não rodar o backend. **Só backend:** não rodar o frontend.
- **Suíte completa:** uma vez, antes de push ou de juntar na `react-migracao` ou
  na `main`. Numa junção de vários passos, uma vez no final, depois do último
  commit.
- **Algo usado em muitas telas** (componente base, login, permissões, banco):
  rodar também os testes de quem usa.
- **Teste que falha sem relação com a mudança:** repetir só ele, não a suíte.
- **Prints:** só das telas que mudaram, em um modo. Claro e escuro só se mexeu em
  cor.

## Publicar em produção (push na main) — regra do time (2026-12-15)

O Render publica sozinho tudo o que entra na `main`. Por isso:

1. **Sempre perguntar antes de publicar**, a quem estiver pedindo (João ou
   Duda), mesmo que já tenham autorizado antes. Primeiro validar: testes
   passando e a mudança conferida localmente.
2. **Atualizar a versão logo antes do push**, depois do último commit/merge:
   `.venv\Scripts\python.exe -m scripts.dev.atualizar_versao` (faz o commit
   "Versão X.Y.Z" com o `VERSAO_COMMITS.txt`). Conferir com `--verificar`.
   A versão em produção vem desse arquivo — o Render não conta commits.
3. Migração de banco: primeiro um commit só com a migração na `main`, a
   pessoa roda `em_producao alembic upgrade head` (digita PRODUCAO), e só
   depois sobe o código que usa a coluna/tabela nova.

A documentação central não existe para bloquear mudanças legítimas pedidas
explicitamente pelo usuário — existe para manter a coerência do projeto e
evitar retrabalho.
