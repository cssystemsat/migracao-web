import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { anexarMencao, idsMencionados, limparMencoes } from "../../mencao";
import { publicar } from "./api";
import { Avatar, mensagem, useFeed } from "./comum";
import { IMAGEM_MAX_CHARS, IMAGENS_MAX, TEXTO_MAX, type Post } from "./dados";
import { prepararImagem } from "./imagens";

// Caixa "Escreva algo para a equipe…". O texto é um textarea não controlado
// porque o autocomplete de @menção (equipe.js) escreve direto no campo.
export function Composer({ onPublicado }: { onPublicado: (post: Post) => void }) {
  const { meuId, meuNome, mostrarErro } = useFeed();
  const campo = useRef<HTMLTextAreaElement>(null);
  const seletor = useRef<HTMLInputElement>(null);
  const [imagens, setImagens] = useState<string[]>([]);
  const [publicando, setPublicando] = useState(false);

  useEffect(() => { anexarMencao(campo.current); }, []);

  const adicionarArquivos = async (arquivos: FileList | File[] | null) => {
    const escolhidas = Array.from(arquivos || []).filter((a) => a.type.startsWith("image/"));
    if (!escolhidas.length) return;
    const vagas = IMAGENS_MAX - imagens.length;
    if (vagas <= 0) {
      mostrarErro(`No máximo ${IMAGENS_MAX} imagens por publicação.`);
      return;
    }
    mostrarErro(escolhidas.length > vagas ? `No máximo ${IMAGENS_MAX} imagens por publicação — as excedentes foram ignoradas.` : "");
    const prontas: string[] = [];
    for (const arquivo of escolhidas.slice(0, vagas)) {
      try {
        const dataUrl = await prepararImagem(arquivo);
        if (dataUrl.length > IMAGEM_MAX_CHARS) {
          mostrarErro(`"${arquivo.name}" é muito grande — tente uma imagem menor.`);
          continue;
        }
        prontas.push(dataUrl);
      } catch (e) {
        mostrarErro(mensagem(e));
      }
    }
    setImagens((atual) => [...atual, ...prontas].slice(0, IMAGENS_MAX));
  };

  // Colar um print (Ctrl+V) direto no campo de texto.
  const colar = (ev: ClipboardEvent<HTMLTextAreaElement>) => {
    const arquivos = Array.from(ev.clipboardData?.files || []);
    if (!arquivos.some((a) => a.type.startsWith("image/"))) return;
    ev.preventDefault();
    adicionarArquivos(arquivos);
  };

  const enviar = async (ev?: FormEvent) => {
    ev?.preventDefault();
    const el = campo.current;
    if (!el || publicando) return;
    const texto = el.value.trim();
    if (!texto && !imagens.length) {
      mostrarErro("Escreva algo ou anexe uma imagem antes de publicar.");
      return;
    }
    setPublicando(true);
    try {
      const post = await publicar(texto, imagens, idsMencionados(el));
      el.value = "";
      limparMencoes(el);
      setImagens([]);
      mostrarErro("");
      onPublicado(post);
    } catch (e) {
      mostrarErro(mensagem(e));
    } finally {
      setPublicando(false);
    }
  };

  return (
    <form className="feed-composer" onSubmit={enviar}>
      <div className="feed-composer-linha">
        <Avatar nome={meuNome} usuarioId={meuId} classe="feed-avatar-grande" />
        <div className="mention-campo feed-composer-campo">
          <textarea ref={campo} rows={2} maxLength={TEXTO_MAX} aria-label="Nova publicação"
            placeholder="Escreva algo para a equipe… Use @ pra marcar alguém" onPaste={colar}
            onKeyDown={(ev) => {
              if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); enviar(); }
            }} />
        </div>
      </div>
      {imagens.length ? (
        <div className="feed-imagens-preview">
          {imagens.map((dataUrl, i) => (
            <div key={i} className="feed-imagem-preview-item">
              <img src={dataUrl} alt="Imagem anexada" />
              <button type="button" className="feed-imagem-preview-remover" title="Remover imagem"
                onClick={() => setImagens((atual) => atual.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
        </div>
      ) : null}
      <div className="feed-composer-acoes">
        <input ref={seletor} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden
          onChange={async (ev) => {
            const alvo = ev.currentTarget;
            await adicionarArquivos(alvo.files);
            alvo.value = "";
          }} />
        <button type="button" className="feed-btn-imagem" title={`Anexar imagens (até ${IMAGENS_MAX})`} onClick={() => seletor.current?.click()}>
          <span className="material-symbols-outlined">photo_library</span> Foto
        </button>
        <span className="feed-composer-espaco" />
        <span className="feed-composer-dica">Ctrl+Enter para publicar</span>
        <button type="submit" className="btn-primary" disabled={publicando}>Publicar</button>
      </div>
    </form>
  );
}
