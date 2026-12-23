// Entrada do build (static/dist/). O app inteiro é React desde a rodada 2b
// (2026-12-23): a casca (lateral, topbar, busca, casca/) e a área de
// conteúdo (React Router, roteador/rotas.tsx), montados no #app-casca do
// index.html, com as mesmas URLs de antes. Desde a rodada 3 não há mais JS
// antigo nem pontes no window: o que uma tela pede a outra está em
// acoesApp.ts e os comportamentos da página toda em comportamentosPagina.ts.
//
// Cada tela é baixada só quando aberta (lazy).

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { iniciarComportamentosPagina } from "./comportamentosPagina";
import { atualizarSessaoSsx } from "./telas/ferramentas/importacao/sessaoSsx";
import { definirRoteador } from "./roteador/navegar";
import { criarRoteador } from "./roteador/rotas";

// Em toda página: a presença (quem está online). O sininho é da topbar.
void import("./presenca").then(({ iniciarPresenca }) => iniciarPresenca());
// Sessão avulsa da SSX: estado inicial pelo /api/status.
void atualizarSessaoSsx();
// Colar data e barras de filtro, na página toda.
iniciarComportamentosPagina();

// O app: a casca e o roteador substituem o aviso "Tela React não carregada".
const raiz = document.getElementById("app-casca");
if (raiz) {
  const roteador = criarRoteador();
  definirRoteador(roteador);
  raiz.replaceChildren();
  createRoot(raiz).render(<StrictMode><RouterProvider router={roteador} /></StrictMode>);
}

export {};
