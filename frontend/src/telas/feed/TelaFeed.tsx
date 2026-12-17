import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buscarPost, carregarComFoto, carregarUsuarios, listarPosts } from "./api";
import { usePresenca } from "../../presenca";
import { FeedCtx, mensagem, type ContextoFeed } from "./comum";
import { Composer } from "./Composer";
import { comSeparadores, PAGINA, type Post, type Usuario } from "./dados";
import { PostFeed, type Foco } from "./PostFeed";

// Feed / Mural da equipe (React desde 2026-12-10; antes em static/js/equipe.js).
// Sem atualização automática: a lista só recarrega ao abrir a tela ou no
// botão Atualizar. `postParaFocar` vem de uma notificação do sininho
// (abrirNotificacao em telas/notificacoes/dados.ts).
export type PostParaFocar = { postId: number; abrirComentarios: boolean };

const lerBody = () => ({
  podeOperar: document.body.dataset.usuarioPerfil !== "visualizacao",
  meuId: document.body.dataset.usuarioId || "",
  meuNome: document.body.dataset.usuarioResponsavel || "Eu",
});

export function TelaFeed({ postParaFocar = null }: { postParaFocar?: PostParaFocar | null }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [temMais, setTemMais] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [comFoto, setComFoto] = useState<Set<string>>(new Set());
  const [foco, setFoco] = useState<Foco | null>(null);
  const [versao, setVersao] = useState(0);
  const ocupado = useRef(false);
  const postsRef = useRef<Post[]>([]);
  postsRef.current = posts ?? [];

  const mostrarErro = useCallback((m: string) => setErro(m || ""), []);

  // Recarrega do começo com a quantidade já exibida (no mínimo uma página).
  const recarregar = useCallback(async () => {
    if (ocupado.current) return null;
    ocupado.current = true;
    setCarregando(true);
    const limite = Math.max(PAGINA, postsRef.current.length);
    try {
      const lista = await listarPosts({ limite });
      setPosts(lista);
      setTemMais(lista.length >= limite);
      setVersao((v) => v + 1);
      setErro("");
      return lista;
    } catch (e) {
      setErro(mensagem(e));
      setPosts((atual) => atual ?? []);
      return null;
    } finally {
      ocupado.current = false;
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    let vivo = true;
    (async () => {
      // Usuários antes dos posts, para os @nomes já nascerem como link.
      const [us, fotos] = await Promise.all([carregarUsuarios(), carregarComFoto()]);
      if (!vivo) return;
      setUsuarios(us);
      setComFoto(fotos);
      // Sem passar pelo `ocupado`: no StrictMode o efeito roda duas vezes e a
      // segunda carga não pode ser descartada.
      let lista: Post[];
      try {
        lista = await listarPosts({ limite: PAGINA });
      } catch (e) {
        if (vivo) { setErro(mensagem(e)); setPosts([]); }
        return;
      }
      if (!vivo) return;
      setPosts(lista);
      setTemMais(lista.length >= PAGINA);
      if (!postParaFocar) return;
      if (!lista.some((p) => p.id === postParaFocar.postId)) {
        // Fora das últimas carregadas: busca só ela e encaixa no topo.
        try {
          const post = await buscarPost(postParaFocar.postId);
          if (!vivo) return;
          setPosts((atual) => [post, ...(atual ?? []).filter((p) => p.id !== post.id)]);
        } catch {
          if (vivo) setErro("Não foi possível abrir essa publicação — pode ter sido removida.");
          return;
        }
      }
      setFoco({ ...postParaFocar, n: Date.now() });
    })();
    return () => { vivo = false; };
  }, [postParaFocar]);

  const carregarMais = async () => {
    const ultimo = postsRef.current[postsRef.current.length - 1];
    if (ocupado.current || !ultimo) return;
    ocupado.current = true;
    setCarregando(true);
    try {
      const lista = await listarPosts({ antesDe: ultimo.criado_em });
      setPosts((atual) => {
        const ids = new Set((atual ?? []).map((p) => p.id));
        return [...(atual ?? []), ...lista.filter((p) => !ids.has(p.id))];
      });
      setTemMais(lista.length >= PAGINA);
      setErro("");
    } catch (e) {
      setErro(mensagem(e));
    } finally {
      ocupado.current = false;
      setCarregando(false);
    }
  };

  const mudarPost = useCallback((postId: number, mudar: (p: Post) => Post) => {
    setPosts((atual) => (atual ?? []).map((p) => (p.id === postId ? mudar(p) : p)));
  }, []);
  const removerPost = useCallback((postId: number) => {
    setPosts((atual) => (atual ?? []).filter((p) => p.id !== postId));
  }, []);

  const ctx: ContextoFeed = useMemo(() => ({ ...lerBody(), usuarios, comFoto, mostrarErro }), [usuarios, comFoto, mostrarErro]);

  return (
    <FeedCtx.Provider value={ctx}>
      <div className="feed-coluna">
        <div className="feed-canal-header">
          <div className="feed-canal-icone"><span className="material-symbols-outlined">forum</span></div>
          <div className="feed-canal-info">
            <h2 className="feed-canal-titulo">Mural da equipe</h2>
            <p className="feed-canal-desc">Avisos, alinhamentos e conversas do time</p>
          </div>
          <ContadorOnline usuarios={usuarios} />
          <button type="button" className="feed-canal-atualizar" title="Buscar publicações novas" onClick={() => recarregar()}>
            <span className="material-symbols-outlined">refresh</span>
          </button>
        </div>

        {ctx.podeOperar ? (
          <Composer onPublicado={(post) => setPosts((atual) => [post, ...(atual ?? [])])} />
        ) : null}

        {erro ? <p className="feed-erro" role="alert">{erro}</p> : null}

        <div className="feed-lista">
          {posts === null ? null
            : !posts.length ? <p className="feed-vazio placeholder">Nenhuma publicação ainda. Seja o primeiro a escrever.</p>
            : comSeparadores(posts).map(({ post, separador }) => (
              <Fragment key={post.id}>
                {separador ? <div className="feed-dia"><span>{separador}</span></div> : null}
                <PostFeed post={post} foco={foco} versao={versao} onMudar={mudarPost} onRemover={removerPost} />
              </Fragment>
            ))}
        </div>

        {temMais ? (
          <button type="button" className="feed-mais" disabled={carregando} onClick={carregarMais}>Carregar mais</button>
        ) : null}
      </div>
    </FeedCtx.Provider>
  );
}

// "N online" no cabeçalho; os nomes aparecem ao passar o mouse.
function ContadorOnline({ usuarios }: { usuarios: Usuario[] }) {
  const online = usePresenca();
  if (!online.size) return null;
  const nomes = usuarios.filter((u) => online.has(u.id)).map((u) => u.nome);
  return (
    <span id="feed-online" className="feed-online" title={nomes.length ? `Online agora: ${nomes.join(", ")}` : undefined}>
      {online.size} online
    </span>
  );
}
