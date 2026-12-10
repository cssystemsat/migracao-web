import { montarIlha } from "../ilhas";
import { PainelTarefas, type OpcoesPainelTarefas } from "./PainelTarefas";

// Chamado pelo JS antigo (Minha Conta, perfil da Equipe, Ficha de cliente
// só com Migração). Chamar de novo no mesmo container recarrega os dados sem
// desmontar (ex.: voltar à Minha Conta); a `key` troca o painel quando muda a
// pessoa ou o cliente.
const recargas = new WeakMap<Element, number>();

export function montarPainelTarefas(container: Element, opcoes: OpcoesPainelTarefas) {
  const recarga = (recargas.get(container) ?? -1) + 1;
  recargas.set(container, recarga);
  const chave = opcoes.modo === "equipe" ? opcoes.usuarioId : opcoes.modo === "ficha" ? String(opcoes.clienteId) : opcoes.modo;
  montarIlha(container, <PainelTarefas key={chave} recarga={recarga} {...opcoes} />);
}
