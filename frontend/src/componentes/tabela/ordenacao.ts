// Ordenação genérica das tabelas (componente <Tabela>). Extraída da Churn:
// texto comparado sem acento e com localeCompare pt-BR, números pela
// diferença, e null/"" (vazio) sempre no fim, nos dois sentidos. Empate:
// função `desempate` de quem usa (ex.: na Churn, saída mais recente).

export type SentidoOrdem = "asc" | "desc";
export type OrdemTabela<C extends string = string> = { campo: C; sentido: SentidoOrdem };
export type ValorOrdenavel = string | number | null | undefined;
export type ColunaOrdenavel<T> = { id: string; valor?: (linha: T) => ValorOrdenavel };

export const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const normalizar = (v: ValorOrdenavel): string | number | null =>
  v === null || v === undefined || v === "" ? null : typeof v === "string" ? semAcento(v) : v;

export function ordenarLinhas<T>(
  linhas: readonly T[], colunas: readonly ColunaOrdenavel<T>[], ordem: OrdemTabela | null | undefined,
  desempate?: (a: T, b: T) => number,
): T[] {
  const coluna = ordem ? colunas.find((c) => c.id === ordem.campo) : undefined;
  if (!ordem || !coluna?.valor) return desempate ? [...linhas].sort(desempate) : [...linhas];
  const valor = coluna.valor;
  const fator = ordem.sentido === "asc" ? 1 : -1;
  return [...linhas].sort((a, b) => {
    const va = normalizar(valor(a));
    const vb = normalizar(valor(b));
    if (va === null || vb === null) {
      if (va !== vb) return va === null ? 1 : -1;
    } else if (va !== vb) {
      const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR");
      if (c) return c * fator;
    }
    return desempate ? desempate(a, b) : 0;
  });
}

// "campo-sentido" (URL/localStorage). O campo pode ter hífen: o sentido é o
// que vem depois do último.
export function ordemParaTexto<C extends string>(o: OrdemTabela<C>) {
  return `${o.campo}-${o.sentido}`;
}

export function ordemDoTexto<C extends string>(
  texto: string | null | undefined, idsValidos: readonly C[], padrao: OrdemTabela<C>,
): OrdemTabela<C> {
  const t = texto ?? "";
  const i = t.lastIndexOf("-");
  const campo = t.slice(0, i) as C;
  const sentido = t.slice(i + 1);
  if (i > 0 && idsValidos.includes(campo) && (sentido === "asc" || sentido === "desc")) return { campo, sentido };
  return padrao;
}
