// Funções PURAS do Histórico da Ficha (2026-12-15): sem DOM, sem estado
// global, sem fetch. Recebem tudo por parâmetro e devolvem dados — assim dá
// para testar (frontend/src/telas/ficha/historicoDados.test.ts) e reaproveitar
// quando a Ficha for para React. Carregado antes de ficha-historico.js.

// Primeira frase da nota (até o primeiro . ! ? seguido de espaço, ou a
// primeira quebra de linha), cortada em 80 caracteres sem partir palavra.
function primeiraFraseNota(texto, limite = 80) {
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

// Campos do modal "Transformar em acontecimento" a partir da nota: título =
// primeira frase, descrição = texto, data = DIA DA NOTA (local), responsável
// = autor da nota, setor = área do autor se for um setor válido.
// `dataLocal`: função ISO -> "AAAA-MM-DD" no fuso local (dataLocalIsoDe).
function dadosAcontecimentoDaNota(nota, setoresValidos, dataLocal) {
  const area = nota && nota.autor_area;
  return {
    titulo: primeiraFraseNota(nota && nota.texto),
    descricao: String((nota && nota.texto) || ""),
    data: nota && nota.criado_em ? dataLocal(nota.criado_em) : "",
    responsavel: (nota && nota.autor_nome) || "",
    setor: area && (setoresValidos || []).includes(area) ? area : "",
  };
}

// Hora do acontecimento no chat (ordem dentro do dia e hora mostrada):
// tarefa = criado_em; senão a hora do acontecimento (registrado_em —
// escolhida no modal, padrão = hora atual); sem ela, se veio de uma nota,
// a hora da nota. Só vale se for do mesmo dia do acontecimento. Sem hora = "".
function horaOrdemEventoChat(ev, dataLocal) {
  if (ev.criado_em) return ev.criado_em;
  const dia = ev.data || "";
  if (ev.registrado_em && dataLocal(ev.registrado_em) === dia) return ev.registrado_em;
  if (ev.nota_criado_em && dataLocal(ev.nota_criado_em) === dia) return ev.nota_criado_em;
  return "";
}

// --- Painel de Anotações (2026-12-15) ---

// "AAAA-MM-DD" de `dias` antes de `hojeIso` (calendário, sem fuso).
function diaIsoMenos(hojeIso, dias) {
  const [a, m, d] = String(hojeIso).split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d - dias));
  return dt.toISOString().slice(0, 10);
}

// Notas + acontecimentos do painel. `modo`: "hoje" ou "7dias" (hoje e os 6
// dias anteriores). Acontecimentos automáticos do Radar ficam de fora
// (chamados, NPS e tarefas nem chegam aqui). `dataLocal` = dataLocalIsoDe.
// Devolve { eventos, notas, ultimoDia } — ultimoDia = dia do registro mais
// recente de todos (para o "Nada anotado hoje").
function itensPainelAnotacoes(eventos, notas, modo, hojeIso, dataLocal) {
  const desde = modo === "7dias" ? diaIsoMenos(hojeIso, 6) : hojeIso;
  const noPeriodo = (dia) => !!dia && dia >= desde && dia <= hojeIso;
  const evs = (eventos || []).filter((ev) => ev.origem_tipo !== "radar_evento");
  const diasNotas = (notas || []).map((n) => [n, dataLocal(n.criado_em)]);
  const todosDias = evs.map((ev) => ev.data || "").concat(diasNotas.map(([, d]) => d))
    .filter((d) => d && d <= hojeIso).sort();
  return {
    eventos: evs.filter((ev) => noPeriodo(ev.data || "")),
    notas: diasNotas.filter(([, d]) => noPeriodo(d)).map(([n]) => n),
    ultimoDia: todosDias.length ? todosDias[todosDias.length - 1] : "",
  };
}

// --- Histórico > Detalhado: filtros (2026-12-15) ---

// Sentinela "(Sem tag)" do filtro de Tags — evento sem tag e NOTA (nota não
// tem tag: se comporta como "(Sem tag)").
const FICHA_TIMELINE_SEM_TAG = "";

// As duas categorias que a API do ssxdesk devolve: "Geral" = chamado de
// verdade; "Atendimento Chat" = registro automático de uma conversa de chat.
const CHAMADO_CATEGORIA_GERAL = "Geral";
const CHAMADO_CATEGORIA_ATENDIMENTO_CHAT = "Atendimento Chat";

// [chave, rótulo, setores dos acontecimentos que entram]. CS junta
// Implantação e Migração, igual à antiga aba CS. Nota entra no chip da
// ÁREA ATUAL de quem escreveu (autor_area, de usuarios.area).
const FICHA_HISTORICO_SETORES = [
  ["", "Todos", []],
  ["cs", "CS", ["CS", "Implantação", "Migração"]],
  ["treinamento", "Treinamento", ["Treinamento"]],
  ["suporte", "Suporte", ["Suporte"]],
  ["comercial", "Comercial", ["Comercial"]],
  ["financeiro", "Financeiro", ["Financeiro"]],
  ["nps", "NPS", ["NPS"]],
];

// Tipo (com contadores): Tudo = Equipe + Tarefas + Outras áreas;
// Equipe = Acontecimentos + Notas; Outras áreas = o que vem de fora
// (SSXDesk, Radar, NPS — eventoHistoricoExterno).
const FICHA_DETALHADO_FILTROS = [
  ["tudo", "Tudo"],
  ["equipe", "Equipe"],
  ["acontecimentos", "Acontecimentos"],
  ["notas", "Notas"],
  ["tarefas", "Tarefas"],
  ["outras", "Outras áreas"],
];

const FICHA_DETALHADO_PERIODOS = [
  ["tudo", "Todo o período"],
  ["30", "30 dias"],
  ["90", "90 dias"],
  ["ano", "Este ano"],
];

function chaveSetorHistorico(setor) {
  const grupo = FICHA_HISTORICO_SETORES.find(([chave, , setores]) => chave && setores.includes(setor));
  return grupo ? grupo[0] : null;
}

// Chamado/atendimento do SSXDesk, avaliação da Wootric e ocorrência do Radar.
function eventoHistoricoExterno(ev) {
  const id = String(ev.id || "");
  return id.startsWith("sintetico-chamado-") || id.startsWith("sintetico-wootric-") || id.startsWith("sintetico-radar-")
    || id.startsWith("grupo-atendimentos-");
}

function categoriaSuporteDoEvento(ev) {
  const id = String(ev.id || "");
  if (id.startsWith("grupo-atendimentos-")) return "atendimento";
  if (id.startsWith("sintetico-chamado-")) {
    return ev.categoriaChamado === CHAMADO_CATEGORIA_ATENDIMENTO_CHAT ? "atendimento" : "chamado";
  }
  return "registrado";
}

// Primeiro dia (AAAA-MM-DD) do período, ou "" para todo o período.
function inicioPeriodoHistorico(periodo, hojeIso) {
  if (periodo === "30") return diaIsoMenos(hojeIso, 29);
  if (periodo === "90") return diaIsoMenos(hojeIso, 89);
  if (periodo === "ano") return `${String(hojeIso).slice(0, 4)}-01-01`;
  return "";
}

// Aplica setor + tags + período (+ subfiltro do Suporte) e separa por tipo —
// os contadores do tipo mostram o que sobra com os outros filtros.
// filtros: { setoresExcluidos: Set, tagsExcluidas: Set, categoriaSuporte,
//   periodo, hoje: "AAAA-MM-DD", dataLocal: ISO -> "AAAA-MM-DD" }.
// Itens sem data saem quando há período escolhido.
function filtrarFichaDetalhado(eventos, notas, filtros = {}) {
  const setoresExcluidos = filtros.setoresExcluidos || new Set();
  const tagsExcluidas = filtros.tagsExcluidas || new Set();
  const subfiltroSuporte = setoresExcluidos.has("suporte") ? "" : (filtros.categoriaSuporte || "");
  const desde = inicioPeriodoHistorico(filtros.periodo, filtros.hoje);
  const dataLocal = filtros.dataLocal || ((v) => String(v || "").slice(0, 10));
  const setorFora = (setor) => { const c = chaveSetorHistorico(setor); return !!c && setoresExcluidos.has(c); };
  const noPeriodo = (dia) => !desde || (!!dia && dia >= desde);

  const eventosFiltrados = (eventos || []).filter((ev) =>
    !setorFora(ev.setor)
    && !tagsExcluidas.has(ev.tag || FICHA_TIMELINE_SEM_TAG)
    && noPeriodo(ev.data || "")
    // Subfiltro do Suporte só age nos eventos do Suporte.
    && (!subfiltroSuporte || chaveSetorHistorico(ev.setor) !== "suporte" || categoriaSuporteDoEvento(ev) === subfiltroSuporte)
  );
  const notasFiltradas = (notas || []).filter((n) =>
    !setorFora(n.autor_area)
    && !tagsExcluidas.has(FICHA_TIMELINE_SEM_TAG)
    && noPeriodo(dataLocal(n.criado_em))
  );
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

// O select do Suporte só faz sentido em "Tudo"/"Outras áreas" e quando o
// cliente tem registro do Suporte (e o setor Suporte não está desligado).
function mostrarFiltroSuporte(tipo, eventos, setoresExcluidos) {
  if (tipo !== "tudo" && tipo !== "outras") return false;
  if (setoresExcluidos && setoresExcluidos.has("suporte")) return false;
  return (eventos || []).some((ev) => chaveSetorHistorico(ev.setor) === "suporte");
}

// Dois ou mais atendimentos de chat do mesmo dia viram um item só
// ("3 atendimentos de chat"); chamados não são agrupados. Os contadores são
// calculados antes, sobre os itens soltos.
function agruparAtendimentosChat(eventos) {
  const porDia = new Map();
  (eventos || []).forEach((ev) => {
    if (ev.categoriaChamado !== CHAMADO_CATEGORIA_ATENDIMENTO_CHAT) return;
    const dia = ev.data || "";
    if (!porDia.has(dia)) porDia.set(dia, []);
    porDia.get(dia).push(ev);
  });
  const saida = [];
  const jaAgrupado = new Set();
  (eventos || []).forEach((ev) => {
    const grupo = ev.categoriaChamado === CHAMADO_CATEGORIA_ATENDIMENTO_CHAT ? porDia.get(ev.data || "") : null;
    if (!grupo || grupo.length < 2) return saida.push(ev);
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
      grupoAtendimentos: grupo,
    });
  });
  return saida;
}

// Número da ocorrência do Radar sem "#" na frente (a API às vezes já manda).
function numeroOcorrenciaRadar(numero) {
  return String(numero == null ? "" : numero).trim().replace(/^#+/, "").trim();
}

// Relatório do Radar: "Participantes: ...\n\nNOTA: 10\n\nRelatório de ...".
// Devolve { participantes, nota } (nota vazia = "Sem nota") ou null se o
// texto não seguir esse formato.
function lerTextoRadar(descricao) {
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
function estadoFiltrosHistoricoDoCliente(estado, clienteId) {
  if (estado && estado.clienteId === clienteId) return estado;
  return {
    clienteId,
    tipo: "tudo",
    periodo: "tudo",
    categoriaSuporte: "",
    setoresExcluidos: new Set(),
    tagsExcluidas: new Set(),
  };
}

// "HH:MM" local de um instante ISO ("" se vazio/inválido).
function horaHHMMLocal(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// Data "AAAA-MM-DD" + hora "HH:MM" no fuso local -> ISO (UTC), ou null se
// faltar uma das duas.
function isoDeDataHoraLocal(data, hora) {
  if (!data || !hora) return null;
  const [a, m, d] = data.split("-").map(Number);
  const [h, min] = hora.split(":").map(Number);
  const dt = new Date(a, m - 1, d, h, min);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
}
