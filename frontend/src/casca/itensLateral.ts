// Itens da lateral (antes templates/partes/sidebar.html). Cada item só
// aparece se a aba estiver liberada para o usuário (perfil de acesso,
// dadosApp().abasLiberadas); grupo sem item liberado some inteiro (o servidor
// manda quais grupos aparecem em dadosApp().casca.gruposVisiveis, mesma regra de
// permissoes.grupos_sidebar_visiveis). Meu painel é sempre liberado.

export type ItemLateral = {
  id: string;
  tela: string;
  rotulo: string;
  icone: string;
  titulo?: string;
  // Aba do perfil de acesso; sem ela, sempre aparece.
  aba?: string;
  // Sub-tela de Ferramentas (botões do grupo Ferramentas).
  sub?: string;
  soPerfilQueEdita?: boolean;
};

export type GrupoLateral = { chave: string; rotulo: string; icone: string; titulo?: string; itens: ItemLateral[] };
export type EntradaLateral = { item: ItemLateral } | { grupo: GrupoLateral };

const item = (id: string, tela: string, rotulo: string, icone: string, extra: Partial<ItemLateral> = {}): ItemLateral =>
  ({ id, tela, rotulo, icone, aba: tela, ...extra });

export const LATERAL: EntradaLateral[] = [
  { item: item("nav-meu-painel", "meu-painel", "Meu painel", "home", { aba: undefined }) },
  { item: item("nav-dashboard", "dashboard", "Dashboard", "grid_view") },
  { item: item("nav-feed", "feed", "Feed", "dynamic_feed") },
  {
    grupo: {
      chave: "equipe", rotulo: "Equipe", icone: "badge", itens: [
        item("nav-equipe", "equipe", "Pessoas", "group"),
        item("nav-sub-quadro-tarefas", "quadro-tarefas", "Quadro de tarefas", "view_kanban"),
      ],
    },
  },
  {
    grupo: {
      chave: "crm", rotulo: "CRM", icone: "groups", itens: [
        item("nav-sub-dashboard-crm", "dashboard-crm", "Dashboard CRM", "bar_chart"),
        item("nav-sub-clientes-crm", "clientes-crm", "Clientes", "groups"),
        item("nav-sub-nps-crm", "nps-crm", "NPS", "sentiment_satisfied"),
        item("nav-sub-flags-crm", "flags-crm", "Flags", "flag"),
        item("nav-sub-churn-crm", "churn-crm", "Churn", "trending_down"),
        item("nav-sub-contatos-crm", "contatos-crm", "Contatos", "call", { titulo: "Contatos ativos" }),
        item("nav-sub-projetos-crm", "projetos-crm", "Projetos", "folder_open"),
      ],
    },
  },
  // Onboarding engloba a Implantação (2026-12-01). Ongoing segue em grupo próprio.
  {
    grupo: {
      chave: "onboarding", rotulo: "Onboarding", icone: "how_to_reg", itens: [
        item("nav-sub-dashboard-implantacao", "dashboard-implantacao", "Dashboard de Implantação", "monitoring"),
        item("nav-sub-dashboard-onboarding", "dashboard-onboarding", "Dashboard de Onboarding", "insights"),
        item("nav-sub-implantacao", "implantacao", "Controle de Marcos", "checklist"),
      ],
    },
  },
  {
    grupo: {
      chave: "ongoing", rotulo: "Ongoing", icone: "autorenew", itens: [
        item("nav-sub-dashboard-ongoing", "dashboard-ongoing", "Dashboard de Ongoing", "monitoring"),
        item("nav-sub-clientes-ongoing", "clientes-ongoing", "Clientes em Ongoing", "list"),
      ],
    },
  },
  {
    grupo: {
      chave: "migracao", rotulo: "Migração", icone: "sync_alt", itens: [
        item("nav-sub-dashboard-migracao", "dashboard-migracao", "Dashboard de Migração", "monitoring"),
        item("nav-sub-migracao", "migracao", "Controle de Migração", "swap_horiz"),
      ],
    },
  },
  { item: item("nav-app-personalizado", "app-personalizado", "App Personalizado", "smartphone") },
  {
    grupo: {
      chave: "ferramentas", rotulo: "Ferramentas Auxiliares", icone: "build_circle", itens: [
        item("nav-tool-ferramentas", "ferramentas", "Ferramentas Auxiliares", "apps",
          { aba: undefined, titulo: "Visão geral das Ferramentas Auxiliares" }),
        item("nav-tool-central-importacao", "ferramentas", "Central de Importação SSX", "grid_view",
          { aba: "ferramentas-central-importacao", sub: "central-importacao" }),
        item("nav-tool-comandos", "ferramentas", "Envio de Comandos", "send",
          { aba: "ferramentas-comandos", sub: "comandos", soPerfilQueEdita: true }),
        item("nav-tool-quebra-string", "ferramentas", "Quebra-String", "code",
          { aba: "ferramentas-quebra-string", sub: "quebra-string" }),
      ],
    },
  },
];

// Telas com item na lateral (a Ficha destaca a de origem; fora daqui, CRM → Clientes).
export const TELAS_DA_LATERAL = new Set(
  LATERAL.flatMap((e) => ("item" in e ? [e.item] : e.grupo.itens)).filter((i) => !i.sub && i.tela !== "ferramentas").map((i) => i.tela),
);

// Grupo de cada tela (o grupo fica destacado quando a tela é dele).
export const GRUPO_DA_TELA: Record<string, string> = Object.fromEntries(
  LATERAL.flatMap((e) => ("grupo" in e ? e.grupo.itens.map((i) => [i.tela, e.grupo.chave]) : [])),
);

// Painéis de Configurações na lateral (aparece só em Configurações).
export const ITENS_CONFIG = [
  { painel: "admin", rotulo: "Usuários", icone: "admin_panel_settings" },
  { painel: "integracoes", rotulo: "Integrações", icone: "cable" },
  { painel: "templates", rotulo: "Templates", icone: "description" },
  { painel: "contatos", rotulo: "Contatos ativos", icone: "call" },
  { painel: "health", rotulo: "Health Score", icone: "monitor_heart" },
  { painel: "atualizacoes", rotulo: "Últimas atualizações", icone: "new_releases" },
] as const;
