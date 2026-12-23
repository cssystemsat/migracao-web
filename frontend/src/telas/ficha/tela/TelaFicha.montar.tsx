import { montarIlha } from "../../../ilhas";
import { carregarFicha } from "./estadoFicha";
import { TelaFicha } from "./TelaFicha";

// Chamado pelo roteador antigo (navegacao.js, window.abrirTelaFicha): monta a
// tela uma vez em #tela-ficha-cliente e carrega o cliente pedido.
let montada = false;

export function abrirTelaFicha(idcentral: string, aba?: string) {
  const tela = document.getElementById("tela-ficha-cliente");
  if (tela && !montada) {
    montarIlha(tela, <TelaFicha />);
    montada = true;
  }
  return carregarFicha(idcentral, aba);
}
