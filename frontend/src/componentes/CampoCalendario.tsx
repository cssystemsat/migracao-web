import { useEffect, useLayoutEffect, useRef, useState, type InputHTMLAttributes } from "react";

// O campo de data do sistema (não usar <input type="date">): clicar abre o
// calendário, e também dá para digitar ou colar. modo "dia" (padrão): valor
// "aaaa-mm-dd"; modo "mes": valor "aaaa-mm", calendário de meses.
// Digitando, só avisa a tela com a data completa; ao sair do campo, texto que
// não é data volta ao valor anterior.

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MESES_LONGOS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro",
  "Outubro", "Novembro", "Dezembro"];
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

type Modo = "mes" | "dia";
const dois = (n: number) => String(n).padStart(2, "0");
const isoMes = (ano: number, mes: number) => `${ano}-${dois(mes)}`;
const isoDia = (d: Date) => `${isoMes(d.getFullYear(), d.getMonth() + 1)}-${dois(d.getDate())}`;

export function textoDaData(iso: string, modo: Modo) {
  const [a, m, d] = iso.split("-");
  if (!a || !m) return "";
  return modo === "mes" ? `${MESES[Number(m) - 1]} ${a}` : `${d}/${m}/${a}`;
}

// "12/2026", "122026", "dez 2026", "dezembro/26" ou "05/12/2026", "05122026",
// "5/12/26". `completo` = só com ano de 4 dígitos (enquanto digita, "12/20"
// ainda pode virar 2026). null = não é data.
export function lerData(texto: string, modo: Modo, completo = false): string | null {
  const t = texto.trim().toLowerCase();
  const ano = (s: string) => (s.length === 4 ? Number(s) : completo ? NaN : 2000 + Number(s));
  const valido = (a: number, m: number) => a >= 1900 && a <= 2100 && m >= 1 && m <= 12;
  if (modo === "mes") {
    const nome = t.match(/^([a-zç]{3,})[\s/.-]*(\d{4}|\d{2})$/);
    const num = t.match(/^(\d{1,2})[\s/.-]+(\d{4}|\d{2})$/) ?? t.match(/^(\d{2})(\d{4})$/);
    const iso = t.match(/^(\d{4})-(\d{1,2})$/);
    const [a, m] = nome ? [ano(nome[2]), MESES_LONGOS.findIndex((x) => x.toLowerCase().startsWith(nome[1])) + 1]
      : num ? [ano(num[2]), Number(num[1])] : iso ? [Number(iso[1]), Number(iso[2])] : [NaN, NaN];
    return valido(a, m) ? isoMes(a, m) : null;
  }
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const dma = t.match(/^(\d{1,2})[\s/.-]+(\d{1,2})[\s/.-]+(\d{4}|\d{2})$/) ?? t.match(/^(\d{2})(\d{2})(\d{4})$/)
    ?? t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})\D/); // colada com hora
  const [a, m, d] = iso ? iso.slice(1).map(Number) : dma ? [ano(dma[3]), Number(dma[2]), Number(dma[1])] : [NaN, NaN, NaN];
  if (!valido(a, m)) return null;
  const data = new Date(a, m - 1, d);
  return data.getMonth() === m - 1 && data.getDate() === d ? isoDia(data) : null; // 31/02 não existe
}

type AtributosInput = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "min" | "max" | "className">;

// `rotulo` = nome acessível quando não há <label> em volta ou ligado por id.
// `min`/`max` no formato do valor. Os outros atributos vão para o <input>.
export function CampoCalendario({ modo = "dia", rotulo, valor, aoMudar, min, max, className, ...atributos }: {
  modo?: Modo;
  rotulo?: string;
  valor: string;
  aoMudar: (v: string) => void;
  min?: string;
  max?: string;
  className?: string;
} & AtributosInput) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState<string | null>(null); // null = não está digitando
  const [vista, setVista] = useState({ ano: 0, mes: 0 }); // mês à mostra (0–11)
  const campo = useRef<HTMLInputElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const dentro = (iso: string) => (!min || iso >= min) && (!max || iso <= max);
  const ler = (texto: string, completo = false) => {
    const lida = lerData(texto, modo, completo);
    return lida && dentro(lida) ? lida : null;
  };
  const hoje = new Date();

  const mostrar = (iso: string) => {
    const [a, m] = iso ? iso.split("-").map(Number) : [hoje.getFullYear(), hoje.getMonth() + 1];
    setVista({ ano: a, mes: m - 1 });
  };
  useEffect(() => { if (valor) mostrar(valor); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [valor]);

  // O painel abre na camada de cima do navegador (popover), para não ser
  // cortado por modal nem tabela; a posição acompanha o campo.
  useLayoutEffect(() => {
    const p = painel.current;
    if (!aberto || !p) return;
    p.showPopover?.();
    const posicionar = () => {
      if (!campo.current) return;
      const c = campo.current.getBoundingClientRect();
      // O app usa zoom no <html>: mede quantos px de tela vale 1px de CSS.
      p.style.left = "0px";
      const zero = p.getBoundingClientRect().left;
      p.style.left = "100px";
      const escala = (p.getBoundingClientRect().left - zero) / 100 || 1;
      const { width, height } = p.getBoundingClientRect();
      const embaixo = c.bottom + 6;
      const topo = embaixo + height > window.innerHeight && c.top - 6 - height > 0 ? c.top - 6 - height : embaixo;
      p.style.left = `${Math.max(8, Math.min(c.left, window.innerWidth - width - 8)) / escala}px`;
      p.style.top = `${topo / escala}px`;
    };
    posicionar();
    window.addEventListener("scroll", posicionar, true);
    window.addEventListener("resize", posicionar);
    return () => {
      window.removeEventListener("scroll", posicionar, true);
      window.removeEventListener("resize", posicionar);
    };
  }, [aberto]);

  const abrir = () => { mostrar(valor); setAberto(true); };
  const mudar = (v: string) => { if (v !== valor) aoMudar(v); };
  const escolher = (v: string) => {
    mudar(v);
    setRascunho(null);
    setAberto(false);
    campo.current?.focus();
  };
  const confirmar = () => {
    if (rascunho !== null) {
      const lida = ler(rascunho);
      if (lida) mudar(lida);
    }
    setRascunho(null);
    setAberto(false);
  };
  const andar = (passo: number) => setVista(({ ano, mes }) => {
    if (modo === "mes") return { ano: ano + passo, mes };
    const d = new Date(ano, mes + passo, 1);
    return { ano: d.getFullYear(), mes: d.getMonth() };
  });

  const inicio = new Date(vista.ano, vista.mes, 1);
  const celulas = modo === "mes"
    ? MESES.map((m, i) => ({ iso: isoMes(vista.ano, i + 1), texto: m, nome: `${MESES_LONGOS[i]} de ${vista.ano}`, fora: false }))
    : Array.from({ length: 42 }, (_, i) => {
      const d = new Date(vista.ano, vista.mes, 1 - inicio.getDay() + i);
      return { iso: isoDia(d), texto: String(d.getDate()), nome: textoDaData(isoDia(d), "dia"), fora: d.getMonth() !== vista.mes };
    });
  const atual = isoDia(hoje).slice(0, modo === "mes" ? 7 : 10);

  return (
    <span className={["campo-calendario", modo === "mes" && "campo-calendario-mes", className].filter(Boolean).join(" ")}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) confirmar(); }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && (aberto || rascunho !== null)) {
          e.preventDefault(); // não fecha o modal em volta
          e.stopPropagation();
          setRascunho(null);
          setAberto(false);
          campo.current?.focus();
        }
      }}>
      <input {...atributos} ref={campo} type="text" inputMode={modo === "dia" ? "numeric" : undefined} autoComplete="off" aria-label={rotulo}
        aria-haspopup="dialog" aria-expanded={aberto} placeholder={modo === "mes" ? "mm/aaaa" : "dd/mm/aaaa"}
        value={rascunho ?? textoDaData(valor, modo)}
        onPaste={(e) => {
          const lida = ler(e.clipboardData.getData("text"));
          if (!lida) return;
          e.preventDefault();
          mudar(lida);
          setRascunho(null);
        }}
        onClick={(e) => { if (!aberto) { abrir(); e.currentTarget.select(); } }}
        onChange={(e) => {
          setRascunho(e.target.value);
          const lida = ler(e.target.value, true);
          if (lida) mudar(lida);
          else if (!e.target.value && modo === "dia") mudar(""); // apagou = sem data
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); if (aberto || rascunho !== null) confirmar(); else abrir(); }
          else if (e.key === "ArrowDown" && !aberto) { e.preventDefault(); abrir(); }
        }} />
      {aberto && (
        // Clicar aqui não tira o foco do campo (fecharia antes) nem aciona o
        // <label> ou a linha clicável em volta.
        <div ref={painel} popover="manual" className={`calendario calendario-${modo}`} role="dialog"
          aria-label={rotulo ? `Calendário: ${rotulo}` : "Calendário"} onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
          <div className="calendario-topo">
            <button type="button" aria-label={modo === "mes" ? "Ano anterior" : "Mês anterior"} onClick={() => andar(-1)}>
              <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
            </button>
            <strong aria-live="polite">{modo === "mes" ? vista.ano : `${MESES_LONGOS[vista.mes]} ${vista.ano}`}</strong>
            <button type="button" aria-label={modo === "mes" ? "Próximo ano" : "Próximo mês"} onClick={() => andar(1)}>
              <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
            </button>
          </div>
          <div className="calendario-grade">
            {modo === "dia" && SEMANA.map((s) => <span key={s} className="calendario-semana" aria-hidden="true">{s}</span>)}
            {celulas.map((c) => (
              <button key={c.iso} type="button" aria-label={c.nome} disabled={!dentro(c.iso)} aria-pressed={c.iso === valor}
                className={[c.iso === valor && "escolhido", c.iso === atual && "hoje", c.fora && "fora"].filter(Boolean).join(" ") || undefined}
                onClick={() => escolher(c.iso)}>{c.texto}</button>
            ))}
          </div>
        </div>
      )}
    </span>
  );
}
