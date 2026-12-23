import { CampoCalendario } from "../componentes/CampoCalendario";
import { useEffect, useRef, useState } from "react";
import { mudarPrazo } from "./acoes";
import { proximaSexta, somarDias } from "./datas";
import { hojeSP } from "./status";
import type { Tarefa } from "./tipos";

// Mudar o prazo sem abrir o modal (2026-12-14): menu "Hoje / Amanhã /
// Sexta / Escolher data" ("Sexta" = a mesma do formulário curto). Usado
// na linha expandida da Minha carteira e na aba Semana. Fecha com Esc ou
// clique fora.

export function MenuPrazo({ tarefa, hoje = hojeSP() }: { tarefa: Tarefa; hoje?: string }) {
  const [aberto, setAberto] = useState(false);
  const [escolher, setEscolher] = useState(false);
  const raiz = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);

  const fechar = () => { setAberto(false); setEscolher(false); };
  const aplicar = (data: string) => { fechar(); void mudarPrazo(tarefa, data); };

  return (
    <span ref={raiz} className="menu-prazo" onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === "Escape" && aberto) { e.stopPropagation(); fechar(); } }}>
      <button type="button" className="btn-ghost btn-sm" aria-haspopup="menu" aria-expanded={aberto}
        aria-label={`Mudar prazo: ${tarefa.titulo}`} onClick={() => (aberto ? fechar() : setAberto(true))}>Prazo</button>
      {aberto && (
        <div className="app-menu-dropdown menu-prazo-lista" role="menu">
          <button type="button" role="menuitem" className="app-menu-item" onClick={() => aplicar(hoje)}>Hoje</button>
          <button type="button" role="menuitem" className="app-menu-item" onClick={() => aplicar(somarDias(hoje, 1))}>Amanhã</button>
          <button type="button" role="menuitem" className="app-menu-item" onClick={() => aplicar(proximaSexta(hoje))}>Sexta</button>
          {escolher
            ? <CampoCalendario rotulo="Nova data do prazo" autoFocus valor={tarefa.data_limite || hoje}
                aoMudar={(d) => d && aplicar(d)} />
            : <button type="button" role="menuitem" className="app-menu-item" onClick={() => setEscolher(true)}>Escolher data</button>}
        </div>
      )}
    </span>
  );
}
