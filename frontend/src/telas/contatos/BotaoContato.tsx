import { useEffect, useRef } from "react";
import type { ItemContato } from "./dados";

// Ponte para o componente único do botão de contato (static/js/contatos.js,
// window.criarBotaoContato), o mesmo da Ficha e do Dashboard: uma
// implementação só, em JS comum, porque as telas antigas também usam.

declare global {
  interface Window {
    criarBotaoContato?: (estado: Partial<ItemContato>, opcoes?: {
      aoMudar?: (e: ItemContato) => void; marcarHoje?: boolean;
    }) => HTMLElement;
  }
}

// marcarHoje (painel do Dashboard): depois do contato o ícone vira ✓ verde.
export function BotaoContato({ item, aoMudar, marcarHoje }: {
  item: ItemContato; aoMudar: (novo: ItemContato) => void; marcarHoje?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const aoMudarRef = useRef(aoMudar);
  aoMudarRef.current = aoMudar;

  useEffect(() => {
    const alvo = ref.current;
    if (!alvo || !window.criarBotaoContato) return;
    const botao = window.criarBotaoContato(item, { aoMudar: (e) => aoMudarRef.current(e), marcarHoje });
    alvo.replaceChildren(botao);
    return () => alvo.replaceChildren();
    // Recria só quando muda o cliente; o próprio botão se repinta ao clicar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.cliente_id]);

  return <span ref={ref} />;
}
