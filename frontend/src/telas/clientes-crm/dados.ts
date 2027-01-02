// Dados da CRM → Clientes (GET /api/clientes). Funções puras, testadas em
// dados.test.ts. Mesmas regras do JS antigo (static/js/nucleo.js:
// chaveFaseExibida/faseExibida/responsavelExibido).

import { FILTRO_SEM_CSM, FILTRO_SEM_VENDEDOR } from "../dashboard-crm/dados";

export { FILTRO_SEM_CSM, FILTRO_SEM_VENDEDOR };

export type ClienteCrm = {
  id: number;
  cliente?: string | null;
  idcentral?: string | null;
  data_entrada?: string | null; // ISO AAAA-MM-DD
  csm?: string | null;
  implantador?: string | null;
  vendedor?: string | null;
  estagio?: string | null;
  tem_implantacao?: boolean;
  implantado?: boolean;
  estado?: string | null;
  em_churn?: boolean;
  tem_migracoes?: boolean;
  dados_planilha?: Record<string, string> | null;
};

export type Etapa = "implantacao" | "onboarding" | "ongoing";

export const ETAPAS: { valor: Etapa; rotulo: string }[] = [
  { valor: "implantacao", rotulo: "Implantação" },
  { valor: "onboarding", rotulo: "Onboarding" },
  { valor: "ongoing", rotulo: "Ongoing" },
];
const ROTULO_ETAPA: Record<Etapa, string> = { implantacao: "Implantação", onboarding: "Onboarding", ongoing: "Ongoing" };
const ORDEM_ETAPA: Record<Etapa, number> = { implantacao: 0, onboarding: 1, ongoing: 2 };

export type FiltrosClientes = { busca: string; etapa: string; estado: string; csm: string; vendedor: string };
export const FILTROS_VAZIOS: FiltrosClientes = { busca: "", etapa: "", estado: "", csm: "", vendedor: "" };

// Enquanto a implantação está em andamento, a fase mostrada é "Implantação"
// (sobrepõe Onboarding). Ongoing nunca está em implantação. "implantacao" de
// dado antigo em `estagio` conta como Onboarding.
type CamposResponsavel = {
  csm?: string | null; implantador?: string | null; estagio?: string | null;
  tem_implantacao?: boolean | null; implantado?: boolean | null;
};
export function emImplantacao(c: CamposResponsavel) {
  return c.estagio !== "ongoing" && c.tem_implantacao !== false && !c.implantado;
}

export function etapaExibida(c: ClienteCrm): Etapa {
  if (emImplantacao(c)) return "implantacao";
  return c.estagio === "ongoing" ? "ongoing" : "onboarding";
}

export const rotuloEtapa = (c: ClienteCrm) => ROTULO_ETAPA[etapaExibida(c)];

// Responsável principal (2027-01-02), mesma regra de responsavel_sql.py no
// servidor: em implantação, o implantador (sem ele, "Sem implantador", nunca o
// CS); depois, o CS ("" = sem CS).
export const SEM_IMPLANTADOR = "Sem implantador";
export function responsavelExibido(c: CamposResponsavel) {
  return emImplantacao(c) ? c.implantador || SEM_IMPLANTADOR : c.csm || "";
}

// "Último boleto" da planilha de CS (só existe depois de Sincronizar
// Planilha); "-" da planilha conta como vazio, mesma regra dos Indicadores da Ficha.
export function boletoTexto(c: ClienteCrm) {
  const bruto = ((c.dados_planilha || {})["6 - Ultimo boleto"] || "").trim();
  return bruto && bruto !== "-" ? bruto : "";
}

export function boletoNumero(c: ClienteCrm): number | null {
  const bruto = boletoTexto(c);
  if (!bruto) return null;
  const n = Number(bruto.replace(/[^\d,-]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export const ordemEtapa = (c: ClienteCrm) => ORDEM_ETAPA[etapaExibida(c)];

export function dataBr(iso?: string | null) {
  const partes = String(iso || "").split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : "";
}

const normalizar = (t?: string | null) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function filtrarClientes(lista: readonly ClienteCrm[], f: FiltrosClientes) {
  const busca = normalizar(f.busca);
  return lista.filter((c) => {
    if (f.etapa && etapaExibida(c) !== f.etapa) return false;
    if (f.estado && (c.estado || "") !== f.estado) return false;
    if (f.csm === FILTRO_SEM_CSM) { if (c.csm) return false; }
    else if (f.csm && responsavelExibido(c) !== f.csm) return false;
    if (f.vendedor === FILTRO_SEM_VENDEDOR) { if (c.vendedor) return false; }
    else if (f.vendedor && (c.vendedor || "") !== f.vendedor) return false;
    if (busca && !normalizar(`${c.cliente || ""} ${c.idcentral || ""} ${c.estado || ""}`).includes(busca)) return false;
    return true;
  });
}
