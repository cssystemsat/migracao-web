// Regras puras do Histórico da Ficha (sem React, sem fetch): filtros do
// Detalhado, painel de Anotações, eventos "sintéticos" (migração, chamados,
// NPS, flags, tarefas, Radar) e as cores de setor/tag. Vieram de
// static/js/ficha-historico-dados.js e ficha-historico.js (React desde
// 2026-12-21). Testes em historicoDados.test.ts.

// --- Tipos ---------------------------------------------------------------

export type Evento = {
  id: number | string;
  setor: string;
  tag?: string;
  titulo: string;
  descricao?: string;
  data?: string; // "AAAA-MM-DD"
  responsavel?: string;
  registrado_em?: string | null;
  criado_em?: string;
  editado_em?: string | null;
  editado_por?: string | null;
  nota_id?: number | null;
  nota_criado_em?: string | null;
  nota_autor_nome?: string | null;
  origem_tipo?: string | null;
  // Só nos sintéticos (não gravados em cliente_eventos).
  sintetico?: boolean;
  sinteticoRotulo?: string;
  cor?: string | null;
  categoriaChamado?: string;
  detalhe?: string;
  tarefa?: { id: number | null; titulo: string; existe: boolean; podeAbrir: boolean; clienteId: number };
  radar?: { clienteId: number; ocorrenciaId: string };
  radarNumero?: string;
  radarTipo?: string;
  radarLeitura?: { participantes: string; nota: string } | null;
  radarDescricao?: string;
  grupoAtendimentos?: Evento[];
};

export type Nota = {
  id: number;
  texto: string;
  criado_em: string;
  autor_nome?: string | null;
  autor_area?: string | null;
  editado_em?: string | null;
  editado_por?: string | null;
  pode_excluir?: boolean;
  origem?: string | null;
  contato_canal?: string | null;
  contato_resultado?: string | null;
};

export type Migracao = { id: number; data_inicio?: string | null; data_fim?: string | null; status: string; motivo?: string | null };
export type ChamadoConcluido = { id: number | string; title?: string; category?: string; description?: string; createdAt?: string };
export type AvaliacaoWootric = { wootric_id: number | string; score: number; text?: string; created_at?: string };
export type EventoFlag = { id: number; tipo: string; de?: string | null; para?: string | null; texto?: string | null; data?: string; autor_nome?: string | null };
export type FlagFicha = {
  id: number; nivel: string; flag: string; status: string; aberta: boolean; problema: string;
  dias_em_flag: number; dias_no_status: number; data_aproximada: boolean; desfecho?: string | null;
  responsavel_nome?: string | null; aberta_em?: string; encerrada_em?: string | null; eventos?: EventoFlag[];
};
export type ItemHistoricoTarefa = {
  id: number; tarefa_id: number | null; momento: string; criado_em: string; autor_nome?: string | null;
  descricao?: string | null; titulo_tarefa?: string | null; tarefa_existe?: boolean; pode_abrir?: boolean;
};
export type OcorrenciaRadar = {
  id: string; numero?: string | number | null; tipo?: string | null; descricao?: string | null;
  dataOcorrencia?: string | null; criadaEm?: string | null; responsavel?: string | null; atualizacoes?: unknown[];
};

// --- Datas -----------------------------------------------------------------

// "AAAA-MM-DD" no fuso do navegador (dataLocalIsoDe do nucleo.js).
export function dataLocalIso(valor: string | number | Date): string {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// "HH:MM" pt-BR (horaLocalDe do nucleo.js).
export function horaLocal(iso: string | null | undefined): string {
  const d = new Date(iso || "");
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

// "AAAA-MM-DD" -> "DD/MM/AAAA" ("" se não tiver 3 partes).
export function dataBR(iso: string | null | undefined): string {
  const partes = String(iso || "").split("-");
  if (partes.length !== 3) return "";
  const [ano, mes, dia] = partes;
  return `${dia}/${mes}/${ano}`;
}

// Diferença em dias corridos entre duas datas "AAAA-MM-DD" (sem hora).
export function diasEntreDatasIso(dataA?: string, dataB?: string): number | null {
  const pa = String(dataA || "").split("-");
  const pb = String(dataB || "").split("-");
  if (pa.length !== 3 || pb.length !== 3) return null;
  const [anoA, mesA, diaA] = pa.map(Number);
  const [anoB, mesB, diaB] = pb.map(Number);
  const a = new Date(anoA, mesA - 1, diaA);
  const b = new Date(anoB, mesB - 1, diaB);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

// "HH:MM" local de um instante ISO ("" se vazio/inválido).
export function horaHHMMLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// Data "AAAA-MM-DD" + hora "HH:MM" no fuso local -> ISO (UTC), ou null.
export function isoDeDataHoraLocal(data: string, hora: string): string | null {
  if (!data || !hora) return null;
  const [a, m, d] = data.split("-").map(Number);
  const [h, min] = hora.split(":").map(Number);
  const dt = new Date(a, m - 1, d, h, min);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
}

// "AAAA-MM-DD" de `dias` antes de `hojeIso` (calendário, sem fuso).
export function diaIsoMenos(hojeIso: string, dias: number): string {
  const [a, m, d] = String(hojeIso).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d - dias)).toISOString().slice(0, 10);
}

// Primeiras letras do nome (até 2), para o avatar da nota.
export function iniciaisNome(nome: string | null | undefined): string {
  const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[1][0]).toUpperCase();
}

// --- Cores de setor e tag ----------------------------------------------------
// Cópia das tabelas de static/js/implantacao.js (a Linha do tempo da
// Implantação ainda usa as de lá); historicoDados.test.ts confere que as duas
// continuam iguais.

export const EVENTO_TAGS: [string, string][] = [
  ["Operação", "#2563EB"],
  ["Migração", "#84CC16"],
  ["Fricção", "#EAB308"],
  ["Sugestão de desenvolvimento", "#D1D5DB"],
  ["Travamento", "#FCA5A5"],
  ["Problema", "#991B1B"],
  ["Comercial", "#1D4ED8"],
  ["Treinamento", "#0D9488"],
  ["Financeiro", "#B45309"],
  ["Contato ativo", "#0EA5E9"],
  ["Contato passivo", "#7DD3FC"],
  ["Risco de cancelamento", "#DC2626"],
  ["Novo projeto", "#8B5CF6"],
  ["Suporte", "#6D28D9"],
  ["NPS", "#DB2777"],
  ["App Personalizado", "#FF1493"],
];
export const EVENTO_TAG_COR: Record<string, string> = Object.fromEntries(EVENTO_TAGS);
export const EVENTO_TAG_COR_PADRAO = "#94A3B8";
// Tags que só dão cor ao vínculo automático setor<->tag: ficam fora da
// legenda e do filtro de Tags (já aparecem no filtro de Setor).
const EVENTO_TAGS_OCULTAS_DO_FILTRO = new Set(["Suporte", "Comercial", "Treinamento", "Financeiro", "NPS"]);
export const EVENTO_TAGS_FILTRAVEIS = EVENTO_TAGS.filter(([nome]) => !EVENTO_TAGS_OCULTAS_DO_FILTRO.has(nome));

export const IMPLANTACAO_SETOR_COR: Record<string, string> = {
  "Implantação": "var(--amarelo-escuro)",
  "CS": "var(--violeta)",
  "Migração": EVENTO_TAG_COR["Migração"],
  "Suporte": EVENTO_TAG_COR["Suporte"],
  "Comercial": EVENTO_TAG_COR["Comercial"],
  "Treinamento": EVENTO_TAG_COR["Treinamento"],
  "Financeiro": EVENTO_TAG_COR["Financeiro"],
  "NPS": EVENTO_TAG_COR["NPS"],
};

export const EVENTO_TAG_CHIP: Record<string, { bg: string; fg: string }> = {
  "Operação": { bg: "#DBEAFE", fg: "#1D4ED8" },
  "Migração": { bg: "#ECFCCB", fg: "#4D7C0F" },
  "Fricção": { bg: "#FEF9C3", fg: "#A16207" },
  "Sugestão de desenvolvimento": { bg: "#F3F4F6", fg: "#4B5563" },
  "Travamento": { bg: "#FEE2E2", fg: "#B91C1C" },
  "Problema": { bg: "#FEE2E2", fg: "#7F1D1D" },
  "Comercial": { bg: "#DBEAFE", fg: "#1D4ED8" },
  "Treinamento": { bg: "#CCFBF1", fg: "#0F766E" },
  "Financeiro": { bg: "#FEF3C7", fg: "#92400E" },
  "Contato ativo": { bg: "#E0F2FE", fg: "#0369A1" },
  "Contato passivo": { bg: "#F0F9FF", fg: "#0C4A6E" },
  "Risco de cancelamento": { bg: "#FEE2E2", fg: "#991B1B" },
  "Novo projeto": { bg: "#EDE9FE", fg: "#5B21B6" },
  "Suporte": { bg: "#EDE9FE", fg: "#6D28D9" },
  "NPS": { bg: "#FCE7F3", fg: "#BE185D" },
  "App Personalizado": { bg: "#FFE4F2", fg: "#C2006D" },
};

// Setores e tags do modal "Novo acontecimento" (mesma lista do template
// antigo modais/ficha-chat-evento.html). "Suporte" e "NPS" não são tags
// selecionáveis (só dos sintéticos).
export const SETORES_ACONTECIMENTO = ["Implantação", "CS", "Migração", "Suporte", "Comercial", "Treinamento", "Financeiro", "NPS"];
export const TAGS_ACONTECIMENTO = [
  "Operação", "Migração", "Fricção", "Sugestão de desenvolvimento", "Travamento", "Problema", "Comercial",
  "Treinamento", "Financeiro", "Contato ativo", "Contato passivo", "Risco de cancelamento", "Novo projeto",
  "App Personalizado",
];

// Cor da bolinha (Timeline e rail do chat): cor própria, senão a da tag,
// senão a do setor.
export function corBolinhaTimeline(ev: Evento): string {
  return ev.cor || (ev.tag && EVENTO_TAG_COR[ev.tag]) || IMPLANTACAO_SETOR_COR[ev.setor] || EVENTO_TAG_COR_PADRAO;
}
export function corChatEvento(ev: Evento): string {
  if (ev.cor) return ev.cor;
  return ev.tag ? (EVENTO_TAG_COR[ev.tag] || EVENTO_TAG_COR_PADRAO) : (IMPLANTACAO_SETOR_COR[ev.setor] || "var(--cinza-300)");
}

// --- Nota -> acontecimento ------------------------------------------------------

// Primeira frase da nota (até o primeiro . ! ? seguido de espaço, ou a
// primeira quebra de linha), cortada em 80 caracteres sem partir palavra.
export function primeiraFraseNota(texto: string | null | undefined, limite = 80): string {
  const limpo = String(texto || "").trim();
  if (!limpo) return "";
  const linha = limpo.split(/\r?\n/)[0].trim();
  const m = linha.match(/^(.+?[.!?])(\s|$)/);
  let frase = (m ? m[1] : linha).trim();
  if (frase.length > limite) {
    const corte = frase.slice(0, limite);
    const espaco = corte.lastIndexOf(" ");
    frase = (espaco >= limite / 2 ? corte.slice(0, espaco) : corte).trim();
  }
  return frase;
}

// Campos do modal "Transformar em acontecimento": título = primeira frase,
// descrição = texto, data = dia da nota, responsável = autor, setor = área
// do autor se for um setor válido.
export function dadosAcontecimentoDaNota(nota: Partial<Nota> | null, setoresValidos: string[], dataLocal: (iso: string) => string) {
  const area = nota && nota.autor_area;
  return {
    titulo: primeiraFraseNota(nota && nota.texto),
    descricao: String((nota && nota.texto) || ""),
    data: nota && nota.criado_em ? dataLocal(nota.criado_em) : "",
    responsavel: (nota && nota.autor_nome) || "",
    setor: area && (setoresValidos || []).includes(area) ? area : "",
  };
}

// Hora do acontecimento no chat: tarefa = criado_em; senão registrado_em;
// senão a hora da nota de origem. Só vale no mesmo dia do acontecimento.
export function horaOrdemEventoChat(ev: Partial<Evento>, dataLocal: (iso: string) => string): string {
  if (ev.criado_em) return ev.criado_em;
  const dia = ev.data || "";
  if (ev.registrado_em && dataLocal(ev.registrado_em) === dia) return ev.registrado_em;
  if (ev.nota_criado_em && dataLocal(ev.nota_criado_em) === dia) return ev.nota_criado_em;
  return "";
}

// --- Painel de Anotações -----------------------------------------------------------

// Notas + acontecimentos de Hoje ou dos últimos 7 dias (hoje e os 6
// anteriores), sem os automáticos do Radar. ultimoDia = dia do registro mais
// recente de todos (para o "Nada anotado hoje").
export function itensPainelAnotacoes(eventos: Evento[], notas: Nota[], modo: string, hojeIso: string, dataLocal: (iso: string) => string) {
  const desde = modo === "7dias" ? diaIsoMenos(hojeIso, 6) : hojeIso;
  const noPeriodo = (dia: string) => !!dia && dia >= desde && dia <= hojeIso;
  const evs = (eventos || []).filter((ev) => ev.origem_tipo !== "radar_evento");
  const diasNotas = (notas || []).map((n) => [n, dataLocal(n.criado_em)] as const);
  const todosDias = evs.map((ev) => ev.data || "").concat(diasNotas.map(([, d]) => d))
    .filter((d) => d && d <= hojeIso).sort();
  return {
    eventos: evs.filter((ev) => noPeriodo(ev.data || "")),
    notas: diasNotas.filter(([, d]) => noPeriodo(d)).map(([n]) => n),
    ultimoDia: todosDias.length ? todosDias[todosDias.length - 1] : "",
  };
}

// --- Histórico > filtros -----------------------------------------------------------------

// "(Sem tag)": evento sem tag e nota (nota não tem tag).
export const FICHA_TIMELINE_SEM_TAG = "";

// As duas categorias da API do SSXDesk: "Geral" = chamado de verdade;
// "Atendimento Chat" = registro automático de uma conversa.
export const CHAMADO_CATEGORIA_GERAL = "Geral";
export const CHAMADO_CATEGORIA_ATENDIMENTO_CHAT = "Atendimento Chat";

// [chave, rótulo, setores]. CS junta Implantação e Migração. Nota entra no
// chip da área de quem escreveu (autor_area).
export const FICHA_HISTORICO_SETORES: [string, string, string[]][] = [
  ["", "Todos", []],
  ["cs", "CS", ["CS", "Implantação", "Migração"]],
  ["treinamento", "Treinamento", ["Treinamento"]],
  ["suporte", "Suporte", ["Suporte"]],
  ["comercial", "Comercial", ["Comercial"]],
  ["financeiro", "Financeiro", ["Financeiro"]],
  ["nps", "NPS", ["NPS"]],
];

export type TipoDetalhado = "tudo" | "equipe" | "acontecimentos" | "notas" | "tarefas" | "outras";
// Tudo = Equipe + Tarefas + Outras áreas; Equipe = Acontecimentos + Notas.
export const FICHA_DETALHADO_FILTROS: [TipoDetalhado, string][] = [
  ["tudo", "Tudo"],
  ["equipe", "Equipe"],
  ["acontecimentos", "Acontecimentos"],
  ["notas", "Notas"],
  ["tarefas", "Tarefas"],
  ["outras", "Outras áreas"],
];

export const FICHA_DETALHADO_PERIODOS: [string, string][] = [
  ["tudo", "Todo o período"],
  ["30", "30 dias"],
  ["90", "90 dias"],
  ["ano", "Este ano"],
];

export const FICHA_SUPORTE_FILTROS_CATEGORIA: [string, string][] = [
  ["", "Suporte: todos"],
  ["chamado", "Chamado"],
  ["atendimento", "Atendimento"],
  ["registrado", "Acontecimento registrado"],
];

export function chaveSetorHistorico(setor: string | null | undefined): string | null {
  const grupo = FICHA_HISTORICO_SETORES.find(([chave, , setores]) => chave && setores.includes(String(setor ?? "")));
  return grupo ? grupo[0] : null;
}

// Setor fora de qualquer grupo nunca é escondido.
export function setorHistoricoExcluido(setor: string | null | undefined, excluidos: Set<string>): boolean {
  const chave = chaveSetorHistorico(setor);
  return !!chave && excluidos.has(chave);
}

export function opcoesFiltroSetorHistorico(): [string, string, string][] {
  return FICHA_HISTORICO_SETORES.filter(([chave]) => chave)
    .map(([chave, rotulo, setores]) => [chave, rotulo, IMPLANTACAO_SETOR_COR[setores[0]] || "var(--cinza-500)"]);
}

export function opcoesFiltroTags(): [string, string, string][] {
  return EVENTO_TAGS_FILTRAVEIS.map(([nome, cor]) => [nome, nome, cor] as [string, string, string])
    .concat([[FICHA_TIMELINE_SEM_TAG, "(Sem tag)", EVENTO_TAG_COR_PADRAO]]);
}

// Chamado/atendimento do SSXDesk, avaliação da Wootric e ocorrência do Radar.
export function eventoHistoricoExterno(ev: Partial<Evento>): boolean {
  const id = String(ev.id || "");
  return id.startsWith("sintetico-chamado-") || id.startsWith("sintetico-wootric-") || id.startsWith("sintetico-radar-")
    || id.startsWith("grupo-atendimentos-");
}

export function categoriaSuporteDoEvento(ev: Partial<Evento>): "atendimento" | "chamado" | "registrado" {
  const id = String(ev.id || "");
  if (id.startsWith("grupo-atendimentos-")) return "atendimento";
  if (id.startsWith("sintetico-chamado-")) {
    return ev.categoriaChamado === CHAMADO_CATEGORIA_ATENDIMENTO_CHAT ? "atendimento" : "chamado";
  }
  return "registrado";
}

// Primeiro dia (AAAA-MM-DD) do período, ou "" para todo o período.
export function inicioPeriodoHistorico(periodo: string | undefined, hojeIso: string): string {
  if (periodo === "30") return diaIsoMenos(hojeIso, 29);
  if (periodo === "90") return diaIsoMenos(hojeIso, 89);
  if (periodo === "ano") return `${String(hojeIso).slice(0, 4)}-01-01`;
  return "";
}

export type FiltrosDetalhado = {
  setoresExcluidos?: Set<string>;
  tagsExcluidas?: Set<string>;
  categoriaSuporte?: string;
  periodo?: string;
  hoje?: string;
  dataLocal?: (iso: string) => string;
};
type Grupo<E, N> = { eventos: E[]; notas: N[] };

// Aplica setor + tags + período (+ subfiltro do Suporte) e separa por tipo;
// os contadores mostram o que sobra com os outros filtros. Itens sem data
// saem quando há período escolhido.
export function filtrarFichaDetalhado<E extends Partial<Evento>, N extends Partial<Nota>>(
  eventos: E[], notas: N[], filtros: FiltrosDetalhado = {},
): Record<TipoDetalhado, Grupo<E, N>> {
  const setoresExcluidos = filtros.setoresExcluidos || new Set<string>();
  const tagsExcluidas = filtros.tagsExcluidas || new Set<string>();
  const subfiltroSuporte = setoresExcluidos.has("suporte") ? "" : (filtros.categoriaSuporte || "");
  const desde = inicioPeriodoHistorico(filtros.periodo, filtros.hoje || "");
  const dataLocal = filtros.dataLocal || ((v: string) => String(v || "").slice(0, 10));
  const setorFora = (setor: string | null | undefined) => { const c = chaveSetorHistorico(setor); return !!c && setoresExcluidos.has(c); };
  const noPeriodo = (dia: string) => !desde || (!!dia && dia >= desde);

  const eventosFiltrados = (eventos || []).filter((ev) =>
    !setorFora(ev.setor)
    && !tagsExcluidas.has(ev.tag || FICHA_TIMELINE_SEM_TAG)
    && noPeriodo(ev.data || "")
    && (!subfiltroSuporte || chaveSetorHistorico(ev.setor) !== "suporte" || categoriaSuporteDoEvento(ev) === subfiltroSuporte));
  const notasFiltradas = (notas || []).filter((n) =>
    !setorFora(n.autor_area)
    && !tagsExcluidas.has(FICHA_TIMELINE_SEM_TAG)
    && noPeriodo(dataLocal(String(n.criado_em || ""))));
  const acontecimentos = eventosFiltrados.filter((ev) => !eventoHistoricoExterno(ev) && !ev.tarefa);
  return {
    tudo: { eventos: eventosFiltrados, notas: notasFiltradas },
    equipe: { eventos: acontecimentos, notas: notasFiltradas },
    acontecimentos: { eventos: acontecimentos, notas: [] },
    notas: { eventos: [], notas: notasFiltradas },
    tarefas: { eventos: eventosFiltrados.filter((ev) => ev.tarefa), notas: [] },
    outras: { eventos: eventosFiltrados.filter(eventoHistoricoExterno), notas: [] },
  };
}

// O select do Suporte só em "Tudo"/"Outras áreas", com registro do Suporte
// e o setor Suporte ligado.
export function mostrarFiltroSuporte(tipo: string, eventos: Partial<Evento>[], setoresExcluidos?: Set<string>): boolean {
  if (tipo !== "tudo" && tipo !== "outras") return false;
  if (setoresExcluidos && setoresExcluidos.has("suporte")) return false;
  return (eventos || []).some((ev) => chaveSetorHistorico(ev.setor) === "suporte");
}

// Dois ou mais atendimentos de chat do mesmo dia viram um item só;
// chamados não agrupam. Os contadores são calculados antes, sobre os soltos.
export function agruparAtendimentosChat<E extends Partial<Evento>>(eventos: E[]): (E | Evento)[] {
  const porDia = new Map<string, E[]>();
  (eventos || []).forEach((ev) => {
    if (ev.categoriaChamado !== CHAMADO_CATEGORIA_ATENDIMENTO_CHAT) return;
    const dia = ev.data || "";
    if (!porDia.has(dia)) porDia.set(dia, []);
    porDia.get(dia)!.push(ev);
  });
  const saida: (E | Evento)[] = [];
  const jaAgrupado = new Set<string>();
  (eventos || []).forEach((ev) => {
    const grupo = ev.categoriaChamado === CHAMADO_CATEGORIA_ATENDIMENTO_CHAT ? porDia.get(ev.data || "") : null;
    if (!grupo || grupo.length < 2) { saida.push(ev); return; }
    const dia = ev.data || "";
    if (jaAgrupado.has(dia)) return;
    jaAgrupado.add(dia);
    saida.push({
      id: `grupo-atendimentos-${dia}`,
      setor: "Suporte",
      tag: "Suporte",
      categoriaChamado: CHAMADO_CATEGORIA_ATENDIMENTO_CHAT,
      titulo: `${grupo.length} atendimentos de chat`,
      descricao: "",
      data: dia,
      responsavel: "",
      sintetico: true,
      cor: ev.cor || null,
      grupoAtendimentos: grupo as unknown as Evento[],
    });
  });
  return saida;
}

// Número da ocorrência do Radar sem "#" na frente.
export function numeroOcorrenciaRadar(numero: unknown): string {
  return String(numero == null ? "" : numero).trim().replace(/^#+/, "").trim();
}

// Relatório do Radar: "Participantes: ...\n\nNOTA: 10\n\nRelatório de ...".
// { participantes, nota } (nota vazia = "Sem nota") ou null fora do formato.
export function lerTextoRadar(descricao: string | null | undefined) {
  const texto = String(descricao || "");
  const mPart = texto.match(/Participantes\s*:\s*([^\n]*)/i);
  const mNota = texto.match(/NOTA\s*:\s*([\s\S]*?)(?=Relat[óo]rio|$)/);
  if (!mPart && !mNota) return null;
  const participantes = mPart ? mPart[1].replace(/\s*NOTA\s*:[\s\S]*$/, "").trim() : "";
  const nota = mNota ? mNota[1].trim().split(/\n/)[0].trim() : "";
  return { participantes, nota: nota || "Sem nota" };
}

// Filtros do Histórico valem enquanto a Ficha for do mesmo cliente: trocou
// de cliente, volta tudo ao padrão. Devolve o MESMO objeto se nada muda.
export type EstadoFiltrosHistorico = {
  clienteId: number | null; tipo: TipoDetalhado; periodo: string; categoriaSuporte: string;
  setoresExcluidos: Set<string>; tagsExcluidas: Set<string>;
};
export function estadoFiltrosHistoricoDoCliente(estado: EstadoFiltrosHistorico | null, clienteId: number | null): EstadoFiltrosHistorico {
  if (estado && estado.clienteId === clienteId) return estado;
  return { clienteId, tipo: "tudo", periodo: "tudo", categoriaSuporte: "", setoresExcluidos: new Set(), tagsExcluidas: new Set() };
}

// --- Eventos sintéticos (de leitura, sem id em cliente_eventos) -----------------------

const MIGRACAO_STATUS_LABELS: Record<string, string> = {
  em_andamento: "Em andamento", concluida: "Concluída", cancelada: "Cancelada", incompleta: "Incompleta",
};

export function sinteticosMigracao(migracoes: Migracao[]): Evento[] {
  const eventos: Evento[] = [];
  (migracoes || []).forEach((m) => {
    const base = {
      setor: "Migração", tag: "Migração", descricao: m.motivo ? `Motivo: ${m.motivo}` : "", responsavel: "",
      sintetico: true, sinteticoRotulo: "registrado no cadastro de migração",
    };
    if (m.data_inicio) eventos.push({ ...base, id: `sintetico-mig-inicio-${m.id}`, titulo: "Migração iniciada", data: m.data_inicio });
    if (m.data_fim) {
      eventos.push({ ...base, id: `sintetico-mig-fim-${m.id}`, titulo: `Migração ${MIGRACAO_STATUS_LABELS[m.status] || m.status}`, data: m.data_fim });
    }
  });
  return eventos;
}

// Chamados concluídos do SSXDesk (setor e tag Suporte). "Atendimento Chat"
// ganha cor própria, mais clara.
export function sinteticosChamados(chamados: ChamadoConcluido[]): Evento[] {
  return (chamados || []).map((c) => ({
    id: `sintetico-chamado-${c.id}`,
    setor: "Suporte",
    tag: "Suporte",
    categoriaChamado: c.category,
    titulo: c.title || "(sem título)",
    descricao: [c.category, c.description].filter(Boolean).join(" — "),
    detalhe: c.description || "",
    data: String(c.createdAt || "").slice(0, 10),
    responsavel: "",
    sintetico: true,
    sinteticoRotulo: "importado do ssxdesk",
    cor: c.category === CHAMADO_CATEGORIA_ATENDIMENTO_CHAT ? "var(--violeta-claro)" : null,
  }));
}

export function sinteticosWootric(avaliacoes: AvaliacaoWootric[]): Evento[] {
  return (avaliacoes || []).map((a) => ({
    id: `sintetico-wootric-${a.wootric_id}`,
    setor: "NPS",
    tag: "NPS",
    titulo: `Avaliação NPS: ${a.score}/10`,
    descricao: (a.text || "").trim() || "O cliente não deixou comentário.",
    data: String(a.created_at || "").slice(0, 10),
    responsavel: "",
    sintetico: true,
    sinteticoRotulo: "importado da Wootric",
  }));
}

// Títulos dos eventos de flag (antes FLAG_EVENTO_TITULO do static/js/crm.js).
const STATUS_FLAG: Record<string, string> = {
  escalonar: "Precisa escalonar", fora_setor: "Fora do setor", nova: "Nova Flag", plano: "Plano de ação feito",
  tratativa: "Em tratativa", comercial: "Encaminhado ao comercial", coordenacao_cs: "Coordenação/Gerência de CS",
  futuro_churn: "Futuro Churn", resolvida: "Resolvida",
};
export const NIVEL_FLAG: Record<string, string> = { yellow: "Yellow", red: "Red", black: "Black" };
const DESFECHO_FLAG: Record<string, string> = { resolvida: "Resolvida", virou_churn: "Virou churn", cancelada: "Cancelada" };
export function rotuloStatusFlag(status: string) { return STATUS_FLAG[status] || status; }
export function rotuloDesfechoFlag(desfecho: string) { return DESFECHO_FLAG[desfecho] || desfecho; }
const r = (mapa: Record<string, string>, v?: string | null) => mapa[v || ""] || v || "";
const TITULO_EVENTO_FLAG: Record<string, (e: EventoFlag) => string> = {
  abertura: (e) => `Flag aberta como ${r(NIVEL_FLAG, e.para)}`,
  mudou_nivel: (e) => `Nível: ${r(NIVEL_FLAG, e.de)} → ${r(NIVEL_FLAG, e.para)}`,
  mudou_status: (e) => `Status: ${r(STATUS_FLAG, e.de)} → ${r(STATUS_FLAG, e.para)}`,
  nota: () => "Nota",
  data_corrigida: (e) => {
    const [data, ...resto] = String(e.de).split(" ");
    const de = `${dataBR(data) || data}${resto.length ? ` ${resto.join(" ")}` : ""}`;
    return `Data de abertura corrigida: ${de} → ${dataBR(e.para) || e.para}`;
  },
  notificacao: (e) => `Notificou ${e.para}`,
  encerramento: (e) => `Encerrada · ${r(DESFECHO_FLAG, e.para)}`,
  churn_desfeito: () => "Churn desfeito",
  responsavel: (e) => `Responsável: ${e.de || "—"} → ${e.para}`,
  retirada_quadro: () => "Retirada do quadro de Flags",
  anexo: (e) => `Anexou ${e.para}`,
  anexo_removido: (e) => `Removeu o anexo ${e.para}`,
};

// Ocorrências de flag viram acontecimentos do setor CS. Timeline: só os
// marcos (abertura, nível, encerramento); Detalhado: todos. A cor segue o
// nível da flag naquele momento.
const FLAG_EVENTOS_MARCO = new Set(["abertura", "mudou_nivel", "encerramento"]);
const FLAG_NIVEL_COR_TIMELINE: Record<string, string> = { yellow: "var(--crm-atencao-solid)", red: "var(--crm-perigo-solid)", black: "var(--crm-text)" };
export function sinteticosFlags(flags: FlagFicha[], soMarcos: boolean): Evento[] {
  const eventos: Evento[] = [];
  (flags || []).forEach((f) => {
    let nivel = f.nivel;
    (f.eventos || []).forEach((e) => {
      if (e.tipo === "abertura" || e.tipo === "mudou_nivel") nivel = e.para || nivel;
      if (soMarcos && !FLAG_EVENTOS_MARCO.has(e.tipo)) return;
      const titulo = (TITULO_EVENTO_FLAG[e.tipo] || (() => e.tipo))(e);
      eventos.push({
        id: `sintetico-flag-${e.id}`,
        setor: "CS",
        tag: "",
        cor: e.tipo === "encerramento" ? "var(--crm-text-muted)" : (FLAG_NIVEL_COR_TIMELINE[nivel] || "var(--crm-perigo-solid)"),
        titulo: e.tipo === "nota" ? "Nota na flag" : titulo,
        descricao: e.texto || (e.tipo === "abertura" ? f.problema : "") || "",
        data: String(e.data || "").slice(0, 10),
        responsavel: e.autor_nome || "",
        sintetico: true,
        sinteticoRotulo: "registrado na flag",
      });
    });
  });
  return eventos;
}

// Uma linha por tarefa: "Criada em X · <último momento> em Y por Z", na data
// do último momento. Cada passo continua no "Histórico da tarefa".
const FICHA_TAREFA_COR = "var(--crm-info-solid)";
const MOMENTO_TAREFA: Record<string, string> = {
  criada: "Criada", concluida: "Concluída", cancelada: "Cancelada", reaberta: "Reaberta",
  vinculada: "Vinculada ao cliente", desvinculada: "Desvinculada do cliente",
};
export function sinteticosTarefas(itens: ItemHistoricoTarefa[], clienteId: number): Evento[] {
  const grupos = new Map<string, ItemHistoricoTarefa[]>();
  (itens || []).forEach((h) => {
    const chave = h.tarefa_id != null ? `t${h.tarefa_id}` : `h${h.id}`;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave)!.push(h); // o servidor manda do mais antigo ao mais recente
  });
  const dataCurta = (iso: string) => dataBR(dataLocalIso(iso)) || "";
  return [...grupos.values()].map((lista) => {
    const ultimo = lista[lista.length - 1];
    const criada = lista.find((h) => h.momento === "criada");
    const partes: string[] = [];
    if (criada) partes.push(`Criada em ${dataCurta(criada.criado_em)}`);
    if (ultimo !== criada && ultimo.momento !== "criada") {
      const rotulo = MOMENTO_TAREFA[ultimo.momento] || "Atualizada";
      partes.push(`${rotulo} em ${dataCurta(ultimo.criado_em)}${ultimo.autor_nome ? ` por ${ultimo.autor_nome}` : ""}`);
    }
    const descricao = ultimo.descricao ? (ultimo.momento === "cancelada" ? `Motivo: ${ultimo.descricao}` : ultimo.descricao) : "";
    return {
      id: `sintetico-tarefa-${ultimo.id}`,
      setor: "",
      tag: "",
      cor: FICHA_TAREFA_COR,
      titulo: partes.join(" · ") || "Tarefa",
      descricao,
      data: dataLocalIso(ultimo.criado_em),
      criado_em: ultimo.criado_em,
      responsavel: (criada || ultimo).autor_nome || "",
      sintetico: true,
      tarefa: {
        id: ultimo.tarefa_id, titulo: ultimo.titulo_tarefa || "", existe: !!ultimo.tarefa_existe,
        podeAbrir: !!ultimo.pode_abrir, clienteId,
      },
    };
  });
}

// Ocorrências do Radar (setor Treinamento): "Tudo" e chip Treinamento, não
// a Timeline nem "Acontecimentos".
export function sinteticosRadar(ocorrencias: OcorrenciaRadar[], clienteId: number): Evento[] {
  return (ocorrencias || []).map((o) => {
    const qtd = (o.atualizacoes || []).length;
    const numero = numeroOcorrenciaRadar(o.numero);
    return {
      id: `sintetico-radar-${o.id}`,
      setor: "Treinamento",
      tag: "Treinamento",
      titulo: `Ocorrência do Radar${numero ? ` #${numero}` : ""}: ${o.tipo || "sem tipo"}`,
      radarNumero: numero,
      radarTipo: o.tipo || "",
      radarLeitura: lerTextoRadar(o.descricao),
      radarDescricao: o.descricao || "",
      descricao: [o.descricao, qtd ? `${qtd} atualizaç${qtd === 1 ? "ão" : "ões"}` : ""].filter(Boolean).join(" — "),
      data: String(o.dataOcorrencia || o.criadaEm || "").slice(0, 10),
      responsavel: o.responsavel || "",
      sintetico: true,
      sinteticoRotulo: "importada do Radar",
      radar: { clienteId, ocorrenciaId: o.id },
    };
  });
}

const porData = (a: Evento, b: Evento) => String(a.data || "").localeCompare(String(b.data || ""));

// Eventos da Timeline: registrados + chamados "Geral" + NPS + marcos de flag.
export function eventosTimeline(reais: Evento[], chamados: ChamadoConcluido[], wootric: AvaliacaoWootric[], flags: FlagFicha[]): Evento[] {
  return (reais || [])
    .concat(sinteticosChamados((chamados || []).filter((c) => c.category === CHAMADO_CATEGORIA_GERAL)))
    .concat(sinteticosWootric(wootric))
    .concat(sinteticosFlags(flags, true));
}

// Eventos do Detalhado: tudo (todos os eventos de flag, migração, chamados,
// NPS, tarefas e Radar), por data.
export function eventosDetalhado(
  reais: Evento[], migracoes: Migracao[], chamados: ChamadoConcluido[], wootric: AvaliacaoWootric[], flags: FlagFicha[],
  tarefas: ItemHistoricoTarefa[], radar: OcorrenciaRadar[], clienteId: number,
): Evento[] {
  return (reais || [])
    .concat(sinteticosFlags(flags, false))
    .concat(sinteticosMigracao(migracoes))
    .concat(sinteticosChamados(chamados))
    .concat(sinteticosWootric(wootric))
    .slice()
    .sort(porData)
    .concat(sinteticosTarefas(tarefas, clienteId))
    .concat(sinteticosRadar(radar, clienteId));
}

// Resumo de uma linha das "Outras áreas".
export function resumoLinhaCompacta(ev: Evento): string {
  if (ev.radar) {
    const l = ev.radarLeitura;
    if (l) return [l.participantes ? `Participantes: ${l.participantes}` : "", `Nota: ${l.nota}`].filter(Boolean).join(" · ");
    const inicio = String(ev.radarDescricao || "").replace(/\s+/g, " ").trim().slice(0, 90);
    return [ev.radarTipo || "Ocorrência", inicio].filter(Boolean).join(" — ");
  }
  if (ev.grupoAtendimentos) return ev.titulo;
  if (categoriaSuporteDoEvento(ev) === "atendimento") return `Atendimento de chat: ${ev.titulo}`;
  if (String(ev.id || "").startsWith("sintetico-chamado-")) return `Chamado: ${ev.titulo}`;
  return ev.titulo;
}

// --- Timeline: distribuição em linhas ---------------------------------------------------

export const FICHA_TIMELINE_LARGURA_POR_ITEM = 108;
export const FICHA_TIMELINE_RESPIRO_VIRADA = 88;
// Quantos acontecimentos cabem por linha na largura (descontada a curva).
export function calcularItensPorLinha(largura: number): number {
  if (!largura || largura <= 0) return 4;
  const cabem = Math.floor((largura - 2 * FICHA_TIMELINE_RESPIRO_VIRADA) / FICHA_TIMELINE_LARGURA_POR_ITEM);
  return Math.max(2, Math.min(6, cabem));
}

// Linhas da "cobrinha": a primeira tem um lugar a menos (o "Início").
export function distribuirLinhas<T>(eventos: T[], itensPorLinha: number): T[][] {
  const linhas: T[][] = [];
  let inicio = 0;
  while (inicio < eventos.length) {
    const limite = linhas.length === 0 ? Math.max(1, itensPorLinha - 1) : itensPorLinha;
    linhas.push(eventos.slice(inicio, inicio + limite));
    inicio += limite;
  }
  if (!linhas.length) linhas.push([]);
  return linhas;
}

type Ponto = { x: number; y: number };
function pontoNaDistancia(de: Ponto, para: Ponto, distancia: number): Ponto {
  const dx = para.x - de.x, dy = para.y - de.y;
  const d = Math.hypot(dx, dy) || 1;
  const t = Math.min(distancia, d) / d;
  return { x: de.x + dx * t, y: de.y + dy * t };
}
function pontoAlemDe(de: Ponto, para: Ponto, distancia: number): Ponto {
  const dx = para.x - de.x, dy = para.y - de.y;
  const d = Math.hypot(dx, dy) || 1;
  const t = distancia / d;
  return { x: para.x + dx * t, y: para.y + dy * t };
}

// "d" do traçado entre os pontos, arredondando cada vértice. `viradas`: os
// índices i em que pontos[i] é o último de uma linha; ali o traçado segue
// reto além do último ponto, desce e volta até o primeiro da linha seguinte.
export function montarCaminhoSvgArredondado(pontos: Ponto[], raio: number, viradas: Set<number> = new Set()): string {
  if (pontos.length < 2) return "";
  const expandido: { pt: Ponto; reto: boolean }[] = [];
  for (let k = 0; k < pontos.length; k++) {
    const atual = pontos[k];
    const ehVirada = viradas.has(k) && k > 0 && k < pontos.length - 1;
    const inicioAposVirada = k > 0 && viradas.has(k - 1);
    expandido.push({ pt: atual, reto: ehVirada || inicioAposVirada });
    if (ehVirada) {
      const respiro = pontoAlemDe(pontos[k - 1], atual, FICHA_TIMELINE_RESPIRO_VIRADA);
      expandido.push({ pt: respiro, reto: false });
      expandido.push({ pt: { x: respiro.x, y: pontos[k + 1].y }, reto: false });
    }
  }
  let d = `M ${expandido[0].pt.x} ${expandido[0].pt.y}`;
  for (let i = 1; i < expandido.length - 1; i++) {
    const atual = expandido[i].pt;
    if (expandido[i].reto) { d += ` L ${atual.x} ${atual.y}`; continue; }
    const anterior = expandido[i - 1].pt, proximo = expandido[i + 1].pt;
    const rr = Math.min(raio, Math.hypot(atual.x - anterior.x, atual.y - anterior.y) / 2, Math.hypot(proximo.x - atual.x, proximo.y - atual.y) / 2);
    const entrada = pontoNaDistancia(atual, anterior, rr);
    const saida = pontoNaDistancia(atual, proximo, rr);
    d += ` L ${entrada.x} ${entrada.y} Q ${atual.x} ${atual.y} ${saida.x} ${saida.y}`;
  }
  const ultimo = expandido[expandido.length - 1].pt;
  d += ` L ${ultimo.x} ${ultimo.y}`;
  return d;
}
