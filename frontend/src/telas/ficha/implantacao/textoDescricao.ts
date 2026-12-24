// Interpreta o texto livre da descrição da implantação só para a leitura (o
// que fica salvo é o que foi digitado):
// - linha em branco separa blocos; quebra de linha simples fica no parágrafo;
// - linhas seguidas começando com "- " ou "• " formam uma lista.
// Devolve dados, nunca HTML: quem desenha é o React (DescricaoImplantacao.tsx).

export type BlocoTexto = { tipo: "paragrafo"; texto: string } | { tipo: "lista"; itens: string[] };

const ITEM = /^\s*[-•]\s+(\S.*)$/;

export function interpretarDescricao(texto: string): BlocoTexto[] {
  const blocos: BlocoTexto[] = [];
  let atual: BlocoTexto | null = null;
  for (const linha of texto.split(/\r\n|\r|\n/)) {
    if (!linha.trim()) { atual = null; continue; }
    const item = ITEM.exec(linha)?.[1].trimEnd();
    if (item !== undefined) {
      if (atual?.tipo === "lista") atual.itens.push(item);
      else blocos.push(atual = { tipo: "lista", itens: [item] });
    } else if (atual?.tipo === "paragrafo") atual.texto += `\n${linha.trimEnd()}`;
    else blocos.push(atual = { tipo: "paragrafo", texto: linha.trimEnd() });
  }
  return blocos;
}
