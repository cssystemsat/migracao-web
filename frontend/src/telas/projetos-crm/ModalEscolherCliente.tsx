import { useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { Modal } from "../../componentes/Modal";
import { clientesParaEscolha, textoClienteEscolha, type ClienteEscolha } from "./dados";

// "+ Novo projeto" do CRM → Projetos, 1º passo: escolher um cliente JÁ
// cadastrado (mesmo padrão do "+ Adicionar migração"; classes
// .adicionar-migracao-*). Fora os clientes em churn.

export function ModalEscolherCliente({ aoEscolher, aoFechar }: {
  aoEscolher: (c: ClienteEscolha) => void;
  aoFechar: () => void;
}) {
  const [clientes, setClientes] = useState<ClienteEscolha[] | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");

  useEffect(() => {
    let vivo = true;
    api<{ ok: boolean; error?: string; clientes?: ClienteEscolha[] }>("/api/clientes")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Erro ao carregar clientes.");
        setClientes((r.clientes || []).filter((c) => !c.em_churn));
      })
      .catch((e) => vivo && setErro(e instanceof ErroApi || e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, []);

  const filtrados = useMemo(() => clientesParaEscolha(clientes || [], busca), [clientes, busca]);

  return (
    <Modal titulo="Novo projeto" aoFechar={aoFechar} estreito>
      <p className="adicionar-migracao-ajuda">Escolha o cliente. Um cliente pode ter vários projetos ativos ao mesmo tempo.</p>
      <input type="search" className="adicionar-migracao-busca" placeholder="Buscar por nome ou IdCentral..."
        autoComplete="off" value={busca} onChange={(e) => setBusca(e.target.value)} data-autofoco
        aria-label="Buscar cliente" />
      <div className="adicionar-migracao-lista">
        {erro ? <p className="feed-erro" role="alert">{erro}</p>
          : !clientes ? <p className="placeholder">Carregando...</p>
          : !filtrados.length ? (
            <p className="placeholder">
              {busca.trim() ? "Nenhum cliente encontrado. O cliente precisa estar cadastrado." : "Nenhum cliente cadastrado."}
            </p>
          ) : filtrados.map((c) => (
            <button key={c.id} type="button" className="adicionar-migracao-item" onClick={() => aoEscolher(c)}>
              <span className="adicionar-migracao-item-textos">
                <strong>{c.cliente || "(sem nome)"}</strong>
                <span>{textoClienteEscolha(c)}</span>
              </span>
            </button>
          ))}
      </div>
    </Modal>
  );
}
