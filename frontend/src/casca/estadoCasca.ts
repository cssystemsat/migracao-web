// Dados da casca que o servidor manda na página (window.CASCA, montado no
// index.html) e o que as telas mudam nela: o título da topbar (nome do
// cliente na Ficha, da pessoa na Equipe) e o nome/foto do usuário (Minha
// conta). Antes essas telas escreviam direto no HTML da topbar.
import { useSyncExternalStore } from "react";

export type DadosCasca = {
  usuario: { nome: string; perfil: string; temFoto: boolean; foto: string };
  gruposVisiveis: Record<string, boolean>;
  versao: string;
  sair: string;
  logos: { claro: string; escuro: string };
};

declare global {
  interface Window {
    CASCA?: Partial<DadosCasca>;
  }
}

export function dadosCasca(): DadosCasca {
  const c = window.CASCA || {};
  return {
    usuario: { nome: "", perfil: document.body.dataset.usuarioPerfil || "adm", temFoto: false, foto: "", ...(c.usuario || {}) },
    gruposVisiveis: c.gruposVisiveis || {},
    versao: c.versao || "",
    sair: c.sair || "/logout-app",
    logos: c.logos || { claro: "", escuro: "" },
  };
}

type Estado = {
  // Título pedido por uma tela, valendo só para o caminho em que foi pedido.
  titulo: { caminho: string; texto: string } | null;
  nome: string | null;
  foto: string | null;
};

let estado: Estado = { titulo: null, nome: null, foto: null };
const ouvintes = new Set<() => void>();
function definir(novo: Partial<Estado>) {
  estado = { ...estado, ...novo };
  ouvintes.forEach((f) => f());
}
export const estadoCasca = () => estado;
export const useEstadoCasca = () =>
  useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, estadoCasca);

// Título da topbar para a tela aberta. Na Ficha vale para o cliente inteiro
// (prefixo /cliente/<id>), para não voltar ao genérico ao trocar de aba.
export function definirTituloTela(texto: string, prefixo = window.location.pathname) {
  definir({ titulo: { caminho: prefixo, texto } });
}

export function tituloPedido(caminho: string) {
  const t = estado.titulo;
  if (!t) return null;
  return caminho === t.caminho || caminho.startsWith(`${t.caminho}/`) ? t.texto : null;
}

// Minha conta: nome e foto novos aparecem na topbar sem recarregar.
export function definirUsuarioNaCasca(dados: { nome?: string; foto?: string }) {
  definir({
    ...(dados.nome !== undefined ? { nome: dados.nome } : {}),
    ...(dados.foto !== undefined ? { foto: dados.foto } : {}),
  });
}
