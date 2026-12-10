import { EstadoCard } from "../componentes/Card";
import { agruparPorUrgencia, hojeSP, ordenarTarefas } from "./status";
import { TarefaCard, type PropsTarefaCard } from "./TarefaCard";
import type { Tarefa } from "./tipos";

// Lista de tarefas: estado (carregando/erro/vazio) pelo EstadoCard do card
// padrão e, se pedido, agrupada por urgência (Atrasadas · Hoje · Próximos 7
// dias · Depois · Encerradas).

export type EstadoLista = { tipo: "carregando" } | { tipo: "erro"; texto: string } | { tipo: "ok"; tarefas: Tarefa[] };

type Props = Omit<PropsTarefaCard, "tarefa"> & {
  estado: EstadoLista;
  agrupar?: boolean;
  // Já vem na ordem certa (ex.: fatiada pelo limite do painel).
  semOrdenar?: boolean;
  vazio?: string;
};

export function TarefaLista({ estado, agrupar, semOrdenar, vazio = "Nenhuma tarefa.", hoje = hojeSP(), ...card }: Props) {
  if (estado.tipo === "carregando") return <EstadoCard tipo="carregando" />;
  if (estado.tipo === "erro") return <EstadoCard tipo="erro" texto={estado.texto} />;
  if (!estado.tarefas.length) return <EstadoCard tipo="vazio" texto={vazio} />;

  const itens = (lista: Tarefa[]) => (
    <ul className="tarefa-lista">
      {lista.map((t) => <li key={t.id}><TarefaCard tarefa={t} hoje={hoje} {...card} /></li>)}
    </ul>
  );

  if (!agrupar) return itens(semOrdenar ? estado.tarefas : ordenarTarefas(estado.tarefas));
  return (
    <div className="tarefa-grupos">
      {agruparPorUrgencia(estado.tarefas, hoje).map((g) => (
        <section key={g.chave} className={`tarefa-grupo tarefa-grupo-${g.chave}`} aria-label={g.titulo}>
          <h4 className="tarefa-grupo-titulo">{g.titulo} <span className="tarefa-grupo-qtd">{g.tarefas.length}</span></h4>
          {itens(g.tarefas)}
        </section>
      ))}
    </div>
  );
}
