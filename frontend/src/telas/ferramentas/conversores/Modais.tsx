import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { api } from "../../../api";
import { Modal } from "../../../componentes/Modal";
import { mensagemDeErro } from "../jobs";
import type { ConfigReferencias } from "./configs";
import { postarJson } from "./dados";

type Credencial = { id: string; nome: string; login: string; senha: string };

// Login da SSX do "Verificar na SSX" / "Importar via API". Chama o mesmo
// /api/login da Importação e Consulta (mesma sessão avulsa). O select de
// logins salvos só preenche os campos.
export function ModalLoginSsx({ texto, aoFechar, aoEntrar }: {
  texto: string;
  aoFechar: () => void;
  aoEntrar: (login: string, claims: unknown) => void;
}) {
  const [credenciais, setCredenciais] = useState<Credencial[]>([]);
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [entrando, setEntrando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    api<{ credenciais?: Credencial[] }>("/api/credenciais")
      .then((r) => setCredenciais(r.credenciais || []))
      .catch(() => setCredenciais([]));
  }, []);

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    if (!login.trim() || !senha) return;
    setEntrando(true);
    setErro("");
    try {
      const { dados } = await postarJson<{ claims?: unknown }>("/api/login", { login: login.trim(), senha });
      if (!dados.ok) throw new Error(dados.error || "Falha ao autenticar na SSX.");
      aoEntrar(login.trim(), dados.claims ?? null);
    } catch (err) {
      setErro(mensagemDeErro(err));
      setEntrando(false);
    }
  };

  return (
    <Modal titulo="Entrar na SSX" aoFechar={aoFechar} estreito>
      <p className="placeholder">{texto}</p>
      <form className="login-form" onSubmit={entrar}>
        <select className="select-credencial" aria-label="Login salvo" value="" onChange={(e) => {
          const c = credenciais.find((x) => x.id === e.target.value);
          if (c) { setLogin(c.login); setSenha(c.senha); }
        }}>
          <option value="">Login salvo...</option>
          {credenciais.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <input type="text" placeholder="Login" aria-label="Login" autoComplete="username" required value={login} onChange={(e) => setLogin(e.target.value)} />
        <input type="password" placeholder="Senha" aria-label="Senha" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        {erro && <p className="placeholder" style={{ color: "var(--crm-perigo-text)" }} role="alert">Erro: {erro}</p>}
        <button type="submit" className="btn-primary btn-block" disabled={entrando}>{entrando ? "Entrando..." : "Entrar"}</button>
      </form>
    </Modal>
  );
}

export type ItemReferencia = { valor: string; cadastrado?: boolean };

// Valores usados na planilha (sempre, sem login); "Verificar cadastro na SSX"
// troca pelas listas da SSX, com ✓ (cadastrado) e ⚠ (falta cadastrar).
export function ModalReferencias({ config, listas, verificado, verificando, aoVerificar, aoFechar }: {
  config: ConfigReferencias;
  listas: ItemReferencia[][];
  verificado: boolean;
  verificando: boolean;
  aoVerificar: () => void;
  aoFechar: () => void;
}) {
  return (
    <Modal titulo={config.titulo} aoFechar={aoFechar} focarCampo={false}>
      <div className="convvei-templates-topo">
        <p className="placeholder">{verificado ? "⚠ em vermelho = falta cadastrar na SSX; ✓ = já cadastrado." : config.legendaInicial}</p>
        <button type="button" className="btn-primary" disabled={verificando} onClick={aoVerificar}>
          {verificando ? "Verificando..." : "Verificar cadastro na SSX"}
        </button>
      </div>
      <div className="convvei-templates-colunas">
        {config.listas.map((l, i) => (
          <div key={l.chave} className="convvei-templates-coluna">
            <h4>{l.titulo}</h4>
            <ul className="convvei-templates-lista" aria-label={l.titulo}>
              {(listas[i] || []).map(({ valor, cadastrado }) => (
                <li key={valor} className={cadastrado === false ? "convvei-templates-faltando" : undefined}
                  title={cadastrado === false ? "Falta cadastrar na SSX" : cadastrado ? "Já cadastrado na SSX" : undefined}>
                  {cadastrado === false ? `⚠ ${valor}` : cadastrado ? `✓ ${valor}` : valor}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export type EscolhaBaixar = "sem-erros" | "com-erros" | "cancelar";

// Aviso antes de baixar quando há linha com erro. Mesmo visual do pop-up
// antigo (.modal-aviso-erro, static/css), que o Conversor KML também usa.
export function AvisoBaixarComErro({ titulo, texto, aoEscolher, rotuloValidos = "Baixar só os válidos" }: {
  titulo: string; texto: string; aoEscolher: (e: EscolhaBaixar) => void; rotuloValidos?: string;
}) {
  const id = useId();
  const principal = useRef<HTMLButtonElement>(null);
  const escolher = useRef(aoEscolher);
  escolher.current = aoEscolher;
  useEffect(() => {
    principal.current?.focus();
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape") escolher.current("cancelar"); };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, []);
  return createPortal(
    <div className="overlay">
      <div className="modal modal-aviso-erro" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-titulo`} aria-describedby={`${id}-texto`}>
        <div className="modal-aviso-erro-corpo">
          <span className="modal-aviso-erro-icone" aria-hidden="true">!</span>
          <div>
            <h3 id={`${id}-titulo`} className="modal-aviso-erro-titulo">{titulo}</h3>
            <p id={`${id}-texto`} className="modal-aviso-erro-texto">{texto}</p>
          </div>
        </div>
        <div className="modal-aviso-erro-acoes">
          <button ref={principal} type="button" className="btn-primary" onClick={() => aoEscolher("sem-erros")}>{rotuloValidos}</button>
          <button type="button" className="btn-danger-outline" onClick={() => aoEscolher("com-erros")}>Baixar tudo mesmo assim</button>
          <button type="button" className="btn-secondary" onClick={() => aoEscolher("cancelar")}>Cancelar</button>
        </div>
        <button type="button" className="modal-aviso-erro-fechar" aria-label="Fechar" onClick={() => aoEscolher("cancelar")}>✕</button>
      </div>
    </div>,
    document.body,
  );
}
