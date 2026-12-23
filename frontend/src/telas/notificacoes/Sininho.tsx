import { useEffect, useRef, useState } from "react";
import type { Notificacao } from "./dados";
import { abrirNotificacao, atualizarSininho, lerTodas, useSininho } from "./estado";
import { ItemNotificacao } from "./ItemNotificacao";
import { irParaTela } from "../../acoesApp";

// Sininho da topbar (templates/partes/topbar.html, #notif-menu-raiz):
// contador de não lidas e, ao abrir, as mais recentes. Clique fora fecha.
export function Sininho() {
  const { total, recentes } = useSininho();
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const aoClicarFora = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener("click", aoClicarFora);
    return () => document.removeEventListener("click", aoClicarFora);
  }, [aberto]);

  const alternar = () => {
    if (!aberto) void atualizarSininho();
    setAberto(!aberto);
  };

  const abrir = (n: Notificacao) => {
    setAberto(false);
    void abrirNotificacao(n);
  };

  return (
    <div ref={raiz} className="notif-menu">
      <button type="button" className="topbar-icone-btn" id="topbar-notificacoes" title="Notificações" aria-label="Notificações"
        aria-expanded={aberto} onClick={alternar}>
        <span className="material-symbols-outlined">notifications</span>
        {total ? <span className="notif-badge">{total > 99 ? "99+" : total}</span> : null}
      </button>
      {aberto ? (
        <div className="app-menu-dropdown notif-dropdown">
          <div className="notif-dropdown-topo">
            <span>Notificações</span>
            <button type="button" className="notif-ler-todas" onClick={() => void lerTodas()}>Marcar todas como lidas</button>
          </div>
          <div className="notif-lista">
            {recentes && !recentes.length ? <p className="notif-vazio">Nenhuma notificação ainda.</p> : null}
            {(recentes ?? []).map((n) => <ItemNotificacao key={n.id} notificacao={n} aoAbrir={abrir} />)}
          </div>
          <button type="button" className="notif-ver-todas" onClick={() => { setAberto(false); irParaTela("notificacoes"); }}>
            Ver todas as notificações
          </button>
        </div>
      ) : null}
    </div>
  );
}
