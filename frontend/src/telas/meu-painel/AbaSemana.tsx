import { useEffect, useRef, useState } from "react";
import { abrirDetalhesTarefa, mudarPrazoEmLote } from "../../tarefas/acoes";
import { somarDias } from "../../tarefas/datas";
import { MenuPrazo } from "../../tarefas/MenuPrazo";
import { TarefaCard } from "../../tarefas/TarefaCard";
import type { Tarefa } from "../../tarefas/tipos";
import { atrasoDias, montarSemana, type Dia, type GrupoCliente } from "./semana";
import { abrirCaminhoApp } from "../../acoesApp";

// Aba Semana do Meu painel (2026-12-14): só as minhas tarefas abertas, no
// dia do prazo. Duas colunas: "Hoje" (bloco "Atrasadas" primeiro, em
// vermelho, depois "Vencem hoje") e "Próximos dias" (amanhã, um bloco por dia até domingo,
// só os dias com tarefa; "Próximas" e "Sem prazo" recolhidos). Em cada dia,
// as tarefas agrupadas por cliente (link para a Ficha); sem cliente ou de
// cliente fora da carteira em "Sem cliente / outros clientes".
// Ajustes CS (2026-12-14): "Também pedem atenção: N clientes →" no topo de
// Hoje; "Mover todas para…" nas Atrasadas; cabeçalho de cliente só com 2+
// tarefas na seção (com 1, o nome vai no card); checkbox conclui num clique.

export type PropsSemana = {
  tarefas: Tarefa[];
  urgencia: Map<number, number>; // cliente_id -> nota (só clientes da carteira)
  hoje: string;
  riscando: Set<number>;
  aoConcluir: (t: Tarefa) => void;
  // Cliente vindo do selo da Carteira: grupos dele destacados e rolados à vista.
  destaque: number | null;
  // Pedido de rolar até "Hoje" (muda a cada clique em "Tarefas hoje").
  focoHoje: number;
  // Clientes da carteira com motivo de atenção que não é tarefa (0 = some).
  outrosAtencao?: number;
  aoVerAtencao?: () => void;
};

export function AbaSemana({ tarefas, urgencia, hoje, riscando, aoConcluir, destaque, focoHoje, outrosAtencao = 0, aoVerAtencao }: PropsSemana) {
  const semana = montarSemana(tarefas, urgencia, hoje);
  const refHoje = useRef<HTMLElement>(null);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focoHoje) refHoje.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [focoHoje]);
  useEffect(() => {
    if (destaque === null) return;
    raiz.current?.querySelector(`[data-cliente-grupo="${destaque}"]`)?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }, [destaque]);

  const comum = { hoje, riscando, aoConcluir, destaque };
  const vazioTotal = !tarefas.some((t) => !t.concluida);

  return (
    <div className="semana" ref={raiz}>
      <section className="meu-painel-card semana-hoje" aria-labelledby="semana-hoje-titulo" ref={refHoje}>
        <div className="fazer-hoje-topo">
          <h3 id="semana-hoje-titulo">
            Hoje
            {semana.atrasadas > 0 && <span className="semana-atrasadas"> · {semana.atrasadas} atrasada{semana.atrasadas === 1 ? "" : "s"}</span>}
          </h3>
        </div>
        {outrosAtencao > 0 && aoVerAtencao && (
          <button type="button" className="semana-outros-atencao" onClick={aoVerAtencao}>
            Também pedem atenção: {outrosAtencao} cliente{outrosAtencao === 1 ? "" : "s"} →
          </button>
        )}
        {semana.atrasadasGrupos.length > 0 && (
          <div className="semana-dia semana-bloco-atrasadas">
            <div className="semana-dia-cabeca">
              <h4 className="semana-dia-titulo">Atrasadas <span className="semana-dia-qtd">{semana.atrasadas}</span></h4>
              <MoverTodas tarefas={semana.atrasadasGrupos.flatMap((g) => g.tarefas)} hoje={hoje} />
            </div>
            <Grupos grupos={semana.atrasadasGrupos} {...comum} />
          </div>
        )}
        {semana.venceHoje.length > 0 && (
          <div className="semana-dia">
            <h4 className="semana-dia-titulo">Vence hoje <span className="semana-dia-qtd">
              {semana.venceHoje.reduce((n, g) => n + g.tarefas.length, 0)}</span></h4>
            <Grupos grupos={semana.venceHoje} {...comum} />
          </div>
        )}
        {!semana.atrasadasGrupos.length && !semana.venceHoje.length && (
          <p className="fazer-hoje-vazio">{vazioTotal ? "Nenhuma tarefa aberta 🎉" : "Nada para hoje 🎉"}</p>
        )}
      </section>

      <section className="meu-painel-card semana-proximos" aria-labelledby="semana-proximos-titulo">
        <div className="fazer-hoje-topo"><h3 id="semana-proximos-titulo">Próximos dias</h3></div>
        {!semana.proximosDias.length && !semana.proximas.length && !semana.semPrazo.length && (
          <p className="carteira-vazio">Nenhuma tarefa nos próximos dias.</p>
        )}
        {semana.proximosDias.map((d) => <BlocoDia key={d.data} dia={d} {...comum} />)}
        {semana.proximas.length > 0 && (
          <Recolhivel titulo="Próximas" total={semana.proximas.reduce((n, d) => n + d.total, 0)}
            abrirSe={semana.proximas.some((d) => temCliente(d.grupos, destaque))}>
            {semana.proximas.map((d) => <BlocoDia key={d.data} dia={d} {...comum} />)}
          </Recolhivel>
        )}
        {semana.semPrazo.length > 0 && (
          <Recolhivel titulo="Sem prazo" total={semana.semPrazo.reduce((n, g) => n + g.tarefas.length, 0)}
            abrirSe={temCliente(semana.semPrazo, destaque)}>
            <Grupos grupos={semana.semPrazo} {...comum} />
          </Recolhivel>
        )}
      </section>
    </div>
  );
}

const temCliente = (grupos: GrupoCliente[], id: number | null) => id !== null && grupos.some((g) => g.clienteId === id);

type Comum = { hoje: string; riscando: Set<number>; aoConcluir: (t: Tarefa) => void; destaque: number | null };

function BlocoDia({ dia, ...comum }: { dia: Dia } & Comum) {
  return (
    <div className="semana-dia">
      <h4 className="semana-dia-titulo">{dia.rotulo} <span className="semana-dia-qtd">{dia.total}</span></h4>
      <Grupos grupos={dia.grupos} {...comum} />
    </div>
  );
}

function Recolhivel({ titulo, total, abrirSe, children }: { titulo: string; total: number; abrirSe: boolean; children: React.ReactNode }) {
  const [aberto, setAberto] = useState(abrirSe);
  useEffect(() => { if (abrirSe) setAberto(true); }, [abrirSe]);
  return (
    <div className="semana-recolhivel">
      <button type="button" className="semana-recolhivel-botao" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        <span className="material-symbols-outlined" aria-hidden="true">{aberto ? "expand_less" : "expand_more"}</span>
        {titulo} <span className="semana-dia-qtd">{total}</span>
      </button>
      {aberto && children}
    </div>
  );
}

function Grupos({ grupos, hoje, riscando, aoConcluir, destaque }: { grupos: GrupoCliente[] } & Comum) {
  return (
    <>
      {grupos.map((g) => {
        // Cabeçalho do cliente só quando ele tem 2+ tarefas na seção.
        const solo = g.tarefas.length < 2;
        return (
        <div key={g.chave} className={`semana-grupo${solo ? " semana-grupo-solo" : ""}${destaque !== null && g.clienteId === destaque ? " destacado" : ""}`}
          data-cliente-grupo={g.clienteId ?? "outros"}>
          {solo ? null : g.clienteId !== null && g.idcentral
            ? <button type="button" className="semana-grupo-cliente" onClick={() => abrirCaminhoApp(`/cliente/${g.idcentral}`)}>{g.nome}</button>
            : <span className="semana-grupo-cliente semana-grupo-outros">{g.nome}</span>}
          <ul className="semana-tarefas">
            {g.tarefas.map((t) => {
              const atraso = atrasoDias(t, hoje);
              return (
                <li key={t.id} className={`semana-tarefa${riscando.has(t.id) ? " concluindo" : ""}${atraso ? " atrasada" : ""}`}>
                  <TarefaCard tarefa={t} compacto mostrarCheckbox mostrarCliente={solo || g.clienteId === null} hoje={hoje}
                    onAlternar={aoConcluir} onAbrir={(x) => abrirDetalhesTarefa(x)} />
                  <span className="semana-tarefa-acoes">
                    <button type="button" className="btn-ghost btn-sm" aria-label={`Abrir tarefa: ${t.titulo}`}
                      onClick={() => abrirDetalhesTarefa(t)}>Abrir</button>
                    <MenuPrazo tarefa={t} hoje={hoje} />
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        );
      })}
    </>
  );
}

// "Mover todas para…" das Atrasadas: Hoje ou Amanhã, com confirmação.
function MoverTodas({ tarefas, hoje }: { tarefas: Tarefa[]; hoje: string }) {
  const [aberto, setAberto] = useState(false);
  const [movendo, setMovendo] = useState(false);
  const raiz = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);
  const mover = async (data: string, rotulo: string) => {
    setAberto(false);
    const n = tarefas.length;
    if (!window.confirm(`Mover ${n} tarefa${n === 1 ? "" : "s"} para ${rotulo}?`)) return;
    setMovendo(true);
    try { await mudarPrazoEmLote(tarefas, data); } finally { setMovendo(false); }
  };
  return (
    <span ref={raiz} className="menu-prazo" onKeyDown={(e) => { if (e.key === "Escape" && aberto) { e.stopPropagation(); setAberto(false); } }}>
      <button type="button" className="btn-ghost btn-sm" aria-haspopup="menu" aria-expanded={aberto} disabled={movendo}
        onClick={() => setAberto((v) => !v)}>{movendo ? "Movendo…" : "Mover todas para…"}</button>
      {aberto && (
        <div className="app-menu-dropdown menu-prazo-lista" role="menu">
          <button type="button" role="menuitem" className="app-menu-item" onClick={() => mover(hoje, "hoje")}>Hoje</button>
          <button type="button" role="menuitem" className="app-menu-item" onClick={() => mover(somarDias(hoje, 1), "amanhã")}>Amanhã</button>
        </div>
      )}
    </span>
  );
}
