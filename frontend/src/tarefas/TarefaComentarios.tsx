import { useEffect, useRef, useState } from "react";
import { Botao } from "../componentes/Botao";
import { avisarTarefasMudou, criarComentario, editarComentario, listarComentarios, listarResponsaveis, removerComentario, type OpcaoUsuario } from "./api";
import { mostrarAviso } from "./aviso";
import type { ComentarioTarefa, Tarefa } from "./tipos";
import { podeOperar, usuarioAtualId } from "./usuario";

// @menção do Feed (static/js/equipe.js), reaproveitada num textarea não
// controlado. Ausente em teste (jsdom) ou antes do equipe.js carregar: o
// campo funciona sem o autocomplete.
type OpcoesMencao = { carregarUsuarios?: () => Promise<OpcaoUsuario[]>; dica?: string };
declare global {
  interface Window {
    attachMentionAutocomplete?: (campo: HTMLTextAreaElement, opcoes?: OpcoesMencao) => void;
    mentionColetarIds?: (campo: HTMLTextAreaElement) => string[];
    mentionLimparCampo?: (campo: HTMLTextAreaElement) => void;
  }
}

export const DICA_MENCAO_PRIVADA = "Torne a tarefa pública para chamar outras pessoas";

// Quem pode ser marcado: em tarefa privada, só quem criou e o responsável
// (o servidor confere de novo); em pública, qualquer usuário. Nunca eu mesma.
export function mencionaveisDaTarefa(t: Tarefa, todos: () => Promise<OpcaoUsuario[]>) {
  const eu = usuarioAtualId();
  if (t.publica) return async () => (await todos()).filter((u) => u.id !== eu);
  const lista: OpcaoUsuario[] = [];
  if (t.criado_por) lista.push({ id: t.criado_por, nome: t.criado_por_nome || "Quem criou" });
  if (t.responsavel_id && t.responsavel_id !== t.criado_por) lista.push({ id: t.responsavel_id, nome: t.responsavel_nome || "Responsável" });
  return async () => lista.filter((u) => u.id !== eu);
}

const dataHora = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
};

const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Bloco "Comentários" do modal de detalhes. Tarefa encerrada continua
// aceitando comentário. Cada mudança avisa "tarefas:mudou" (contador do card).
export function TarefaComentarios({ tarefa: t }: { tarefa: Tarefa }) {
  const [lista, setLista] = useState<ComentarioTarefa[] | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [vazio, setVazio] = useState(true);
  const [editando, setEditando] = useState<{ id: number; texto: string } | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const mencaoAnexada = useRef(false);
  const operar = podeOperar();

  useEffect(() => {
    let vivo = true;
    listarComentarios(t.id)
      .then((l) => { if (vivo) setLista(l); })
      .catch((e) => { if (vivo) setErro(mensagem(e)); });
    return () => { vivo = false; };
  }, [t.id]);

  useEffect(() => {
    const el = campo.current;
    if (!el || !window.attachMentionAutocomplete || mencaoAnexada.current) return;
    mencaoAnexada.current = true;
    window.attachMentionAutocomplete(el, {
      carregarUsuarios: mencionaveisDaTarefa(t, listarResponsaveis),
      dica: t.publica ? undefined : DICA_MENCAO_PRIVADA,
    });
    // Anexa uma vez por campo (o dropdown fica no wrapper .mention-campo).
  }, [t]);

  const trocar = (novo: ComentarioTarefa) =>
    setLista((atual) => (atual ?? []).map((c) => (c.id === novo.id ? novo : c)));

  const enviar = async () => {
    const el = campo.current;
    const texto = el?.value.trim() ?? "";
    if (!el || !texto || enviando) return;
    setEnviando(true);
    try {
      const novo = await criarComentario(t.id, texto, window.mentionColetarIds?.(el) ?? []);
      setLista((atual) => [...(atual ?? []), novo]);
      el.value = "";
      window.mentionLimparCampo?.(el);
      setVazio(true);
      avisarTarefasMudou();
    } catch (e) {
      mostrarAviso(mensagem(e), "erro");
    } finally {
      setEnviando(false);
    }
  };

  const salvarEdicao = async () => {
    if (!editando || !editando.texto.trim()) return;
    try {
      trocar(await editarComentario(editando.id, editando.texto.trim()));
      setEditando(null);
    } catch (e) {
      mostrarAviso(mensagem(e), "erro");
    }
  };

  const apagar = async (c: ComentarioTarefa) => {
    if (!window.confirm("Apagar este comentário?")) return;
    try {
      trocar(await removerComentario(c.id));
      avisarTarefasMudou();
    } catch (e) {
      mostrarAviso(mensagem(e), "erro");
    }
  };

  const ativos = (lista ?? []).filter((c) => !c.removido).length;

  return (
    <section className="tarefa-comentarios" aria-label="Comentários">
      <h3 className="tarefa-comentarios-titulo">Comentários{ativos ? ` (${ativos})` : ""}</h3>
      {erro ? <p className="tarefa-comentarios-vazio" role="alert">{erro}</p>
        : lista === null ? <p className="tarefa-comentarios-vazio">Carregando…</p>
        : !lista.length ? <p className="tarefa-comentarios-vazio">Nenhum comentário ainda.</p>
        : (
          <ul className="tarefa-comentarios-lista">
            {lista.map((c) => c.removido ? (
              <li key={c.id} className="tarefa-comentario tarefa-comentario-removido">
                Comentário removido{c.removido_por_nome ? ` por ${c.removido_por_nome}` : ""}{c.removido_em ? ` em ${dataHora(c.removido_em)}` : ""}
              </li>
            ) : (
              <li key={c.id} className="tarefa-comentario">
                <div className="tarefa-comentario-cabeca">
                  <strong>{c.autor_nome || "Alguém"}</strong>
                  <time dateTime={c.criado_em}>{dataHora(c.criado_em)}</time>
                  {c.editado_em ? <span className="tarefa-comentario-editado" title={`Editado em ${dataHora(c.editado_em)}`}>(editado)</span> : null}
                  {operar && editando?.id !== c.id && (c.pode_editar || c.pode_excluir) ? (
                    <span className="tarefa-comentario-acoes">
                      {c.pode_editar ? <button type="button" onClick={() => setEditando({ id: c.id, texto: c.texto })}>Editar</button> : null}
                      {c.pode_excluir ? <button type="button" onClick={() => apagar(c)}>Apagar</button> : null}
                    </span>
                  ) : null}
                </div>
                {editando?.id === c.id ? (
                  <div className="tarefa-comentario-edicao">
                    <textarea aria-label="Editar comentário" value={editando.texto} rows={2} maxLength={2000}
                      onChange={(e) => setEditando({ id: c.id, texto: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); salvarEdicao(); }
                        // preventDefault: o Modal ignora o Esc e só a edição fecha.
                        if (e.key === "Escape") { e.preventDefault(); setEditando(null); }
                      }} />
                    <div className="tarefa-comentario-edicao-botoes">
                      <Botao tamanho="sm" onClick={() => setEditando(null)}>Cancelar</Botao>
                      <Botao tamanho="sm" papel="primary" disabled={!editando.texto.trim()} onClick={salvarEdicao}>Salvar</Botao>
                    </div>
                  </div>
                ) : <p className="tarefa-comentario-texto">{c.texto}</p>}
              </li>
            ))}
          </ul>
        )}
      {operar ? (
        <div className="tarefa-comentarios-novo">
          <div className="mention-campo">
            <textarea ref={campo} aria-label="Novo comentário" rows={2} maxLength={2000}
              placeholder="Escreva um comentário… Use @ para chamar alguém"
              onInput={(e) => setVazio(!e.currentTarget.value.trim())}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar(); } }} />
          </div>
          <Botao tamanho="sm" papel="primary" carregando={enviando} disabled={vazio} onClick={enviar}>Comentar</Botao>
        </div>
      ) : null}
    </section>
  );
}
