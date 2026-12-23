import { useState, type FormEvent } from "react";
import { abrirAvulso } from "../../ilhas";
import { Modal } from "../../componentes/Modal";
import { BarraConfigFicha, CLASSE_COM_BARRA, type AbaConfigFicha, type LateralConfigFicha } from "./BarraConfigFicha";

// "Credencial SSX do cliente" em React (antes templates/modais/
// ficha-credencial.html + ficha.js). Só o cadastro (login/senha, admin):
// usar a credencial é na Central de Importação SSX. Aberto pela engrenagem
// da Ficha (com a barra lateral) e pelo card da aba Informações.

export type PropsCredencialFicha = {
  idcentral: string;
  loginAtual: string;
  lateral: LateralConfigFicha | null;
  acoes: {
    // Depois de salvar: recarrega a Ficha.
    salvo: () => Promise<void> | void;
    trocarAba: (aba: AbaConfigFicha) => void;
    fechado: () => void;
  };
};

export function ModalCredencialFicha({ props, aoFechar }: { props: PropsCredencialFicha; aoFechar: () => void }) {
  const [login, setLogin] = useState(props.loginAtual || "");
  const [senha, setSenha] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    setSalvando(true);
    try {
      const resp = await fetch(`/api/ficha/${encodeURIComponent(props.idcentral)}/credencial`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: login.trim(), senha }),
      });
      const data = await resp.json().catch(() => ({ ok: false, error: `HTTP ${resp.status}` }));
      if (!data.ok) { alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`); return; }
      aoFechar();
      await props.acoes.salvo();
    } catch (err) {
      alert(`Erro ao salvar: ${String(err)}`);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal titulo="Credencial SSX do cliente" aoFechar={aoFechar} className={props.lateral ? CLASSE_COM_BARRA : undefined}
      lateral={props.lateral ? <BarraConfigFicha ativa="credenciais" lateral={props.lateral} trocar={props.acoes.trocarAba} /> : null}>
      <form className="form-migracao" onSubmit={salvar}>
        <label className="campo-migracao">
          <span>Login</span>
          <input type="text" required value={login} onChange={(e) => setLogin(e.target.value)} />
        </label>
        <label className="campo-migracao">
          <span>Senha</span>
          <input type="password" placeholder="Deixe em branco pra manter a senha salva" autoComplete="new-password"
            value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        <button type="submit" className="btn-primary" disabled={salvando}>Salvar</button>
      </form>
    </Modal>
  );
}

let fecharAberto: (() => void) | null = null;

export function abrirModalCredencialFicha(props: PropsCredencialFicha) {
  fecharAberto?.();
  const fechar = abrirAvulso((fecharRaiz) => (
    <ModalCredencialFicha props={props} aoFechar={() => {
      if (fecharAberto === fechar) fecharAberto = null;
      fecharRaiz();
      props.acoes.fechado();
    }} />
  ));
  fecharAberto = fechar;
}

// Fecha sem avisar (troca de painel pela barra lateral).
export function fecharModalCredencialFicha() {
  const f = fecharAberto;
  fecharAberto = null;
  f?.();
}
