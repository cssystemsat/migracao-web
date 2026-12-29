import type { ClienteMarcos } from "./marcos";
import { irParaFicha } from "../../acoesApp";

// Abre a Ficha do cliente (todo cliente tem IdCentral; ver
// docs/HISTORICO_DECISOES.md, 2026-12-22).
export function abrirCliente(c: ClienteMarcos) {
  if (c.idcentral) irParaFicha(c.idcentral);
}
