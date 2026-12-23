import { useEffect, useRef, useState } from "react";
import { abrirAvulso } from "../../../ilhas";
import { Modal } from "../../../componentes/Modal";
import { montarEmailBoasVindas, trocarEmailNoCorpo } from "./emailBoasVindas";

// Modal "E-mail de boas-vindas" (antes templates/modais/email-boas-vindas.html
// + ficha-abas.js). Abre sempre com o texto padrão; o e-mail digitado entra
// nas linhas de login sem apagar o que já foi editado; "Copiar" leva
// "Assunto: …" + mensagem para a área de transferência.

export function ModalEmailBoasVindas({ nomeUsuario, aoFechar }: { nomeUsuario: string; aoFechar: () => void }) {
  const [inicial] = useState(() => montarEmailBoasVindas("", nomeUsuario));
  const [email, setEmail] = useState("");
  const [assunto, setAssunto] = useState(inicial.assunto);
  const [corpo, setCorpo] = useState(inicial.corpo);
  const [copiado, setCopiado] = useState(false);
  const relogio = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(relogio.current), []);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(`Assunto: ${assunto}\n\n${corpo}`);
      setCopiado(true);
      window.clearTimeout(relogio.current);
      relogio.current = window.setTimeout(() => setCopiado(false), 1500);
    } catch (err) {
      alert(`Não foi possível copiar: ${String(err)}`);
    }
  }

  return (
    <Modal titulo="E-mail de boas-vindas" aoFechar={aoFechar}>
      <div className="form-migracao">
        <label className="campo-migracao">
          <span>E-mail do cliente (login na plataforma)</span>
          <input type="email" data-autofoco placeholder="Preencha para substituir EMAIL DO CLIENTE no texto" value={email}
            onChange={(e) => { setEmail(e.target.value); setCorpo((c) => trocarEmailNoCorpo(c, e.target.value)); }} />
        </label>
        <label className="campo-migracao">
          <span>Assunto</span>
          <input type="text" value={assunto} onChange={(e) => setAssunto(e.target.value)} />
        </label>
        <label className="campo-migracao">
          <span>Mensagem</span>
          <textarea rows={14} value={corpo} onChange={(e) => setCorpo(e.target.value)} />
        </label>
        <button type="button" className="btn-primary" onClick={copiar}>{copiado ? "Copiado ✓" : "Copiar"}</button>
      </div>
    </Modal>
  );
}

// O nome de quem está logado é o Responsável (CS) ligado ao login, que o
// servidor expõe no body da página.
export function abrirEmailBoasVindas() {
  const nome = document.body.dataset.usuarioResponsavel || "";
  abrirAvulso((fechar) => <ModalEmailBoasVindas nomeUsuario={nome} aoFechar={fechar} />);
}
