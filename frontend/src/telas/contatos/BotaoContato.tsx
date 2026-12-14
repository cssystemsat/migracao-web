import { useEffect, useRef } from "react";
import type { ItemContato } from "./dados";

// Ponte para o componente único do botão de contato (static/js/contatos.js,
// window.criarBotaoContato), o mesmo da Ficha e do Dashboard: uma
// implementação só, em JS comum, porque as telas antigas também usam.
// Depois de um contato "falei" hoje o ícone vira ✓ verde em todo lugar.

declare global {
  interface Window {
    criarBotaoContato?: (estado: Partial<ItemContato>, opcoes?: {
      aoMudar?: (e: ItemContato) => void; variante?: "completo" | "compacto";
    }) => HTMLElement;
  }
}

export function BotaoContato({ item, aoMudar }: {
  item: ItemContato; aoMudar: (novo: ItemContato) => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const aoMudarRef = useRef(aoMudar);
  aoMudarRef.current = aoMudar;

  useEffect(() => {
    const alvo = ref.current;
    if (!alvo || !window.criarBotaoContato) return;
    const botao = window.criarBotaoContato(item, { aoMudar: (e) => aoMudarRef.current(e) });
    alvo.replaceChildren(botao);
    return () => alvo.replaceChildren();
    // Recria só quando muda o cliente; o próprio botão se repinta ao clicar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.cliente_id]);

  return <span ref={ref} />;
}
