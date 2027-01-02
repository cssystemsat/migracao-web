// Regras da Ficha do cliente em TypeScript (rodada 1a da parte estrutural,
// docs/PLANO_MIGRACAO_REACT.md). Funções puras, testadas em dadosFicha.test.ts:
// montam os dados que cada aba recebe (cabeçalho, Visão Geral, Informações,
// Implantação) e quais abas o cliente tem. Vieram do static/js/ficha.js
// (apagado na rodada 1b; quem usa é a TelaFicha, ficha/tela/).
// As ações (abrir modal, trocar de aba, recarregar) não entram aqui.

import { emImplantacao, responsavelExibido } from "../clientes-crm/dados";
import {
  clienteUsaMarcos, diasDesde, diasSemAtividade, ETAPA_ROTULO, ETAPAS_ORDEM, marcoAtrasado, nomeCurtoEtapa,
  regrasMarcos, type ClienteMarcos, type Etapa, type Marco,
} from "../implantacao/marcos";
import { ETAPA_ROTULO as ETAPA_MIGRACAO_ROTULO, ETAPA_PARALISADA, ETAPAS_KANBAN } from "../migracao/dados";
import type { Objetivo } from "./implantacao/objetivos";
import { CAMPOS_ENDERECO, formatarCep, formatarCnpj, type ValoresCadastro } from "./informacoes/cadastro";
import type { LeituraCadastro } from "./informacoes/AbaInformacoes";
import type { ContatoRapido } from "./informacoes/Lateral";
import type { ResumoImplantacao } from "./implantacao/AbaImplantacao";
import { dataBR, NIVEL_FLAG, rotuloDesfechoFlag, rotuloStatusFlag, type FlagFicha } from "./historicoDados";
import type { ContatoVM, FlagVM, GrupoInfoVM, InfoVM, MarcosVM, MigracaoVM } from "../visao-geral/tipos";

export { emImplantacao, responsavelExibido };

// Cliente como /api/ficha manda (objeto "implantacao").
export type ClienteFicha = ClienteMarcos & {
  churn?: { data_saida?: string; motivo_cancelamento?: string | null; tipo?: string | null } | null;
  flags?: FlagFicha[];
  momento?: string | null;
  persona?: string | null;
  cidade?: string | null;
  csm_whatsapp?: string | null;
  vendedor_whatsapp?: string | null;
  decisor_nome?: string | null;
  decisor_whatsapp?: string | null;
  email?: string | null;
  valor_unitario_ur?: number | string | null;
  codigo_idcentral?: string | null;
  base_ssx?: string | null;
  cnpj?: string | null;
  implantado_por?: string | null;
  projetos_ativos?: number | string | null;
  objetivos_implantacao_detalhados?: Objetivo[] | null;
  descricao_implantacao?: string | null;
  descricao_implantacao_por?: string | null;
  descricao_implantacao_em?: string | null;
};

export type MigracaoFicha = {
  id?: number;
  status?: string | null;
  etapa?: string | null;
  plataforma_origem?: string | null;
  percentual_migracao?: number | string | null;
};

// --- Fase, momento, cancelamento -----------------------------------------

export const FASE_ROTULO: Record<string, string> = { onboarding: "Onboarding", ongoing: "Ongoing" };
// Fases em que o cliente é sempre implantado (FASES_SEMPRE_IMPLANTADO do implantacao.js).
export const FASES_SEMPRE_IMPLANTADO = ["ongoing"];
// "Momento do Cliente" que por si só pede atenção (FICHA_MOMENTOS_CRITICOS).
export const MOMENTOS_CRITICOS = ["Travado por Infraestrutura", "Possível Cancelamento", "Protestado", "Sumido"];

// "implantacao" de dado antigo (ou vazio) conta como Onboarding.
export const normalizarFase = (estagio?: string | null) => (estagio && FASE_ROTULO[estagio] ? estagio : "onboarding");

export const chaveFaseExibida = (c: ClienteFicha) => (emImplantacao(c) ? "implantacao" : normalizarFase(c.estagio));

// Na Ficha o churn vem como objeto `churn`; nas listas, `em_churn`.
export const clienteCancelado = (c: ClienteFicha | null | undefined) => !!(c && (c.em_churn || c.churn));

export const usaMarcos = (c: ClienteFicha | null | undefined) => !!c && clienteUsaMarcos(c);

// --- Marcos e atraso -------------------------------------------------------

// Atrasado no marco atual (implantacaoAtrasada): só quem usa marcos, nunca cancelado.
export function implantacaoAtrasada(c: ClienteFicha, hoje = new Date()) {
  return usaMarcos(c) && !clienteCancelado(c) && c.etapa !== "concluido"
    && marcoAtrasado(c.data_entrada, c.etapa || "", c.marcos_concluidos, hoje);
}

// Dias além do prazo do marco atual (negativo = faltam dias); null sem data ou marco.
export function diasAtrasoImplantacao(c: ClienteFicha, hoje = new Date()): number | null {
  const dias = diasDesde(c.data_entrada, hoje);
  const prazo = regrasMarcos().prazos[c.etapa as Marco];
  return dias !== null && prazo !== undefined ? dias - prazo : null;
}

// "Marco 1 · Setup…"; sem info do marco, o rótulo do Kanban (nomeCompletoMarco do implantacao.js).
export function nomeCompletoMarco(marco: string) {
  const info = regrasMarcos().info[marco as Marco];
  if (!info) return ETAPA_ROTULO[marco as Etapa] || marco;
  return `${marco.replace("marco-", "Marco ")} · ${info.nome}`;
}

// Card de status da Implantação. "Concluído" depende só do switch `implantado`.
export function statusImplantacaoCard(c: ClienteFicha, hoje = new Date()): { label: string; cor: string } {
  if (c.implantado) return { label: "Concluído", cor: "verde" };
  if (implantacaoAtrasada(c, hoje)) return { label: "Atrasado", cor: "vermelho" };
  const temProgresso = Array.isArray(c.marcos_concluidos) && c.marcos_concluidos.length > 0;
  return temProgresso ? { label: "Em andamento", cor: "amarelo" } : { label: "Iniciar", cor: "azul" };
}

// Marcos na Visão Geral só em Implantação e Onboarding (não em Ongoing).
export const marcosVisiveisNaVisaoGeral = (c: ClienteFicha) => usaMarcos(c) && chaveFaseExibida(c) !== "ongoing";

// --- Formatos ----------------------------------------------------------------

const dias = (n: number) => `${n} dia${n === 1 ? "" : "s"}`;

// Número livre ("(21) 99999-8888") -> link do WhatsApp com DDI 55.
export function linkWhatsapp(numero?: string | null) {
  const digitos = String(numero || "").replace(/\D/g, "");
  if (!digitos) return null;
  return `https://wa.me/${digitos.startsWith("55") ? digitos : `55${digitos}`}`;
}

export function formatarMoeda(valor: unknown) {
  const n = Number(valor) || 0;
  return n ? n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "";
}

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function flagMesAno(iso?: string | null) {
  const d = new Date(iso || "");
  return `${MESES_CURTOS[d.getMonth()]}/${d.getFullYear()}`;
}

// "12d" ou "~12d" quando a abertura é aproximada (flags migradas).
export const flagDiasTexto = (f: FlagFicha) => `${f.data_aproximada ? "~" : ""}${f.dias_em_flag}d`;

// --- Ícones (SVG embutido: a fonte de ícones nem sempre carrega) --------------

export const ICONE_WHATSAPP_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91A9.85 9.85 0 0 0 12.04 2zm0 18.15h-.01a8.23 8.23 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.23 8.25-8.23a8.2 8.2 0 0 1 8.24 8.24c0 4.54-3.7 8.23-8.24 8.23zm4.52-6.16c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.78.97-.14.16-.29.18-.54.06-.25-.12-1.04-.38-1.99-1.23-.73-.66-1.23-1.47-1.37-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.16-.25.25-.41.08-.16.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.16 0-.43.06-.66.31-.23.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.16 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.46-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.28z"/></svg>';

export const ICONES_CONTATO: Record<ContatoVM["icone"], string> = {
  pessoa: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="7" r="4"></circle><path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2"></path></svg>',
  maleta: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>',
  pin: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>',
};

// --- Flags ---------------------------------------------------------------------

export const flagAberta = (c: ClienteFicha | null | undefined) => (c?.flags || []).find((f) => f.aberta) || null;

export function flagTextoResumo(c: ClienteFicha) {
  const f = flagAberta(c);
  return f ? `${f.flag} · ${flagDiasTexto(f)}` : "Sem flag";
}

// Aberta -> card na cor do nível; só histórico -> linha discreta; nunca teve -> null.
export function flagVisaoGeral(c: ClienteFicha): FlagVM | null {
  const flags = c.flags || [];
  if (!flags.length) return null;
  const aberta = flagAberta(c);
  if (!aberta) {
    const ultima = flags[0];
    const qtd = `${flags.length} ocorrência${flags.length === 1 ? "" : "s"}`;
    const desfecho = rotuloDesfechoFlag(ultima.desfecho || "");
    return { tipo: "historico", texto: `Histórico de flags: ${qtd} · última ${NIVEL_FLAG[ultima.nivel]} em ${flagMesAno(ultima.aberta_em)} (${desfecho})` };
  }
  return {
    tipo: "aberta",
    nivel: aberta.nivel,
    nivelRotulo: NIVEL_FLAG[aberta.nivel] || aberta.nivel,
    titulo: `${aberta.flag} · ${flagDiasTexto(aberta)} em flag`,
    status: `${rotuloStatusFlag(aberta.status)} há ${aberta.dias_no_status}d`,
    problema: aberta.problema || "",
    responsavel: aberta.responsavel_nome || "",
    qtdHistorico: flags.length,
  };
}

// --- Indicadores da planilha de CS e objetivos ---------------------------------

// Itens [rótulo, valor] (null = cliente nunca sincronizou ou nada útil).
// "-" da planilha é célula vazia. Localização fica de fora nas Informações.
export function itensIndicadoresPlanilha(c: ClienteFicha | null | undefined, incluirLocalizacao: boolean): [string, string][] | null {
  if (!c || !c.dados_planilha) return null;
  const dp = c.dados_planilha;
  const util = (v?: string) => (v && v !== "-" ? v : null);
  const diasContato = util(dp["13 - Dias do ultimo contato"]);
  const itens: [string, string | null][] = [
    ["Cidade/Estado", incluirLocalizacao ? ([c.cidade, c.estado].filter(Boolean).join(" - ") || null) : null],
    ["% Veículos desatualizados", util(dp["9 - % veiculos desatualizados"])],
    ["Rastreadores desatualizados", util(dp["10 - Rasteadores desatualizados"])],
    ["Último boleto", util(dp["6 - Ultimo boleto"])],
    ["Consumo", util(dp["57 - consumo"])],
    ["Delta uso x paga", util(dp["Delta Uso x paga"])],
    ["Dias desde último contato (planilha)", diasContato === null ? null : `${diasContato} dia${diasContato === "1" ? "" : "s"}`],
  ];
  const uteis = itens.filter((i): i is [string, string] => i[1] !== null);
  return uteis.length ? uteis : null;
}

// Objetivos de implantação sem o universal "IMPLANTAÇÃO".
export function titulosObjetivosImplantacao(c: ClienteFicha | null | undefined) {
  return (c?.objetivos_implantacao_detalhados || [])
    .filter((o) => !o.universal && String(o.nome || "").trim())
    .map((o) => o.nome.trim());
}

export function textoObjetivosImplantacao(c: ClienteFicha | null | undefined) {
  const titulos = titulosObjetivosImplantacao(c);
  return titulos.length ? titulos.join(" · ") : "Nenhum objetivo de implantação cadastrado";
}

export const migracaoAtiva = (migracoes?: MigracaoFicha[] | null) => (migracoes || []).find((m) => m.status === "em_andamento") || null;

// --- Cabeçalho -------------------------------------------------------------------

export function dadosCabecalho(c: ClienteFicha | null | undefined, hoje = new Date()) {
  const marcos = usaMarcos(c);
  const atrasado = !!c && marcos && implantacaoAtrasada(c, hoje);
  return {
    usaMarcos: marcos,
    atrasado,
    diasAtraso: atrasado && c ? diasAtrasoImplantacao(c, hoje) : null,
    momentoCritico: !!c && MOMENTOS_CRITICOS.includes(c.momento || ""),
    cancelado: clienteCancelado(c),
  };
}

// --- Visão Geral ---------------------------------------------------------------

// CSM/implantador, Comercial, Decisor e Região.
export function contatosVisaoGeral(c: ClienteFicha): ContatoVM[] {
  const impl = emImplantacao(c);
  return [
    { chave: "responsavel", icone: "pessoa", rotulo: impl ? "Implantador" : "CS de onboarding",
      valor: (impl ? c.implantador : c.csm) || "", vazio: impl ? "Sem implantador" : "não definido",
      whatsappUrl: impl ? null : linkWhatsapp(c.csm_whatsapp), accent: "azul" },
    { chave: "comercial", icone: "maleta", rotulo: "Comercial", valor: c.vendedor || "", vazio: "não definido",
      whatsappUrl: linkWhatsapp(c.vendedor_whatsapp), accent: "violeta" },
    { chave: "decisor", icone: "pessoa", rotulo: "Decisor", valor: c.decisor_nome || "", vazio: "sem nome cadastrado",
      detalhe: c.decisor_whatsapp || "", whatsappUrl: linkWhatsapp(c.decisor_whatsapp), accent: "verde" },
    { chave: "regiao", icone: "pin", rotulo: "Região", valor: c.cidade || "", vazio: "não definida",
      detalhe: c.estado || "", whatsappUrl: null, accent: "turquesa" },
  ];
}

// Barra de segmentos + uma linha de texto.
export function marcosVisaoGeral(c: ClienteFicha, hoje = new Date()): MarcosVM {
  const marcos = ETAPAS_ORDEM.filter((e): e is Marco => e !== "concluido");
  const concluido = c.etapa === "concluido";
  const idxAtual = concluido ? marcos.length : marcos.indexOf(c.etapa as Marco);
  const atrasado = !concluido && implantacaoAtrasada(c, hoje);
  let texto = "Todos os marcos concluídos";
  if (!concluido) {
    const info = regrasMarcos().info[c.etapa as Marco];
    const partes = [info ? info.nome : nomeCurtoEtapa(c.etapa)];
    const diff = diasAtrasoImplantacao(c, hoje);
    if (diff !== null && !clienteCancelado(c)) {
      if (diff > 0) partes.push(`atrasado há ${dias(diff)}`);
      else if (diff === 0) partes.push("vence hoje");
      else partes.push(`vence em ${dias(-diff)}`);
    }
    texto = partes.join(" · ");
  }
  return { etapas: marcos.map((e) => ({ chave: e, nome: nomeCompletoMarco(e) })), idxAtual, concluido, atrasado, texto };
}

export function migracaoVisaoGeral(m: MigracaoFicha | null | undefined): MigracaoVM | null {
  if (!m) return null;
  return {
    etapas: ETAPAS_KANBAN.filter((k) => k !== ETAPA_PARALISADA).map((k) => ({ chave: k, rotulo: ETAPA_MIGRACAO_ROTULO[k] || k })),
    atual: m.etapa || "",
    pct: m.percentual_migracao ? String(m.percentual_migracao) : null,
  };
}

export function dadosCadastraisVisaoGeral(c: ClienteFicha, m: MigracaoFicha | null | undefined, hoje = new Date()): GrupoInfoVM[] {
  const grupos: GrupoInfoVM[] = [{ itens: [
    { rotulo: "IdCentral", valor: c.idcentral || "" },
    { rotulo: emImplantacao(c) ? "Implantador" : "CS de onboarding", valor: responsavelExibido(c) || "" },
  ] }];
  if (c.tem_implantacao !== false) {
    const d = diasDesde(c.data_entrada, hoje);
    const semAcao = diasSemAtividade(c, hoje);
    grupos.push({ titulo: "Comercial", itens: [
      { rotulo: "Vendedor", valor: c.vendedor || "" },
      { rotulo: "Data de entrada", valor: dataBR(c.data_entrada) || c.data_entrada || "" },
      { rotulo: "Dias desde a entrada", valor: d === null ? "" : dias(d) },
      { rotulo: "Dias sem atividade", valor: semAcao === null ? "Sem registro" : dias(semAcao) },
      { rotulo: "Valor de contrato", valor: formatarMoeda(c.valor_contrato) },
      { rotulo: "Objetivos de implantação", valor: textoObjetivosImplantacao(c) },
    ] });
  }
  if (m) grupos.push({ titulo: "Migração", itens: [{ rotulo: "Plataforma de origem", valor: m.plataforma_origem || "" }] });
  return grupos;
}

export const indicadoresVisaoGeral = (c: ClienteFicha): InfoVM[] =>
  (itensIndicadoresPlanilha(c, true) || []).map(([rotulo, valor]) => ({ rotulo, valor: String(valor) }));

// --- Informações (ficha cadastral) ---------------------------------------------

const campo = (c: ClienteFicha, k: string) => (c as Record<string, unknown>)[k] as string | null | undefined;

// Valores do formulário (o banco guarda CNPJ e CEP só com dígitos).
export function valoresCadastro(c: ClienteFicha): ValoresCadastro {
  return {
    cliente: c.cliente || "",
    idcentral: c.idcentral || "",
    codigo_idcentral: c.codigo_idcentral || "",
    base_ssx: c.base_ssx || "",
    data_entrada: c.data_entrada || "",
    persona: c.persona || "",
    csm: c.csm || "",
    implantador: c.implantador || "",
    vendedor: c.vendedor || "",
    decisor_nome: c.decisor_nome || "",
    decisor_whatsapp: c.decisor_whatsapp || "",
    email: c.email || "",
    valor_contrato: Number(c.valor_contrato) ? String(c.valor_contrato) : "",
    valor_unitario_ur: c.valor_unitario_ur === null || c.valor_unitario_ur === undefined ? "" : String(c.valor_unitario_ur),
    objetivo: c.objetivo || "",
    momento: c.momento || "",
    estado: c.estado || "",
    cidade: c.cidade || "",
    cnpj: formatarCnpj(c.cnpj || ""),
    ...Object.fromEntries(CAMPOS_ENDERECO.map((k) => [k, k.endsWith("_cep") ? formatarCep(campo(c, k) || "") : (campo(c, k) || "")])),
    implantado: c.implantado ? "sim" : "nao",
    estagio: normalizarFase(c.estagio),
  };
}

export function leituraCadastro(c: ClienteFicha, migracoes?: MigracaoFicha[] | null, hoje = new Date()): LeituraCadastro {
  const ativa = migracaoAtiva(migracoes);
  const marcos = usaMarcos(c);
  const status = marcos ? statusImplantacaoCard(c, hoje) : null;
  const d = marcos ? diasDesde(c.data_entrada, hoje) : null;
  const semAcao = marcos ? diasSemAtividade(c, hoje) : null;
  const implantadoInfo = c.implantado && c.implantado_em
    ? ` · desde ${dataBR(c.implantado_em)}${c.implantado_por ? ` · ${c.implantado_por}` : ""}`
    : "";
  const fase = normalizarFase(c.estagio);
  const rotulosEntrada: Record<string, string> = { implantacao: "Implantação", ...FASE_ROTULO };
  return {
    faseVida: emImplantacao(c) ? "Implantação" : (FASE_ROTULO[fase] || fase),
    faseEntrada: rotulosEntrada[c.fase_entrada || ""] || c.fase_entrada || "",
    flag: flagTextoResumo(c),
    implantadoSim: `Sim${implantadoInfo}`,
    fasesSempreImplantado: FASES_SEMPRE_IMPLANTADO,
    migracao: ativa ? `Em andamento${ativa.plataforma_origem ? ` · ${ativa.plataforma_origem}` : ""}` : "Nenhuma ativa",
    objetivos: textoObjetivosImplantacao(c),
    situacao: marcos ? {
      status: status ? status.label : "",
      etapa: c.etapa === "concluido" ? ETAPA_ROTULO.concluido : nomeCompletoMarco(c.etapa || ""),
      dias: d === null ? "" : dias(d),
      sem_acao: semAcao === null ? "Sem registro" : dias(semAcao),
    } : null,
    indicadores: itensIndicadoresPlanilha(c, false),
  };
}

export const contatosInformacoes = (c: ClienteFicha): ContatoRapido[] => [
  { rotulo: "CSM", nome: c.csm, whatsapp: linkWhatsapp(c.csm_whatsapp) },
  { rotulo: "Comercial", nome: c.vendedor, whatsapp: linkWhatsapp(c.vendedor_whatsapp) },
  { rotulo: "Decisor", nome: c.decisor_nome, whatsapp: linkWhatsapp(c.decisor_whatsapp) },
];

export const OPCOES_ESTAGIO = Object.entries(FASE_ROTULO).map(([value, label]) => ({ value, label }));

// Filtros de /api/app-usuarios/opcoes (implantacao.js).
export const QUERY_IMPLANTADOR = "carteira=CS&fase=implantacao";
export const QUERY_CONSULTOR_COMERCIAL = "carteira=Comercial";
export const queryCsDaFase = (fase?: string | null) => `carteira=CS&fase=${normalizarFase(fase)}`;
export const csDaFase = (estagio?: string | null) => ({
  rotulo: normalizarFase(estagio) === "ongoing" ? "CS de ongoing" : "CS de onboarding",
  query: queryCsDaFase(estagio),
});

// --- Implantação -----------------------------------------------------------------

export function resumoImplantacao(c: ClienteFicha, hoje = new Date()): ResumoImplantacao {
  const status = statusImplantacaoCard(c, hoje);
  return {
    status: { ...status, desde: status.label === "Concluído" && c.implantado_em ? dataBR(c.implantado_em) : "" },
    // Só o número do marco ("Marco 1").
    etapa: c.etapa === "concluido" ? ETAPA_ROTULO.concluido : String(c.etapa || "").replace("marco-", "Marco "),
    linkOnboarding: usaMarcos(c),
    // Sempre o implantador, mesmo depois de implantado (2026-12-09).
    implantador: c.implantador || "",
  };
}

// --- Abas ---------------------------------------------------------------------

export const ABAS_FICHA = ["churn", "geral", "implantacao", "marcos", "ongoing", "migracao", "projetos", "historico", "financeiro", "informacoes", "acoes"] as const;
export type AbaFicha = (typeof ABAS_FICHA)[number];
// Nenhuma aba pedida: cancelado abre no Churn, senão Visão geral.
export const ABA_PADRAO = "padrao";
// Abas que podem sumir conforme o cliente (as outras aparecem sempre).
export const ABAS_OPCIONAIS = ["churn", "implantacao", "marcos", "ongoing", "migracao", "projetos"] as const;

// Segmento da URL -> aba (FICHA_ABA_POR_SEGMENTO do navegacao.js). "marcos" é
// rota antiga; a canônica é "onboarding".
export const ABA_POR_SEGMENTO: Record<string, AbaFicha> = {
  churn: "churn", "visao-geral": "geral", informacoes: "informacoes", implantacao: "implantacao",
  marcos: "marcos", onboarding: "marcos", ongoing: "ongoing", migracao: "migracao", projetos: "projetos",
  financeiro: "financeiro", historico: "historico", acoes: "acoes",
};
// O último segmento de cada aba ganha (como o Object.fromEntries do JS).
export const SEGMENTO_POR_ABA = Object.fromEntries(Object.entries(ABA_POR_SEGMENTO).map(([s, a]) => [a, s])) as Record<AbaFicha, string>;

export function caminhoFicha(idcentral: string | number, aba: string) {
  const base = `/cliente/${encodeURIComponent(idcentral)}`;
  if (aba === ABA_PADRAO) return base;
  return `${base}/${SEGMENTO_POR_ABA[aba as AbaFicha] || SEGMENTO_POR_ABA.geral}`;
}

export type AbasDoCliente = Record<(typeof ABAS_OPCIONAIS)[number], boolean> & { projetos_ativos: number };

// Mesma regra de _abas_ficha_do_cliente (app.py). Migração só para quem tem ou
// já teve; Ongoing ainda não existe.
export function abasDoCliente(c: ClienteFicha | null | undefined, temMigracoes: boolean): AbasDoCliente {
  return {
    implantacao: !!c && c.tem_implantacao !== false,
    marcos: usaMarcos(c),
    ongoing: false,
    migracao: !!c && !!temMigracoes,
    projetos: !!c,
    projetos_ativos: (c && Number(c.projetos_ativos)) || 0,
    churn: !!c && !!(c.churn || c.em_churn),
  };
}

// Aba que abre de fato: "padrao" escolhe Churn ou Visão geral; aba que o
// cliente não tem cai na Visão geral.
export function abaInicial(pedida: string, abas: Partial<AbasDoCliente>): AbaFicha {
  const aba = pedida === ABA_PADRAO ? (abas.churn ? "churn" : "geral") : pedida;
  if (!(ABAS_FICHA as readonly string[]).includes(aba)) return "geral";
  if ((ABAS_OPCIONAIS as readonly string[]).includes(aba) && !abas[aba as keyof AbasDoCliente]) return "geral";
  return aba as AbaFicha;
}

export const rotuloAbaProjetos = (abas: Pick<AbasDoCliente, "projetos_ativos">) =>
  (abas.projetos_ativos ? `Projetos (${abas.projetos_ativos})` : "Projetos");
