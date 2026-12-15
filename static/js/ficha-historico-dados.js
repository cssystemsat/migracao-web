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
