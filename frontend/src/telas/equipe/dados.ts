// Equipe (lista de funcionários + página de cada um). React desde
// 2026-12-17; antes em static/js/equipe.js. "/equipe" = grade com todo mundo,
// por setor; "/equipe/<usuario_id>" = página da pessoa: contato, aniversário,
// carteira de clientes e tarefas entre quem está vendo e ela. Rotas em
// rotas/equipe.py (GET /api/equipe e /api/equipe/<id>).

export type MembroEquipe = {
  id: string;
  nome: string;
  usuario?: string;
  area: string;
  cargo?: string;
  aniversario?: string; // "MM-DD"
  email?: string;
  telefone?: string;
  tem_foto?: boolean;
  ativo?: boolean;
};

export type ClienteCarteira = {
  id: number;
  idcentral: string;
  cliente: string | null;
  estagio: string | null;
  cidade: string | null;
  estado: string | null;
  papeis: string[];
};

export type RespostaPerfil = {
  ok: boolean;
  error?: string;
  perfil: MembroEquipe;
  eu_mesmo: boolean;
  clientes: ClienteCarteira[];
};

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
  "agosto", "setembro", "outubro", "novembro", "dezembro"];

// "07-15" -> "15 de julho".
export function formatarAniversario(mmdd: string | null | undefined) {
  const [mes, dia] = String(mmdd || "").split("-").map(Number);
  if (!mes || !dia || !MESES[mes - 1]) return "";
  return `${dia} de ${MESES[mes - 1]}`;
}

// Sem DDI (até 11 dígitos) = Brasil.
export function linkWhatsapp(telefone: string | null | undefined) {
  let digitos = String(telefone || "").replace(/\D/g, "");
  if (!digitos) return "";
  if (digitos.length <= 11) digitos = `55${digitos}`;
  return `https://wa.me/${digitos}`;
}

export const linkTelefone = (telefone: string) => `tel:${telefone.replace(/[^\d+]/g, "")}`;

// "Analista · CS" — cargo e área juntos, o que tiver.
export function rotuloCargoArea(u: Pick<MembroEquipe, "cargo" | "area">) {
  return [u.cargo, u.area].filter(Boolean).join(" · ") || "Sem área definida";
}

// Só ativos; a busca olha nome, setor e cargo.
export function filtrarEquipe(lista: MembroEquipe[], busca: string) {
  const termo = busca.trim().toLowerCase();
  return lista.filter((u) => u.ativo !== false)
    .filter((u) => !termo || `${u.nome} ${u.area} ${u.cargo || ""}`.toLowerCase().includes(termo));
}

// Divisão por setor (2026-12-01): uma seção por área, nesta ordem; outras
// áreas vêm depois em ordem alfabética e "Sem setor" por último. Dentro de
// cada setor, por nome.
const ORDEM_SETOR = ["CS", "Comercial", "Suporte", "Treinamento", "Financeiro"];
const SEM_SETOR = "Sem setor";

export function agruparPorSetor(lista: MembroEquipe[]) {
  const grupos = new Map<string, MembroEquipe[]>();
  lista.forEach((u) => {
    const setor = u.area || SEM_SETOR;
    grupos.set(setor, [...(grupos.get(setor) || []), u]);
  });
  const posicao = (s: string) => (ORDEM_SETOR.includes(s) ? ORDEM_SETOR.indexOf(s) : s === SEM_SETOR ? 999 : 500);
  return [...grupos.keys()]
    .sort((a, b) => posicao(a) - posicao(b) || a.localeCompare(b, "pt-BR"))
    .map((setor) => ({
      setor,
      membros: grupos.get(setor)!.sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR")),
    }));
}

const ROTULO_ESTAGIO: Record<string, string> = { onboarding: "Onboarding", ongoing: "Ongoing" };
const ROTULO_PAPEL: Record<string, string> = { comercial: "Comercial", implantador: "Implantador" };

// "Ongoing · Recife/PE · CS + Comercial".
export function subtituloCliente(c: ClienteCarteira) {
  return [
    (c.estagio && ROTULO_ESTAGIO[c.estagio]) || c.estagio,
    [c.cidade, c.estado].filter(Boolean).join("/"),
    (c.papeis || []).map((p) => ROTULO_PAPEL[p] || "CS").join(" + "),
  ].filter(Boolean).join(" · ");
}
