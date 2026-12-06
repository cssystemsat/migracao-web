import { useEffect, useState } from "react";
import { api } from "../api";

// Tela de teste da Fase 2 (fundação React): prova que a ilha monta pelo
// roteador atual, usa o visual do style.css e consome uma rota /api existente.
// Fica em /ferramentas/teste-react, sem card nem botão — quem usa o sistema
// não chega nela.

type RespostaPresenca = { ok: boolean; online?: string[]; error?: string };

export function TelaTesteReact() {
  const [online, setOnline] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    api<RespostaPresenca>("/api/presenca")
      .then((d) => {
        if (!ativo) return;
        if (d.ok) setOnline((d.online ?? []).length);
        else setErro(d.error || "Falha ao carregar.");
      })
      .catch((e: unknown) => {
        if (ativo) setErro(e instanceof Error ? e.message : String(e));
      });
    return () => {
      ativo = false;
    };
  }, []);

  return (
    <div className="dashboard-tiles">
      <div className="stat-tile">
        <div className="stat-tile-label">Usuários online (tela de teste React)</div>
        <div className="stat-tile-valor">{erro ? "—" : online === null ? "…" : online}</div>
        {erro && <div className="stat-tile-sub">{erro}</div>}
      </div>
    </div>
  );
}
