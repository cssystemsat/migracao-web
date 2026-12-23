import { useState, type FormEvent } from "react";
import { api } from "../../../api";
import { Modal } from "../../../componentes/Modal";
import { Tabela, type Coluna } from "../../../componentes/Tabela";
import type { OrdemTabela } from "../../../componentes/tabela/ordenacao";
import { postarJson } from "../conversores/dados";
import { mensagemDeErro } from "../jobs";

// "Logins salvos" da Área de Importação e Consulta (só admin abre). Login de
// origem "cliente" vem da Ficha e só se edita/exclui por lá.

export type Credencial = { id: string; nome: string; login: string; senha: string; origem?: string };

export const carregarCredenciais = () =>
  api<{ credenciais?: Credencial[] }>("/api/credenciais").then((r) => r.credenciais || []);

const VAZIO = { nome: "", login: "", senha: "" };

export function ModalCredenciais({ credenciais, aoRecarregar, aoUsar, aoFechar }: {
  credenciais: readonly Credencial[];
  aoRecarregar: () => Promise<void>;
  aoUsar: (c: Credencial) => void;
  aoFechar: () => void;
}) {
  const [form, setForm] = useState(VAZIO);
  const [editando, setEditando] = useState<string | null>(null);
  const [visiveis, setVisiveis] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState("");
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);

  const cancelarEdicao = () => {
    setForm(VAZIO);
    setEditando(null);
  };

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const corpo = { nome: form.nome.trim(), login: form.login.trim(), senha: form.senha };
    if (!corpo.nome || !corpo.login || !corpo.senha) return;
    setErro("");
    try {
      const resp = editando
        ? await api<{ ok: boolean; error?: string }>(`/api/credenciais/${editando}`, {
          method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
        })
        : (await postarJson("/api/credenciais", corpo)).dados;
      if (!resp.ok) throw new Error(resp.error || "Falha ao salvar login.");
      cancelarEdicao();
      await aoRecarregar();
    } catch (err) {
      setErro(mensagemDeErro(err));
    }
  };

  const excluir = async (c: Credencial) => {
    if (!window.confirm("Remover este login salvo?")) return;
    setErro("");
    try {
      const resp = await api<{ ok: boolean; error?: string }>(`/api/credenciais/${c.id}`, { method: "DELETE" });
      if (!resp.ok) throw new Error(resp.error || "Falha ao excluir.");
      await aoRecarregar();
    } catch (err) {
      setErro(mensagemDeErro(err));
    }
  };

  const alternarSenha = (id: string) => setVisiveis((s) => {
    const novo = new Set(s);
    if (novo.has(id)) novo.delete(id); else novo.add(id);
    return novo;
  });

  const colunas: Coluna<Credencial>[] = [
    {
      id: "nome", rotulo: "Nome", valor: (c) => c.nome,
      celula: (c) => (
        <>
          {c.nome}
          {c.origem === "cliente" && <span className="tag-momento" title="Cadastrada na configuração do cliente (Ficha) — edite por lá."> cliente</span>}
        </>
      ),
    },
    { id: "login", rotulo: "Login", valor: (c) => c.login },
    {
      id: "senha", rotulo: "Senha", ordenavel: false,
      celula: (c) => (
        <button type="button" className="btn-link-inline senha-mascarada" title="Clique para mostrar/ocultar" aria-label={`Mostrar/ocultar senha de ${c.nome}`}
          onClick={() => alternarSenha(c.id)}>
          {visiveis.has(c.id) ? c.senha : "••••••"}
        </button>
      ),
    },
  ];

  return (
    <Modal titulo="Logins salvos" aoFechar={aoFechar} focarCampo={false}>
      <div className="lista-credenciais">
        <Tabela linhas={credenciais} colunas={colunas} chave={(c) => c.id} ordem={ordem} aoOrdenar={setOrdem} densa
          className="tabela-credenciais" vazio="Nenhum login salvo ainda."
          acao={(c) => (
            <div className="acoes-credencial">
              <button type="button" onClick={() => aoUsar(c)}>Usar</button>
              {c.origem !== "cliente" && (
                <>
                  <button type="button" className="btn-secondary" onClick={() => {
                    setForm({ nome: c.nome, login: c.login, senha: c.senha });
                    setEditando(c.id);
                  }}>Editar</button>
                  <button type="button" className="btn-secondary" onClick={() => excluir(c)}>Excluir</button>
                </>
              )}
            </div>
          )} />
      </div>
      {erro && <p className="placeholder" style={{ color: "var(--crm-perigo-text)" }} role="alert">Erro: {erro}</p>}
      <h4 className="form-credencial-titulo">Adicionar / editar login</h4>
      <form className="form-credencial" onSubmit={salvar}>
        <input type="text" placeholder="Nome do cliente" aria-label="Nome do cliente" required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
        <input type="text" placeholder="Login" aria-label="Login do login salvo" required value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} />
        <input type="password" placeholder="Senha" aria-label="Senha do login salvo" required value={form.senha} onChange={(e) => setForm({ ...form, senha: e.target.value })} />
        <div className="form-credencial-botoes">
          <button type="submit" className="btn-primary">{editando ? "Salvar edição" : "Adicionar"}</button>
          {editando && <button type="button" className="btn-secondary" onClick={cancelarEdicao}>Cancelar edição</button>}
        </div>
      </form>
    </Modal>
  );
}
