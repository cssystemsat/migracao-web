import { api } from "../../api";
import type { Comentario, Post, Usuario } from "./dados";

// Rotas do Feed (rotas/equipe.py), as mesmas que a tela antiga usava.
type Resposta<T> = T & { ok: boolean; error?: string };

async function pedir<T>(url: string, init?: RequestInit): Promise<Resposta<T>> {
  const data = await api<Resposta<T>>(url, init);
  if (!data.ok) throw new Error(data.error || "Erro ao comunicar com o servidor.");
  return data;
}

const json = (metodo: string, corpo: unknown): RequestInit => ({
  method: metodo,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(corpo),
});

const id = (v: number | string) => encodeURIComponent(String(v));

// `limite` recarrega de uma vez tudo o que já está na tela (botão Atualizar
// não joga fora as páginas carregadas); `antesDe` é o cursor do "Carregar mais".
export async function listarPosts({ limite, antesDe }: { limite?: number; antesDe?: string } = {}) {
  const params = new URLSearchParams();
  if (limite) params.set("limite", String(limite));
  if (antesDe) params.set("antes_de", antesDe);
  return (await pedir<{ posts: Post[] }>(`/api/feed?${params.toString()}`)).posts;
}

export const buscarPost = async (postId: number) => (await pedir<{ post: Post }>(`/api/feed/${id(postId)}`)).post;

export const publicar = async (texto: string, imagens: string[], mencionados: string[]) =>
  (await pedir<{ post: Post }>("/api/feed", json("POST", { texto, imagens, mencionados }))).post;

export const excluirPost = (postId: number) => pedir(`/api/feed/${id(postId)}`, { method: "DELETE" });

export const curtir = (postId: number) =>
  pedir<{ curtido_por_mim: boolean; curtidas_total: number }>(`/api/feed/${id(postId)}/curtir`, { method: "POST" });

export const listarComentarios = async (postId: number) =>
  (await pedir<{ comentarios: Comentario[] }>(`/api/feed/${id(postId)}/comentarios`)).comentarios;

export const comentar = async (postId: number, texto: string, mencionados: string[]) =>
  (await pedir<{ comentario: Comentario }>(`/api/feed/${id(postId)}/comentarios`, json("POST", { texto, mencionados }))).comentario;

export const excluirComentario = (comentarioId: number) =>
  pedir(`/api/feed/comentarios/${id(comentarioId)}`, { method: "DELETE" });

// Usuários para reconhecer as @menções. Usa o cache do equipe.js quando ele
// existe: é a mesma lista do autocomplete e do contador "online".
export async function carregarUsuarios(): Promise<Usuario[]> {
  try {
    if (window.mentionCarregarUsuarios) return await window.mentionCarregarUsuarios();
    const data = await api<Resposta<{ usuarios?: Usuario[] }>>("/api/app-usuarios/opcoes");
    return data.ok ? data.usuarios || [] : [];
  } catch {
    return [];
  }
}

// Ids de quem tem foto de perfil: só pede a imagem de quem tem (sem 404).
export async function carregarComFoto(): Promise<Set<string>> {
  try {
    const data = await api<Resposta<{ usuarios?: { id: string; tem_foto?: boolean }[] }>>("/api/equipe");
    return new Set(data.ok ? (data.usuarios || []).filter((u) => u.tem_foto).map((u) => u.id) : []);
  } catch {
    return new Set();
  }
}
