import { useState, type FormEvent } from "react";
import { Botao } from "../../../componentes/Botao";
import { Modal } from "../../../componentes/Modal";
import { ArvoreAbas } from "../ArvoreAbas";
import { json, mensagem, pedir } from "../dados";
import { abasDePermissoes, areasDaEquipe, permissoesDeAbas, plural, type Permissoes } from "../permissoes";

// Criar/editar/duplicar template de perfil de acesso. A árvore de abas é a
// mesma do modal de usuário (ArvoreAbas).
export type PerfilAcesso = {
  id: number; nome: string; area?: string | null; descricao?: string; permissoes: Permissoes;
  n_abas: number; n_usuarios: number; usuarios?: { nome: string; personalizado?: boolean }[];
};

export function ModalPerfilAcesso({ perfil, duplicar = false, aoFechar, aoSalvar }: {
  perfil: PerfilAcesso | null; duplicar?: boolean; aoFechar: () => void; aoSalvar: (editou: boolean) => void;
}) {
  const editando = perfil && !duplicar ? perfil : null;
  const [nome, setNome] = useState(perfil ? (duplicar ? `${perfil.nome} (cópia)` : perfil.nome) : "");
  const [area, setArea] = useState(perfil?.area || "");
  const [descricao, setDescricao] = useState(perfil?.descricao || "");
  const [abas, setAbas] = useState<Set<string>>(() => abasDePermissoes(perfil?.permissoes));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const salvar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!nome.trim()) { setErro("Informe o nome do template."); return; }
    // Quem é personalizado "baseado em" este template não muda com ele.
    const seguindo = editando ? (editando.usuarios || []).filter((u) => !u.personalizado).length : 0;
    if (seguindo && !window.confirm(`Isso muda o acesso de ${plural(seguindo, "usuário", "usuários")}. Continuar?`)) return;
    setSalvando(true);
    try {
      await pedir(editando ? `/api/perfis-acesso/${editando.id}` : "/api/perfis-acesso",
        json(editando ? "PUT" : "POST", { nome: nome.trim(), area: area || null, descricao: descricao.trim(), permissoes: permissoesDeAbas(abas) }),
        "Falha ao salvar.");
      aoSalvar(!!editando);
    } catch (e) {
      setErro(mensagem(e));
      setSalvando(false);
    }
  };

  return (
    <Modal titulo={editando ? "Editar perfil de acesso" : "Criar perfil de acesso"} aoFechar={aoFechar} className="perfil-acesso-modal">
      <form className="perfil-acesso-form" onSubmit={salvar} noValidate>
        {erro ? <p className="perfil-acesso-erro" role="alert">{erro}</p> : null}
        <div className="usuario-grade">
          <label className="usuario-campo"><span>Nome</span>
            <input type="text" maxLength={120} placeholder="Ex.: CS - Ongoing" value={nome} onChange={(e) => setNome(e.target.value)} data-autofoco />
          </label>
          <label className="usuario-campo"><span>Área (opcional)</span>
            <select value={area} onChange={(e) => setArea(e.target.value)} title="Só organiza e sugere o template ao criar um usuário dessa área">
              <option value="">Nenhuma</option>
              {areasDaEquipe().map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label className="usuario-campo usuario-campo-largo"><span>Descrição (opcional)</span>
            <input type="text" maxLength={300} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          </label>
        </div>
        <section className="usuario-secao">
          <h4 className="usuario-secao-titulo">Abas deste template</h4>
          <ArvoreAbas marcadas={abas} aoMudar={setAbas} />
        </section>
        <div className="usuario-modal-rodape">
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao type="submit" papel="primary" carregando={salvando}>Salvar template</Botao>
        </div>
      </form>
    </Modal>
  );
}
