// Regras puras do botão de contato (BotaoContato.tsx) — antes em
// static/js/contatos.js. Status/prazo vêm do backend (contatos_sql.py).
import { dataBr, type Canal, type ItemContato, type RegistroContato, type Resultado } from "./dados";

export const STATUS_ROTULO: Record<string, string> = {
  hoje: "Contato feito hoje",
  verde: "Em dia",
  amarelo: "Perto do prazo",
  vermelho: "Atrasado",
  critico: "Muito atrasado",
};
export const NOTA_MAX = 280;
export const JANELA_DIAS = 7;

// [valor, rótulo, ícone]. WhatsApp primeiro: canal mais comum (2026-12-14).
export const CANAIS: [Canal, string, string][] = [
  ["whatsapp", "WhatsApp", "chat"],
  ["ligacao", "Ligação", "call"],
  ["email", "E-mail", "mail"],
  ["reuniao", "Reunião", "groups"],
];

export function canalInfo(valor: string | null | undefined) {
  return CANAIS.find((c) => c[0] === valor) || CANAIS[0];
}

// Estado de um cliente: item de /api/contatos ou o "estado" das rotas do
// cliente. Sem status = ainda carregando (o botão busca sozinho).
export type EstadoContato = Partial<ItemContato> & {
  cliente_id: number; hoje?: string; ultimo_por_id?: string | null;
};
export type ValoresContato = { canal: Canal; resultado: Resultado; data: string; nota: string };
export type OutroHoje = NonNullable<ItemContato["outros_hoje"]>[number];

// Último canal que ESTE usuário usou (chave por usuário). Sem nada, WhatsApp.
const chaveCanal = () => `contatoUltimoCanal:${document.body.dataset.usuarioId || ""}`;
export function ultimoCanalUsado(): Canal {
  try {
    const v = localStorage.getItem(chaveCanal());
    if (CANAIS.some((c) => c[0] === v)) return v as Canal;
  } catch { /* localStorage indisponível */ }
  return "whatsapp";
}
export function guardarCanal(valor: Canal) {
  try { localStorage.setItem(chaveCanal(), valor); } catch { /* ignora */ }
}

// Data local "AAAA-MM-DD" (igual a dataLocalIsoDe do nucleo.js).
export function isoLocal(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
// Soma dias a uma data ISO sem passar por fuso.
export function somarDias(iso: string, dias: number) {
  const [a, m, d] = iso.split("-").map(Number);
  return isoLocal(new Date(a, m - 1, d + dias));
}

function diasTexto(e: EstadoContato) {
  if (!e.ultimo_contato) return "Nunca";
  if (e.dias === 0) return "Hoje";
  if (e.dias === 1) return "Ontem";
  return `${e.dias} dias`;
}

export function haDias(e: EstadoContato) {
  if (!e.ultimo_contato || e.dias === null || e.dias === undefined) return "nunca";
  if (e.dias === 1) return "há 1 dia";
  return `há ${e.dias} dias`;
}

export function tituloBotao(e: EstadoContato) {
  if (!e.status) return "Registrar contato";
  const canal = e.ultimo_canal ? ` · ${canalInfo(e.ultimo_canal)[1]}` : "";
  const base = e.ultimo_contato
    ? `Último contato: ${dataBr(e.ultimo_contato)}${e.ultimo_por ? ` por ${e.ultimo_por}` : ""}${canal} (${diasTexto(e)})`
    : "Nunca contatado";
  return `${STATUS_ROTULO[e.status] || ""} · ${base} · prazo ${e.prazo} dias`;
}

// "Beto já registrou contato hoje (WhatsApp)"; vários: "Beto (WhatsApp) e
// Carla (Ligação) já registraram contato hoje".
export function textoOutrosHoje(outros: OutroHoje[] | undefined) {
  if (!outros || !outros.length) return "";
  const parte = (o: OutroHoje) => `${canalInfo(o.canal)[1]}${o.resultado === "sem_resposta" ? " · sem resposta" : ""}`;
  if (outros.length === 1) return `${outros[0].usuario_nome || "Outra pessoa"} já registrou contato hoje (${parte(outros[0])})`;
  const nomes = outros.map((o) => `${o.usuario_nome || "Outra pessoa"} (${parte(o)})`);
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]} já registraram contato hoje`;
}

export function valoresIniciais(e: EstadoContato, hoje: string): ValoresContato {
  const meu = e.meu_contato_hoje;
  if (meu) return { canal: meu.canal, resultado: meu.resultado, data: meu.data, nota: meu.nota };
  return { canal: ultimoCanalUsado(), resultado: "falei", data: hoje, nota: "" };
}

export function validarData(data: string, hoje: string) {
  if (data > hoje) return "A data do contato não pode ser no futuro.";
  if (data < somarDias(hoje, -JANELA_DIAS)) return `Só dá para registrar contatos dos últimos ${JANELA_DIAS} dias.`;
  return "";
}

// Estado otimista depois de enviar: só "falei" hoje muda o botão na hora.
export function estadoOtimista(e: EstadoContato, v: ValoresContato, hoje: string): EstadoContato | null {
  if (v.resultado !== "falei" || v.data !== hoje) return null;
  const provisorio = { ...(e.meu_contato_hoje || {}), ...v, usuario_nome: "você" } as RegistroContato;
  return {
    ...e, status: "hoje", dias: 0, em_dia: true, ultimo_contato: hoje, ultimo_por: "você",
    ultimo_por_id: document.body.dataset.usuarioId || null, ultimo_canal: v.canal, ultima_nota: v.nota,
    meu_contato_hoje: provisorio,
  };
}
