// Casca do app (rodada 2b): lateral, topbar e a área de conteúdo, onde o
// React Router desenha a tela da URL. Antes a casca era HTML do Flask +
// static/js/navegacao.js. A cada navegação acerta o estado da casca e o que
// depende da tela aberta.
import { Suspense, useLayoutEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router";
import { Lateral } from "./Lateral";
import { rotaMudou, estadoNavegacao } from "./navegacao";
import { Topbar } from "./Topbar";

import "../telas/ferramentas/importacao/sessaoSsx";

// Sair da Área de Importação e Consulta encerra a sessão avulsa da SSX
// (reforço de interface; quem garante é o backend). /api/logout faz
// session.clear() (é o "Sair" da ferramenta), por isso o endpoint dedicado.
function encerrarSessaoAvulsa() {
  const auth = window.lerEstadoAuth?.();
  if (!auth?.autenticado || auth.idcentral) return;
  void fetch("/api/logout-avulso", { method: "POST" }).catch(() => {});
  window.aplicarEstadoAuth?.(false, null);
}

export function Casca() {
  const location = useLocation();
  const anterior = useRef<{ tela: string; sub?: string } | null>(null);

  // Antes de pintar: lateral, título e Voltar já certos no mesmo quadro.
  useLayoutEffect(() => {
    rotaMudou(location.pathname, location.state);
    const { rota } = estadoNavegacao();
    const antes = anterior.current;
    if (antes?.tela === "ferramentas" && antes.sub === "importacao-consulta"
      && !(rota.tela === "ferramentas" && rota.sub === "importacao-consulta")) encerrarSessaoAvulsa();
    if (antes?.tela === "ficha" && rota.tela !== "ficha") window.dispatchEvent(new Event("ficha:fechar-anotacoes"));
    // Layout compacto de Implantação/Migração (.tela-lista-compacta no CSS).
    document.body.classList.toggle("tela-lista-compacta", rota.tela === "implantacao" || rota.tela === "migracao");
    anterior.current = { tela: rota.tela, sub: rota.sub };
  }, [location]);

  return (
    <>
      <Lateral />
      <Topbar />
      <div className="app-body">
        <main className="conteudo">
          <Suspense fallback={null}><Outlet /></Suspense>
        </main>
      </div>
    </>
  );
}
