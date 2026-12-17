import { useEffect, useState } from "react";
import { IconeEngrenagem } from "../../componentes/IconeEngrenagem";
import { PainelTarefas } from "../../tarefas/PainelTarefas";
import { AvatarConta } from "./AvatarConta";
import { buscarPerfil, CARGO_POR_PERFIL, perfilAtual, tituloConta, type PerfilProprio } from "./dados";
import { ModalMinhaConta } from "./ModalMinhaConta";

// Hub "Minha conta" (/minha-conta): cabeçalho com foto, nome e cargo,
// engrenagem que abre "Editar minha conta" e o painel de tarefas (modo
// "minha-conta": Minhas tarefas e Tarefas delegadas).
export function TelaMinhaConta({ loginInicial = "" }: { loginInicial?: string }) {
  const [perfil, setPerfil] = useState<PerfilProprio | null>(null);
  const [erro, setErro] = useState("");
  const [editando, setEditando] = useState(false);

  useEffect(() => {
    let ativo = true;
    buscarPerfil()
      .then((d) => { if (ativo && d.ok) setPerfil(d.perfil); })
      .catch((e) => { if (ativo) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { ativo = false; };
  }, []);

  return (
    <>
      <div className="minha-conta-cabecalho">
        <div className="minha-conta-identificacao">
          <div className="minha-conta-avatar-hub" title="Foto de perfil"><AvatarConta foto={perfil?.foto || ""} tamanho={21} /></div>
          <div>
            <h2 className="conteudo-titulo">{perfil ? tituloConta(perfil) : loginInicial}</h2>
            <p className="minha-conta-cargo">{CARGO_POR_PERFIL[perfilAtual()] || "Analista"}</p>
          </div>
        </div>
        <button type="button" className="btn-engrenagem-pagina" title="Configurações da conta" aria-label="Editar minha conta"
          disabled={!perfil} onClick={() => setEditando(true)}>
          <IconeEngrenagem />
        </button>
      </div>

      {erro ? <p className="placeholder erro" role="alert">{erro}</p> : null}
      {perfil?.aniversario_hoje ? <p className="minha-conta-aniversario-banner">🎉 Feliz aniversário! A equipe te deseja um ótimo dia.</p> : null}

      <div className="minha-conta-hub">
        <div className="minha-conta-visao-geral">
          <p className="placeholder">Em breve: visão geral com informações e indicadores do dia a dia.</p>
        </div>
        <div><PainelTarefas modo="minha-conta" /></div>
      </div>

      {editando && perfil ? <ModalMinhaConta perfil={perfil} aoFechar={() => setEditando(false)} aoMudar={setPerfil} /> : null}
    </>
  );
}
