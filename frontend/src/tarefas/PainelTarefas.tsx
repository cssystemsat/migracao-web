import { useState, type ReactNode } from "react";
import { Botao, IconeMais } from "../componentes/Botao";
import { Card, LinkCard, SecaoCard } from "../componentes/Card";
import { abrirCentralTarefas, abrirDetalhesTarefa, abrirModalTarefa, alternarConclusao } from "./acoes";
import { TODOS_STATUS } from "./CentralTarefas";
import { ordenarTarefas } from "./status";
import { TarefaLista } from "./TarefaLista";
import type { Tarefa } from "./tipos";
import { useTarefas } from "./useTarefas";
import { usuarioAtualId } from "./usuario";

// Painel de tarefas compacto, o mesmo card em três lugares:
// - "minha-conta": Minhas tarefas + Tarefas delegadas (pendentes);
// - "equipe": no perfil de alguém, as que eu passei e as que recebi dessa
//   pessoa, com o mesmo layout da Minha Conta (sem "mostrar concluídas": o
//   histórico fica na Central, filtrada pela pessoa);
// - "ficha": pendentes do cliente, 4 por padrão + "Ver mais".
// Recarrega sozinho com "tarefas:mudou".

export type OpcoesPainelTarefas =
  | { modo: "minha-conta" }
  | { modo: "equipe"; usuarioId: string; nome: string }
  | { modo: "ficha"; clienteId: number; clienteNome?: string };

const LIMITE_FICHA = 4;

type Secao = { titulo: string; tarefas: Tarefa[]; mostrarResponsavel: boolean };

export function PainelTarefas({ recarga = 0, ...opcoes }: OpcoesPainelTarefas & { recarga?: number }) {
  const eu = usuarioAtualId();
  const { estado } = useTarefas(opcoes.modo === "ficha" ? { clienteId: opcoes.clienteId } : { visao: "minhas_e_criadas" }, recarga);
  const [verTodas, setVerTodas] = useState(false);

  const todas = estado.tipo === "ok" ? estado.tarefas : [];
  const abertas = ordenarTarefas(todas.filter((t) => !t.concluida));
  const card = { compacto: true, mostrarCliente: opcoes.modo !== "ficha", mostrarCheckbox: true,
    onAlternar: (t: Tarefa) => alternarConclusao(t), onAbrir: (t: Tarefa) => abrirDetalhesTarefa(t) };

  let secoes: Secao[] = [];
  let novaTarefa = () => abrirModalTarefa();
  let rodape: ReactNode = null;

  if (opcoes.modo === "minha-conta") {
    secoes = [
      { titulo: "Minhas tarefas", tarefas: abertas.filter((t) => t.responsavel_id === eu), mostrarResponsavel: false },
      { titulo: "Tarefas delegadas", tarefas: abertas.filter((t) => t.criado_por === eu && t.responsavel_id !== eu), mostrarResponsavel: true },
    ];
    rodape = <LinkCard aoClicar={() => abrirCentralTarefas()}>Abrir central de tarefas</LinkCard>;
  } else if (opcoes.modo === "equipe") {
    const p = opcoes.usuarioId;
    const primeiro = opcoes.nome.split(" ")[0] || "essa pessoa";
    secoes = [
      { titulo: `Você passou pra ${primeiro}`, tarefas: abertas.filter((t) => t.criado_por === eu && t.responsavel_id === p), mostrarResponsavel: false },
      { titulo: `${primeiro} passou pra você`, tarefas: abertas.filter((t) => t.criado_por === p && t.responsavel_id === eu), mostrarResponsavel: false },
    ];
    novaTarefa = () => abrirModalTarefa({ responsavelId: p });
    rodape = <LinkCard aoClicar={() => abrirCentralTarefas({ pessoaId: p, pessoaNome: opcoes.nome, visao: "todas", status: TODOS_STATUS })}>
      Ver todas as tarefas entre vocês</LinkCard>;
  } else {
    const { clienteId } = opcoes;
    const clienteNome = opcoes.clienteNome || todas[0]?.cliente_nome;
    const visiveis = verTodas ? abertas : abertas.slice(0, LIMITE_FICHA);
    const restantes = abertas.length - visiveis.length;
    secoes = [{ titulo: "", tarefas: visiveis, mostrarResponsavel: true }];
    novaTarefa = () => abrirModalTarefa({ clienteId, clienteNome });
    rodape = todas.length ? (
      <>
        {restantes ? <LinkCard aoClicar={() => setVerTodas(true)}>Ver mais {restantes} pendente{restantes === 1 ? "" : "s"}</LinkCard> : null}
        <LinkCard aoClicar={() => abrirCentralTarefas({ clienteId, clienteNome, visao: "todas", status: TODOS_STATUS })}>
          Ver todas as tarefas do cliente</LinkCard>
      </>
    ) : null;
  }

  const total = opcoes.modo === "ficha" ? abertas.length : secoes.reduce((n, s) => n + s.tarefas.length, 0);
  const lista = (s: Secao, vazio: string) => (
    <TarefaLista estado={estado.tipo === "ok" ? { tipo: "ok", tarefas: s.tarefas } : estado} semOrdenar vazio={vazio}
      mostrarResponsavel={s.mostrarResponsavel} {...card} />
  );

  return (
    <Card titulo="Tarefas" contador={estado.tipo === "ok" ? total : null} className={`tarefas-painel tarefas-painel-${opcoes.modo}`}
      acoes={<Botao papel="primary" tamanho="sm" onClick={novaTarefa}><IconeMais />Nova tarefa</Botao>}
      rodape={rodape ?? undefined}>
      {opcoes.modo === "ficha"
        ? lista(secoes[0], todas.length ? "Nenhuma tarefa pendente." : "Nenhuma tarefa.")
        : secoes.map((s) => (
          <SecaoCard key={s.titulo} titulo={s.titulo} direita={estado.tipo === "ok" ? String(s.tarefas.length) : undefined}>
            {lista(s, "Nenhuma tarefa pendente.")}
          </SecaoCard>
        ))}
    </Card>
  );
}
