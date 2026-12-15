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

// Hora usada para ordenar um acontecimento dentro do dia, no chat:
// tarefa = criado_em; acontecimento que veio de uma nota = hora da nota,
// se a nota for do mesmo dia (não pula para o topo do dia). Sem hora = "".
function horaOrdemEventoChat(ev, dataLocal) {
  if (ev.criado_em) return ev.criado_em;
  if (ev.nota_criado_em && dataLocal(ev.nota_criado_em) === (ev.data || "")) return ev.nota_criado_em;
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
