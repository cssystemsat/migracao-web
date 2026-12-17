import { useState, type FormEvent } from "react";
import { api } from "../../api";
import { Botao } from "../../componentes/Botao";
import { Modal } from "../../componentes/Modal";
import { json, mensagem } from "../configuracoes/dados";
import type { Resposta } from "./dados";

// Troca da própria senha. Senha provisória não passa por aqui: a troca é
// obrigatória em /trocar-senha, antes de entrar (trocar_senha_app, app.py).
export function ModalMinhaSenha({ aoFechar }: { aoFechar: () => void }) {
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [msg, setMsg] = useState<{ texto: string; erro: boolean } | null>(null);
  const [salvando, setSalvando] = useState(false);

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setSalvando(true);
    try {
      const d = await api<Resposta>("/api/app-usuario/senha", json("POST", { senha_atual: atual, senha_nova: nova }));
      if (!d.ok) { setMsg({ texto: d.error || "Falha ao trocar senha.", erro: true }); return; }
      setAtual("");
      setNova("");
      setMsg({ texto: "Senha alterada com sucesso.", erro: false });
    } catch (err) {
      setMsg({ texto: mensagem(err), erro: true });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal titulo="Minha senha" aoFechar={aoFechar} estreito>
      <form className="form-credencial" onSubmit={salvar}>
        <input type="password" placeholder="Senha atual" aria-label="Senha atual" required value={atual} onChange={(e) => setAtual(e.target.value)} />
        <input type="password" placeholder="Nova senha" aria-label="Nova senha" required value={nova} onChange={(e) => setNova(e.target.value)} />
        <div className="form-credencial-botoes">
          <Botao papel="primary" type="submit" carregando={salvando}>Salvar</Botao>
        </div>
      </form>
      {msg ? <p className={`placeholder${msg.erro ? " erro" : ""}`} role="status">{msg.texto}</p> : null}
    </Modal>
  );
}
