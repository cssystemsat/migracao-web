import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { anexarMencao, idsMencionados, limparMencoes } from "../../mencao";
import { comentar, curtir, excluirComentario, excluirPost, listarComentarios } from "./api";
import { Avatar, mensagem, NomeAutor, pintarPresenca, TextoComMencoes, useFeed } from "./comum";
import { formatarData, rotuloComentarios, tempoRelativo, TEXTO_MAX, type Comentario, type Post } from "./dados";

// Pedido de destaque vindo de uma notificação (sininho): `n` muda a cada
// clique, para destacar de novo o mesmo post.
export type Foco = { postId: number; abrirComentarios: boolean; n: number };

type Props = {
  post: Post;
  foco: Foco | null;
  versao: number; // muda no "Atualizar": recarrega os comentários abertos
  // Recebe uma função: aplica sobre o post mais recente da lista.
  onMudar: (postId: number, mudar: (p: Post) => Post) => void;
  onRemover: (postId: number) => void;
};

export function PostFeed({ post, foco, versao, onMudar, onRemover }: Props) {
  const { mostrarErro } = useFeed();
  const [aberto, setAberto] = useState(false);
  const [destacado, setDestacado] = useState(false);
  const cartao = useRef<HTMLElement>(null);
  const campoComentario = useRef<HTMLInputElement>(null);
  const ehSasha = post.tipo === "aniversario";
  const meuFoco = foco && foco.postId === post.id ? foco : null;

  useEffect(() => {
    if (!meuFoco) return;
    cartao.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    setDestacado(true);
    if (meuFoco.abrirComentarios) setAberto(true);
    const t = window.setTimeout(() => setDestacado(false), 2200);
    return () => window.clearTimeout(t);
  }, [meuFoco]);

  const alternarCurtida = async () => {
    try {
      const r = await curtir(post.id);
      onMudar(post.id, (p) => ({ ...p, curtido_por_mim: r.curtido_por_mim, curtidas_total: r.curtidas_total }));
    } catch (e) {
      mostrarErro(mensagem(e));
    }
  };

  const remover = async () => {
    if (!window.confirm("Excluir esta publicação e todos os comentários dela?")) return;
    try {
      await excluirPost(post.id);
      onRemover(post.id);
    } catch (e) {
      mostrarErro(mensagem(e));
    }
  };

  const abrirParaComentar = () => {
    setAberto((a) => !a);
    // O campo só existe depois do render: foca no próximo quadro.
    window.requestAnimationFrame(() => campoComentario.current?.focus());
  };

  const nCurtidas = post.curtidas_total || 0;
  const nComentarios = post.comentarios_total || 0;
  const imagens = post.imagens || [];

  return (
    <article ref={cartao} data-id={post.id}
      className={["feed-post", ehSasha && "feed-post-aniversario", destacado && "feed-post-destacado"].filter(Boolean).join(" ")}>
      <header className="feed-post-cabecalho">
        {ehSasha
          ? <div className="feed-avatar feed-avatar-grande feed-avatar-robo">🤖</div>
          : <Avatar nome={post.autor_nome} usuarioId={post.autor_id} classe="feed-avatar-grande" presenca />}
        <div className="feed-post-meta">
          <NomeAutor nome={post.autor_nome} usuarioId={ehSasha ? undefined : post.autor_id} />
          <span title={formatarData(post.criado_em)}>{tempoRelativo(post.criado_em)}</span>
        </div>
        {post.pode_excluir ? (
          <button type="button" className="feed-acao-excluir" title="Excluir publicação" onClick={remover}>×</button>
        ) : null}
      </header>

      {post.texto ? <p className="feed-post-texto"><TextoComMencoes texto={post.texto} /></p> : null}

      {imagens.length ? (
        <div className={`feed-post-imagens feed-post-imagens-${Math.min(imagens.length, 4)}`}>
          {imagens.map((imagemId) => {
            const url = `/api/feed/imagem/${encodeURIComponent(imagemId)}`;
            return (
              <a key={imagemId} href={url} target="_blank" rel="noopener" title="Abrir imagem em tamanho real">
                <img src={url} alt="Imagem da publicação" loading="lazy" />
              </a>
            );
          })}
        </div>
      ) : null}

      {nCurtidas || nComentarios ? (
        <div className="feed-post-resumo">
          <span className="feed-resumo-curtidas">
            {nCurtidas ? <><span className="feed-resumo-coracao">♥</span> {nCurtidas}</> : null}
          </span>
          <button type="button" className="feed-resumo-comentarios" onClick={() => setAberto((a) => !a)}>
            {rotuloComentarios(nComentarios)}
          </button>
        </div>
      ) : null}

      <footer className="feed-post-acoes">
        <button type="button" className={`feed-acao${post.curtido_por_mim ? " ativo" : ""}`} onClick={alternarCurtida}>
          <span className={`material-symbols-outlined${post.curtido_por_mim ? " preenchido" : ""}`}>favorite</span>
          {" "}{post.curtido_por_mim ? "Curtido" : "Curtir"}
        </button>
        <button type="button" className="feed-acao feed-acao-comentar" onClick={abrirParaComentar}>
          <span className="material-symbols-outlined">chat_bubble</span> Comentar
        </button>
      </footer>

      {aberto ? (
        <Comentarios post={post} versao={versao} campo={campoComentario}
          onContagem={(delta) => onMudar(post.id, (p) => ({ ...p, comentarios_total: Math.max(0, (p.comentarios_total || 0) + delta) }))} />
      ) : null}
    </article>
  );
}

function Comentarios({ post, versao, campo, onContagem }: {
  post: Post;
  versao: number;
  campo: RefObject<HTMLInputElement | null>;
  onContagem: (delta: number) => void;
}) {
  const { meuId, meuNome, mostrarErro } = useFeed();
  const [lista, setLista] = useState<Comentario[] | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let vivo = true;
    listarComentarios(post.id)
      .then((l) => { if (vivo) setLista(l); })
      .catch((e) => { if (vivo) mostrarErro(mensagem(e)); });
    return () => { vivo = false; };
  }, [post.id, versao, recarga, mostrarErro]);

  useEffect(() => { pintarPresenca(); }, [lista]);
  useEffect(() => { anexarMencao(campo.current); }, [campo]);

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    const el = campo.current;
    const texto = el?.value.trim() ?? "";
    if (!el || !texto) return;
    setEnviando(true);
    try {
      await comentar(post.id, texto, idsMencionados(el));
      el.value = "";
      limparMencoes(el);
      onContagem(1);
      setRecarga((n) => n + 1);
    } catch (e) {
      mostrarErro(mensagem(e));
    } finally {
      setEnviando(false);
    }
  };

  const apagar = async (c: Comentario) => {
    if (!window.confirm("Excluir este comentário?")) return;
    try {
      await excluirComentario(c.id);
      onContagem(-1);
      setRecarga((n) => n + 1);
    } catch (e) {
      mostrarErro(mensagem(e));
    }
  };

  return (
    <div className="feed-comentarios">
      <div className="feed-comentarios-lista">
        {lista && !lista.length ? <p className="feed-comentarios-vazio">Sem comentários ainda.</p> : null}
        {(lista ?? []).map((c) => (
          <div key={c.id} className="feed-comentario">
            <Avatar nome={c.autor_nome} usuarioId={c.autor_id} classe="feed-avatar-pequeno" presenca />
            <div className="feed-comentario-corpo">
              <div className="feed-comentario-balao">
                <NomeAutor nome={c.autor_nome} usuarioId={c.autor_id} />
                <span className="feed-comentario-texto"><TextoComMencoes texto={c.texto} /></span>
              </div>
              <div className="feed-comentario-rodape">
                <small title={formatarData(c.criado_em)}>{tempoRelativo(c.criado_em)}</small>
                {c.pode_excluir ? (
                  <button type="button" className="feed-comentario-excluir" title="Excluir comentário" onClick={() => apagar(c)}>
                    Excluir
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ))}
      </div>
      <form className="feed-comentario-form" onSubmit={enviar}>
        <Avatar nome={meuNome} usuarioId={meuId} classe="feed-avatar-pequeno" />
        <div className="mention-campo feed-comentario-campo">
          <input ref={campo} type="text" className="feed-comentario-input" maxLength={TEXTO_MAX} aria-label="Escreva um comentário"
            placeholder="Escreva um comentário… (use @ pra marcar alguém)" />
        </div>
        <button type="submit" className="feed-comentario-enviar" title="Enviar comentário" disabled={enviando}>
          <span className="material-symbols-outlined">send</span>
        </button>
      </form>
    </div>
  );
}
