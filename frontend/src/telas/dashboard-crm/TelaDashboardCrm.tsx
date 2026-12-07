import { useEffect, useState } from "react";
import { api } from "../../api";
import { AvisoPainel, BarrasRanking, FaixaFases, LegendaFases, StatTile } from "../../componentes/Painel";
import {
  ABAS_MAPA, ESTAGIO_LABELS, ESTAGIO_ORDEM, faseExibida, FILTRO_SEM_CSM, FILTRO_SEM_VENDEDOR, formatarMoedaBRL,
  formatarPct, pct, ranking, rankingCsm, resumoMapa, SEM_COMERCIAL, SEM_CS, separarSem, ticketMedio, topEstados,
  type AbaMapa, type RespostaDashboardCrm,
} from "./dados";

// CRM → Dashboard CRM em React. Lê /api/dashboard-crm toda vez que a tela
// monta. Os cliques (fase, CS, comercial, avisos, estado) abrem CRM → Clientes
// filtrada pela ponte window.abrirClientesCrmFiltrados (static/js/crm.js).

type FiltroClientes = { uf?: string; estagio?: string; csm?: string; vendedor?: string };

declare global {
  interface Window {
    abrirClientesCrmFiltrados?: (filtro: FiltroClientes) => void;
  }
}

const abrirClientes = (filtro: FiltroClientes) => window.abrirClientesCrmFiltrados?.(filtro);

// A aba do mapa é lembrada entre aberturas da tela.
let abaLembrada: AbaMapa = "geral";

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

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

  const total = dados?.total || 0;
  const fases = dados ? faseExibida(dados) : null;
  const ticket = dados ? ticketMedio(dados) : null;
  const csm = separarSem(dados?.por_csm, SEM_CS);
  const comercial = separarSem(dados?.por_vendedor, SEM_COMERCIAL);
  const linhasCsm = rankingCsm(dados?.por_csm_fase);
  const linhasComercial = ranking(comercial.resto);
  const porUfAba = dados?.por_uf?.[aba];
  const mapa = resumoMapa(porUfAba);
  const estados = topEstados(porUfAba);
  const estagioDaAba = aba === "geral" ? "" : aba;

  return (
    <>
      <div className="dashboard-tiles crm-dash-tiles">
        <StatTile rotulo="Clientes ativos" cor="var(--azul)" valor={dados?.total ?? "–"} />
        <StatTile rotulo="Valor total em contrato" cor="var(--verde)" moeda
          valor={dados ? formatarMoedaBRL(dados.valor_contrato_total) : null} />
        <StatTile rotulo="Ticket médio" cor="var(--violeta)" valor={ticket == null ? "–" : formatarMoedaBRL(ticket)}
          sub="Valor em contrato ÷ clientes ativos" />
      </div>

      <div className="insight-card crm-dash-card">
        <h3>Carteira por fase</h3>
        {fases && (
          <FaixaFases
            itens={ESTAGIO_ORDEM.map((f) => ({
              chave: f, rotulo: ESTAGIO_LABELS[f], qtd: fases[f], pctTexto: formatarPct(pct(fases[f], total)),
            }))}
            aoClicar={(f) => abrirClientes({ estagio: f })}
          />
        )}
      </div>

      <div className="crm-dash-rankings">
        <div className="insight-card">
          <h3>Carteira por CS</h3>
          {csm.sem > 0 && (
            <AvisoPainel acao="Ver clientes" aoClicar={() => abrirClientes({ csm: FILTRO_SEM_CSM })}>
              {plural(csm.sem, "cliente", "clientes")} sem CS definido.
            </AvisoPainel>
          )}
          <LegendaFases itens={ESTAGIO_ORDEM.map((f) => ({ chave: f, rotulo: ESTAGIO_LABELS[f] }))} />
          {dados && (
            <BarrasRanking
              linhas={linhasCsm.map((l) => ({
                chave: l.nome, nome: l.nome, total: l.total, titulo: `Ver clientes de ${l.nome}`,
                segmentos: ESTAGIO_ORDEM.map((f) => ({ chave: f, qtd: l.fases[f] })),
              }))}
              aoClicar={(nome) => abrirClientes({ csm: nome })}
            />
          )}
        </div>
        <div className="insight-card">
          <h3>Carteira por Comercial</h3>
          {comercial.sem > 0 && (
            <AvisoPainel acao="Ver clientes" aoClicar={() => abrirClientes({ vendedor: FILTRO_SEM_VENDEDOR })}>
              {plural(comercial.sem, "cliente", "clientes")} sem comercial definido.
            </AvisoPainel>
          )}
          {dados && (
            <BarrasRanking classeCor="crm-dash-barra-comercial"
              linhas={linhasComercial.map(([nome, qtd]) => ({ chave: nome, nome, total: qtd, titulo: `Ver clientes de ${nome}` }))}
              aoClicar={(nome) => abrirClientes({ vendedor: nome })}
            />
          )}
        </div>
      </div>

      <div className={`insight-card crm-mapa-card fase-${aba}`}>
        <div className="crm-mapa-topo">
          <h3>Clientes por estado</h3>
          <div className="segmentado crm-mapa-abas" role="tablist" aria-label="Filtrar mapa por fase">
            {ABAS_MAPA.map((a) => (
              <button key={a} type="button" role="tab" aria-selected={a === aba}
                className={a === aba ? "ativo" : ""} onClick={() => trocarAba(a)}>{ESTAGIO_LABELS[a]}</button>
            ))}
          </div>
        </div>
        <div className="crm-mapa-corpo">
          <div>
            <div className="crm-mapa-wrap">
              <img src="/static/br.svg" className="crm-mapa-svg" alt="" aria-hidden="true" />
              {dados && mapa.vazio && (
                <p className="placeholder">Nenhum cliente com estado cadastrado nessa etapa ainda.</p>
              )}
              {mapa.bolhas.map((b) => (
                <div key={b.uf} className="crm-mapa-bolha" style={{ left: `${b.xPct}%`, top: `${b.yPct}%` }}
                  title={`${b.uf}: ${b.qtd} cliente${b.qtd === 1 ? "" : "s"}`}
                  onClick={() => abrirClientes({ uf: b.uf, estagio: estagioDaAba })}>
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
          <div className="crm-mapa-lado">
            <div className="crm-mapa-total">{dados ? estados.total : "–"}</div>
            <div className="crm-mapa-total-sub">
              {aba === "geral" ? "clientes" : `clientes em ${ESTAGIO_LABELS[aba]},`} em {plural(estados.nEstados, "estado", "estados")}
            </div>
            {dados && (
              <BarrasRanking classeCor="crm-mapa-barra" vazio="Nenhum estado."
                linhas={estados.linhas.map((l) => ({
                  chave: l.uf, nome: l.uf, total: l.qtd, extra: formatarPct(l.pct), titulo: `Ver clientes de ${l.uf}`,
                }))}
                aoClicar={(uf) => abrirClientes({ uf, estagio: estagioDaAba })}
              />
            )}
            {estados.resto && (
              <p className="crm-mapa-resto">
                Mais {plural(estados.resto.n, "estado", "estados")} soma{estados.resto.n === 1 ? "" : "m"}{" "}
                {plural(estados.resto.qtd, "cliente", "clientes")} ({formatarPct(estados.resto.pct)}).
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
