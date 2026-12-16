import { flagApi } from "./api";
import type { UsuarioOpcao } from "./detalhe/tipos";

// Pessoas da flag (acompanhantes e notificar no detalhe; acompanhantes na
// nova flag): lista de usuários buscada uma vez por página e a grade de
// checkboxes (.flag-usuarios-lista, crm.css).

let cache: UsuarioOpcao[] | null = null;
export async function carregarPessoas() {
  if (!cache) cache = (await flagApi("/api/app-usuarios/opcoes")).usuarios || [];
  return cache;
}
export function limparCachePessoas() {
  cache = null;
}

export function ListaPessoas({ usuarios, marcados, aoMudar }: {
  usuarios: UsuarioOpcao[];
  marcados: Set<string>;
  aoMudar: (marcados: Set<string>) => void;
}) {
  return (
    <div className="flag-usuarios-lista">
      {usuarios.length ? usuarios.map((u) => (
        <label key={u.id} className="flag-usuario-opcao">
          <input type="checkbox" checked={marcados.has(u.id)} onChange={(e) => {
            const novo = new Set(marcados);
            if (e.target.checked) novo.add(u.id); else novo.delete(u.id);
            aoMudar(novo);
          }} /> {u.nome || "(sem nome)"}
        </label>
      )) : <p className="flags-vazio">Nenhum usuário.</p>}
    </div>
  );
}
