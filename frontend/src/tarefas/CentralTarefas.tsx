import { useMemo, useState } from "react";
import { BarraFiltros, BuscaFiltro, CampoFiltro, Chip, SelectFiltro } from "../componentes/Filtros";
import { Modal } from "../componentes/Modal";
import { abrirDetalhesTarefa, alternarConclusao } from "./acoes";
import { ESTADOS, estadoTarefa, type EstadoTarefa } from "./status";
import { TarefaLista } from "./TarefaLista";
import type { Tarefa } from "./tipos";
import { useTarefas } from "./useTarefas";
import { usuarioAtualId } from "./usuario";

// Central de tarefas (modal): abas Minhas / Delegadas / Todas com contagem,
// chips de status (multisseleção; padrão Pendente + Em andamento), filtro de
// cliente, de pessoa e busca por título. Cliente e pessoa escolhidos (no
// select ou já na abertura) viram chip removível ("Cliente: X ×", "Pessoa: Y ×").
// Fonte: com cliente, todas as tarefas dele (/api/tarefas?cliente_id=, como a
// Ficha mostra); sem cliente, as minhas e as que eu criei (minhas_e_criadas).

export type VisaoCentral = "minhas" | "delegadas" | "todas";
export type OpcoesCentral = {
  visao?: VisaoCentral;
  status?: EstadoTarefa[];
  clienteId?: number;
  clienteNome?: string;
  // Tarefas em que essa pessoa é responsável ou quem criou. Sem cliente, a
  // lista já é só minha, então são as tarefas entre mim e ela (passei + recebi).
  pessoaId?: string;
  pessoaNome?: string;
};

export const STATUS_PADRAO: EstadoTarefa[] = ["pendente", "andamento"];
export const TODOS_STATUS: EstadoTarefa[] = ESTADOS.map((e) => e.valor);

const ABAS: { valor: VisaoCentral; rotulo: string }[] = [
  { valor: "minhas", rotulo: "Minhas" },
  { valor: "delegadas", rotulo: "Delegadas" },
  { valor: "todas", rotulo: "Todas" },
];

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function daVisao(t: Tarefa, visao: VisaoCentral, eu: string) {
  if (visao === "minhas") return t.responsavel_id === eu;
  if (visao === "delegadas") return t.criado_por === eu && t.responsavel_id !== eu;
  return true;
}

export function envolvePessoa(t: Tarefa, pessoa: string) {
  return t.responsavel_id === pessoa || t.criado_por === pessoa;
}

// O escolhido continua na lista mesmo quando não está nas tarefas carregadas.
const comAtual = (opcoes: { valor: string; rotulo: string }[], atual: string | null, nome: string) =>
  (atual && !opcoes.some((o) => o.valor === atual) ? [{ valor: atual, rotulo: nome }, ...opcoes] : opcoes);

export function CentralTarefas({ opcoes, aoFechar }: { opcoes: OpcoesCentral; aoFechar: () => void }) {
  const eu = usuarioAtualId();
  const [visao, setVisao] = useState<VisaoCentral>(opcoes.visao ?? "minhas");
  const [status, setStatus] = useState<Set<EstadoTarefa>>(new Set(opcoes.status ?? STATUS_PADRAO));
  const [cliente, setCliente] = useState<{ id: number; nome: string } | null>(
    opcoes.clienteId ? { id: opcoes.clienteId, nome: opcoes.clienteNome ?? "" } : null);
  const [pessoa, setPessoa] = useState<{ id: string; nome: string } | null>(
    opcoes.pessoaId ? { id: opcoes.pessoaId, nome: opcoes.pessoaNome ?? "" } : null);
  const [busca, setBusca] = useState("");

  const { estado } = useTarefas(cliente ? { clienteId: cliente.id } : { visao: "minhas_e_criadas" });
  const tarefas = estado.tipo === "ok" ? estado.tarefas : [];

  // Nomes que não vieram nas opções saem das próprias tarefas.
  const nomeCliente = cliente?.nome || tarefas.find((t) => t.cliente_id === cliente?.id)?.cliente_nome || "…";
  const nomePessoa = pessoa?.nome || (pessoa && (tarefas.find((t) => t.responsavel_id === pessoa.id)?.responsavel_nome
    || tarefas.find((t) => t.criado_por === pessoa.id)?.criado_por_nome)) || "…";

  // Clientes das tarefas carregadas, para o select da barra.
  const clientes = useMemo(() => {
    const mapa = new Map<number, string>();
    tarefas.forEach((t) => { if (t.cliente_id && t.cliente_nome) mapa.set(t.cliente_id, t.cliente_nome); });
    return [...mapa].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [tarefas]);

  // Pessoas das tarefas carregadas (responsável ou quem criou), menos eu.
  const pessoas = useMemo(() => {
    const mapa = new Map<string, string>();
    tarefas.forEach((t) => {
      if (t.responsavel_id && t.responsavel_id !== eu && t.responsavel_nome) mapa.set(t.responsavel_id, t.responsavel_nome);
      if (t.criado_por && t.criado_por !== eu && t.criado_por_nome) mapa.set(t.criado_por, t.criado_por_nome);
    });
    return [...mapa].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [tarefas, eu]);

  // Filtros menos a aba (as contagens das abas saem daqui).
  const termo = normalizar(busca.trim());
  const filtradas = tarefas.filter((t) => status.has(estadoTarefa(t))
    && (!pessoa || envolvePessoa(t, pessoa.id))
    && (!termo || normalizar(t.titulo).includes(termo)));
  const contagem = (v: VisaoCentral) => filtradas.filter((t) => daVisao(t, v, eu)).length;
  const visiveis = filtradas.filter((t) => daVisao(t, visao, eu));

  const statusNoPadrao = status.size === STATUS_PADRAO.length && STATUS_PADRAO.every((s) => status.has(s));
  const textoStatus = status.size === ESTADOS.length ? "Todos"
    : ESTADOS.filter((e) => status.has(e.valor)).map((e) => e.rotulo).join(", ") || "Nenhum";
  const alternarStatus = (s: EstadoTarefa) => setStatus((atual) => {
    const novo = new Set(atual);
    if (novo.has(s)) novo.delete(s); else novo.add(s);
    return novo;
  });

  return (
    <Modal titulo="Central de tarefas" aoFechar={aoFechar} className="tarefa-modal tarefas-central">
      <div className="tarefas-central-abas" role="tablist" aria-label="Visão">
        {ABAS.map((a) => (
          <button key={a.valor} type="button" role="tab" aria-selected={visao === a.valor}
            className={`tarefas-central-aba${visao === a.valor ? " ativo" : ""}`} onClick={() => setVisao(a.valor)}>
            {a.rotulo} <span className="tarefas-central-aba-qtd">{estado.tipo === "ok" ? contagem(a.valor) : "–"}</span>
          </button>
        ))}
      </div>

      <BarraFiltros>
        <CampoFiltro rotulo="Status" ativo={statusNoPadrao ? null : textoStatus} aoLimpar={() => setStatus(new Set(STATUS_PADRAO))}>
          <div className="filtro-chips">
            {ESTADOS.map((e) => <Chip key={e.valor} ativo={status.has(e.valor)} onClick={() => alternarStatus(e.valor)}>{e.rotulo}</Chip>)}
          </div>
        </CampoFiltro>
        <SelectFiltro rotulo="Cliente" placeholder="Todos" valor={cliente ? String(cliente.id) : ""}
          opcoes={comAtual(clientes.map(([id, nome]) => ({ valor: String(id), rotulo: nome })), cliente && String(cliente.id), nomeCliente)}
          aoMudar={(v) => setCliente(v ? { id: Number(v), nome: clientes.find(([c]) => c === Number(v))?.[1] ?? "" } : null)} />
        <SelectFiltro rotulo="Pessoa" placeholder="Todas" valor={pessoa?.id ?? ""}
          opcoes={comAtual(pessoas.map(([id, nome]) => ({ valor: id, rotulo: nome })), pessoa && pessoa.id, nomePessoa)}
          aoMudar={(v) => setPessoa(v ? { id: v, nome: pessoas.find(([p]) => p === v)?.[1] ?? "" } : null)} />
        <BuscaFiltro rotulo="Buscar" valor={busca} aoMudar={setBusca} placeholder="Título da tarefa" />
      </BarraFiltros>

      <div className="tarefas-central-lista">
        <TarefaLista estado={estado.tipo === "ok" ? { tipo: "ok", tarefas: visiveis } : estado} agrupar
          vazio="Nenhuma tarefa com esses filtros." mostrarCliente={!cliente} mostrarResponsavel mostrarCheckbox
          onAlternar={(t) => alternarConclusao(t)} onAbrir={(t) => abrirDetalhesTarefa(t)} />
      </div>
    </Modal>
  );
}
