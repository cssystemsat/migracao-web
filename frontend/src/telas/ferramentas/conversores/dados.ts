import { lerRespostaJson } from "../../../api";

// Conversores de planilha da Central de Importação (clientes, veículos,
// rastreadores, SIM cards, colaboradores, UO e áreas). As regras ficam no
// back-end (conversor_<tipo>.py + validador_importacao/); aqui só o estado da
// tela e o que se calcula em cima dos registros já carregados.

export type Campo = { chave: string; rotulo: string; obrigatorio?: boolean | "condicional" };
export type Problema = { campo: string; categoria: string; mensagem: string };
export type ProblemasLinha = { erros: Problema[]; avisos: Problema[] };
export type ProblemasPorIndice = Record<number, ProblemasLinha>;
export type Registro = { indice: number; dados: Record<string, string> };
export type ProblemaApi = ProblemasLinha & { indice: number };
export type ResultadoValidacao = { n_ok: number; n_erro: number; total: number; problemas: ProblemaApi[] };
export type RespostaTransformar = Record<string, unknown> & { registros: Registro[]; total_alterados?: number };

// Cores de ícone/área da SSX (tabela "Cores de Ícones do Mapa" do manual).
// Mesma lista do CORES_SSX do static/js/nucleo.js, que o Conversor KML usa.
export const CORES_SSX = [
  { codigo: 1, hex: "#988383" }, { codigo: 2, hex: "#D65E5E" }, { codigo: 3, hex: "#D97B4C" },
  { codigo: 4, hex: "#D66B98" }, { codigo: 5, hex: "#936BD6" }, { codigo: 6, hex: "#608CE0" },
  { codigo: 7, hex: "#65D6B7" }, { codigo: 8, hex: "#9FD96D" }, { codigo: 9, hex: "#F0B132" },
  { codigo: 10, hex: "#949191" }, { codigo: 11, hex: "#C2C0C0" }, { codigo: 12, hex: "#555555" },
  { codigo: 13, hex: "#F6F6F6" },
] as const;

export const TAMANHOS_PAGINA_CONVERSOR = [25, 50, 100, 250, 500] as const;

export const marcaObrigatorio = (c: Campo) =>
  c.obrigatorio === true ? " *" : c.obrigatorio === "condicional" ? " (condicional)" : "";

// Mapeamento padrão: posicional, pela ordem oficial do layout da SSX (1ª
// coluna da planilha → 1º campo), independente do nome da coluna.
export function mapeamentoPorOrdem(campos: Campo[], colunas: string[]): Record<string, string> {
  return Object.fromEntries(campos.map((c, i) => [c.chave, colunas[i] ?? ""]));
}

export function problemasPorIndice(lista: ProblemaApi[]): ProblemasPorIndice {
  return Object.fromEntries(lista.map((p) => [p.indice, { erros: p.erros, avisos: p.avisos }]));
}

// Validação local e checagem na SSX ficam em listas separadas (uma não apaga
// a outra) e se juntam na hora de mostrar a linha.
export function problemaCombinado(a?: ProblemasLinha, b?: ProblemasLinha): ProblemasLinha | null {
  if (!a && !b) return null;
  return { erros: [...(a?.erros ?? []), ...(b?.erros ?? [])], avisos: [...(a?.avisos ?? []), ...(b?.avisos ?? [])] };
}

export const temErro = (p: ProblemasLinha | null) => !!p && p.erros.length > 0;
export const temProblema = (p: ProblemasLinha | null) => !!p && (p.erros.length > 0 || p.avisos.length > 0);

export function iconeProblema(p: ProblemasLinha | null) {
  if (!p) return "";
  if (p.erros.length) return "🔴";
  if (p.avisos.length) return "⚠️";
  return "✓";
}

export const textoProblemas = (p: ProblemasLinha) =>
  [...p.erros.map((e) => `⛔ ${e.mensagem}`), ...p.avisos.map((a) => `⚠️ ${a.mensagem}`)].join("\n");

// Destaque por campo: "duplicado_ssx" e "nao_cadastrado_ssx" (vermelho) vêm
// do "Verificar na SSX"; "duplicado_planilha" (amarelo) é dentro da própria
// planilha. O da SSX ganha quando os dois marcam o mesmo campo. O `campo` do
// problema é o rótulo, não a chave.
export function destaquesPorCampo(p: ProblemasLinha | null): Record<string, Problema> {
  const saida: Record<string, Problema> = {};
  if (!p) return saida;
  const todos = [...p.erros, ...p.avisos];
  todos.filter((x) => x.categoria === "duplicado_planilha").forEach((x) => { saida[x.campo] = x; });
  todos.filter((x) => x.categoria === "duplicado_ssx" || x.categoria === "nao_cadastrado_ssx").forEach((x) => { saida[x.campo] = x; });
  return saida;
}

export const classeDestaque = (p: Problema) =>
  p.categoria === "duplicado_planilha" ? "convcli-campo-duplicado-planilha" : "convcli-campo-duplicado";

// Valores distintos (planilha inteira, não só a página) de um ou mais campos,
// em ordem alfabética. `separarVirgula`: a Categoria de área aceita várias,
// separadas por vírgula.
export function valoresDistintos(registros: Registro[], campos: string[], separarVirgula = false): string[] {
  const vistos = new Set<string>();
  registros.forEach((r) => campos.forEach((c) => {
    const valor = r.dados[c] || "";
    (separarVirgula ? valor.split(",") : [valor]).forEach((v) => {
      const limpo = v.trim();
      if (limpo) vistos.add(limpo);
    });
  }));
  return [...vistos].sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
}

export const linhaVazia = (r: Registro) => !Object.values(r.dados).some((v) => (v || "").trim());

// Troca os registros devolvidos por /transformar (só os que mudaram).
export function aplicarAlterados(registros: Registro[], alterados: Registro[]): Registro[] {
  const porIndice = new Map(alterados.map((r) => [r.indice, r]));
  return registros.map((r) => porIndice.get(r.indice) || r);
}

// POST JSON que devolve também o status HTTP: o "Verificar na SSX" usa o
// 401/409 para pedir login de novo.
export async function postarJson<T>(url: string, corpo: unknown): Promise<{ status: number; dados: T & { ok: boolean; error?: string } }> {
  const resp = await fetch(url, {
    method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
  });
  return { status: resp.status, dados: await lerRespostaJson<T & { ok: boolean; error?: string }>(resp) };
}

// Mesma heurística do extrairNomeBaseDeClaims (static/js/ferramentas.js): o
// /Login da SSX não devolve o nome da base, então procura uma chave plausível
// nos claims do token.
const CHAVES_BASE = [
  "CentralName", "central_name", "CentralNome", "NomeBase", "nome_base",
  "BaseName", "base_name", "CompanyName", "company_name", "Empresa", "empresa",
  "Central", "Base", "Account", "account_name", "Tenant", "tenant",
  "Organization", "organization", "Nome", "name",
];
export function nomeBaseDosClaims(claims: unknown): string {
  if (!claims || typeof claims !== "object") return "";
  for (const chave of CHAVES_BASE) {
    const valor = (claims as Record<string, unknown>)[chave];
    if (typeof valor === "string" && valor.trim()) return valor.trim();
  }
  return "";
}
