import { useEffect, useMemo, useState, type CSSProperties, type DragEvent } from "react";
import { Botao, IconeMais } from "../componentes/Botao";
import { Combobox, type OpcaoCombobox } from "../componentes/Combobox";
import { BarraFiltros, CampoFiltro, SelectFiltro } from "../componentes/Filtros";
import { abrirDetalhesTarefa, abrirModalTarefa, motivoBloqueioMover, moverTarefa } from "./acoes";
import { listarEquipe, type PessoaEquipe } from "./api";
import { ESTADOS, estadoTarefa, type EstadoTarefa } from "./status";
import { TarefaCard } from "./TarefaCard";
import type { Tarefa } from "./tipos";
import { useTarefas } from "./useTarefas";

// Quadro de tarefas (Equipe → Quadro): kanban das tarefas PÚBLICAS, visível a
// todo usuário logado. Colunas = estado da tarefa. Só o responsável move
// (arrastando ou pelo "Mover para…", que serve ao teclado/notebook); os
// outros veem o motivo no hover. Visual do kanban das Flags (flags-*).

const COLUNAS: { valor: EstadoTarefa; rotulo: string; cor: string }[] = [
  { valor: "pendente", rotulo: "Pendentes", cor: "var(--crm-info-solid)" },
  { valor: "andamento", rotulo: "Em andamento", cor: "var(--crm-marca-solid)" },
  { valor: "concluida", rotulo: "Concluídas", cor: "var(--crm-sucesso-solid)" },
  { valor: "cancelada", rotulo: "Canceladas", cor: "var(--crm-text-muted)" },
];

const porPrazo = (a: Tarefa, b: Tarefa) => (a.data_limite || "").localeCompare(b.data_limite || "");

export function QuadroTarefas({ recarga = 0 }: { recarga?: number }) {
  const { estado, recarregar } = useTarefas({ visao: "publicas" }, recarga);
  const [equipe, setEquipe] = useState<PessoaEquipe[]>([]);
  const [area, setArea] = useState("");
  const [responsavel, setResponsavel] = useState("");
  const [criador, setCriador] = useState("");
  const [alvo, setAlvo] = useState<EstadoTarefa | null>(null);

  useEffect(() => {
    let vivo = true;
    // Sem a equipe o quadro funciona; só os filtros ficam sem opções.
    listarEquipe().then((l) => { if (vivo) setEquipe(l); }).catch(() => {});
    return () => { vivo = false; };
  }, [recarga]);

  const areaDe = useMemo(() => new Map(equipe.map((u) => [u.id, u.area || ""])), [equipe]);
  const areas = useMemo(() => [...new Set(equipe.map((u) => u.area).filter((a): a is string => !!a))]
    .sort((a, b) => a.localeCompare(b, "pt-BR")), [equipe]);
  const pessoas: OpcaoCombobox[] = useMemo(() => equipe.map((u) => ({ valor: u.id, rotulo: u.nome || "(sem nome)" })), [equipe]);

  const tarefas = estado.tipo === "ok" ? estado.tarefas : [];
  const visiveis = tarefas.filter((t) => (!area || areaDe.get(t.responsavel_id) === area)
    && (!responsavel || t.responsavel_id === responsavel) && (!criador || t.criado_por === criador));

  const soltar = (destino: EstadoTarefa) => (e: DragEvent) => {
    e.preventDefault();
    setAlvo(null);
    const t = tarefas.find((x) => String(x.id) === e.dataTransfer.getData("text/plain"));
    if (t) void moverTarefa(t, destino);
  };

  const nomePessoa = (id: string) => (id ? pessoas.find((p) => p.valor === id)?.rotulo ?? id : null);

  return (
    <>
      <div className="flags-topo">
        <BarraFiltros acoes={(
          <>
            <span className="flags-contagem filtros-contagem" aria-live="polite">
              {estado.tipo === "ok" ? `${visiveis.length} de ${tarefas.length} tarefas` : "–"}
            </span>
            <Botao papel="secondary" onClick={recarregar}>Atualizar</Botao>
            <Botao papel="primary" onClick={() => abrirModalTarefa()}><IconeMais />Nova tarefa</Botao>
          </>
        )}>
          <SelectFiltro rotulo="Área" valor={area} aoMudar={setArea} opcoes={areas} placeholder="Todas" />
          <CampoFiltro rotulo="Responsável" className="quadro-tarefas-filtro-pessoa"
            ativo={nomePessoa(responsavel)} aoLimpar={() => setResponsavel("")}>
            <Combobox rotuloAcessivel="Responsável" opcoes={pessoas} valor={responsavel} placeholder="Todos — digite um nome" aoMudar={(v) => setResponsavel(v)} />
          </CampoFiltro>
          <CampoFiltro rotulo="Criada por" className="quadro-tarefas-filtro-pessoa"
            ativo={nomePessoa(criador)} aoLimpar={() => setCriador("")}>
            <Combobox rotuloAcessivel="Criada por" opcoes={pessoas} valor={criador} placeholder="Todos — digite um nome" aoMudar={(v) => setCriador(v)} />
          </CampoFiltro>
        </BarraFiltros>
        <div className="flags-legenda">
          <span>Só tarefas marcadas como públicas</span>
          <span>Arraste o cartão ou use “Mover para…” para mudar o status</span>
        </div>
      </div>
      {estado.tipo === "erro" ? <p className="feed-erro" role="alert">{estado.texto}</p> : null}
      <div className="flags-board quadro-tarefas-board">
        {COLUNAS.map((c) => {
          const daColuna = visiveis.filter((t) => estadoTarefa(t) === c.valor).sort(porPrazo);
          return (
            <section key={c.valor} className={`flags-coluna${alvo === c.valor ? " alvo" : ""}`} aria-label={c.rotulo}
              style={{ "--flags-cor": c.cor } as CSSProperties}
              onDragOver={(e) => { e.preventDefault(); setAlvo(c.valor); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setAlvo(null); }}
              onDrop={soltar(c.valor)}>
              <header className="flags-coluna-cabecalho">
                <h3>{c.rotulo}</h3>
                <span>{estado.tipo === "ok" ? daColuna.length : "–"}</span>
              </header>
              <div className="flags-coluna-lista">
                {estado.tipo === "carregando" ? <p className="flags-vazio">Carregando...</p>
                  : daColuna.length ? daColuna.map((t) => <CardQuadro key={t.id} tarefa={t} />)
                    : <p className="flags-vazio">Nenhuma tarefa</p>}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function CardQuadro({ tarefa: t }: { tarefa: Tarefa }) {
  const bloqueio = motivoBloqueioMover(t);
  const atual = estadoTarefa(t);
  const mover = bloqueio ? null : (
    <select className="tarefa-mover" value="" aria-label={`Mover para… (${t.titulo})`}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => { const d = e.target.value as EstadoTarefa; if (d) void moverTarefa(t, d); }}>
      <option value="">Mover para…</option>
      {ESTADOS.filter((e) => e.valor !== atual).map((e) => <option key={e.valor} value={e.valor}>{e.rotulo}</option>)}
    </select>
  );
  return (
    <TarefaCard tarefa={t} mostrarCliente mostrarResponsavel mostrarCriador arrastavel={!bloqueio} bloqueio={bloqueio}
      extra={mover} onAbrir={(x) => abrirDetalhesTarefa(x)} />
  );
}
