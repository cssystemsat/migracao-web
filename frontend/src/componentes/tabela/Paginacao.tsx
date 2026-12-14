// Paginação da <Tabela> padrão (2026-12-14; primeiro uso: Minha carteira do
// Meu painel). Controlada: quem usa guarda `pagina` e `porPagina` (e volta
// para a página 1 quando muda filtro, busca ou ordem). Rodapé: "Mostrar:
// 10 | 20 | 40 | 100", "1–10 de 44 clientes" e anterior / números / próxima.

export const TAMANHOS_PAGINA = [10, 20, 40, 100] as const;

export type OpcoesPaginacao = {
  pagina: number; // 1 em diante
  porPagina: number;
  aoMudarPagina: (pagina: number) => void;
  aoMudarPorPagina: (porPagina: number) => void;
  tamanhos?: readonly number[];
  rotuloItens?: string; // "clientes" (padrão: "registros")
};

export const totalPaginas = (total: number, porPagina: number) => Math.max(1, Math.ceil(total / Math.max(1, porPagina)));

// Página fora do intervalo (ex.: a lista encolheu) cai na última.
export function recortarPagina<T>(linhas: readonly T[], pagina: number, porPagina: number): T[] {
  const p = Math.min(Math.max(1, pagina), totalPaginas(linhas.length, porPagina));
  return linhas.slice((p - 1) * porPagina, p * porPagina);
}

// Números visíveis: todos até 7 páginas; senão 1, …, atual ±1, …, última.
export function numerosPaginas(atual: number, paginas: number): (number | "…")[] {
  if (paginas <= 7) return Array.from({ length: paginas }, (_, i) => i + 1);
  const meio = [atual - 1, atual, atual + 1].filter((n) => n > 1 && n < paginas);
  const lista: (number | "…")[] = [1];
  if (meio[0] > 2) lista.push("…");
  lista.push(...meio);
  if (meio[meio.length - 1] < paginas - 1) lista.push("…");
  lista.push(paginas);
  return lista;
}

export function Paginacao({ pagina, porPagina, aoMudarPagina, aoMudarPorPagina, tamanhos = TAMANHOS_PAGINA,
  rotuloItens = "registros", total }: OpcoesPaginacao & { total: number }) {
  const paginas = totalPaginas(total, porPagina);
  const atual = Math.min(Math.max(1, pagina), paginas);
  const inicio = (atual - 1) * porPagina + 1;
  const fim = Math.min(atual * porPagina, total);
  return (
    <nav className="tabela-paginacao" aria-label="Paginação">
      <span className="tabela-paginacao-tamanho" role="group" aria-label="Itens por página">
        Mostrar:
        {tamanhos.map((n) => (
          <button key={n} type="button" className={`tabela-paginacao-opcao${n === porPagina ? " ativo" : ""}`}
            aria-pressed={n === porPagina} onClick={() => aoMudarPorPagina(n)}>{n}</button>
        ))}
      </span>
      <span className="tabela-paginacao-faixa" aria-live="polite">{inicio}–{fim} de {total} {rotuloItens}</span>
      {paginas > 1 && (
        <span className="tabela-paginacao-paginas">
          <button type="button" className="tabela-paginacao-botao" aria-label="Página anterior" disabled={atual === 1}
            onClick={() => aoMudarPagina(atual - 1)}>‹</button>
          {numerosPaginas(atual, paginas).map((n, i) => (n === "…"
            ? <span key={`r${i}`} className="tabela-paginacao-reticencias" aria-hidden="true">…</span>
            : <button key={n} type="button" className={`tabela-paginacao-botao${n === atual ? " ativo" : ""}`}
                aria-label={`Página ${n}`} aria-current={n === atual ? "page" : undefined} onClick={() => aoMudarPagina(n)}>{n}</button>))}
          <button type="button" className="tabela-paginacao-botao" aria-label="Próxima página" disabled={atual === paginas}
            onClick={() => aoMudarPagina(atual + 1)}>›</button>
        </span>
      )}
    </nav>
  );
}
