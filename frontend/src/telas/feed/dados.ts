// Tipos e funções puras do Feed (mural da equipe). Espelham o que o
// static/js/equipe.js fazia antes da tela ir para React (2026-12-10).

export type Post = {
  id: number;
  texto: string;
  autor_id: string;
  autor_nome: string;
  tipo: string; // "aniversario" = post automático da Sasha Robô
  criado_em: string;
  curtidas_total: number;
  curtido_por_mim: boolean;
  comentarios_total: number;
  pode_excluir: boolean;
  imagens: number[];
};

export type Comentario = {
  id: number;
  post_id: number;
  texto: string;
  autor_id: string;
  autor_nome: string;
  criado_em: string;
  pode_excluir: boolean;
};

export type Usuario = { id: string; nome: string };

// Espelham FEED_TEXTO_MAX, FEED_PAGINA, FEED_IMAGENS_MAX e
// FEED_IMAGEM_MAX_CHARS de rotas/equipe.py.
export const TEXTO_MAX = 2000;
export const PAGINA = 20;
export const IMAGENS_MAX = 4;
export const IMAGEM_MAX_CHARS = 1_500_000;

export function iniciais(nome: string | null | undefined) {
  const partes = String(nome || "?").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

// Cor fixa por pessoa (hash do nome), estilo Slack/Facebook.
const CORES_AVATAR = ["#2563eb", "#7c3aed", "#db2777", "#ea580c", "#16a34a", "#0891b2", "#4f46e5", "#b45309", "#0d9488", "#be123c"];
export function corAvatar(nome: string | null | undefined) {
  let h = 0;
  for (const ch of String(nome || "?")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CORES_AVATAR[h % CORES_AVATAR.length];
}

export function formatarData(iso: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function chaveDia(iso: string | Date) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

const ontemDe = (agora: Date) => {
  const d = new Date(agora);
  d.setDate(d.getDate() - 1);
  return d;
};

// "agora", "há 5 min", "há 3 h", "hoje às 08:10", "ontem às 14:20", "12/11 às 09:00".
export function tempoRelativo(iso: string, agora = new Date()) {
  if (!iso) return "";
  const d = new Date(iso);
  const seg = Math.round((agora.getTime() - d.getTime()) / 1000);
  if (seg < 60) return "agora";
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const dia = chaveDia(d);
  if (dia === chaveDia(agora)) return seg < 6 * 3600 ? `há ${Math.floor(seg / 3600)} h` : `hoje às ${hora}`;
  if (dia === chaveDia(ontemDe(agora))) return `ontem às ${hora}`;
  const opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit" };
  if (d.getFullYear() !== agora.getFullYear()) opts.year = "numeric";
  return `${d.toLocaleDateString("pt-BR", opts)} às ${hora}`;
}

export function rotuloDia(iso: string, agora = new Date()) {
  const chave = chaveDia(iso);
  if (chave === chaveDia(agora)) return "Hoje";
  if (chave === chaveDia(ontemDe(agora))) return "Ontem";
  const r = new Date(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return r.charAt(0).toUpperCase() + r.slice(1);
}

// Separador "Hoje / Ontem / data" antes do primeiro post de cada dia.
export function comSeparadores(posts: Post[], agora = new Date()) {
  let ultimo: string | null = null;
  return posts.map((post) => {
    const chave = post.criado_em ? chaveDia(post.criado_em) : null;
    const separador = chave && chave !== ultimo ? rotuloDia(post.criado_em, agora) : null;
    if (chave) ultimo = chave;
    return { post, separador };
  });
}

export type ParteTexto = { texto: string; usuarioId?: string; nome?: string };

// Quebra o texto em pedaços, marcando "@Nome" como menção quando o nome
// bate com um usuário (a menção não é gravada; o texto guarda "@Nome" como o
// autocomplete inseriu). Nome mais longo primeiro ("@Ana Lima" não vira só
// "@Ana"), só nome inteiro ("@Anabela" não é "@Ana") e fora de e-mail
// ("a@Ana.com" não é menção). Nome que não bate fica texto comum.
export function partesComMencoes(texto: string | null | undefined, usuarios: Usuario[]): ParteTexto[] {
  const t = String(texto || "");
  const validos = usuarios.filter((u) => u.nome && u.id);
  if (!validos.length || !t.includes("@")) return t ? [{ texto: t }] : [];
  const idPorNome = new Map<string, string>();
  validos.forEach((u) => { if (!idPorNome.has(u.nome.toLowerCase())) idPorNome.set(u.nome.toLowerCase(), u.id); });
  const escapar = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const nomes = [...new Set(validos.map((u) => u.nome))].sort((a, b) => b.length - a.length).map(escapar);
  const regex = new RegExp(`(?<![\\p{L}\\p{N}_])@(${nomes.join("|")})(?![\\p{L}\\p{N}_])`, "giu");
  const partes: ParteTexto[] = [];
  let ultimo = 0;
  for (const m of t.matchAll(regex)) {
    const inicio = m.index ?? 0;
    if (inicio > ultimo) partes.push({ texto: t.slice(ultimo, inicio) });
    partes.push({ texto: m[0], usuarioId: idPorNome.get(m[1].toLowerCase()), nome: m[1] });
    ultimo = inicio + m[0].length;
  }
  if (ultimo < t.length) partes.push({ texto: t.slice(ultimo) });
  return partes;
}

export const rotuloComentarios = (n: number) => (n ? `${n} comentário${n > 1 ? "s" : ""}` : "");
