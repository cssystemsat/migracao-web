import { useCallback, useEffect, useState } from "react";
import { PainelContatos } from "../painel-contatos/PainelContatos";
import { PainelHealth } from "../painel-health/PainelHealth";
import { PainelUrsQueda } from "../painel-urs/PainelUrsQueda";
import { api } from "../../api";
import { Botao } from "../../componentes/Botao";
import { abrirDetalhesTarefa, abrirModalTarefa, finalizarTarefa } from "../../tarefas/acoes";
import { EVENTO_TAREFAS_MUDOU } from "../../tarefas/api";
import { TarefaCard } from "../../tarefas/TarefaCard";
import type { Tarefa } from "../../tarefas/tipos";
import { useTarefas } from "../../tarefas/useTarefas";
import {
  BLOCOS, contagens, dataPorExtenso, doBloco, filtrar, FILTROS, LIMITE_FILA, ROTULO_NIVEL, saudacao, type Bloco, type Filtro,
  type ItemFila,
} from "./dados";

// Meu painel (2026-12-08): tela inicial do usuário logado ("/"). Saudação +
// fila "Fazer hoje" (GET /api/meu-painel/fila; regras em meu_painel_sql.py).
// Tarefas (2026-12-10): a linha usa o TarefaCard do módulo de tarefas, com
// os dados completos de /api/tarefas?apenas_minhas=1 (a fila só traz o
// resumo). Concluir, abrir e criar usam os modais do módulo; a fila e as
// tarefas recarregam com o evento "tarefas:mudou".

declare global {
  interface Window {
    abrirOcorrenciaFlag?: (flagId: number, opcoes?: { aoMudar?: () => void }) => void;
    abrirCaminhoApp?: (caminho: string) => void;
  }
}

type Resposta = { ok: boolean; error?: string; itens: ItemFila[]; primeiro_nome?: string };
type Estado = { tipo: "carregando" } | { tipo: "erro"; mensagem: string } | { tipo: "ok"; itens: ItemFila[] };

const chave = (i: ItemFila) => `${i.origem}-${i.ref_id}-${i.cliente_id}`;
const TEMPO_RISCADO_MS = 700;

export function TelaMeuPainel({ agora = new Date() }: { agora?: Date }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const [nome, setNome] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);
  const { estado: estadoTarefas } = useTarefas({ visao: "apenas_minhas" });
  // Checkbox: Finalizar com Concluída marcada e foco no botão (um Enter
  // conclui); depois de salvar a linha fica riscada um instante e só então
  // a fila recarrega (o "tarefas:mudou" sai depois do riscado).
  const [riscando, setRiscando] = useState<Set<number>>(new Set());
  const concluir = (t: Tarefa) => finalizarTarefa(t, "concluida", undefined, {
    focarBotao: true,
    antesDeAvisar: async () => {
      setRiscando((s) => new Set(s).add(t.id));
      await new Promise((r) => setTimeout(r, TEMPO_RISCADO_MS));
    },
  }).finally(() => setRiscando((s) => { const n = new Set(s); n.delete(t.id); return n; }));
  const tarefasPorId = new Map<number, Tarefa>(estadoTarefas.tipo === "ok" ? estadoTarefas.tarefas.map((t) => [t.id, t]) : []);

  useEffect(() => {
    window.addEventListener(EVENTO_TAREFAS_MUDOU, recarregar);
    return () => window.removeEventListener(EVENTO_TAREFAS_MUDOU, recarregar);
  }, [recarregar]);

  useEffect(() => {
    let vivo = true;
    api<Resposta>("/api/meu-painel/fila")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar.");
        setNome(r.primeiro_nome || "");
        setEstado({ tipo: "ok", itens: r.itens });
      })
      .catch((e) => vivo && setEstado({ tipo: "erro", mensagem: e instanceof Error ? e.message : String(e) }));
    return () => { vivo = false; };
  }, [tentativa]);

  const agir = (item: ItemFila) => {
    if (item.origem === "flag" && item.ref_id && window.abrirOcorrenciaFlag) {
      window.abrirOcorrenciaFlag(item.ref_id, { aoMudar: recarregar });
      return;
    }
    window.abrirCaminhoApp?.(item.acao_url);
  };

  const itens = estado.tipo === "ok" ? estado.itens : [];
  const responsavel = document.body.dataset.usuarioResponsavel || "";

  return (
    <div className="meu-painel">
      <header className="meu-painel-cabecalho">
        <div>
          <h2 className="meu-painel-saudacao">{saudacao(agora)}{nome ? `, ${nome}` : ""}</h2>
          <p className="meu-painel-data">{dataPorExtenso(agora)}</p>
        </div>
        <Botao papel="primary" onClick={() => abrirModalTarefa()}>+ Nova tarefa</Botao>
      </header>

      {/* Coluna lateral (2026-12-08): os mesmos painéis do Dashboard —
          "Seus clientes sem contato" e "queda de URs" — e o "Health Score da
          sua carteira" (2026-12-09), só para quem tem carteira. Sem painel visível, a coluna some (CSS :empty). */}
      <div className="dashboard-colunas">
      <div className="meu-painel-principal">
      {estado.tipo === "carregando" && <p className="placeholder">Carregando…</p>}
      {estado.tipo === "erro" && (
        <div className="fazer-hoje-erro">
          <p>{estado.mensagem}</p>
          <Botao papel="secondary" tamanho="sm" onClick={recarregar}>Tentar de novo</Botao>
        </div>
      )}
      {estado.tipo === "ok" && BLOCOS.map((b) => (
        <BlocoFila key={b.valor} bloco={b.valor} titulo={b.titulo} vazio={b.vazio} itens={doBloco(itens, b.valor)}
          tarefasPorId={tarefasPorId} riscando={riscando} aoConcluir={concluir} aoAgir={agir} />
      ))}
      </div>
      <aside className="dashboard-lateral" aria-label="Painéis">
        {responsavel && <PainelContatos responsavel={responsavel} />}
        {responsavel && <PainelUrsQueda responsavel={responsavel} />}
        {responsavel && <PainelHealth />}
      </aside>
      </div>
    </div>
  );
}

// Um cartão (Tarefas ou Avisos): filtros por nível, lista e "ver todos".
function BlocoFila({ bloco, titulo, vazio, itens, tarefasPorId, riscando, aoConcluir, aoAgir }: {
  bloco: Bloco; titulo: string; vazio: string; itens: ItemFila[]; tarefasPorId: Map<number, Tarefa>;
  riscando: Set<number>; aoConcluir: (t: Tarefa) => void; aoAgir: (i: ItemFila) => void;
}) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [verTodos, setVerTodos] = useState(false);
  const cont = contagens(itens);
  const visiveis = filtrar(itens, filtro);
  const mostrados = verTodos ? visiveis : visiveis.slice(0, LIMITE_FILA);
  const nadaUrgente = cont.urgente + cont.prioridade === 0;
  const idTitulo = `fazer-hoje-${bloco}-titulo`;

  return (
    <section className="meu-painel-card" aria-labelledby={idTitulo}>
      <div className="fazer-hoje-topo">
        <h3 id={idTitulo}>{titulo}</h3>
        <div className="fazer-hoje-filtros" role="group" aria-label={`Filtrar ${titulo.toLowerCase()}`}>
          {FILTROS.map((f) => (
            <button key={f.valor} type="button" className={`fazer-hoje-pilula${filtro === f.valor ? " ativo" : ""}`}
              aria-pressed={filtro === f.valor} onClick={() => { setFiltro(f.valor); setVerTodos(false); }}>
              {f.rotulo} <span className="fazer-hoje-pilula-qtd">{cont[f.valor]}</span>
            </button>
          ))}
        </div>
      </div>

      {nadaUrgente && filtro === "todos" && <p className="fazer-hoje-vazio">{vazio}</p>}

      {mostrados.length > 0 && (
        <ul className="fazer-hoje-lista">
          {mostrados.map((i) => {
            const k = chave(i);
            const tarefa = i.tipo === "tarefa" && i.ref_id ? tarefasPorId.get(i.ref_id) : undefined;
            if (tarefa) {
              // Tarefa: nível + card padrão (checkbox, status, cliente, prazo).
              return (
                <li key={k} className={`fazer-hoje-item fazer-hoje-item-tarefa${riscando.has(tarefa.id) ? " concluindo" : ""}`} data-item={i.texto}>
                  <span className={`fazer-hoje-nivel nivel-${i.nivel}`}>{ROTULO_NIVEL[i.nivel]}</span>
                  <TarefaCard tarefa={tarefa} compacto mostrarCliente mostrarCheckbox
                    onAlternar={aoConcluir} onAbrir={(t) => abrirDetalhesTarefa(t)} />
                </li>
              );
            }
            return (
              <li key={k} className="fazer-hoje-item" data-item={i.texto}>
                <span className="fazer-hoje-check" />
                <span className={`fazer-hoje-nivel nivel-${i.nivel}`}>{ROTULO_NIVEL[i.nivel]}</span>
                <span className="fazer-hoje-corpo">
                  {i.cliente_nome && (
                    i.idcentral
                      ? <button type="button" className="fazer-hoje-cliente"
                          onClick={() => window.abrirCaminhoApp?.(`/cliente/${i.idcentral}`)}>{i.cliente_nome}</button>
                      : <span className="fazer-hoje-cliente">{i.cliente_nome}</span>
                  )}
                  <span className="fazer-hoje-texto" title={i.texto}>{i.texto}</span>
                </span>
                <span className={`fazer-hoje-tempo nivel-${i.nivel}`}>{i.rotulo_tempo}</span>
                {i.acao_label
                  ? <Botao papel="secondary" tamanho="sm" onClick={() => aoAgir(i)}>{i.acao_label}</Botao>
                  : <span />}
              </li>
            );
          })}
        </ul>
      )}
      {!visiveis.length && !(nadaUrgente && filtro === "todos") && <p className="placeholder">Nada neste filtro.</p>}
      {visiveis.length > LIMITE_FILA && (
        <div className="fazer-hoje-rodape">
          <Botao papel="ghost" tamanho="sm" onClick={() => setVerTodos((v) => !v)}>
            {verTodos ? "Ver menos" : `Ver todos (${visiveis.length})`}
          </Botao>
        </div>
      )}
    </section>
  );
}
