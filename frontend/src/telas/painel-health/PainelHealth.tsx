import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import { Botao } from "../../componentes/Botao";
import { PainelLateral } from "../../componentes/PainelLateral";
import { irParaFicha } from "../../acoesApp";

// Painel "Health Score da sua carteira" da coluna lateral do Meu painel
// (2026-12-09). Média = último score de origem "sistema" de cada cliente
// ativo da carteira do CSM logado (planilha fora); lista os piores ou os
// melhores. Rota: GET /api/meu-painel/health (health_sql.health_da_carteira).

export type Cor = "verde" | "ambar" | "vermelho";
export type ClienteHealth = {
  cliente_id: number; idcentral: string; cliente: string; fase: string; fase_rotulo: string;
  score: number; cor: Cor; data: string;
};
export type HealthCarteira = {
  media: number | null; cor_media: Cor | null; total_com_score: number; sem_score: number;
  piores: ClienteHealth[]; melhores: ClienteHealth[]; limites: { verde_min: number; ambar_min: number };
};

type Lado = "piores" | "melhores";
const LADOS: { valor: Lado; rotulo: string }[] = [
  { valor: "piores", rotulo: "Piores" },
  { valor: "melhores", rotulo: "Melhores" },
];

type Estado = { tipo: "carregando" } | { tipo: "erro" } | { tipo: "ok"; dados: HealthCarteira };

export function PainelHealth() {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const [tentativa, setTentativa] = useState(0);
  const [lado, setLado] = useState<Lado>("piores");

  useEffect(() => {
    let vivo = true;
    setEstado({ tipo: "carregando" });
    api<{ ok: boolean; error?: string } & HealthCarteira>("/api/meu-painel/health")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar.");
        setEstado({ tipo: "ok", dados: r });
      })
      .catch(() => vivo && setEstado({ tipo: "erro" }));
    return () => { vivo = false; };
  }, [tentativa]);

  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);
  const d = estado.tipo === "ok" ? estado.dados : null;
  const lista = d ? d[lado] : [];

  return (
    <PainelLateral titulo="Health Score da sua carteira" chaveRecolhido="healthPainelRecolhido"
      className="health-painel" resumo={() => d && d.media !== null && `média ${d.media}`}>
      {estado.tipo === "carregando" && (
        <div className="contatos-painel-skeleton-linhas" aria-busy="true" aria-label="Carregando">
          <div className="skeleton skeleton-linha" /><div className="skeleton skeleton-linha" /><div className="skeleton skeleton-linha" />
        </div>
      )}
      {estado.tipo === "erro" && (
        <div className="contatos-painel-erro">
          <p>Não foi possível carregar o Health Score.</p>
          <Botao papel="secondary" tamanho="sm" onClick={recarregar}>Tentar de novo</Botao>
        </div>
      )}
      {d && (d.media === null ? (
        <div className="contatos-painel-vazio">
          <span className="material-symbols-outlined" aria-hidden="true">monitor_heart</span>
          <strong>Ainda sem Health Score calculado para seus clientes</strong>
        </div>
      ) : (
        <>
          <div className="health-painel-media">
            <span className={`health-painel-media-num ${d.cor_media ?? ""}`}>{d.media}</span>
            <span className="health-painel-media-legenda">
              média de {d.total_com_score} {d.total_com_score === 1 ? "cliente" : "clientes"}
            </span>
          </div>
          <div className="fazer-hoje-filtros health-painel-lados" role="group" aria-label="Mostrar clientes">
            {LADOS.map((l) => (
              <button key={l.valor} type="button" className={`fazer-hoje-pilula${lado === l.valor ? " ativo" : ""}`}
                aria-pressed={lado === l.valor} onClick={() => setLado(l.valor)}>{l.rotulo}</button>
            ))}
          </div>
          <ul className="urs-queda-lista">
            {lista.map((c) => (
              <li key={c.cliente_id} className="urs-queda-item" data-cliente={c.cliente}>
                <div className="contatos-painel-linha1">
                  <button type="button" className="contatos-painel-nome" title={c.cliente}
                    onClick={() => irParaFicha(c.idcentral)}>{c.cliente}</button>
                  <span className={`health-painel-selo ${c.cor}`} title={`Health Score de ${c.data}`}>{c.score}</span>
                </div>
                <div className="contatos-painel-linha2">
                  <span className="contatos-painel-chip">{c.fase_rotulo}</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      ))}
      {d && d.sem_score > 0 && <p className="urs-queda-rodape">{d.sem_score} sem score</p>}
    </PainelLateral>
  );
}
