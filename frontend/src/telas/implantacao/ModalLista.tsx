import { useEffect, useState } from "react";
import { api, ErroApi } from "../../api";
import { Modal } from "../../componentes/Modal";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { irParaFicha } from "../../acoesApp";

// Lista de detalhamento dos Dashboards de Implantação (antes os modais
// "objetivo-clientes" e "impedimentos-lista" do static/js/dashboard.js): busca
// a rota ao abrir e mostra uma Tabela; clicar na linha fecha e abre a Ficha.

export type DefLista<T> = {
  titulo: string;
  url: string;
  chave: string; // campo da resposta com as linhas
  colunas: Coluna<T>[];
  vazio?: string;
};

type Linha = { idcentral?: string | null };

export function ModalLista<T extends Linha>({ def, aoFechar }: { def: DefLista<T>; aoFechar: () => void }) {
  // __i: chave estável da linha (a rota não traz id único em todas as listas).
  const [linhas, setLinhas] = useState<(T & { __i: number })[] | null>(null);
  const [erro, setErro] = useState("");
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);

  useEffect(() => {
    let vivo = true;
    api<Record<string, unknown> & { ok: boolean; error?: string }>(def.url)
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar.");
        setLinhas(((r[def.chave] as T[]) || []).map((l, i) => ({ ...l, __i: i })));
      })
      .catch((e) => vivo && setErro(e instanceof ErroApi || e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, [def.url, def.chave]);

  const abrir = (l: T) => {
    if (!l.idcentral) return;
    aoFechar();
    irParaFicha(l.idcentral);
  };

  return (
    <Modal titulo={def.titulo} aoFechar={aoFechar} className="modal-implantados" focarCampo={false}>
      {erro ? <p className="placeholder erro">{erro}</p>
        : linhas === null ? <p className="placeholder">Carregando...</p>
        : (
          <Tabela<T & { __i: number }> linhas={linhas} colunas={def.colunas} chave={(l) => String(l.__i)}
            ordem={ordem} aoOrdenar={setOrdem} aoClicarLinha={abrir} tituloLinha="Abrir a ficha do cliente"
            vazio={def.vazio ?? "Nenhum registro encontrado."} />
        )}
    </Modal>
  );
}
