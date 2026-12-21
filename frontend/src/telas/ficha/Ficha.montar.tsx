import { desmontarIlha, montarIlha } from "../../ilhas";
import { Cabecalho, type PropsCabecalho } from "./Cabecalho";
import { Historico, type PropsHistorico } from "./Historico";

// Chamados por static/js/ficha.js (montarCabecalhoFichaReact,
// montarHistoricoFichaReact). O cabeçalho mora sempre no mesmo container
// (#ficha-cliente-cabecalho); a `key` por cliente zera o estado (menus,
// painel de Anotações) ao trocar de cliente. O Histórico é redesenhado a
// cada troca de aba num container novo: a raiz do anterior é desmontada.

export function montarCabecalhoFicha(container: Element, props: PropsCabecalho | null) {
  if (!props) { montarIlha(container, null); return; }
  const chave = props.implantacao?.id ?? props.migracao?.idcentral ?? "";
  montarIlha(container, <Cabecalho key={String(chave)} {...props} />);
}

let historicoAtual: Element | null = null;
export function montarHistoricoFicha(container: Element, props: PropsHistorico) {
  if (historicoAtual && historicoAtual !== container) desmontarIlha(historicoAtual);
  historicoAtual = container;
  montarIlha(container, <Historico {...props} />);
}
