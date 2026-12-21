import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../../api";
import { acompanharJob, mensagemDeErro, pctJob, textoFimJob, type Job } from "./jobs";

// Ferramentas → Envio de Comandos (SMS Market). React desde 2026-12-21; antes
// static/js/ferramentas.js. Autentica na SMS Market (saldo), gera o comando
// pelo modelo do rastreador, envia um comando pronto ou livre e faz o envio
// em massa por planilha (job longo acompanhado por polling). Os erros agora
// aparecem na própria tela (antes iam para o painel de Saída, escondido aqui).

export const MODELOS_RASTREADOR = [
  "E3/E3+", "F1/M1", "GTK LW", "GV-50", "GV-55", "GV-75", "ITR-120/155", "J16",
  "JC181", "JC400D", "JC400AD", "JC450", "VL01/02/03", "LV12", "MXT-140", "N4",
  "NT20", "Oneblock", "ST3XX", "ST40XX", "ST80XX", "TK311", "TR05",
];

export const COMANDOS_POR_MODELO: Record<string, string[]> = {
  "E3/E3+": ["REG000000#", "SMS1", "IP/Porta1", "IP/Porta2", "SMS0"],
  "F1/M1": ["IP/Porta", "APN", "Reset"],
  "GTK LW": ["IP/Porta", "APN", "Reset"],
  "GV-50": ["IP/Porta", "APN", "Reset"],
  "GV-55": ["IP/Porta", "APN", "Reset"],
  "GV-75": ["IP/Porta", "APN", "Reset"],
  "ITR-120/155": ["IP/Porta", "APN", "Reset"],
  J16: ["IP/Porta", "APN", "Reset"],
  JC181: ["COREKITSW,0", "APN", "URLTYPE,2", "SERVER"],
  JC400D: ["APN", "SERVER", "RSERVICE", "UPLOAD", "RESET"],
  JC400AD: ["COREKITSW", "APN", "SERVER", "RSERVICE", "UPLOAD", "FILELIST", "Reset"],
  JC450: ["URLTYPE,2", "APN", "SERVER", "LOCATEREP", "SHUTDOWNTIME", "WAKEMODE"],
  "VL01/02/03": ["IP/Porta", "APN", "Reset"],
  LV12: ["IP/Porta", "APN", "Reset"],
  "MXT-140": ["IP/Porta"],
  N4: ["IP/Porta", "APN", "Reset"],
  NT20: ["IP/Porta", "APN", "Reset"],
  Oneblock: ["IP/Porta", "APN", "Reset"],
  ST3XX: ["IP/Porta", "Rede zip", "Reset"],
  ST40XX: ["IP/Porta", "APN", "Rede zip", "IG Física", "Reset"],
  ST80XX: ["IP/Porta", "APN", "Rede zip", "IG Física", "Reset"],
  TK311: ["IP/Porta", "Reset"],
  TR05: ["IP/Porta", "APN", "Reset"],
};

const PREVIEW_VAZIO = "Escolha o modelo, um comando e clique em Gerar";
const SEM_ARQUIVO = "Nenhum arquivo selecionado";
type Resp = { ok: boolean; error?: string };
const json = (corpo: unknown): RequestInit => ({
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
});

type Massa = { pct: number; status: string; log: { texto: string; classe?: string }[] } | null;

export function Comandos() {
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [saldo, setSaldo] = useState<string | null>(null);
  const [numero, setNumero] = useState("");
  const [campos, setCampos] = useState({ modelo: "", comando: "", protocolo: "TCP", operadora: "Vivo", id: "", apn: "", loginapn: "", porta: "" });
  const [preview, setPreview] = useState(PREVIEW_VAZIO);
  const [livre, setLivre] = useState("");
  const [resposta, setResposta] = useState("");
  const [erro, setErro] = useState("");
  const [arquivoNome, setArquivoNome] = useState(SEM_ARQUIVO);
  const [fileId, setFileId] = useState<string | null>(null);
  const [intervalo, setIntervalo] = useState("5");
  const [enviandoMassa, setEnviandoMassa] = useState(false);
  const [massa, setMassa] = useState<Massa>(null);
  const inputArquivo = useRef<HTMLInputElement>(null);
  const pararJob = useRef<(() => void) | null>(null);

  useEffect(() => () => pararJob.current?.(), []);

  const mudar = (campo: keyof typeof campos) => (valor: string) =>
    setCampos((c) => ({ ...c, [campo]: valor, ...(campo === "modelo" ? { comando: "" } : {}) }));
  const falhar = (msg: string) => { setErro(msg); setResposta(""); };

  const autenticar = async (e: FormEvent) => {
    e.preventDefault();
    if (!usuario.trim() || !senha) return;
    setErro("");
    try {
      const r = await api<Resp & { saldo?: string | number }>("/api/comando/autenticar", json({ usuario: usuario.trim(), senha }));
      if (!r.ok) { setSaldo(null); falhar(r.error || "Falha ao autenticar na SMS Market."); return; }
      setSaldo(String(r.saldo));
    } catch (err) {
      falhar(mensagemDeErro(err));
    }
  };

  const gerar = async () => {
    setErro("");
    try {
      const { protocolo: _p, ...payload } = campos;
      const r = await api<Resp & { texto?: string }>("/api/comando/gerar", json(payload));
      setPreview(r.ok ? r.texto || "" : r.error || "Comando não implementado para este modelo.");
    } catch (err) {
      falhar(mensagemDeErro(err));
    }
  };

  const limpar = () => {
    setCampos((c) => ({ ...c, id: "", apn: "", loginapn: "", porta: "" }));
    setPreview(PREVIEW_VAZIO);
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(preview);
      setErro("");
      setResposta("Comando copiado para a área de transferência.");
    } catch (err) {
      falhar(`Não foi possível copiar: ${mensagemDeErro(err)}`);
    }
  };

  const enviar = async (conteudo: string, campanha: string, faltando: string) => {
    if (!numero.trim() || !conteudo) { falhar(faltando); return; }
    setErro("");
    try {
      const r = await api<Resp & { saldo?: string | number | null; resposta?: string }>("/api/comando/enviar",
        json({ numero: numero.trim(), conteudo, campaign_id: campanha }));
      if (!r.ok) { falhar(r.error || "Falha ao enviar SMS."); return; }
      if (r.saldo !== undefined && r.saldo !== null) setSaldo(String(r.saldo));
      setResposta(`Resposta: ${r.resposta}`);
    } catch (err) {
      falhar(mensagemDeErro(err));
    }
  };

  const escolherArquivo = async (file?: File) => {
    if (!file) return;
    setArquivoNome("Enviando...");
    const dados = new FormData();
    dados.append("arquivo", file);
    try {
      const r = await api<Resp & { file_id?: string; total_linhas?: number }>("/api/comando/upload-massa", { method: "POST", body: dados });
      if (!r.ok) { setArquivoNome(SEM_ARQUIVO); falhar(r.error || "Falha ao enviar arquivo."); return; }
      setFileId(r.file_id || null);
      setArquivoNome(`${file.name} (~${r.total_linhas} linhas)`);
    } catch (err) {
      setArquivoNome(SEM_ARQUIVO);
      falhar(mensagemDeErro(err));
    }
  };

  // O arquivo é consumido pelo servidor: para enviar de novo, novo upload.
  const fimDoEnvio = () => {
    setEnviandoMassa(false);
    setFileId(null);
    setArquivoNome(SEM_ARQUIVO);
    if (inputArquivo.current) inputArquivo.current.value = "";
  };

  const enviarMassa = async () => {
    if (!fileId) return;
    setEnviandoMassa(true);
    setErro("");
    setMassa({ pct: 0, status: "Iniciando...", log: [] });
    try {
      const r = await api<Resp & { job_id?: string }>("/api/comando/enviar-massa", json({ file_id: fileId, intervalo: intervalo || "5" }));
      if (!r.ok) throw new Error(r.error || "Falha ao iniciar envio em massa.");
      pararJob.current = acompanharJob(`/api/comando/enviar-massa/status/${r.job_id}`, {
        aoLogs: (linhas) => setMassa((m) => m && { ...m, log: [...m.log, ...linhas.map((texto) => ({ texto }))] }),
        aoProgresso: (job: Job) => setMassa((m) => m && {
          ...m, pct: pctJob(job), status: `Linha ${job.atual} de ${job.total} (sucessos: ${job.sucessos}, erros: ${job.erros})`,
        }),
        aoTerminar: (job) => {
          setMassa((m) => m && (job.status === "concluido"
            ? { ...m, log: [...m.log, { texto: `Concluído! Sucessos: ${job.sucessos} | Erros: ${job.erros}`, classe: "resumo-final" }] }
            : { ...m, status: textoFimJob(job), log: [...m.log, { texto: textoFimJob(job), classe: "resumo-final resumo-final-erro" }] }));
          if (job.status === "concluido" && job.saldo !== undefined && job.saldo !== null) setSaldo(String(job.saldo));
          fimDoEnvio();
        },
        aoFalharConsulta: (msg) => { falhar(msg); setEnviandoMassa(false); },
      });
    } catch (err) {
      falhar(mensagemDeErro(err));
      setEnviandoMassa(false);
    }
  };

  const campo = (rotulo: string, chave: "id" | "apn" | "loginapn" | "porta") => (
    <label className="campo-migracao">
      <span>{rotulo}</span>
      <input type="text" value={campos[chave]} onChange={(e) => mudar(chave)(e.target.value)} />
    </label>
  );

  return (
    <div className="comando-pagina">
      <form className="comando-auth-form" onSubmit={autenticar}>
        <span className="comando-auth-titulo">Autenticação</span>
        <label className="comando-auth-campo">Login:
          <input type="text" value={usuario} onChange={(e) => setUsuario(e.target.value)} />
        </label>
        <label className="comando-auth-campo">Senha:
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        <button type="submit" className="btn-primary btn-block">Autenticar</button>
        <span className={`status-pill ${saldo !== null ? "status-on" : "status-off"}`}>Saldo: {saldo ?? "-"}</span>
        <label className="comando-auth-campo comando-numero-campo">N° linha:
          <input type="text" placeholder="DDI+DDD+número" value={numero} onChange={(e) => setNumero(e.target.value)} />
        </label>
      </form>

      {erro && <p className="placeholder erro" role="alert">Erro: {erro}</p>}

      <div className="comando-colunas">
        <div className="comando-coluna">
          <div className="comando-secao">
            <h4>Comando gerado</h4>
            <div className="comando-grid">
              <label className="campo-migracao">
                <span>Modelo</span>
                <select value={campos.modelo} onChange={(e) => mudar("modelo")(e.target.value)}>
                  <option value="">Selecione o modelo...</option>
                  {MODELOS_RASTREADOR.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              <label className="campo-migracao">
                <span>Comando</span>
                <select value={campos.comando} onChange={(e) => mudar("comando")(e.target.value)}>
                  <option value="">Selecione o comando...</option>
                  {(COMANDOS_POR_MODELO[campos.modelo] || []).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="campo-migracao">
                <span>Protocolo</span>
                <select value={campos.protocolo} onChange={(e) => mudar("protocolo")(e.target.value)}>
                  <option value="TCP">TCP</option>
                  <option value="UDP">UDP</option>
                </select>
              </label>
              <label className="campo-migracao">
                <span>Operadora</span>
                <select value={campos.operadora} onChange={(e) => mudar("operadora")(e.target.value)}>
                  <option value="Vivo">Vivo</option>
                  <option value="Outras">Outras</option>
                </select>
              </label>
              {campo("ID/ESN", "id")}
              {campo("APN", "apn")}
              {campo("L/S APN", "loginapn")}
              {campo("Porta", "porta")}
            </div>
            <div className="comando-acoes-topo">
              <button type="button" className="btn-secondary" onClick={gerar}>Gerar</button>
              <button type="button" className="btn-secondary" onClick={limpar}>Limpar</button>
              <button type="button" className="btn-secondary" onClick={copiar}>Copiar</button>
            </div>
            <div className="comando-preview" aria-label="Comando gerado">{preview}</div>
            <div className="comando-envio-linha">
              <button type="button" className="btn-primary"
                onClick={() => enviar(preview === PREVIEW_VAZIO ? "" : preview, "Envio de comando pronto", "Gere o comando e informe o N° linha.")}>
                Enviar
              </button>
            </div>
          </div>
        </div>

        <div className="comando-coluna">
          <div className="comando-secao">
            <h4>Comando livre</h4>
            <div className="comando-envio-linha">
              <input type="text" placeholder="Texto do comando" aria-label="Texto do comando" value={livre} onChange={(e) => setLivre(e.target.value)} />
              <button type="button" className="btn-primary"
                onClick={() => enviar(livre, "Envio de comando livre", "Informe o texto e o N° linha.")}>Enviar</button>
            </div>
          </div>

          <div className="comando-secao">
            <h4>Envio em massa</h4>
            <p className="placeholder comando-massa-dica">Planilha: A) Comando, B) Telefone, C) Campanha.</p>
            <div className="comando-envio-linha comando-envio-coluna">
              <div className="comando-massa-arquivo-linha">
                <label htmlFor="comando-input-arquivo" className="file-label">Escolher Planilha</label>
                <input ref={inputArquivo} type="file" id="comando-input-arquivo" accept=".xlsx,.xls"
                  onChange={(e) => escolherArquivo(e.target.files?.[0])} />
                <input type="number" min="0" className="comando-intervalo-input" aria-label="Intervalo entre envios (segundos)"
                  value={intervalo} onChange={(e) => setIntervalo(e.target.value)} />
              </div>
              <span className="arquivo-nome">{arquivoNome}</span>
              <button type="button" className="btn-primary" disabled={!fileId || enviandoMassa} onClick={enviarMassa}>
                {enviandoMassa ? "Enviando..." : "Enviar"}
              </button>
            </div>
            {massa && (
              <div className="progresso-container">
                <div className="progresso-bar-bg"><div className="progresso-bar" style={{ width: `${massa.pct}%` }} /></div>
                <div className="progresso-info"><span>{massa.status}</span><span>{massa.pct}%</span></div>
              </div>
            )}
            <div className="comando-massa-log">
              {massa?.log.map((l, i) => <div key={i} className={l.classe || "log-linha"}>{l.texto}</div>)}
            </div>
          </div>

          <div className="comando-resposta">{resposta}</div>
        </div>
      </div>
    </div>
  );
}
