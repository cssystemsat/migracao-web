import { useEffect, useRef } from "react";

// Mostra um nó de DOM construído pelo JS antigo dentro de uma tela React
// (migração em etapas). O mesmo nó é reaproveitado entre renderizações: o JS
// que o criou continua dono dele (eventos, recarga interna).
export function NoVanilla({ no, className }: { no: HTMLElement | null | undefined; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const alvo = ref.current;
    if (!alvo || !no) return;
    if (no.parentElement !== alvo) alvo.replaceChildren(no);
  }, [no]);
  if (!no) return null;
  return <div ref={ref} className={className ?? "no-vanilla"} />;
}
