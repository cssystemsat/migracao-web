import { desmontarIlha, montarIlha } from "../../ilhas";
import { Cabecalho, type PropsCabecalho } from "./Cabecalho";
import { Historico, type PropsHistorico } from "./Historico";
import { AbaImplantacao, type PropsImplantacao } from "./implantacao/AbaImplantacao";
import { iniciarObjetivos } from "./implantacao/objetivos";
import { AbaMigracao, type PropsMigracao } from "./migracao/AbaMigracao";
import { AbaProjetos, type PropsProjetos } from "./projetos/AbaProjetos";
import { AbaFinanceiro, type PropsFinanceiro } from "./financeiro/AbaFinanceiro";
import { AbaInformacoes, type PropsInformacoes } from "./informacoes/AbaInformacoes";
import { descartarSeOutroCliente } from "./informacoes/cadastro";
import { AbaChurn, type PropsChurn } from "./churn/AbaChurn";
import { AbaAcoes } from "./acoes/AbaAcoes";
import { descartarSeOutroCliente as descartarChurnDeOutroCliente } from "./churn/rascunhoChurn";
import { AbaOnboarding, type PropsOnboarding } from "./onboarding/AbaOnboarding";
import { iniciarMarcos } from "./onboarding/marcosFicha";

// Chamados por static/js/ficha.js (montarCabecalhoFichaReact,
// montarHistoricoFichaReact, montarImplantacaoFichaReact,
// montarOnboardingFichaReact, montarMigracaoFichaReact, montarProjetosFichaReact,
// montarFinanceiroFichaReact, montarInformacoesFichaReact, montarChurnFichaReact,
// montarAcoesFichaReact). O cabeçalho mora sempre no mesmo container
// (#ficha-cliente-cabecalho); a `key` por cliente zera o estado (menus,
// painel de Anotações) ao trocar de cliente. O Histórico é redesenhado a
// cada troca de aba num container novo: a raiz do anterior é desmontada.
// O mesmo vale para as outras abas (uma aba aberta por vez).

export function montarCabecalhoFicha(container: Element, props: PropsCabecalho | null) {
  if (!props) { montarIlha(container, null); return; }
  const chave = props.implantacao?.id ?? props.migracao?.idcentral ?? "";
  montarIlha(container, <Cabecalho key={String(chave)} {...props} />);
}

let abaAtual: Element | null = null;
function montarAba(container: Element, conteudo: Parameters<typeof montarIlha>[1]) {
  if (abaAtual && abaAtual !== container) desmontarIlha(abaAtual);
  abaAtual = container;
  montarIlha(container, conteudo);
}

export function montarHistoricoFicha(container: Element, props: PropsHistorico) {
  montarAba(container, <Historico {...props} />);
}

// O rascunho dos objetivos começa antes de desenhar (só reinicia ao trocar
// de cliente).
export function montarImplantacaoFicha(container: Element, props: PropsImplantacao) {
  if (props.implantacao) iniciarObjetivos(props.implantacao, props.acoes.objetivosSalvos);
  montarAba(container, <AbaImplantacao key={props.implantacao?.id ?? "sem"} {...props} />);
}

// O rascunho dos marcos reinicia a cada montagem (o marco aberto fica se for
// o mesmo cliente).
export function montarOnboardingFicha(container: Element, props: PropsOnboarding) {
  if (props.implantacao) iniciarMarcos(props.implantacao);
  montarAba(container, <AbaOnboarding {...props} />);
}

export function montarMigracaoFicha(container: Element, props: PropsMigracao) {
  montarAba(container, <AbaMigracao key={props.implantacao?.id ?? "sem"} {...props} />);
}

export function montarProjetosFicha(container: Element, props: PropsProjetos) {
  montarAba(container, <AbaProjetos key={props.implantacao?.id ?? "sem"} {...props} />);
}

export function montarFinanceiroFicha(container: Element, props: PropsFinanceiro) {
  montarAba(container, <AbaFinanceiro {...props} />);
}

// Rascunho da ficha cadastral de outro cliente não vale (a Ficha trocou).
export function montarInformacoesFicha(container: Element, props: PropsInformacoes) {
  descartarSeOutroCliente(props.clienteId);
  montarAba(container, <AbaInformacoes key={props.clienteId} {...props} />);
}

// Rascunho do cancelamento de outro cliente não vale (a Ficha trocou).
export function montarChurnFicha(container: Element, props: PropsChurn) {
  if (props.implantacao) descartarChurnDeOutroCliente(props.implantacao.id);
  montarAba(container, <AbaChurn key={props.implantacao?.id ?? "sem"} {...props} />);
}

export function montarAcoesFicha(container: Element) {
  montarAba(container, <AbaAcoes />);
}
