import { montarIlha } from "../../ilhas";
import type { FiltrosClientes } from "./dados";
import { TelaClientesCrm } from "./TelaClientesCrm";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre:
// render de novo = busca a lista de novo (filtros ficam guardados em
// TelaClientesCrm.tsx). Filtros vindos do Dashboard CRM (ponte
// window.abrirClientesCrmFiltrados, static/js/crm.js) chegam em
// window.clientesCrmFiltrosIniciais e são consumidos aqui.
declare global {
  interface Window {
    clientesCrmFiltrosIniciais?: Partial<FiltrosClientes> | null;
  }
}

export function montarClientesCrm(container: Element) {
  const iniciais = window.clientesCrmFiltrosIniciais || null;
  window.clientesCrmFiltrosIniciais = null;
  montarIlha(container, <TelaClientesCrm key={Date.now()} filtrosIniciais={iniciais} />);
}
