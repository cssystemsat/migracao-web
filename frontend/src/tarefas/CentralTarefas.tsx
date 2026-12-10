import { useMemo, useState } from "react";
import { CampoFiltro, Chip } from "../componentes/Filtros";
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

  // Clientes das tarefas carregadas, para o select (quando não há chip).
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

      <div className="filtros tarefas-central-filtros">
        <CampoFiltro rotulo="Status" comoLabel={false}>
          <div className="tarefas-central-chips">
            {ESTADOS.map((e) => <Chip key={e.valor} ativo={status.has(e.valor)} onClick={() => alternarStatus(e.valor)}>{e.rotulo}</Chip>)}
          </div>
        </CampoFiltro>
        {!cliente ? (
          <CampoFiltro rotulo="Cliente">
            <select value="" onChange={(e) => {
              const id = Number(e.target.value);
              if (id) setCliente({ id, nome: clientes.find(([c]) => c === id)?.[1] ?? "" });
            }}>
              <option value="">Todos</option>
              {clientes.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
            </select>
          </CampoFiltro>
        ) : null}
        {!pessoa ? (
          <CampoFiltro rotulo="Pessoa">
            <select value="" onChange={(e) => {
              const id = e.target.value;
              if (id) setPessoa({ id, nome: pessoas.find(([p]) => p === id)?.[1] ?? "" });
            }}>
              <option value="">Todas</option>
              {pessoas.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
            </select>
          </CampoFiltro>
        ) : null}
        <CampoFiltro rotulo="Buscar" className="filtro-busca">
          <input type="search" value={busca} placeholder="Título da tarefa" onChange={(e) => setBusca(e.target.value)} />
        </CampoFiltro>
      </div>

      {cliente || pessoa ? (
        <div className="tarefas-central-ativos" aria-label="Filtros aplicados">
          {cliente ? (
            <button type="button" className="tarefas-central-chip-filtro" onClick={() => setCliente(null)}
              aria-label={`Remover filtro Cliente: ${nomeCliente}`}>
              Cliente: {nomeCliente} <span aria-hidden="true">×</span>
            </button>
          ) : null}
          {pessoa ? (
            <button type="button" className="tarefas-central-chip-filtro" onClick={() => setPessoa(null)}
              aria-label={`Remover filtro Pessoa: ${nomePessoa}`}>
              Pessoa: {nomePessoa} <span aria-hidden="true">×</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="tarefas-central-lista">
        <TarefaLista estado={estado.tipo === "ok" ? { tipo: "ok", tarefas: visiveis } : estado} agrupar
          vazio="Nenhuma tarefa com esses filtros." mostrarCliente={!cliente} mostrarResponsavel mostrarCheckbox
          onAlternar={(t) => alternarConclusao(t)} onAbrir={(t) => abrirDetalhesTarefa(t)} />
      </div>
    </Modal>
  );
}
