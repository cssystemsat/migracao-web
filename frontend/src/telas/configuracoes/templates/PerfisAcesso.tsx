import { useCallback, useEffect, useState } from "react";
import { Botao } from "../../../componentes/Botao";
import { api } from "../../../api";
import { mensagem, pedir } from "../dados";
import { plural } from "../permissoes";
import { ModalPerfilAcesso, type PerfilAcesso } from "./ModalPerfilAcesso";

// Templates → Perfis de acesso: quais abas do menu cada grupo vê
// (GET/POST/PUT/DELETE /api/perfis-acesso).
const chip = (texto: string, titulo?: string) => <span className="objetivo-template-prazo-chip" title={titulo || undefined}>{texto}</span>;

export function PerfisAcesso() {
  const [perfis, setPerfis] = useState<PerfilAcesso[] | null>(null);
  const [msg, setMsg] = useState<{ texto: string; erro: boolean } | null>(null);
  const [modal, setModal] = useState<{ perfil: PerfilAcesso | null; duplicar?: boolean } | null>(null);

  const carregar = useCallback(async () => {
    try {
      const d = await pedir<{ templates: PerfilAcesso[] }>("/api/perfis-acesso", undefined, "Falha ao carregar perfis de acesso.");
      setPerfis(d.templates || []);
    } catch (e) {
      setMsg({ texto: mensagem(e), erro: true });
      setPerfis([]);
    }
  }, []);

  useEffect(() => { void carregar(); }, [carregar]);

  const excluir = async (p: PerfilAcesso) => {
    if (!window.confirm(`Excluir o perfil de acesso "${p.nome}"?`)) return;
    try {
      const d = await api<{ ok: boolean; error?: string; usuarios?: { nome: string }[] }>(`/api/perfis-acesso/${p.id}`, { method: "DELETE" });
      if (!d.ok && d.usuarios) {
        setMsg({ texto: `${d.error} Usam este template: ${d.usuarios.map((u) => u.nome).join(", ")}.`, erro: true });
        return;
      }
      if (!d.ok) { setMsg({ texto: d.error || "Falha ao excluir.", erro: true }); return; }
      setPerfis((ps) => (ps ?? []).filter((x) => x.id !== p.id));
      setMsg({ texto: "Perfil de acesso excluído.", erro: false });
    } catch (e) {
      setMsg({ texto: mensagem(e), erro: true });
    }
  };

  const salvo = async (editou: boolean) => {
    setModal(null);
    await carregar();
    setMsg({ texto: editou ? "Perfil de acesso salvo." : "Perfil de acesso criado.", erro: false });
  };

  return (
    <div className="config-templates-sub">
      <div className="objetivos-templates-cabecalho">
        <div>
          <h3>Perfis de acesso</h3>
          <p className="placeholder">Quais abas do menu cada grupo de usuários vê. Mudar um template muda o acesso de todos que seguem ele.</p>
        </div>
        <Botao papel="primary" onClick={() => setModal({ perfil: null })}>Criar perfil de acesso</Botao>
      </div>
      {msg ? <p className={`placeholder${msg.erro ? " erro" : ""}`} role="status">{msg.texto}</p> : null}
      <div className="objetivos-templates-lista">
        {!perfis ? <p className="placeholder">Carregando perfis de acesso...</p> : null}
        {perfis && !perfis.length && !msg?.erro ? <p className="placeholder">Nenhum perfil de acesso cadastrado. Usuário sem template vê todas as abas.</p> : null}
        {(perfis ?? []).map((p) => (
          <article key={p.id} className="objetivo-template-card">
            <div className="objetivo-template-card-cabecalho">
              <strong>
                {p.nome}
                {p.area ? chip(p.area, "Área") : null}
                {chip(plural(p.n_abas, "aba", "abas"))}
                {chip(plural(p.n_usuarios, "usuário", "usuários"),
                  (p.usuarios || []).map((u) => u.nome + (u.personalizado ? " (personalizado)" : "")).join(", "))}
              </strong>
              <div>
                <Botao onClick={() => setModal({ perfil: p })}>Editar</Botao>
                <Botao onClick={() => setModal({ perfil: p, duplicar: true })}>Duplicar</Botao>
                <Botao onClick={() => excluir(p)}>Excluir</Botao>
              </div>
            </div>
            {p.descricao ? <p className="placeholder perfil-acesso-card-desc">{p.descricao}</p> : null}
          </article>
        ))}
      </div>
      {modal ? <ModalPerfilAcesso perfil={modal.perfil} duplicar={modal.duplicar} aoFechar={() => setModal(null)} aoSalvar={salvo} /> : null}
    </div>
  );
}
