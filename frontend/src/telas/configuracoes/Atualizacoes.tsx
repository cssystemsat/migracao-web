import { useEffect, useState } from "react";
import { dataBr, mensagem, pedir } from "./dados";

// Configurações → Últimas atualizações: atualizacoes.json (GET /api/atualizacoes).
type Atualizacao = { data: string; titulo: string; itens: string[] };

export function Atualizacoes() {
  const [lista, setLista] = useState<Atualizacao[] | null>(null);
  const [status, setStatus] = useState("Carregando…");

  useEffect(() => {
    let vivo = true;
    pedir<{ atualizacoes: Atualizacao[] }>("/api/atualizacoes")
      .then((d) => {
        if (!vivo) return;
        setLista(d.atualizacoes);
        setStatus(d.atualizacoes.length ? "" : "Nenhuma atualização registrada.");
      })
      .catch((e) => { if (vivo) setStatus(mensagem(e)); });
    return () => { vivo = false; };
  }, []);

  return (
    <div className="ficha-painel">
      <h3>Últimas atualizações</h3>
      <p className="placeholder">O que mudou no sistema em cada publicação, da mais recente para a mais antiga.</p>
      <p className="placeholder" role="status">{status}</p>
      <ol className="atualizacoes-lista">
        {(lista ?? []).map((a, i) => (
          <li key={i} className="atualizacao-item">
            <div className="atualizacao-topo">
              <time className="atualizacao-data" dateTime={a.data}>{dataBr(a.data)}</time>
              <h4 className="atualizacao-titulo">{a.titulo}</h4>
            </div>
            {a.itens.length ? <ul className="atualizacao-itens">{a.itens.map((t, j) => <li key={j}>{t}</li>)}</ul> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
