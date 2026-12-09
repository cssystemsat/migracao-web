import { useCallback, useEffect, useState } from "react";
import { PainelContatos } from "../painel-contatos/PainelContatos";
import { PainelHealth } from "../painel-health/PainelHealth";
import { PainelUrsQueda } from "../painel-urs/PainelUrsQueda";
import { api } from "../../api";
import { Botao } from "../../componentes/Botao";
import {
  BLOCOS, contagens, dataPorExtenso, doBloco, filtrar, FILTROS, LIMITE_FILA, ROTULO_NIVEL, saudacao, type Bloco, type Filtro,
  type ItemFila,
} from "./dados";

// Meu painel (2026-12-08): tela inicial do usuário logado ("/"). Saudação +
// fila "Fazer hoje" (GET /api/meu-painel/fila; regras em meu_painel_sql.py).
// Nova tarefa usa o modal que já existe (window.abrirModalTarefa); concluir
// usa a rota que já existe (POST /api/tarefas/<id>/concluir), que grava no
// histórico da Ficha quando a tarefa tem cliente.

declare global {
  interface Window {
    abrirModalTarefa?: (opcoes?: { aoSalvar?: () => void }) => void;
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
  const [concluindo, setConcluindo] = useState<Set<string>>(new Set());
  const [tentativa, setTentativa] = useState(0);
  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);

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

  const concluir = async (item: ItemFila) => {
    const k = chave(item);
    setConcluindo((s) => new Set(s).add(k));
    try {
      const r = await api<{ ok: boolean; error?: string }>(`/api/tarefas/${item.ref_id}/concluir`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resultado: "concluida" }),
      });
      if (!r.ok) throw new Error(r.error || "Falha ao concluir a tarefa.");
      // Riscada por um instante, depois sai da fila.
      setTimeout(() => {
        setEstado((e) => (e.tipo === "ok" ? { tipo: "ok", itens: e.itens.filter((i) => chave(i) !== k) } : e));
        setConcluindo((s) => { const n = new Set(s); n.delete(k); return n; });
      }, TEMPO_RISCADO_MS);
    } catch (e) {
      setConcluindo((s) => { const n = new Set(s); n.delete(k); return n; });
      alert(e instanceof Error ? e.message : String(e));
    }
  };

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
        <Botao papel="primary" onClick={() => window.abrirModalTarefa?.({ aoSalvar: recarregar })}>+ Nova tarefa</Botao>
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
          concluindo={concluindo} aoConcluir={concluir} aoAgir={agir} />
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
function BlocoFila({ bloco, titulo, vazio, itens, concluindo, aoConcluir, aoAgir }: {
  bloco: Bloco; titulo: string; vazio: string; itens: ItemFila[]; concluindo: Set<string>;
  aoConcluir: (i: ItemFila) => void; aoAgir: (i: ItemFila) => void;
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
            const feito = concluindo.has(k);
            return (
              <li key={k} className={`fazer-hoje-item${feito ? " concluindo" : ""}`} data-item={i.texto}>
                <span className="fazer-hoje-check">
                  {i.tipo === "tarefa" && (
                    <input type="checkbox" checked={feito} disabled={feito} onChange={() => aoConcluir(i)}
                      aria-label={`Concluir tarefa: ${i.texto}`} />
                  )}
                </span>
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
