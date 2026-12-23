import { montarIlha } from "../../ilhas";
import { iniciarSininho } from "./estado";
import { Sininho } from "./Sininho";
// A página /notificacoes é rota do React Router (roteador/rotas.tsx).

// Sininho da topbar: montado uma vez, ao carregar o bundle (main.tsx).
export function montarSininho(container: Element) {
  montarIlha(container, <Sininho />);
  iniciarSininho();
}
