import { useRef, useState } from "react";
import { lerRespostaJson } from "../../../api";
import { completude, type ValoresCadastro } from "./cadastro";

// Coluna lateral da ficha cadastral: contatos rápidos, completude do
// cadastro, documentos (PDF) e credencial SSX.

export type ContatoRapido = { rotulo: string; nome?: string | null; whatsapp?: string | null };

export function ContatosRapidos({ contatos, iconeWhatsapp }: { contatos: ContatoRapido[]; iconeWhatsapp: string }) {
  return (
    <div className="ficha-painel ficha-cad-lateral-card">
      <h3>Contatos rápidos</h3>
      <div className="ficha-cad-contatos">
        {contatos.map((c) => (
          <div key={c.rotulo} className="ficha-cad-contato">
            <div className="ficha-cad-contato-textos">
              <span className="ficha-cad-rotulo">{c.rotulo}</span>
              <span className={`ficha-cad-contato-nome${c.nome ? "" : " vazio"}`} title={c.nome || ""}>{c.nome || "não definido"}</span>
            </div>
            {c.whatsapp && (
              <a className="ficha-cad-contato-wpp" href={c.whatsapp} target="_blank" rel="noopener"
                title="Abrir conversa no WhatsApp" aria-label={`WhatsApp: ${c.rotulo}`}
                dangerouslySetInnerHTML={{ __html: iconeWhatsapp }} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Completude({ valores }: { valores: ValoresCadastro }) {
  const { feitos, total, faltando } = completude(valores);
  return (
    <div className="ficha-painel ficha-cad-lateral-card ficha-cad-completude">
      <div className="ficha-cad-completude-topo">
        <h3>Cadastro</h3>
        <span className="ficha-cad-completude-num">{`${feitos}/${total}`}</span>
      </div>
      <div className="ficha-cad-completude-trilho">
        <div className={`ficha-cad-completude-barra${feitos === total ? " completo" : ""}`} style={{ width: `${Math.round((feitos / total) * 100)}%` }} />
      </div>
      <p className="ficha-cad-completude-falta">
        {faltando.length ? `Falta: ${faltando.join(", ")}.` : "Todos os campos principais preenchidos."}
      </p>
    </div>
  );
}

// --- Documentos (ficha de entrada assinada, contrato) ---
// PDF guardado em base64 no banco. Chaves iguais a TIPOS_DOCUMENTO_CLIENTE
// em app.py.
export type DocumentoMeta = { nome_arquivo: string; tamanho?: number | null; enviado_em?: string | null; enviado_por?: string | null };
export type Documentos = Record<string, DocumentoMeta>;
export const TIPOS_DOCUMENTO: [string, string][] = [["ficha_entrada", "Ficha de entrada"], ["contrato", "Contrato"]];
export const DOCUMENTO_MAX_BYTES = 12 * 1024 * 1024;

export function tamanhoArquivo(bytes?: number | null) {
  const n = Number(bytes) || 0;
  if (!n) return "";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const lerComoDataUrl = (arquivo: File) => new Promise<string>((ok, falha) => {
  const leitor = new FileReader();
  leitor.onload = () => ok(String(leitor.result));
  leitor.onerror = () => falha(new Error("leitura"));
  leitor.readAsDataURL(arquivo);
});

export function CardDocumentos({ clienteId, documentos, podeEnviar, aoMudar }: {
  clienteId: number; documentos: Documentos; podeEnviar: boolean; aoMudar: (docs: Documentos) => void;
}) {
  const [docs, setDocs] = useState<Documentos>(documentos);
  const atualizar = (novo: Documentos) => { setDocs(novo); aoMudar(novo); };

  const enviar = async (tipo: string, rotulo: string, arquivo: File) => {
    if (arquivo.type !== "application/pdf") { alert("Envie um arquivo em PDF."); return; }
    if (arquivo.size > DOCUMENTO_MAX_BYTES) { alert("Esse PDF é muito grande — envie um arquivo de até 12MB."); return; }
    let conteudo: string;
    try { conteudo = await lerComoDataUrl(arquivo); } catch { alert("Não foi possível ler esse arquivo."); return; }
    try {
      const data = await lerRespostaJson<{ ok: boolean; error?: string; documento: DocumentoMeta }>(await fetch(`/api/clientes/${clienteId}/documentos/${tipo}`, {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome_arquivo: arquivo.name, conteudo, tamanho: arquivo.size }),
      }));
      if (!data.ok) { alert(`Erro ao enviar "${rotulo}": ${data.error || "falha desconhecida"}`); return; }
      atualizar({ ...docs, [tipo]: data.documento });
    } catch (e) {
      alert(`Erro ao enviar "${rotulo}": ${String(e instanceof Error ? e.message : e)}`);
    }
  };

  const remover = async (tipo: string, rotulo: string) => {
    if (!confirm(`Remover o PDF de "${rotulo}" deste cliente?`)) return;
    try {
      const data = await lerRespostaJson<{ ok: boolean; error?: string }>(await fetch(`/api/clientes/${clienteId}/documentos/${tipo}`, {
        method: "DELETE", credentials: "same-origin",
      }));
      if (!data.ok) { alert(`Erro ao remover: ${data.error || "falha desconhecida"}`); return; }
      const novo = { ...docs };
      delete novo[tipo];
      atualizar(novo);
    } catch (e) {
      alert(`Erro ao remover: ${String(e instanceof Error ? e.message : e)}`);
    }
  };

  return (
    <div className="ficha-painel">
      <h3>Documentos</h3>
      <div className="ficha-documentos-lista">
        {TIPOS_DOCUMENTO.map(([tipo, rotulo]) => {
          const meta = docs[tipo] || null;
          return (
            <div key={tipo} className="ficha-documento-linha">
              <div className="ficha-documento-info">
                <div className="ficha-documento-topo">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75"
                    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg>
                  <span>{rotulo}</span>
                </div>
                <div className={`ficha-documento-status${meta ? "" : " ficha-documento-vazio"}`}>
                  {meta
                    ? `${meta.nome_arquivo} · ${tamanhoArquivo(meta.tamanho)} · enviado em ${meta.enviado_em}${meta.enviado_por ? ` por ${meta.enviado_por}` : ""}`
                    : "Nenhum arquivo enviado"}
                </div>
              </div>
              <div className="ficha-documento-acoes">
                {meta && (
                  <a className="btn-secondary" href={`/api/clientes/${clienteId}/documentos/${tipo}/arquivo`} target="_blank" rel="noopener">Ver</a>
                )}
                {podeEnviar && (
                  <>
                    <BotaoArquivo texto={meta ? "Substituir" : "Enviar PDF"} rotulo={rotulo} aoEscolher={(a) => enviar(tipo, rotulo, a)} />
                    {meta && <button type="button" className="btn-danger-outline btn-sm" onClick={() => remover(tipo, rotulo)}>Remover</button>}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BotaoArquivo({ texto, rotulo, aoEscolher }: { texto: string; rotulo: string; aoEscolher: (arquivo: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => input.current?.click()}>{texto}</button>
      <input ref={input} type="file" accept="application/pdf" className="hidden" aria-label={`${texto}: ${rotulo}`}
        onChange={(e) => {
          const arquivo = e.target.files?.[0];
          e.target.value = "";
          if (arquivo) aoEscolher(arquivo);
        }} />
    </>
  );
}

export function CardCredencial({ configurada, login, ehAdmin, aoEditar }: {
  configurada: boolean; login?: string | null; ehAdmin: boolean; aoEditar: () => void;
}) {
  return (
    <div className="ficha-painel ficha-cad-lateral-card">
      <h3>Credencial SSX</h3>
      <div className="ficha-operacional-bloco">
        <div className="credencial-compacta">
          <span className={configurada ? "credencial-compacta-ok" : "credencial-compacta-erro"}>
            {configurada ? "🟢 Credencial SSX — Cadastrada" : "🔴 Credencial SSX — Não cadastrada"}
          </span>
          {ehAdmin && login && <span className="ficha-credencial-login">{login}</span>}
          {ehAdmin && (
            <button type="button" className="btn-secondary" onClick={aoEditar}>{configurada ? "Editar credencial" : "Cadastrar credencial"}</button>
          )}
        </div>
      </div>
    </div>
  );
}
