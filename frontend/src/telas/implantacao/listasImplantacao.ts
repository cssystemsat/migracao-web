import type { Coluna } from "../../componentes/Tabela";
import { rotuloResponsabilidade } from "./dadosDashboardImplantacao";
import { dataBr } from "./marcos";
import type { DefLista } from "./ModalLista";

// Listas que o Dashboard de Implantação abre (ModalLista). As rotas não
// filtram por período, e o título diz isso.

type LinhaObjetivoCliente = { idcentral?: string; cliente_nome?: string; feito?: boolean; atrasado?: boolean; concluido_em?: string };
type LinhaImpedimento = { idcentral?: string; cliente_nome?: string; objetivo_nome?: string; categoria?: string; status?: string; data_inicio?: string };

const traco = (v: unknown) => (v === null || v === undefined || v === "" ? "-" : String(v));
const colIdcentral = <T extends { idcentral?: string }>(): Coluna<T> =>
  ({ id: "idcentral", rotulo: "IdCentral", valor: (l) => l.idcentral, celula: (l) => traco(l.idcentral) });
const colCliente = <T extends { cliente_nome?: string }>(): Coluna<T> =>
  ({ id: "cliente", rotulo: "Cliente", valor: (l) => l.cliente_nome, celula: (l) => l.cliente_nome || "(sem nome)" });
const colData = <T,>(id: string, rotulo: string, ler: (l: T) => string | undefined): Coluna<T> =>
  ({ id, rotulo, valor: ler, celula: (l) => (ler(l) ? dataBr(ler(l)) || ler(l) : "-") });

const statusObjetivo = (l: LinhaObjetivoCliente) => (l.feito ? "Concluído" : l.atrasado ? "Atrasado" : "Em andamento");

export const listaObjetivo = (nome: string): DefLista<LinhaObjetivoCliente> => ({
  titulo: `Clientes com o objetivo "${nome}" (todos os períodos)`,
  url: `/api/dashboard-implantacao/objetivo-clientes?nome=${encodeURIComponent(nome)}`,
  chave: "clientes",
  vazio: "Nenhum cliente com esse objetivo.",
  colunas: [colIdcentral(), colCliente(), { id: "status", rotulo: "Status", valor: statusObjetivo },
    colData("concluido_em", "Concluído em", (l) => l.concluido_em)],
});

export const listaImpedimentos = (causa: string, responsabilidade: string): DefLista<LinhaImpedimento> => ({
  titulo: `${causa} (${rotuloResponsabilidade(responsabilidade)}): todos os períodos, com os resolvidos`,
  url: `/api/dashboard-implantacao/impedimentos?${new URLSearchParams({ responsabilidade, categoria: causa })}`,
  chave: "impedimentos",
  vazio: "Nenhum impedimento encontrado.",
  colunas: [colIdcentral(), colCliente(),
    { id: "objetivo", rotulo: "Objetivo", valor: (l) => l.objetivo_nome, celula: (l) => traco(l.objetivo_nome) },
    { id: "status", rotulo: "Status", valor: (l) => (l.status === "resolvido" ? "Resolvido" : "Ativo") },
    colData("inicio", "Início", (l) => l.data_inicio)],
});
