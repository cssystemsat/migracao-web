import { Fragment, useMemo, useState, type ReactNode } from "react";
import { CabecalhoOrdenavel } from "./CabecalhoOrdenavel";
import { FunilColuna } from "./tabela/FunilColuna";
import { Paginacao, recortarPagina, type OpcoesPaginacao } from "./tabela/Paginacao";
import { ehMultiplo, opcoesDoFiltro, type DefFiltro, type ValoresFiltro } from "./tabela/filtros";
import { ordenarLinhas, type OrdemTabela, type SentidoOrdem, type ValorOrdenavel } from "./tabela/ordenacao";

// Tabela padrão do sistema (classes .tabela* em static/css/base.css; catálogo
// em "Componentes: Tabela" na DOCUMENTACAO_TECNICA). Ordenação controlada:
// quem usa guarda a `ordem` (URL, localStorage, estado) e a recebe de volta
// por `aoOrdenar`; o componente só ordena as linhas para exibir. Recursos
// opcionais: linha clicável, detalhe expansível, ação na última coluna,
// ferramentas (filtros + contagem) no topo da moldura, contagem, vazio e
// paginação (controlada, desligada por padrão; tabela/Paginacao.tsx) e
// seleção por checkbox na 1ª coluna (controlada; ex.: Transferir responsável
// da CRM → Clientes).

export type Coluna<T> = {
  id: string;
  rotulo: string;
  valor?: (linha: T) => ValorOrdenavel; // usado para ordenar e, sem `celula`, para exibir
  celula?: (linha: T) => ReactNode;
  num?: boolean;
  className?: string;
  ordenavel?: boolean; // padrão: true quando há `valor`
  sentidoInicial?: SentidoOrdem;
  filtro?: DefFiltro<T>; // funil no cabeçalho (valores em `filtros` da Tabela)
};

// Filtros por coluna, controlados por quem usa (como a ordem). `linhas`: base
// das contagens do funil (padrão: as linhas da tabela); quem quer contagem
// cruzada passa `opcoes` na definição.
export type FiltrosColunas<T> = {
  valores: ValoresFiltro;
  aoMudar: (chave: string, valores: string[]) => void;
  linhas?: readonly T[];
};

// Seleção controlada: quem usa guarda os ids marcados (os de `chave`). A
// célula inteira do checkbox marca/desmarca sem disparar o clique da linha.
export type SelecaoTabela<T> = {
  marcados: ReadonlySet<string>;
  // `shift`: o clique veio com Shift (quem usa pode marcar um intervalo).
  aoAlternar: (linha: T, marcado: boolean, evento: { shift: boolean }) => void;
  rotulo?: (linha: T) => string; // aria-label do checkbox
  desabilitada?: (linha: T) => boolean; // checkbox desligado (linha que não pode ser marcada)
};

export type TabelaProps<T> = {
  linhas: readonly T[];
  colunas: readonly Coluna<T>[];
  chave: (linha: T) => string;
  ordem?: OrdemTabela | null;
  aoOrdenar?: (ordem: OrdemTabela) => void;
  desempate?: (a: T, b: T) => number;
  aoClicarLinha?: (linha: T) => void;
  tituloLinha?: string | ((linha: T) => string);
  detalhe?: (linha: T) => ReactNode;
  rotuloDetalhe?: (linha: T) => string; // nome no aria-label da seta ("Ver detalhes de X")
  expandirAoClicar?: boolean; // com `detalhe`: clicar na linha abre/fecha o detalhe (sem aoClicarLinha)
  classeLinha?: (linha: T) => string | undefined; // classe extra do <tr> (ex.: linha discreta)
  acao?: (linha: T) => ReactNode;
  ferramentas?: ReactNode;
  filtros?: FiltrosColunas<T>;
  linhaTotal?: T; // tr.total no fim, fora da ordenação
  contagem?: ReactNode;
  vazio?: ReactNode;
  densa?: boolean;
  className?: string;
  idBase?: string; // prefixo dos ids das linhas de detalhe
  paginacao?: OpcoesPaginacao; // corta as linhas já ordenadas e mostra o rodapé de páginas
  selecao?: SelecaoTabela<T>;
};

const juntar = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

export function Tabela<T>({
  linhas, colunas, chave, ordem, aoOrdenar, desempate, aoClicarLinha, tituloLinha, detalhe, rotuloDetalhe,
  expandirAoClicar, classeLinha, acao, ferramentas, filtros, linhaTotal, contagem, vazio = "Nenhum registro encontrado.", densa, className, idBase = "tabela", paginacao, selecao,
}: TabelaProps<T>) {
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const ordenadas = useMemo(() => ordenarLinhas(linhas, colunas, ordem, desempate), [linhas, colunas, ordem, desempate]);
  const exibidas = paginacao ? recortarPagina(ordenadas, paginacao.pagina, paginacao.porPagina) : ordenadas;
  const totalColunas = colunas.length + (detalhe ? 1 : 0) + (acao ? 1 : 0);

  const alternar = (id: string) =>
    setAbertos((s) => {
      const novo = new Set(s);
      if (novo.has(id)) novo.delete(id); else novo.add(id);
      return novo;
    });

  const contagemEl = contagem != null && <p className="tabela-contagem" aria-live="polite">{contagem}</p>;

  return (
    <div className="tabela-moldura">
      {ferramentas != null
        ? <div className="tabela-ferramentas">{ferramentas}{contagemEl}</div>
        : contagemEl}
      <table className={juntar("tabela", densa && "tabela-densa", className)}>
        <thead>
          <tr>
            {selecao && <th className="th-selecao"><span className="sr-only">Selecionar</span></th>}
            {detalhe && <th className="tabela-col-expandir"><span className="sr-only">Detalhes</span></th>}
            {colunas.map((c) => {
              const classe = juntar(c.num && "num", c.className);
              const ordenavel = (c.ordenavel ?? !!c.valor) && !!aoOrdenar;
              const funil = c.filtro && filtros ? (() => {
                const def = c.filtro;
                const selecionados = (filtros.valores[def.chave] ?? []).filter((v) => v.trim() !== "");
                return (
                  <FunilColuna rotulo={c.rotulo} multiplo={ehMultiplo(def)} selecionados={selecionados}
                    opcoes={opcoesDoFiltro(def, filtros.linhas ?? linhas, selecionados)}
                    aoAplicar={(vs) => filtros.aoMudar(def.chave, vs)} />
                );
              })() : undefined;
              if (ordenavel) {
                return (
                  <CabecalhoOrdenavel key={c.id} campo={c.id} rotulo={c.rotulo} className={classe || undefined}
                    ativo={ordem?.campo === c.id} sentido={ordem?.sentido ?? "asc"} sentidoInicial={c.sentidoInicial}
                    aoOrdenar={(campo, sentido) => aoOrdenar!({ campo, sentido })} extra={funil} />
                );
              }
              return funil ? (
                <th key={c.id} className={juntar("th-com-funil", classe) || undefined}>
                  <div className="th-ordenavel-conteudo">
                    <span className="th-rotulo">{c.rotulo}</span>
                    <span className="th-ordenavel-extra">{funil}</span>
                  </div>
                </th>
              ) : <th key={c.id} className={classe || undefined}>{c.rotulo}</th>;
            })}
            {acao && <th className="tabela-col-acao">Ações</th>}
          </tr>
        </thead>
        <tbody>
          {exibidas.map((linha) => {
            const id = chave(linha);
            const aberto = abertos.has(id);
            const idDetalhe = `${idBase}-detalhe-${id}`;
            const clicar = aoClicarLinha ? () => aoClicarLinha(linha)
              : expandirAoClicar && detalhe ? () => alternar(id) : undefined;
            const titulo = typeof tituloLinha === "function" ? tituloLinha(linha) : tituloLinha;
            return (
              <Fragment key={id}>
                <tr className={juntar(clicar && "linha-clicavel", aberto && "aberta", classeLinha?.(linha)) || undefined}
                  tabIndex={clicar ? 0 : undefined} title={titulo} onClick={clicar}
                  onKeyDown={clicar && ((e) => { if (e.key === "Enter" && e.target === e.currentTarget) clicar(); })}>
                  {selecao && (() => {
                    const desligada = !!selecao.desabilitada?.(linha);
                    return (
                      <td className="td-selecao"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (e.target === e.currentTarget && !desligada) selecao.aoAlternar(linha, !selecao.marcados.has(id), { shift: e.shiftKey });
                        }}
                        onKeyDown={(e) => e.stopPropagation()}>
                        <input type="checkbox" checked={selecao.marcados.has(id)} disabled={desligada} aria-label={selecao.rotulo?.(linha) ?? "Selecionar"}
                          onChange={(e) => selecao.aoAlternar(linha, e.target.checked, { shift: !!(e.nativeEvent as MouseEvent).shiftKey })} />
                      </td>
                    );
                  })()}
                  {detalhe && (
                    <td className="tabela-col-expandir">
                      <button type="button" className="tabela-expandir" aria-expanded={aberto} aria-controls={idDetalhe}
                        aria-label={`${aberto ? "Recolher" : "Ver"} detalhes${rotuloDetalhe ? ` de ${rotuloDetalhe(linha)}` : ""}`}
                        onClick={(e) => { e.stopPropagation(); alternar(id); }}
                        onKeyDown={(e) => e.stopPropagation()}>
                        <span aria-hidden="true">{aberto ? "▾" : "▸"}</span>
                      </button>
                    </td>
                  )}
                  {colunas.map((c) => (
                    <td key={c.id} className={juntar(c.num && "num", c.className) || undefined}>
                      {c.celula ? c.celula(linha) : (c.valor?.(linha) ?? "—")}
                    </td>
                  ))}
                  {acao && (
                    <td className="tabela-col-acao" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                      {acao(linha)}
                    </td>
                  )}
                </tr>
                {detalhe && aberto && (
                  <tr className="tabela-detalhe" id={idDetalhe}>
                    {selecao && <td />}
                    <td />
                    <td colSpan={totalColunas - 1}>{detalhe(linha)}</td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {linhaTotal !== undefined && linhas.length > 0 && (
            <tr className="total">
              {selecao && <td />}
              {detalhe && <td />}
              {colunas.map((c) => (
                <td key={c.id} className={juntar(c.num && "num", c.className) || undefined}>
                  {c.celula ? c.celula(linhaTotal) : (c.valor?.(linhaTotal) ?? "—")}
                </td>
              ))}
              {acao && <td />}
            </tr>
          )}
        </tbody>
      </table>
      {!linhas.length && <p className="tabela-vazio">{vazio}</p>}
      {paginacao && linhas.length > 0 && <Paginacao {...paginacao} total={linhas.length} />}
    </div>
  );
}
