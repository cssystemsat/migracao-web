import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Botao } from "../../../componentes/Botao";
import { Card, EstadoCard, LinkCard } from "../../../componentes/Card";
import { formatarData } from "../../../tarefas/status";
import {
  cancelarDescricao, descricaoAlterada, editarDescricao, LIMITE_DESCRICAO, mudarDescricao, salvarDescricao, useDescricao,
} from "./descricao";
import { interpretarDescricao } from "./textoDescricao";

// Card "Descrição da implantação": resumo livre do kickoff, em três estados
// (leitura, edição e vazio). Estado em descricao.ts; CSS em ficha-abas.css.

const TITULO = "Descrição da implantação";
const CONTADOR_A_PARTIR_DE = 3500;
// 10 linhas de 15px com altura de linha 1.65 (.ficha-descricao-texto).
const ALTURA_RECOLHIDA = 10 * 15 * 1.65;

export function DescricaoImplantacao({ clienteId, podeEditar }: { clienteId: number; podeEditar: boolean }) {
  const e = useDescricao();
  if (e.clienteId !== clienteId) return null;
  if (podeEditar && e.rascunho !== null) return <Edicao />;

  const { texto, por, em } = e.salva;
  if (!texto.trim()) {
    return (
      <Card titulo={TITULO} className="ficha-resumo"
        acoes={podeEditar ? <Botao tamanho="sm" onClick={editarDescricao}>Escrever resumo</Botao> : undefined}>
        <EstadoCard tipo="vazio" texto="Ainda sem o resumo do kickoff: quem é o cliente e o que ele quer alcançar." />
      </Card>
    );
  }
  return (
    <Card titulo={TITULO} className="ficha-resumo"
      direita={em ? `Atualizada${por ? ` por ${por}` : ""} em ${formatarData(em)}` : undefined}
      acoes={podeEditar ? <Botao tamanho="sm" onClick={editarDescricao}>Editar</Botao> : undefined}>
      <Leitura texto={texto} />
    </Card>
  );
}

function Leitura({ texto }: { texto: string }) {
  const blocos = useMemo(() => interpretarDescricao(texto), [texto]);
  const conteudo = useRef<HTMLDivElement>(null);
  const [passa, setPassa] = useState(false);
  const [aberto, setAberto] = useState(false);

  // Mede o texto inteiro (o corte fica no elemento de fora), também quando a
  // largura muda.
  useLayoutEffect(() => {
    const el = conteudo.current;
    if (!el) return;
    const medir = () => setPassa(el.scrollHeight > Math.ceil(ALTURA_RECOLHIDA));
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [texto]);

  const recolhido = passa && !aberto;
  return (
    <>
      <div className={recolhido ? "ficha-descricao-recolhida" : undefined} style={recolhido ? { maxHeight: ALTURA_RECOLHIDA } : undefined}>
        <div ref={conteudo} className="ficha-descricao-texto">
          {blocos.map((b, i) => (b.tipo === "lista"
            ? <ul key={i}>{b.itens.map((item, j) => <li key={j}>{item}</li>)}</ul>
            : <p key={i}>{b.texto}</p>))}
        </div>
      </div>
      {passa && (
        <div className="ficha-descricao-alternar">
          <LinkCard aoClicar={() => setAberto(!aberto)}>{aberto ? "Ver menos" : "Ver tudo"}</LinkCard>
        </div>
      )}
    </>
  );
}

function Edicao() {
  const e = useDescricao();
  const texto = e.rascunho ?? "";
  const campo = useRef<HTMLTextAreaElement>(null);

  // Cresce com o conteúdo.
  useLayoutEffect(() => {
    const c = campo.current;
    if (!c) return;
    c.style.height = "auto";
    c.style.height = `${c.scrollHeight + c.offsetHeight - c.clientHeight}px`;
  }, [texto]);
  useEffect(() => { campo.current?.focus({ preventScroll: true }); }, []);

  return (
    <Card titulo={TITULO} className="ficha-resumo ficha-resumo-editando"
      direita={descricaoAlterada(e) ? "Alterações não salvas" : undefined}>
      <textarea ref={campo} className="ficha-resumo-campo" rows={6} maxLength={LIMITE_DESCRICAO} aria-label={TITULO}
        aria-describedby="ficha-descricao-dica" readOnly={e.salvando} value={texto} onChange={(ev) => mudarDescricao(ev.target.value)} />
      {e.erro && <p className="ficha-resumo-erro" role="alert">{e.erro}</p>}
      <div className="ficha-resumo-rodape">
        <span id="ficha-descricao-dica">Comece a linha com "-" para criar uma lista</span>
        {texto.length >= CONTADOR_A_PARTIR_DE && <span>{texto.length} de {LIMITE_DESCRICAO} caracteres</span>}
        <div className="ficha-resumo-botoes">
          <Botao disabled={e.salvando} onClick={cancelarDescricao}>Cancelar</Botao>
          <Botao papel="primary" carregando={e.salvando} onClick={() => { void salvarDescricao(); }}>Salvar</Botao>
        </div>
      </div>
    </Card>
  );
}
