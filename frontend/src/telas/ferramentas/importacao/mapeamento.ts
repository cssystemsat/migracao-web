// Sugestão automática do mapeamento coluna da planilha → campo da API, no
// modal de importação. Tradução fiel do static/js/ferramentas.js (2026-12-21).

export type CampoImportacao = { nome: string; rotulo: string };

// Sem acento, minúsculo, só letras/dígitos: "Nome do Cliente" e "nome_cliente" batem igual.
function normalizarBlob(txt: string) {
  return String(txt || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Preposições/conectivos que a planilha pode omitir ou incluir sem mudar o sentido
// ("Código Integração Cliente" == "Código de integração do cliente").
const STOPWORDS = new Set(["de", "do", "da", "dos", "das", "e"]);
function normalizarBlobSemStopwords(txt: string) {
  const semAcento = String(txt || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return semAcento.split(/[^a-z0-9]+/).filter((t) => t && !STOPWORDS.has(t)).join("");
}

// 100 = igual, 50-90 = um contém o outro (pela proporção), 0 = sem relação.
// Usa o melhor entre o blob bruto e o blob sem stopwords.
export function pontuarPar(rotulo: string, coluna: string) {
  const pares = [
    [normalizarBlob(rotulo), normalizarBlob(coluna)],
    [normalizarBlobSemStopwords(rotulo), normalizarBlobSemStopwords(coluna)],
  ];
  let melhor = 0;
  for (const [a, b] of pares) {
    if (!a || !b) continue;
    let score = 0;
    if (a === b) score = 100;
    else if (a.includes(b) || b.includes(a)) {
      score = 50 + Math.round((Math.min(a.length, b.length) / Math.max(a.length, b.length)) * 40);
    }
    if (score > melhor) melhor = score;
  }
  return melhor;
}

// Para cada campo, a coluna de nome mais parecido (score ≥ 60); cada coluna
// entra numa sugestão só. É ponto de partida: a pessoa ajusta depois.
export function sugerirMapeamento(campos: readonly CampoImportacao[], colunas: readonly string[]) {
  const usadas = new Set<string>();
  const sugestao: Record<string, string> = {};
  for (const campo of campos) {
    if (!campo.rotulo) continue;
    let melhorCol: string | null = null;
    let melhorScore = 0;
    for (const col of colunas) {
      if (usadas.has(col)) continue;
      const score = pontuarPar(campo.rotulo, col);
      if (score > melhorScore) {
        melhorScore = score;
        melhorCol = col;
      }
    }
    if (melhorCol && melhorScore >= 60) {
      sugestao[campo.nome] = melhorCol;
      usadas.add(melhorCol);
    }
  }
  return sugestao;
}
