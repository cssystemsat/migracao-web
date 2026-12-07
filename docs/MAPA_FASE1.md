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

### Resultado (06/12/2026, feito)

17 arquivos em `static/css/`, carregados por `templates/partes/estilos.html`
nos três templates, nesta ordem: `base`, `acesso`, `navegacao`, `crm`,
`dashboard`, `implantacao`, `migracao`, `equipe`, `usuarios`,
`quebra-string`, `quebra-string-suntech`, `conversores/kml`,
`ferramentas`, `ficha`, `ficha-historico`, `ficha-abas`,
`ajustes-gerais`.

Diferenças em relação ao plano:

- **Conversores de planilha:** só o KML tem CSS próprio. Os outros 7 dividem
  as mesmas classes (`convcli-*` é reaproveitado por todos), então ficaram no
  `ferramentas.css`.
- **`acesso.css`:** login e troca de senha, que não têm JS.
- **`ajustes-gerais.css`, por último:** a barra de filtros padrão (bloco de
  2026-12-02) e os ajustes do fim do arquivo foram escritos para vencer o
  estilo próprio de cada tela (`.implantacao-toolbar`, `.churn-topbar`, o
  combobox do Quadro de tarefas). No `base.css` eles perderiam.
- **Movidos para o `base.css` por causa da ordem:** `input:disabled`
  (precisa vencer 3 regras anteriores e perder para 4 posteriores), e as 3
  anteriores junto: o componente `.switch-tema`, `.quebra-string-acoes
  select` e `.topbar-busca input`. Também foram para o base, por serem
  componentes de várias telas: `.btn-icone`, `.area-card`, `.info-item`,
  `.botoes`, `.dashboard-tiles` e todo o Sistema Unificado de Botões.
- **Ficha:** `.ficha-objetivos-*` que convivem com `.ficha-painel` ficaram no
  `ficha.css`; `.ficha-flag-painel-*` no `ficha-historico.css`.

Provas:

1. **Mesmas regras:** relendo os arquivos com o mesmo parser, os 2.446 blocos
   de topo são exatamente os do original (texto idêntico), sem bloco a mais ou
   a menos. `git diff --color-moved` marca 5.840 das 5.850 linhas como
   movidas; o resto são os cabeçalhos de cada arquivo e o caminho das fontes
   (`fonts/` → `../fonts/`, porque o arquivo mudou de pasta).
2. **Conflitos de ordem:** 142.982 pares de regras mudam de ordem e declaram
   a mesma propriedade com valor diferente e mesma especificidade. Rodando
   todos os seletores (sem estados como `:hover`, `:not`, `:has` e tema,
   o que só aumenta o que eles pegam) nas 50 telas e nos 3 perfis, **nenhum**
   par pega um mesmo elemento.
3. **Estilo calculado:** `getComputedStyle` (mais `::before`, `::after`,
   `::placeholder`, `::marker`) de todos os elementos do documento (telas e
   modais escondidos inclusos) em 50 páginas, 3 perfis (`adm`, `analista`,
   `visualizacao`) e 2 temas, mais login e troca de senha: 304 páginas, ~1,1
   milhão de elementos, **zero diferenças** (fora o `<head>`, que ganhou os
   `<link>`). O único ruído entre duas rodadas "antes" foram as partículas
   animadas do login.
4. **Churn em React:** captura da tela inteira nos dois temas, idêntica pixel
   a pixel a uma captura de antes (os gráficos variam 1–5 pixels de
   antialiasing entre rodadas, antes e depois).

Linhas do `style.css` original (commit `2daf4a0`) em cada arquivo:

- **`base.css`** (63 trechos): 1–107, 113–218, 294–477, 480, 483–487, 491, 493–531, 568–591, 597–609, 625–629, 751–752, 765, 795–804, 814–832, 843–844, 870–912, 924, 983–991, 1001–1004, 1017–1031, 1224–1235, 1273–1294, 1355–1358, 1388–1391, 1426–1441, 1512, 1538–1566, 1696–1697, 1718, 1748–1787, 2264–2283, 2508–2523, 2558–2560, 2735–2737, 2755, 2863–2876, 2886–2888, 2920–2930, 3011–3013, 3137–3147, 3284, 3357–3361, 3363–3371, 3374–3377, 3492–3502, 3511–3524, 3530, 3539–3541, 3674–3684, 3708, 4106–4107, 4110–4112, 4193–4195, 4424–4428, 4439–4440, 4574, 4834, 5291–5294, 5303–5306, 5340–5343, 5346, 5546–5547, 5775–5779
- **`acesso.css`** (3 trechos): 1298–1354, 1360–1387, 1392–1424
- **`navegacao.css`** (14 trechos): 220–242, 267–292, 1080–1092, 1109–1118, 1195–1214, 1217–1218, 1220–1222, 1236–1267, 1272, 2477–2501, 2524–2556, 2562–2677, 2684–2733, 3289–3295
- **`crm.css`** (25 trechos): 610–623, 3543–3652, 4400–4402, 4443–4452, 5103–5168, 5309–5311, 5330, 5344, 5387–5389, 5401–5420, 5423–5427, 5430–5434, 5436–5439, 5444–5446, 5451–5500, 5528–5529, 5680–5684, 5692–5693, 5709–5710, 5712, 5717–5721, 5760, 5807–5811, 5813–5816, 5847–5852
- **`dashboard.css`** (9 trechos): 593–596, 646–750, 754–764, 767–793, 3285, 3287, 4634–4649, 4869, 5170–5176
- **`implantacao.css`** (28 trechos): 534–537, 1491–1505, 1511, 1513–1536, 1568–1599, 3189, 3191, 3194, 3235, 3238, 3241–3243, 3246–3276, 3278–3280, 3282, 3286, 3300–3303, 3306–3311, 3654–3673, 3688–3706, 3709, 3711–3717, 3997–4005, 4010–4012, 4022–4033, 4113–4137, 4615–4616, 4619, 4650–4651
- **`migracao.css`** (29 trechos): 533, 538–547, 833–841, 914–922, 1007–1015, 1296, 1442–1465, 1507–1508, 1601–1684, 1687–1694, 1699–1716, 1720–1746, 3128–3135, 3149–3188, 3190, 3192–3193, 3196–3234, 3236–3237, 3239–3240, 3245, 3277, 3281, 3297–3299, 3304–3305, 4441–4442, 4453, 4462–4470, 4617–4618, 4620–4621
- **`equipe.css`** (19 trechos): 111, 1176–1193, 2849–2853, 3362, 4139–4171, 4394–4398, 4525, 4653–4752, 5178–5214, 5396–5399, 5421–5422, 5428–5429, 5435, 5440–5443, 5447–5450, 5531–5543, 5548–5550, 5556–5558, 5722–5725
- **`usuarios.css`** (24 trechos): 110, 1077–1078, 1093–1108, 1119–1174, 1215–1216, 1219, 1467–1489, 2679–2683, 2754, 2757–2833, 3001–3007, 3344–3349, 3351–3353, 4039–4081, 4173–4185, 4583–4613, 5299–5301, 5307, 5312–5329, 5331–5339, 5345, 5347–5386, 5390–5394, 5551–5555
- **`quebra-string.css`** (5 trechos): 2252–2263, 2284–2299, 2309–2317, 2364–2389, 2738–2740
- **`quebra-string-suntech.css`** (4 trechos): 2300–2308, 2319–2361, 2390–2444, 5544
- **`conversores/kml.css`** (10 trechos): 1894–1897, 1899, 2161–2189, 2192–2202, 2213, 2218, 2222–2224, 2228, 2446–2460, 2465–2474
- **`ferramentas.css`** (32 trechos): 108–109, 244–265, 479, 481–482, 490, 492, 549–566, 631–644, 805–812, 846–868, 925–981, 993–999, 1033–1075, 1789–1893, 1898, 1900–2159, 2190–2191, 2203–2212, 2214–2217, 2219–2221, 2225–2227, 2229–2250, 2461–2464, 2475, 2503–2507, 2855–2862, 2877–2885, 2889–2919, 2932–3000, 3008–3010, 3014–3126, 3195
- **`ficha.css`** (47 trechos): 1268–1270, 2741–2753, 2834–2847, 3313–3343, 3350, 3354–3355, 3372, 3379–3422, 3487–3490, 3504–3510, 3526–3529, 3531–3538, 3718–3720, 3723, 3892–3894, 3933–3952, 3986–3988, 3990, 3992–3996, 4082–4105, 4108, 4187–4192, 4197–4204, 4223–4393, 4404–4407, 4413, 4415, 4418, 4472–4524, 4527–4573, 4575–4581, 4623–4632, 4759–4763, 4871–4916, 4946–4948, 4994, 4997–5000, 5015, 5040–5042, 5049–5051, 5216–5228, 5237–5290, 5295–5297, 5513, 5515, 5727–5743, 5749–5753
- **`ficha-historico.css`** (18 trechos): 488–489, 3525, 4754–4758, 4765–4833, 4835–4868, 4918–4945, 4950–4968, 4971–4993, 4995–4996, 5001–5014, 5016–5038, 5043–5048, 5052–5101, 5230–5235, 5501–5512, 5514, 5516–5527, 5744–5748
- **`ficha-abas.css`** (25 trechos): 1005, 3424–3485, 3685–3687, 3710, 3721–3722, 3724–3891, 3895–3932, 3953–3985, 3989, 3991, 4006–4009, 4013–4021, 4034–4038, 4205–4221, 4409–4412, 4414, 4417, 4419–4423, 4429–4437, 4455–4460, 5755–5759, 5761–5774, 5780–5805, 5812, 5818–5846
- **`ajustes-gerais.css`** (5 trechos): 5560–5679, 5685–5691, 5694–5708, 5711, 5713–5715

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

### Resultado (06/12/2026, feito)

101 arquivos: `partes/sidebar.html` e `partes/topbar.html`, 22 telas
(`telas/ficha-marcos-reserva.html` é o `#marcos-pagina-reserva`), 16
subtelas de Ferramentas e 61 modais. O `index.html` foi de 4.635 para 233
linhas. Os comentários `<!-- -->` colados acima de cada bloco foram junto; os
`{# #}` que descrevem grupos de telas ficaram no `index.html`.

Provas: o HTML renderizado de 7 páginas (`/`, Ficha em duas abas,
Configurações, Ferramentas › Comandos, Churn, Equipe) para cada perfil (`adm`,
`analista`, `visualizacao`), mais login e troca de senha, é idêntico byte a
byte ao de antes (23 páginas; duas rodadas "antes" já davam idênticas entre
si). `git diff --color-moved` marca as 4.487 linhas como movidas; as únicas
linhas novas são as 101 de `{% include %}`.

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

### Resultado (07/12/2026, feito)

11 commits, um assunto por commit, na ordem `comum` + `ssx` →
`conversores/*` → `implantacao` → `ferramentas` → `migracao` → `clientes`
→ `crm` → `dashboard` → `equipe` → `usuarios` → `paginas`. O `app.py`
foi de 10.444 para 299 linhas.

| Arquivo | Linhas |
|---|---|
| `app.py` (configuração, login, hooks, registro) | 299 |
| `rotas/comum.py` / `rotas/ssx.py` | 408 / 317 |
| `rotas/paginas.py`, `usuarios.py`, `equipe.py`, `clientes.py` | 216, 578, 554, 609 |
| `rotas/implantacao.py`, `crm.py`, `dashboard.py`, `migracao.py` | 1.001, 585, 166, 964 |
| `rotas/ferramentas.py` | 2.080 |
| `rotas/conversores/` (8 arquivos) | 174 a 478 cada |

Diferenças em relação ao plano:

- **Ordem:** `implantacao` veio antes de `ferramentas`, porque Ferramentas
  importa dela (`_etapa_a_partir_dos_marcos`, `_sincronizar_eventos_marcos`).
  Os conversores não dependem de Ferramentas: só de `rotas/ssx.py`.
- **Firestore em `rotas/comum.py`:** o mapa deixava o Firestore no
  `app.py`, mas quem usa o `db` são as rotas de catálogo de Ferramentas, e
  Blueprint não pode importar do `app.py`. O `app.py` reimporta o `db`
  (`app.db` continua valendo para o `servidor_local` e os scripts antigos).
- **O que foi para `comum.py`:** saiu de uma regra, não de lista manual:
  item usado por mais de um assunto vai para `comum` (ou `ssx`, se for do
  cliente SSX); o resto vai para o único assunto que usa. As constantes de
  Implantação usadas fora dela ficam em `rotas/implantacao.py`, salvo as
  que o próprio `comum.py` usa (`IMPLANTACAO_ETAPAS`, `_ETAPA_PADRAO`,
  `_MARCOS`), que ficaram nele para não criar ciclo.
- **Sem uso no código:** `FLAG_CLIENTE_OPCOES` foi para `crm`,
  `CAMPOS_MIGRACAO_ATTEMPT_PADRAO` e `_contar` para `migracao`,
  `_gerar_comando_sms_legado` para `ferramentas`. `APP_USUARIOS_COLLECTION`
  ficou no `app.py` (o script antigo de migração de usuários lê
  `app.APP_USUARIOS_COLLECTION`).
- **Import no meio do arquivo:** o `from clientes_sql import ROTULOS_FASE`
  subiu para os imports de cada módulo; o comentário dele (sobre
  `app.ROTULOS_FASE`, que ninguém usa) saiu.

Mudanças necessárias fora de mover (nenhuma muda comportamento):

- `@app.route` → `@bp.route`; `app.logger` → `current_app.logger` (o mesmo
  logger, pelo contexto da requisição), em 6 lugares.
- Endpoints com prefixo: os 5 `url_for("index")` do login e o de
  `/configuracoes/admin` (`rotas/paginas.py`) viraram `paginas.index`; o
  `url_for('foto_meu_perfil')` da topbar virou `usuarios.foto_meu_perfil`.
  O de `/configuracoes/admin` só apareceu na prova das páginas renderizadas
  (analista e visualização recebiam 500 em vez do redirect para `/`), e foi
  corrigido antes do commit.
- `tests/rotas_snapshot.txt` regenerado a cada commit, depois de conferir
  que URL e métodos não mudaram.
- Testes: `patch.object(app, …)` passou para o módulo onde a rota procura o
  nome (`rotas.implantacao`, `rotas.ferramentas`, `rotas.clientes`,
  `rotas.crm`); `app.<modulo>_sql` e `app.threading` viraram o próprio
  módulo (o mesmo objeto). O script
  `scripts/migracoes_unicas/importar_churns_planilha.py` chama as funções de
  churn por `rotas.crm`.

Provas, em cada um dos 11 commits:

1. **Diff só movido:** comparando as linhas adicionadas com as removidas
   (contando `@bp.route` = `@app.route` e `current_app.logger` =
   `app.logger`), sobram só cabeçalhos, imports, o registro dos Blueprints
   e os `url_for` acima.
2. **Rotas:** URL + métodos do snapshot idênticos (305 linhas), e o nome de
   cada endpoint, sem o prefixo, é o mesmo de antes.
3. **Roteamento:** para cada regra, uma URL de exemplo perguntada ao
   `url_map` com 7 métodos (GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS):
   os 1.876 casamentos (endpoint e argumentos, 405 com os métodos aceitos,
   redirect) idênticos aos de antes.
4. **Suíte Python** (171, com o teste de fumaça) e **Vitest** (21) passando.
5. **Telas:** o roteiro do navegador idêntico, e as 23 páginas renderizadas
   pelo servidor local (7 telas × 3 perfis, login e troca de senha)
   idênticas byte a byte.
6. **No último commit, todas as páginas × perfis:** as 29 rotas de página
   em 4 situações (sem login, adm, analista, visualização), comparadas com o
   código de antes dos Blueprints: status, redirect e corpo idênticos nos
   116 casos.
