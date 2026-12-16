import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api } from "../../../api";
import { Modal } from "../../../componentes/Modal";
import { podeOperar } from "../../../responsaveis";
import { DESFECHO_ROTULO, NIVEL_ROTULO } from "../dados";
import { ANEXO_ACCEPT, ANEXO_TIPOS, prepararAnexo, tamanhoTexto } from "./anexos";
import {
  acaoNivel, caminhoTexto, dataHoraBR, NIVEIS, STATUS_EDITAVEIS, STATUS_ROTULO, tituloEvento,
} from "./regras";
import type { AnexoFlag, FlagDetalhe, UsuarioOpcao } from "./tipos";
import { VisualizadorImagem } from "./VisualizadorImagem";

// Detalhe da flag (ocorrência) em React (2026-12-16) — componente único,
// aberto por window.abrirOcorrenciaFlag (ponte.tsx) a partir do quadro de
// Flags, da Ficha (Histórico, aba Churn), do Meu painel e do sininho.
// Mesmas regras do modal antigo do static/js/crm.js. Encerrar e "retirar do
// quadro" continuam no JS antigo, pelas pontes do window.

type Resposta = { ok: boolean; error?: string; flag?: FlagDetalhe; usuarios?: UsuarioOpcao[] };

export async function flagApi(url: string, metodo = "GET", corpo?: unknown) {
  const init: RequestInit = { method: metodo };
  if (corpo !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(corpo);
  }
  const data = await api<Resposta>(url, init);
  if (!data.ok) throw new Error(data.error || "Falha na operação.");
  return data;
}

// Lista de pessoas (acompanhantes / notificar): uma vez por página.
let usuariosCache: UsuarioOpcao[] | null = null;
async function carregarUsuarios() {
  if (!usuariosCache) usuariosCache = (await flagApi("/api/app-usuarios/opcoes")).usuarios || [];
  return usuariosCache;
}
export function limparCacheUsuariosFlag() {
  usuariosCache = null;
}

type Painel = null | "data" | "acompanhantes" | "notificar";

export function ModalFlag({ inicial, aoMudar, aoFechar }: {
  inicial: FlagDetalhe;
  aoMudar?: (flag: FlagDetalhe) => void;
  aoFechar: () => void;
}) {
  const [f, setF] = useState(inicial);
  const [erro, setErro] = useState("");
  const [painel, setPainel] = useState<Painel>(null);
  const [usuarios, setUsuarios] = useState<UsuarioOpcao[]>([]);
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [mensagem, setMensagem] = useState("");
  const [dataAbertura, setDataAbertura] = useState("");
  const [campos, setCampos] = useState({ problema: "", plano: "", prazo: "" });
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [imagem, setImagem] = useState<{ url: string; nome: string } | null>(null);
  const inputArquivo = useRef<HTMLInputElement>(null);

  const pode = podeOperar();
  const editavel = pode && f.aberta;

  // Formulário volta ao que está gravado sempre que a flag recarrega.
  useEffect(() => {
    setCampos({ problema: f.problema, plano: f.plano_acao || "", prazo: f.prazo || "" });
  }, [f]);

  async function recarregar() {
    const { flag } = await flagApi(`/api/flags/${f.id}`);
    setF(flag!);
    aoMudar?.(flag!);
    return flag!;
  }

  // Executa uma ação: erro aparece no topo do modal.
  async function acao(fn: () => Promise<unknown>) {
    setErro("");
    try {
      await fn();
      await recarregar();
      return true;
    } catch (e) {
      setErro((e as Error).message);
      return false;
    }
  }

  async function abrirEscolha(qual: "acompanhantes" | "notificar") {
    try {
      setUsuarios(await carregarUsuarios());
    } catch (e) {
      setErro((e as Error).message);
      return;
    }
    setMarcados(new Set((f.acompanhantes || []).map((a) => a.id)));
    setMensagem("");
    setPainel(qual);
  }

  async function enviarAnexos(arquivos: File[]) {
    if (!f.aberta || !pode || !arquivos.length) return;
    setErro("");
    setEnviando(true);
    const erros: string[] = [];
    try {
      for (const arquivo of arquivos) {
        try {
          await flagApi(`/api/flags/${f.id}/anexos`, "POST", await prepararAnexo(arquivo));
        } catch (e) {
          erros.push(`${arquivo.name || "print"}: ${(e as Error).message}`);
        }
      }
      await recarregar();
    } catch (e) {
      erros.push((e as Error).message);
    } finally {
      setEnviando(false);
    }
    if (erros.length) setErro(`Não foi possível anexar: ${erros.join(" · ")}`);
  }

  // Colar print (Ctrl+V) em qualquer lugar do detalhe. Colar texto num campo
  // continua normal: só age quando o que foi colado tem arquivo.
  const enviarRef = useRef(enviarAnexos);
  enviarRef.current = enviarAnexos;
  useEffect(() => {
    if (!editavel) return;
    const aoColar = (e: ClipboardEvent) => {
      const arquivos = [...(e.clipboardData?.files || [])];
      if (!arquivos.length) return;
      e.preventDefault();
      void enviarRef.current(arquivos);
    };
    document.addEventListener("paste", aoColar);
    return () => document.removeEventListener("paste", aoColar);
  }, [editavel]);

  function salvar(e: FormEvent) {
    e.preventDefault();
    void acao(() => flagApi(`/api/flags/${f.id}`, "PUT", { problema: campos.problema, plano_acao: campos.plano, prazo: campos.prazo }));
  }

  function anotar(e: FormEvent) {
    e.preventDefault();
    const texto = nota.trim();
    if (!texto) return;
    void acao(() => flagApi(`/api/flags/${f.id}/notas`, "POST", { texto })).then((ok) => { if (ok) setNota(""); });
  }

  function mudarNivel(nivel: string) {
    if (nivel === f.nivel) return;
    if (!confirm(`${acaoNivel(f.nivel, nivel)} a flag para ${NIVEL_ROTULO[nivel]}?`)) return;
    void acao(() => flagApi(`/api/flags/${f.id}/nivel`, "PUT", { nivel }));
  }

  async function notificar() {
    const usuario_ids = [...marcados];
    const texto = mensagem.trim();
    if (!usuario_ids.length) return setErro("Escolha ao menos uma pessoa.");
    if (!texto) return setErro("Escreva uma mensagem curta.");
    if (await acao(() => flagApi(`/api/flags/${f.id}/notificar`, "POST", { usuario_ids, mensagem: texto }))) setPainel(null);
  }

  async function retirar() {
    if (!(await window.flagsRetirarDoQuadro?.(f))) return;
    aoFechar();
    aoMudar?.(f);
  }

  const titulo = (
    <span className="flag-modal-titulo">
      <span className={`flags-badge flags-badge-${f.nivel}`}>{NIVEL_ROTULO[f.nivel] || f.nivel}</span>
      <span>{f.cliente ? f.cliente.nome : "Flag"}</span>
    </span>
  );

  const meta: [string, ReactNode][] = [
    ["Status", editavel ? (
      <select aria-label="Status" value={f.status}
        onChange={(e) => { void acao(() => flagApi(`/api/flags/${f.id}/status`, "PUT", { status: e.target.value })); }}>
        {STATUS_EDITAVEIS.map((c) => <option key={c.chave} value={c.chave}>{c.rotulo}</option>)}
      </select>
    ) : STATUS_ROTULO[f.status] || f.status],
    ["Aberta em", (
      <>
        {`${f.data_aproximada ? "~" : ""}${dataHoraBR(f.aberta_em)}${f.data_aproximada ? " (aproximada)" : ""}`}
        {pode && (
          <button type="button" className="btn-link-inline"
            onClick={() => { setDataAbertura(String(f.aberta_em).slice(0, 10)); setPainel("data"); }}>corrigir</button>
        )}
      </>
    )],
    [f.aberta ? "Dias em flag" : "Duração", `${f.data_aproximada ? "~" : ""}${f.dias_em_flag}d`],
    ...(f.aberta ? [["Dias no status", `${f.dias_no_status}d`] as [string, ReactNode]] : []),
    ["Responsável (CSM)", f.responsavel_nome || "—"],
    ["Aberta por", f.aberta_por_nome || "—"],
    ...(f.caminho && f.caminho.includes(">") ? [["Caminho", caminhoTexto(f.caminho)] as [string, ReactNode]] : []),
  ];

  const anexos = f.anexos || [];
  const listaUsuarios = (
    <div className="flag-usuarios-lista">
      {usuarios.length ? usuarios.map((u) => (
        <label key={u.id} className="flag-usuario-opcao">
          <input type="checkbox" checked={marcados.has(u.id)} onChange={(e) => {
            const novo = new Set(marcados);
            if (e.target.checked) novo.add(u.id); else novo.delete(u.id);
            setMarcados(novo);
          }} /> {u.nome || "(sem nome)"}
        </label>
      )) : <p className="flags-vazio">Nenhum usuário.</p>}
    </div>
  );

  return (
    <>
      <Modal titulo={titulo} aoFechar={aoFechar} className="flag-modal" classeCorpo="flag-modal-corpo" focarCampo={false}>
        {erro && <p className="feed-erro" role="alert">{erro}</p>}
        <dl className="flag-meta">
          {meta.map(([rotulo, valor]) => [<dt key={`t-${rotulo}`}>{rotulo}</dt>, <dd key={`d-${rotulo}`}>{valor}</dd>])}
        </dl>

        {painel === "data" && (
          <div className="flag-correcao-data">
            <label className="flags-campo"><span>Data real de abertura</span>
              <input type="date" value={dataAbertura} onChange={(e) => setDataAbertura(e.target.value)} /></label>
            <div className="form-credencial-botoes">
              <button type="button" className="btn-secondary btn-sm" onClick={async () => {
                if (await acao(() => flagApi(`/api/flags/${f.id}/data-abertura`, "PUT", { data: dataAbertura }))) setPainel(null);
              }}>Salvar data</button>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setPainel(null)}>Cancelar</button>
            </div>
          </div>
        )}

        {!f.aberta && (
          <div className="flag-encerramento">
            <strong>{`Encerrada em ${dataHoraBR(f.encerrada_em)} · ${DESFECHO_ROTULO[f.desfecho ?? ""] || f.desfecho}`}</strong>
            <p>{f.resolucao || "Sem descrição da resolução."}</p>
          </div>
        )}

        <form className="flag-form" onSubmit={salvar}>
          <label className="flags-campo"><span>Problema</span>
            <textarea rows={3} maxLength={4000} required disabled={!pode} value={campos.problema}
              onChange={(e) => setCampos({ ...campos, problema: e.target.value })} /></label>
          <label className="flags-campo"><span>Plano de ação</span>
            <textarea rows={3} maxLength={4000} placeholder="O que vai ser feito..." disabled={!pode} value={campos.plano}
              onChange={(e) => setCampos({ ...campos, plano: e.target.value })} /></label>
          <label className="flags-campo flag-campo-prazo"><span>Prazo (opcional)</span>
            <input type="date" disabled={!pode} value={campos.prazo}
              onChange={(e) => setCampos({ ...campos, prazo: e.target.value })} /></label>
          <div className="form-credencial-botoes"><button type="submit" className="btn-primary" disabled={!pode}>Salvar</button></div>
        </form>

        {/* Encerrada e sem anexo: a seção some (não há o que ver nem fazer). */}
        {(editavel || anexos.length > 0) && (
          <section className="flag-secao">
            <div className="flag-secao-topo">
              <h4>Anexos</h4>
              {editavel && (
                <button type="button" className="btn-ghost btn-sm" disabled={enviando}
                  onClick={() => inputArquivo.current?.click()}>Anexar arquivo</button>
              )}
            </div>
            {editavel && (
              <>
                <input ref={inputArquivo} type="file" className="hidden" multiple accept={ANEXO_ACCEPT} data-testid="flag-anexo-input"
                  onChange={(e) => { const arquivos = [...(e.target.files || [])]; e.target.value = ""; void enviarAnexos(arquivos); }} />
                <p className="flags-vazio flag-anexos-dica">Imagem, PDF, Excel, Word, CSV ou TXT, até 5 MB. Dá para colar um print com Ctrl+V aqui no detalhe.</p>
              </>
            )}
            {enviando && <p className="flags-vazio">Enviando...</p>}
            {anexos.length > 0 && (
              <div className="flag-anexos">
                {anexos.map((a) => (
                  <CartaoAnexo key={a.id} anexo={a} aoVer={(url) => setImagem({ url, nome: a.nome_arquivo })}
                    aoRemover={() => {
                      if (!confirm(`Remover o anexo "${a.nome_arquivo}"?`)) return;
                      void acao(() => flagApi(`/api/flags/${f.id}/anexos/${a.id}`, "DELETE"));
                    }} />
                ))}
              </div>
            )}
          </section>
        )}

        <section className="flag-secao">
          <div className="flag-secao-topo">
            <h4>Acompanhantes</h4>
            {pode && <button type="button" className="btn-ghost btn-sm" onClick={() => void abrirEscolha("acompanhantes")}>Editar</button>}
          </div>
          <div className="flag-acompanhantes">
            {(f.acompanhantes || []).length
              ? f.acompanhantes!.map((a) => <span key={a.id} className="flag-chip">{a.nome}</span>)
              : <span className="flags-vazio">Ninguém acompanhando.</span>}
          </div>
          {painel === "acompanhantes" && (
            <div className="flag-acomp-escolha">
              {listaUsuarios}
              <div className="form-credencial-botoes">
                <button type="button" className="btn-secondary btn-sm" onClick={async () => {
                  if (await acao(() => flagApi(`/api/flags/${f.id}/acompanhantes`, "PUT", { usuario_ids: [...marcados] }))) setPainel(null);
                }}>Salvar acompanhantes</button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setPainel(null)}>Cancelar</button>
              </div>
            </div>
          )}
        </section>

        <section className="flag-secao">
          <h4>Linha do tempo</h4>
          <ol className="flag-timeline">
            {[...(f.eventos || [])].reverse().map((ev) => (
              <li key={ev.id} className={`flag-evento flag-evento-${ev.tipo}`}>
                <div className="flag-evento-cab">
                  <strong>{tituloEvento(ev)}</strong>
                  <small>{`${dataHoraBR(ev.data, true)}${ev.autor_nome ? ` · ${ev.autor_nome}` : ""}`}</small>
                </div>
                {ev.texto && <p>{ev.texto}</p>}
              </li>
            ))}
          </ol>
          {pode && (
            <form className="flag-nota" onSubmit={anotar}>
              <input type="text" maxLength={4000} placeholder="Adicionar uma nota..." aria-label="Nota"
                value={nota} onChange={(e) => setNota(e.target.value)} />
              <button type="submit" className="btn-secondary btn-sm">Anotar</button>
            </form>
          )}
        </section>

        <div className="flag-acoes">
          {editavel ? (
            <label className="flag-acao-nivel"><span>Nível</span>
              <select value={f.nivel} onChange={(e) => mudarNivel(e.target.value)}>
                {NIVEIS.map((n) => <option key={n} value={n}>{NIVEL_ROTULO[n]}</option>)}
              </select>
            </label>
          ) : <span className="flag-acao-nivel" />}
          {pode && <button type="button" className="btn-secondary" onClick={() => void abrirEscolha("notificar")}>Notificar</button>}
          {f.cliente && (
            <button type="button" className="btn-secondary" onClick={() => {
              aoFechar();
              window.irParaFicha?.(f.cliente!.idcentral);
            }}>Abrir ficha do cliente</button>
          )}
          {editavel && (
            <button type="button" className="btn-danger-outline"
              onClick={() => window.abrirEncerrarFlag?.(f, () => { void recarregar(); })}>Encerrar flag</button>
          )}
          {pode && !f.aberta && !f.retirada_quadro_em && (
            <button type="button" className="btn-secondary" title="A flag continua na Ficha do cliente"
              onClick={() => void retirar()}>Retirar do quadro</button>
          )}
        </div>

        {painel === "notificar" && (
          <section className="flag-secao flag-notificar">
            <h4>Notificar</h4>
            <p className="flags-vazio">Avisa pelo sininho. Os acompanhantes já vêm marcados.</p>
            {listaUsuarios}
            <label className="flags-campo"><span>Mensagem</span>
              <textarea rows={2} maxLength={300} placeholder="Ex.: cliente pediu retorno hoje" autoFocus
                value={mensagem} onChange={(e) => setMensagem(e.target.value)} /></label>
            <div className="form-credencial-botoes">
              <button type="button" className="btn-secondary btn-sm" onClick={() => void notificar()}>Enviar notificação</button>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setPainel(null)}>Cancelar</button>
            </div>
          </section>
        )}
      </Modal>
      {imagem && <VisualizadorImagem url={imagem.url} nome={imagem.nome} aoFechar={() => setImagem(null)} />}
    </>
  );
}

function CartaoAnexo({ anexo: a, aoVer, aoRemover }: { anexo: AnexoFlag; aoVer: (url: string) => void; aoRemover: () => void }) {
  const url = `/api/flags/anexos/${a.id}/arquivo`;
  const ver = a.imagem ? (e: { preventDefault: () => void }) => { e.preventDefault(); aoVer(url); } : undefined;
  const detalhe = `${tamanhoTexto(a.tamanho)} · ${a.enviado_por_nome || "—"} · ${dataHoraBR(a.enviado_em)}`;
  return (
    <div className="flag-anexo">
      <a className="flag-anexo-previa" href={url} target="_blank" rel="noopener" title={a.nome_arquivo} onClick={ver}>
        {a.imagem
          ? <img src={url} alt={a.nome_arquivo} loading="lazy" />
          : <span className="material-symbols-outlined" aria-hidden="true">{ANEXO_TIPOS[a.tipo_mime] || "draft"}</span>}
      </a>
      <div className="flag-anexo-info">
        <a className="flag-anexo-nome" href={url} target="_blank" rel="noopener" title={a.nome_arquivo} onClick={ver}>{a.nome_arquivo}</a>
        <small title={detalhe}>{detalhe}</small>
      </div>
      <div className="flag-anexo-acoes">
        <a className="btn-link-inline" href={`${url}?baixar=1`}>Baixar</a>
        {a.pode_remover && <button type="button" className="btn-link-inline" onClick={aoRemover}>Remover</button>}
      </div>
    </div>
  );
}
