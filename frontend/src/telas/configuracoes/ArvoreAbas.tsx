import { useEffect, useRef, useState } from "react";
import { catalogo as catalogoPadrao, type AbaCatalogo, type Catalogo } from "./permissoes";

// Árvore de abas no estilo "Funções deste template" do SSX — o componente
// ÚNICO dos modais de perfil de acesso e de usuário. Setinha expande/recolhe
// o grupo; a caixa do grupo marca/desmarca os filhos e fica intermediária
// com parte marcada; "Liberar todas" / "Limpar" no topo. Controlada: quem
// usa guarda o conjunto marcado.

function Caixa({ aba, marcada, desabilitada, aoMudar }: { aba: AbaCatalogo; marcada: boolean; desabilitada: boolean; aoMudar: (v: boolean) => void }) {
  return (
    <label className="arvore-abas-item">
      <input type="checkbox" value={aba.chave} checked={marcada} disabled={desabilitada} onChange={(e) => aoMudar(e.target.checked)} />
      <span className="material-symbols-outlined arvore-abas-icone" aria-hidden="true">{aba.icone || ""}</span>
      <span>{aba.rotulo}</span>
    </label>
  );
}

function CaixaGrupo({ marcados, total, ...resto }: {
  marcados: number; total: number; rotulo: string; icone?: string; desabilitada: boolean; aoMudar: (v: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = marcados > 0 && marcados < total; }, [marcados, total]);
  return (
    <label className="arvore-abas-item arvore-abas-item-grupo">
      <input ref={ref} type="checkbox" checked={marcados === total} disabled={resto.desabilitada} onChange={(e) => resto.aoMudar(e.target.checked)} />
      <span className="material-symbols-outlined arvore-abas-icone" aria-hidden="true">{resto.icone || ""}</span>
      <span>{resto.rotulo}</span>
      <span className="arvore-abas-grupo-contagem">{marcados}/{total}</span>
    </label>
  );
}

type Item = { tipo: "solta"; aba: AbaCatalogo } | { tipo: "grupo"; chave: string; rotulo: string; icone?: string; abas: AbaCatalogo[] };

// Itens na ordem do catálogo; cada grupo entra na posição do 1º item dele.
export function itensDaArvore(cat: Catalogo): Item[] {
  const porChave = Object.fromEntries(cat.grupos.map((g) => [g.chave, g]));
  const vistos = new Set<string>();
  const itens: Item[] = [];
  cat.abas.forEach((aba) => {
    if (!aba.grupo) { itens.push({ tipo: "solta", aba }); return; }
    if (vistos.has(aba.grupo)) return;
    vistos.add(aba.grupo);
    const g = porChave[aba.grupo] || { chave: aba.grupo, rotulo: aba.grupo };
    itens.push({ tipo: "grupo", chave: g.chave, rotulo: g.rotulo, icone: g.icone, abas: cat.abas.filter((a) => a.grupo === aba.grupo) });
  });
  return itens;
}

export function ArvoreAbas({ marcadas, aoMudar, desabilitada = false, catalogo = catalogoPadrao() }: {
  marcadas: ReadonlySet<string>; aoMudar: (chaves: Set<string>) => void; desabilitada?: boolean; catalogo?: Catalogo;
}) {
  const [recolhidos, setRecolhidos] = useState<ReadonlySet<string>>(new Set());
  const trocar = (chaves: string[], valor: boolean) => {
    const novo = new Set(marcadas);
    chaves.forEach((c) => (valor ? novo.add(c) : novo.delete(c)));
    aoMudar(novo);
  };
  const total = catalogo.abas.length;
  const nMarcadas = catalogo.abas.filter((a) => marcadas.has(a.chave)).length;

  return (
    <div className={`arvore-abas${desabilitada ? " arvore-abas-desabilitada" : ""}`}>
      <div className="arvore-abas-topo">
        <span className="arvore-abas-contador">{nMarcadas} de {total} abas liberadas</span>
        <span className="arvore-abas-acoes">
          <button type="button" className="arvore-abas-link" disabled={desabilitada} onClick={() => trocar(catalogo.abas.map((a) => a.chave), true)}>Liberar todas</button>
          <button type="button" className="arvore-abas-link" disabled={desabilitada} onClick={() => aoMudar(new Set())}>Limpar</button>
        </span>
      </div>
      <ul className="arvore-abas-lista">
        {itensDaArvore(catalogo).map((item) => {
          if (item.tipo === "solta") {
            return (
              <li key={item.aba.chave} className="arvore-abas-solto">
                <Caixa aba={item.aba} marcada={marcadas.has(item.aba.chave)} desabilitada={desabilitada} aoMudar={(v) => trocar([item.aba.chave], v)} />
              </li>
            );
          }
          const aberto = !recolhidos.has(item.chave);
          const chaves = item.abas.map((a) => a.chave);
          return (
            <li key={item.chave} className="arvore-abas-grupo">
              <div className="arvore-abas-grupo-linha">
                <button type="button" className="arvore-abas-seta" aria-expanded={aberto} aria-label={`Expandir ou recolher ${item.rotulo}`}
                  onClick={() => setRecolhidos((r) => {
                    const novo = new Set(r);
                    if (aberto) novo.add(item.chave); else novo.delete(item.chave);
                    return novo;
                  })}>
                  <span className="material-symbols-outlined" aria-hidden="true">expand_more</span>
                </button>
                <CaixaGrupo rotulo={item.rotulo} icone={item.icone} desabilitada={desabilitada} total={chaves.length}
                  marcados={chaves.filter((c) => marcadas.has(c)).length} aoMudar={(v) => trocar(chaves, v)} />
              </div>
              <ul className={`arvore-abas-filhos${aberto ? "" : " hidden"}`}>
                {item.abas.map((a) => (
                  <li key={a.chave}>
                    <Caixa aba={a} marcada={marcadas.has(a.chave)} desabilitada={desabilitada} aoMudar={(v) => trocar([a.chave], v)} />
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
