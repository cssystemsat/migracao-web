import { createContext, useContext, useState, type MouseEvent } from "react";
import { usePresenca } from "../../presenca";
import { corAvatar, iniciais, partesComMencoes, type Usuario } from "./dados";

// Ponte para o roteador antigo (static/js/navegacao.js), listada em "Telas
// React" na DOCUMENTACAO_TECNICA.md. Ausente em teste: a tela segue sem ela.
declare global {
  interface Window {
    irParaPerfilEquipe?: (usuarioId: string) => void;
  }
}

// Dados que todos os cards usam, carregados uma vez por abertura da tela.
export type ContextoFeed = {
  usuarios: Usuario[];
  comFoto: Set<string>;
  podeOperar: boolean;
  meuId: string;
  meuNome: string;
  mostrarErro: (mensagem: string) => void;
};

export const FeedCtx = createContext<ContextoFeed>({
  usuarios: [], comFoto: new Set(), podeOperar: false, meuId: "", meuNome: "Eu", mostrarErro: () => {},
});
export const useFeed = () => useContext(FeedCtx);

export const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Clique simples abre a página da pessoa pelo roteador; Ctrl/⌘/Shift+clique
// segue o href e abre em outra aba.
function abrirPerfil(ev: MouseEvent, usuarioId: string) {
  if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0 || !window.irParaPerfilEquipe) return;
  ev.preventDefault();
  window.irParaPerfilEquipe(usuarioId);
}

// Iniciais coloridas; com foto, a foto cobre as iniciais (que voltam se a
// imagem falhar). `presenca` liga a bolinha verde de online (usePresenca).
export function Avatar({ nome, usuarioId, classe = "", presenca = false }: {
  nome: string; usuarioId?: string; classe?: string; presenca?: boolean;
}) {
  const { comFoto } = useFeed();
  const [falhou, setFalhou] = useState(false);
  const online = usePresenca();
  const foto = !!usuarioId && comFoto.has(usuarioId) && !falhou;
  return (
    <div className={`feed-avatar${classe ? ` ${classe}` : ""}${presenca && usuarioId && online.has(usuarioId) ? " esta-online" : ""}`} style={{ background: corAvatar(nome) }}
      data-presenca-id={presenca && usuarioId ? usuarioId : undefined}>
      {iniciais(nome)}
      {foto ? (
        <img className="feed-avatar-foto" src={`/api/equipe/${encodeURIComponent(usuarioId)}/foto`} alt={nome || ""}
          loading="lazy" onError={() => setFalhou(true)} />
      ) : null}
    </div>
  );
}

export function NomeAutor({ nome, usuarioId }: { nome: string; usuarioId?: string }) {
  const rotulo = nome || "Usuário";
  if (!usuarioId) return <strong>{rotulo}</strong>;
  return (
    <strong className="equipe-link" title={`Ver página de ${rotulo}`} onClick={() => window.irParaPerfilEquipe?.(usuarioId)}>
      {rotulo}
    </strong>
  );
}

// "@Nome" de usuário existente vira link para /equipe/<id>.
export function TextoComMencoes({ texto }: { texto: string }) {
  const { usuarios } = useFeed();
  return (
    <>
      {partesComMencoes(texto, usuarios).map((p, i) => p.usuarioId ? (
        <a key={i} className="feed-mencao" href={`/equipe/${encodeURIComponent(p.usuarioId)}`} title={`Ver página de ${p.nome}`}
          onClick={(ev) => abrirPerfil(ev, p.usuarioId!)}>{p.texto}</a>
      ) : p.texto)}
    </>
  );
}
