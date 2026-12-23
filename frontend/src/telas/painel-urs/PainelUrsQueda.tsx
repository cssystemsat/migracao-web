import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import { Botao } from "../../componentes/Botao";
import { PainelLateral } from "../../componentes/PainelLateral";
import { dataBr, ROTULO_GRUPO, type Grupo } from "../contatos/dados";
import { irParaFicha } from "../../acoesApp";

// Painel "Seus clientes com queda de URs" da coluna lateral do Dashboard
// inicial (2026-12-08). Carteira do usuário logado; queda = variação das URs
// atualizadas na janela (mesma medição do card de URs da Ficha e do fator
// queda_urs da urgência), da maior para a menor. Rota:
// GET /api/contatos/urs-queda (contatos_sql.urs_em_queda_do_responsavel).

export type ClienteQueda = {
  cliente_id: number; idcentral: string; cliente: string; grupo: Grupo;
  pct: number; inicio: number; fim: number; inicio_data: string; fim_data: string;
};
export type PainelQueda = { clientes: ClienteQueda[]; total: number; sem_medicao: number; janela_dias: number };

type Estado = { tipo: "carregando" } | { tipo: "erro" } | { tipo: "ok"; painel: PainelQueda };

function pctTexto(n: number) {
  return `${n < 0 ? "−" : "+"}${String(Math.abs(n)).replace(".", ",")}%`;
}

// Mesma régua do fator: queda de 20% ou mais = forte (vermelho).
function tomQueda(pct: number) {
  return pct <= -20 ? "forte" : "leve";
}

export function PainelUrsQueda({ responsavel }: { responsavel: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let vivo = true;
    setEstado({ tipo: "carregando" });
    api<{ ok: boolean; error?: string; painel: PainelQueda | null }>(
      `/api/contatos/urs-queda?${new URLSearchParams({ responsavel })}`)
      .then((r) => {
        if (!vivo) return;
        if (!r.ok || !r.painel) throw new Error(r.error || "Falha ao carregar.");
        setEstado({ tipo: "ok", painel: r.painel });
      })
      .catch(() => vivo && setEstado({ tipo: "erro" }));
    return () => { vivo = false; };
  }, [responsavel, tentativa]);

  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);
  const p = estado.tipo === "ok" ? estado.painel : null;

  return (
    <PainelLateral titulo="Seus clientes com queda de URs" chaveRecolhido="ursQuedaPainelRecolhido"
      className="urs-queda-painel" resumo={() => p && `${p.total} em queda`}>
      {estado.tipo === "carregando" && (
        <div className="contatos-painel-skeleton-linhas" aria-busy="true" aria-label="Carregando">
          <div className="skeleton skeleton-linha" /><div className="skeleton skeleton-linha" /><div className="skeleton skeleton-linha" />
        </div>
      )}
      {estado.tipo === "erro" && (
        <div className="contatos-painel-erro">
          <p>Não foi possível carregar as URs.</p>
          <Botao papel="secondary" tamanho="sm" onClick={recarregar}>Tentar de novo</Botao>
        </div>
      )}
      {p && (!p.clientes.length ? (
        <div className="contatos-painel-vazio">
          <span className="material-symbols-outlined" aria-hidden="true">check_circle</span>
          <strong>Nenhum cliente em queda</strong>
          <span className="contatos-painel-vazio-sub">Últimos {p.janela_dias} dias</span>
        </div>
      ) : (
        <ul className="urs-queda-lista">
          {p.clientes.map((c) => (
            <li key={c.cliente_id} className="urs-queda-item" data-cliente={c.cliente}>
              <div className="contatos-painel-linha1">
                <button type="button" className="contatos-painel-nome" title={c.cliente}
                  onClick={() => irParaFicha(c.idcentral)}>{c.cliente}</button>
                <span className={`urs-queda-pct queda-${tomQueda(c.pct)}`}>{pctTexto(c.pct)}</span>
              </div>
              <div className="contatos-painel-linha2">
                <span className="contatos-painel-chip">{ROTULO_GRUPO[c.grupo] || c.grupo}</span>
                <span className="contatos-painel-sub" title={`De ${dataBr(c.inicio_data)} a ${dataBr(c.fim_data)}`}>
                  {c.inicio} → {c.fim} URs atualizadas
                </span>
              </div>
            </li>
          ))}
        </ul>
      ))}
      {p && (
        <p className="urs-queda-rodape">
          Últimos {p.janela_dias} dias{p.total > p.clientes.length ? ` · mostrando ${p.clientes.length} de ${p.total}` : ""}
          {p.sem_medicao > 0 ? ` · ${p.sem_medicao} sem medição` : ""}
        </p>
      )}
    </PainelLateral>
  );
}
