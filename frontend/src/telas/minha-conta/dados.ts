import { api } from "../../api";

// Minha conta (React desde 2026-12-17; antes em static/js/usuarios.js).
// GET/PUT /api/app-usuario/perfil, PUT /api/app-usuario/foto e POST
// /api/app-usuario/senha (rotas/usuarios.py).

export type PerfilProprio = {
  usuario?: string;
  nome?: string;
  sobrenome?: string;
  nome_responsavel?: string;
  aniversario?: string; // "MM-DD"
  aniversario_hoje?: boolean;
  telefone_profissional?: string;
  email?: string;
  foto?: string; // data URL
};

export type Resposta<T = object> = T & { ok: boolean; error?: string };

export const buscarPerfil = () => api<Resposta<{ perfil: PerfilProprio }>>("/api/app-usuario/perfil");

// Nome de exibição; senão Nome + Sobrenome; senão o login.
export function tituloConta(p: PerfilProprio) {
  return (p.nome_responsavel || "").trim() || `${p.nome || ""} ${p.sobrenome || ""}`.trim() || p.usuario || "";
}

// Não há campo de cargo próprio: o tipo de acesso faz esse papel no cabeçalho.
export const CARGO_POR_PERFIL: Record<string, string> = { adm: "Administrador", analista: "Analista", visualizacao: "Visualização" };
export const perfilAtual = () => document.body.dataset.usuarioPerfil || "adm";

// Topbar (HTML do Flask, fora do React): troca foto e nome na hora, sem F5.
export function aplicarFotoNoTopbar(foto: string) {
  const img = document.getElementById("topbar-avatar-img") as HTMLImageElement | null;
  const placeholder = document.getElementById("topbar-avatar-placeholder");
  if (img) {
    img.src = foto || "";
    img.classList.toggle("hidden", !foto);
  }
  placeholder?.classList.toggle("hidden", !!foto);
}

export function aplicarNomeNoTopbar(p: PerfilProprio) {
  const nome = (p.nome_responsavel || "").trim() || `${p.nome || ""} ${p.sobrenome || ""}`.trim();
  if (p.nome_responsavel) document.body.dataset.usuarioResponsavel = p.nome_responsavel;
  if (!nome) return;
  document.querySelectorAll(".topbar-usuario-nome, .app-usuario-nome").forEach((n) => { n.textContent = nome; });
}

export const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const doisDigitos = (n: number) => String(n).padStart(2, "0");
