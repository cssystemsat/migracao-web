import { useEffect, useId, useMemo, useState } from "react";

// Combobox pesquisável (versão React do antigo criarComboboxPesquisavel do
// nucleo.js, mesmas classes .combobox-*). Digita e filtra sem acento nem
// caixa; setas + Enter escolhem; Esc fecha a lista sem fechar o modal.
// aoMudar(valor, texto): valor "" com texto preenchido = digitou algo que
// não está na lista (quem usa decide se é erro).

export type OpcaoCombobox = { valor: string; rotulo: string };

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const LIMITE = 200;

export function Combobox({ opcoes, valor, aoMudar, placeholder, id, invalido, desabilitado, className }: {
  opcoes: OpcaoCombobox[];
  valor: string;
  aoMudar: (valor: string, texto: string) => void;
  placeholder?: string;
  id?: string;
  invalido?: boolean;
  desabilitado?: boolean;
  // Classe extra no contêiner (ex.: .ficha-cad-combo).
  className?: string;
}) {
  const idLista = useId();
  const rotuloDo = (v: string) => opcoes.find((o) => o.valor === v)?.rotulo ?? "";
  const [texto, setTexto] = useState(() => rotuloDo(valor));
  const [aberta, setAberta] = useState(false);
  const [ativo, setAtivo] = useState(0);

  // Opções que chegam depois (carga assíncrona) mostram o rótulo do valor.
  useEffect(() => {
    if (valor) setTexto(rotuloDo(valor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor, opcoes]);

  const filtradas = useMemo(() => {
    const termo = normalizar(texto);
    const lista = termo && texto !== rotuloDo(valor) ? opcoes.filter((o) => normalizar(o.rotulo).includes(termo)) : opcoes;
    return lista.slice(0, LIMITE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto, opcoes, valor]);

  const escolher = (o: OpcaoCombobox) => {
    setTexto(o.rotulo);
    setAberta(false);
    aoMudar(o.valor, o.rotulo);
  };

  const digitar = (t: string) => {
    setTexto(t);
    setAberta(true);
    setAtivo(0);
    const exata = opcoes.find((o) => normalizar(o.rotulo) === normalizar(t.trim()));
    aoMudar(exata?.valor ?? "", t);
  };

  return (
    <div className={["combobox-pesquisavel", className].filter(Boolean).join(" ")}>
      <input id={id} type="text" role="combobox" autoComplete="off" value={texto} placeholder={placeholder}
        disabled={desabilitado} aria-expanded={aberta} aria-controls={idLista} aria-autocomplete="list" aria-invalid={invalido || undefined}
        aria-activedescendant={aberta && filtradas[ativo] ? `${idLista}-${ativo}` : undefined}
        // Só o foco não abre a lista (o modal foca o 1º campo ao abrir, e o
        // Esc tem que fechar o modal); clique, digitação ou seta abrem.
        onFocus={(e) => e.currentTarget.select()}
        onClick={() => setAberta(true)}
        onBlur={() => setAberta(false)}
        onChange={(e) => digitar(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setAberta(true); setAtivo((i) => Math.min(i + 1, filtradas.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((i) => Math.max(i - 1, 0)); }
          else if (e.key === "Enter" && aberta && filtradas[ativo]) { e.preventDefault(); escolher(filtradas[ativo]); }
          else if (e.key === "Escape" && aberta) { e.preventDefault(); e.stopPropagation(); setAberta(false); }
        }} />
      {aberta ? (
        <div className="combobox-lista" role="listbox" id={idLista}>
          {filtradas.length ? filtradas.map((o, i) => (
            <div key={o.valor} id={`${idLista}-${i}`} role="option" aria-selected={i === ativo}
              className={`combobox-item${i === ativo ? " ativo" : ""}`}
              // mousedown: antes do blur do input fechar a lista.
              onMouseDown={(e) => { e.preventDefault(); escolher(o); }}>{o.rotulo}</div>
          )) : <div className="combobox-item combobox-item-vazio">Nenhuma opção encontrada</div>}
        </div>
      ) : null}
    </div>
  );
}
