import { useEffect, useState } from "react";
import { api } from "../../api";
import { Card } from "../../componentes/Card";
import { GradeIndicadores, GradePaineis, Indicador, PaginaDashboard } from "../../componentes/Dashboard";
import { AvisoPainel, BarraDistribuicao, BarrasRanking, LegendaFases } from "../../componentes/Painel";
import { Segmentado } from "../../componentes/Segmentado";
import {
  ABAS_MAPA, ESTAGIO_LABELS, ESTAGIO_ORDEM, faseExibida, FILTRO_SEM_CSM, FILTRO_SEM_VENDEDOR, formatarMoedaBRL,
  formatarPct, ranking, rankingCsm, resumoMapa, SEM_COMERCIAL, SEM_CS, separarSem, ticketMedio, topEstados,
  type AbaMapa, type RespostaDashboardCrm,
} from "./dados";
import { abrirClientesCrmFiltrados } from "../../acoesApp";

// CRM → Dashboard CRM em React. Lê /api/dashboard-crm toda vez que a tela
// monta. Os cliques (fase, CS, comercial, avisos, estado) abrem CRM → Clientes
// filtrada (abrirClientesCrmFiltrados, acoesApp.ts).

type FiltroClientes = { uf?: string; estagio?: string; csm?: string; vendedor?: string };

const abrirClientes = (filtro: FiltroClientes) => abrirClientesCrmFiltrados(filtro);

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
    <PaginaDashboard>
      <GradeIndicadores colunas={3}>
        <Indicador rotulo="Clientes ativos" valor={dados?.total ?? "–"} />
        <Indicador rotulo="Valor total em contrato" valor={dados ? formatarMoedaBRL(dados.valor_contrato_total) : "–"} />
        <Indicador rotulo="Ticket médio" valor={ticket == null ? "–" : formatarMoedaBRL(ticket)}
          apoio="Valor em contrato ÷ clientes ativos" />
      </GradeIndicadores>

      <Card titulo="Carteira por fase">
        {fases && (
          <BarraDistribuicao total={total} aoClicar={(f) => abrirClientes({ estagio: f })}
            itens={ESTAGIO_ORDEM.map((f) => ({
              chave: f, rotulo: ESTAGIO_LABELS[f], qtd: fases[f], titulo: `Ver clientes em ${ESTAGIO_LABELS[f]}`,
            }))} />
        )}
      </Card>

      <GradePaineis>
        <Card titulo="Carteira por CS">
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
        </Card>
        <Card titulo="Carteira por Comercial">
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
        </Card>
      </GradePaineis>

      <Card titulo="Clientes por estado" className={`crm-mapa-card fase-${aba}`}
        acoes={<Segmentado comoAbas pequeno rotulo="Filtrar mapa por fase" valor={aba} aoMudar={trocarAba}
          opcoes={ABAS_MAPA.map((a) => ({ valor: a, rotulo: ESTAGIO_LABELS[a] }))} />}>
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
      </Card>
    </PaginaDashboard>
  );
}
