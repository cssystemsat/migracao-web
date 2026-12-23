import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ABAS_OPCIONAIS, rotuloAbaProjetos, type AbaFicha, type AbasDoCliente } from "../dadosFicha";

// Barra de abas da Ficha (um nível, logo abaixo do cabeçalho). Se as abas não
// cabem, as últimas vão para o menu "Mais ▾"; com a ativa lá dentro, o botão
// mostra o nome dela. A largura de cada aba não muda ao ficar ativa (o texto
// reserva o espaço do negrito via data-texto no CSS), então a conta é estável.
// Barra sem largura (tela escondida) não calcula: espera o ResizeObserver.

export const ABAS_FICHA_INFO: { chave: AbaFicha; icone: string; rotulo: string }[] = [
  // Churn: só cliente cancelado; primeira aba e a padrão dele.
  { chave: "churn", icone: "heart_broken", rotulo: "Churn" },
  { chave: "geral", icone: "space_dashboard", rotulo: "Visão geral" },
  { chave: "implantacao", icone: "rocket_launch", rotulo: "Implantação" },
  { chave: "marcos", icone: "flag", rotulo: "Onboarding" },
  { chave: "ongoing", icone: "autorenew", rotulo: "Ongoing" },
  { chave: "migracao", icone: "swap_horiz", rotulo: "Migração" },
  { chave: "projetos", icone: "work", rotulo: "Projetos" },
  { chave: "historico", icone: "history", rotulo: "Histórico" },
  { chave: "financeiro", icone: "payments", rotulo: "Financeiro" },
  { chave: "informacoes", icone: "badge", rotulo: "Informações" },
  // Ações: mensagens e e-mails para o cliente.
  { chave: "acoes", icone: "bolt", rotulo: "Ações" },
];

export function abasVisiveis(abas: Partial<AbasDoCliente>) {
  return ABAS_FICHA_INFO.filter((a) => !(ABAS_OPCIONAIS as readonly string[]).includes(a.chave) || abas[a.chave as keyof AbasDoCliente]);
}

export function BarraAbasFicha({ abas, ativa, aoClicar }: {
  abas: AbasDoCliente;
  ativa: AbaFicha;
  aoClicar: (aba: AbaFicha) => void;
}) {
  const visiveis = abasVisiveis(abas);
  const rotulo = (chave: AbaFicha) => (chave === "projetos" ? rotuloAbaProjetos(abas) : ABAS_FICHA_INFO.find((a) => a.chave === chave)?.rotulo || chave);
  const barra = useRef<HTMLDivElement>(null);
  const botoes = useRef(new Map<string, HTMLButtonElement>());
  const medidor = useRef<HTMLSpanElement>(null);
  const medidorTexto = useRef<HTMLSpanElement>(null);
  const larguras = useRef(new Map<string, number>());
  // Índice da primeira aba que vai para o "Mais" (null = todas cabem).
  const [corte, setCorte] = useState<number | null>(null);
  const [largura, setLargura] = useState(0);
  const [menuAberto, setMenuAberto] = useState(false);

  useEffect(() => {
    const el = barra.current;
    if (!el || !window.ResizeObserver) return;
    const obs = new ResizeObserver((entradas) => setLargura(Math.round(entradas[0].contentRect.width)));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = barra.current;
    if (!el) return;
    const w = el.clientWidth;
    if (!w) return;
    const chave = (a: AbaFicha) => `${a}|${rotulo(a)}`;
    visiveis.forEach((a) => {
      const b = botoes.current.get(a.chave);
      const lw = b && !b.classList.contains("ficha-aba-no-mais") ? b.getBoundingClientRect().width : 0;
      if (lw) larguras.current.set(chave(a.chave), lw);
    });
    const ws = visiveis.map((a) => larguras.current.get(chave(a.chave)) || 0);
    // Alguma aba ainda não medida: mostra todas uma vez para medir.
    if (ws.some((x) => !x)) { if (corte !== null) setCorte(null); return; }
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const soma = (k: number) => ws.slice(0, k).reduce((t, x) => t + x, 0) + gap * Math.max(0, k - 1);
    if (soma(ws.length) <= w + 0.5) { if (corte !== null) setCorte(null); return; }
    let k = ws.length;
    while (k > 1) {
      k -= 1;
      const ativaFora = visiveis.slice(k).find((a) => a.chave === ativa);
      const texto = ativaFora ? rotulo(ativaFora.chave) : "Mais";
      if (medidorTexto.current) { medidorTexto.current.textContent = texto; medidorTexto.current.dataset.texto = texto; }
      const wMais = medidor.current?.getBoundingClientRect().width || 0;
      if (soma(k) + gap + wMais <= w + 0.5) break;
    }
    if (k !== corte) setCorte(k);
  });

  // Recalculou ou trocou de aba: o menu fecha.
  useEffect(() => { setMenuAberto(false); }, [corte, ativa, largura]);

  useEffect(() => {
    if (!menuAberto) return;
    const clique = (e: MouseEvent) => {
      if (!(e.target as Element | null)?.closest?.("#ficha-abas-mais")) setMenuAberto(false);
    };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuAberto(false); };
    document.addEventListener("click", clique);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("click", clique); document.removeEventListener("keydown", tecla); };
  }, [menuAberto]);

  const fora = corte === null ? [] : visiveis.slice(corte);
  const ativaFora = fora.find((a) => a.chave === ativa);
  const textoMais = ativaFora ? rotulo(ativaFora.chave) : "Mais";

  return (
    <div id="ficha-abas" ref={barra} className="ficha-subabas ficha-subabas-navegador" role="tablist" aria-label="Seções da ficha do cliente">
      {visiveis.map((a, i) => {
        const t = rotulo(a.chave);
        const classes = ["ficha-subaba"];
        if (a.chave === "churn") classes.push("ficha-subaba-churn");
        if (a.chave === ativa) classes.push("ativo");
        if (corte !== null && i >= corte) classes.push("ficha-aba-no-mais");
        return (
          <button key={a.chave} type="button" role="tab" id={`ficha-aba-${a.chave}`} className={classes.join(" ")}
            aria-selected={a.chave === ativa} onClick={() => aoClicar(a.chave)}
            ref={(b) => { if (b) botoes.current.set(a.chave, b); else botoes.current.delete(a.chave); }}>
            <span className="material-symbols-outlined ficha-subaba-icone" aria-hidden="true">{a.icone}</span>
            <span className="ficha-subaba-texto" data-texto={t}>{t}</span>
          </button>
        );
      })}
      {fora.length > 0 && (
        <div id="ficha-abas-mais" className="ficha-abas-mais">
          <button type="button" id="ficha-abas-mais-btn" className={`ficha-subaba ficha-abas-mais-btn${ativaFora ? " ativo" : ""}`}
            aria-haspopup="menu" aria-expanded={menuAberto}
            onClick={(e) => { e.stopPropagation(); setMenuAberto((v) => !v); }}>
            <span className="ficha-subaba-texto" id="ficha-abas-mais-rotulo" data-texto={textoMais}>{textoMais}</span>
            <span className="material-symbols-outlined ficha-abas-mais-seta" aria-hidden="true">expand_more</span>
          </button>
          {menuAberto && (
            <div id="ficha-abas-mais-menu" className="ficha-abas-mais-menu" role="menu">
              {fora.map((a) => (
                <button key={a.chave} type="button" role="menuitem" className={`ficha-abas-mais-item${a.chave === ativa ? " ativo" : ""}`}
                  onClick={() => { setMenuAberto(false); aoClicar(a.chave); }}>
                  <span className="material-symbols-outlined ficha-subaba-icone" aria-hidden="true">{a.icone}</span>
                  <span>{rotulo(a.chave)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {/* Só para medir o botão "Mais" com o texto que ele teria. */}
      <span ref={medidor} aria-hidden="true" className="ficha-subaba ficha-abas-mais-btn"
        style={{ position: "absolute", visibility: "hidden", pointerEvents: "none", left: -9999, top: 0 }}>
        <span ref={medidorTexto} className="ficha-subaba-texto" />
        <span className="material-symbols-outlined ficha-abas-mais-seta">expand_more</span>
      </span>
    </div>
  );
}
