import { useEffect, useState } from "react";
import { api } from "../../api";
import { BarraDistribuicao, RankingSimples, StatTile } from "../../componentes/Painel";
import {
  ABAS_MAPA, ESTAGIO_CORES, ESTAGIO_LABELS, ESTAGIO_ORDEM, faseExibida, formatarMoedaBRL, ranking, resumoMapa,
  type AbaMapa, type RespostaDashboardCrm,
} from "./dados";

// CRM → Dashboard CRM em React (Fase 4 do docs/PLANO_MIGRACAO_REACT.md).
// Lê /api/dashboard-crm toda vez que a tela monta. Clique numa bolha do mapa
// abre CRM → Clientes filtrada pela ponte window.abrirClientesCrmFiltrados
// (static/js/crm.js).

declare global {
  interface Window {
    abrirClientesCrmFiltrados?: (filtro: { uf: string; estagio: string }) => void;
  }
}

// A aba do mapa é lembrada entre aberturas da tela (como a variável global da versão antiga).
let abaLembrada: AbaMapa = "geral";

export function TelaDashboardCrm() {
  const [dados, setDados] = useState<RespostaDashboardCrm | null>(null);
  const [aba, setAba] = useState<AbaMapa>(abaLembrada);

  useEffect(() => {
    let ativo = true;
    api<RespostaDashboardCrm>("/api/dashboard-crm")
      .then((d) => ativo && d.ok && setDados(d))
      .catch((e: unknown) => console.error(e));
    return () => {
      ativo = false;
    };
  }, []);

  const trocarAba = (nova: AbaMapa) => {
    abaLembrada = nova;
    setAba(nova);
  };

  const fases = dados ? faseExibida(dados) : null;
  const mapa = resumoMapa(dados?.por_uf?.[aba]);
  const traco = (v: unknown) => (v ?? "–") as string | number;

  return (
    <>
      <div className="conteudo-header">
        <div />
      </div>
      <div className="dashboard-tiles">
        <StatTile rotulo="Total de clientes" cor="var(--azul)" valor={traco(dados?.total)} />
        <StatTile rotulo="Em implantação" cor="var(--amarelo-escuro)" valor={traco(dados?.em_implantacao)} />
        <StatTile rotulo="Em onboarding" cor="var(--violeta)" valor={dados?.por_estagio ? fases!.onboarding : "–"} />
        <StatTile rotulo="Em ongoing" cor="var(--verde)" valor={traco(dados?.por_estagio?.ongoing)} />
        <StatTile rotulo="Valor total em contrato" cor="var(--verde)" moeda
          valor={dados ? formatarMoedaBRL(dados.valor_contrato_total) : null} />
      </div>
      <div className="dashboard-insights">
        <div className="insight-card">
          <h3>Distribuição por etapa</h3>
          <div>
            {fases && (
              <BarraDistribuicao ordem={ESTAGIO_ORDEM} cores={ESTAGIO_CORES} contagens={fases}
                total={dados?.total || 0} rotulos={ESTAGIO_LABELS} />
            )}
          </div>
        </div>
        <div className="insight-card">
          <h3>Clientes por CS responsável</h3>
          <div>{dados && <RankingSimples itens={ranking(dados.por_csm)} />}</div>
        </div>
        <div className="insight-card">
          <h3>Clientes por Comercial responsável</h3>
          <div>{dados && <RankingSimples itens={ranking(dados.por_vendedor)} />}</div>
        </div>
      </div>

      <div className="insight-card crm-mapa-card">
        <div className="crm-mapa-abas" role="tablist" aria-label="Filtrar mapa por etapa">
          {ABAS_MAPA.map((a) => (
            <button key={a} type="button" className={`crm-mapa-aba${a === aba ? " ativa" : ""}`}
              onClick={() => trocarAba(a)}>{ESTAGIO_LABELS[a]}</button>
          ))}
        </div>
        <h3>Distribuição — {ESTAGIO_LABELS[aba]}</h3>
        <div className="dashboard-tiles crm-mapa-tiles">
          <StatTile rotulo="Total" valor={mapa.total || "–"} />
          <StatTile rotulo="Maior" valor={mapa.maiorUf || "–"} />
        </div>
        <div className="crm-mapa-wrap">
          <img src="/static/br.svg" className="crm-mapa-svg" alt="" aria-hidden="true" />
          {dados && mapa.vazio && (
            <p className="placeholder">Nenhum cliente com estado cadastrado nessa etapa ainda.</p>
          )}
          {mapa.bolhas.map((b) => (
            <div key={b.uf} className="crm-mapa-bolha" style={{ left: `${b.xPct}%`, top: `${b.yPct}%` }}
              title={`${b.uf}: ${b.qtd} cliente${b.qtd === 1 ? "" : "s"}`}
              onClick={() => window.abrirClientesCrmFiltrados?.({ uf: b.uf, estagio: aba === "geral" ? "" : aba })}>
              <div className="crm-mapa-bolha-circulo" style={{ width: `${b.tamanho}px`, height: `${b.tamanho}px` }}>
                {String(b.qtd)}
              </div>
              <div className="crm-mapa-bolha-uf">{b.uf}</div>
            </div>
          ))}
        </div>
        <p className="crm-mapa-legenda">
          Mapa: <a href="https://simplemaps.com" target="_blank" rel="noopener">simplemaps.com</a>
        </p>
      </div>
    </>
  );
}
