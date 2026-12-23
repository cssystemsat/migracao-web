import { useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { BarraDistribuicao } from "../../componentes/Painel";
import { abrirCliente, LinhaClicavel } from "./comum";
import {
  atrasados, clientesDoOnboarding, COR_ETAPA, funil, parados, resumoMotivos, SEM_MOTIVO, tempoNosMarcos,
} from "./dadosDashboardOnboarding";
import {
  DIAS_PARADO, ETAPA_ROTULO, ETAPAS_ORDEM, nomeCurtoEtapa, plural, responsavelExibido, type ClienteMarcos, type Etapa,
} from "./marcos";
import { irParaFicha } from "../../acoesApp";

// Onboarding → Dashboard de Onboarding (React desde 2026-12-21; antes
// static/js/dashboard.js, carregarDashboardOnboarding): blocos de marcos
// (atraso com motivo, parados, tempo nos marcos, funil) sobre os clientes que
// usam marcos. Mesmas classes (.insight-card, .lista-atrasados-*, .tempo-marcos-*).

const LIMITE_VISIVEL = 6;

export function DashboardOnboarding() {
  const [clientes, setClientes] = useState<ClienteMarcos[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    api<{ ok: boolean; error?: string; clientes?: ClienteMarcos[] }>("/api/clientes")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar.");
        setClientes(clientesDoOnboarding(r.clientes || []));
      })
      .catch((e) => vivo && setErro(e instanceof ErroApi || e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, []);

  const hoje = useMemo(() => new Date(), [clientes]);
  const lista = clientes ?? [];
  const atr = useMemo(() => atrasados(lista, hoje), [lista, hoje]);
  const par = useMemo(() => parados(lista, hoje), [lista, hoje]);
  const tempo = useMemo(() => tempoNosMarcos(lista, hoje), [lista, hoje]);
  const contagemFunil = useMemo(() => funil(lista), [lista]);

  if (erro) return <p className="placeholder erro">Erro: {erro}</p>;
  if (!clientes) return <p className="placeholder">Carregando...</p>;

  const restoAtr = atr.length - LIMITE_VISIVEL;
  const restoPar = par.length - LIMITE_VISIVEL;

  return (
    <>
      <div className="insight-card">
        <h3>Clientes com marco em atraso</h3>
        {!atr.length ? <p className="placeholder">Nenhum cliente com marco atrasado no momento.</p> : (
          <>
            <div className="motivos-resumo">
              {resumoMotivos(atr).map(([rotulo, qtd]) => (
                <span key={rotulo} className={`motivos-resumo-chip${rotulo === SEM_MOTIVO ? " sem-motivo" : ""}`}>{rotulo}: {qtd}</span>
              ))}
            </div>
            <div className="lista-atrasados">
              {atr.slice(0, LIMITE_VISIVEL).map(({ c, dias, motivo }) => (
                <LinhaClicavel key={c.id} className="lista-atrasados-item" rotulo={`Abrir ${c.cliente || c.idcentral}`}
                  aoClicar={c.idcentral ? () => irParaFicha(c.idcentral!) : undefined}>
                  <span className="lista-atrasados-nome">
                    {c.cliente || c.idcentral || "(sem nome)"}
                    <span className="lista-atrasados-etapa">{ETAPA_ROTULO[c.etapa as Etapa] || c.etapa}</span>
                    <span className={`lista-atrasados-motivo${motivo ? "" : " sem-motivo"}`}>{motivo ?? "sem motivo"}</span>
                  </span>
                  <span className="lista-atrasados-dias">{plural(dias, "dia")} de atraso</span>
                </LinhaClicavel>
              ))}
            </div>
            {restoAtr > 0 && (
              <div className="lista-atrasados-mais">
                + {restoAtr} outro{restoAtr === 1 ? "" : "s"} cliente{restoAtr === 1 ? "" : "s"} atrasado{restoAtr === 1 ? "" : "s"}
              </div>
            )}
          </>
        )}
      </div>

      <div className="insight-card">
        <h3>Onboarding parado (sem atividade há mais de {DIAS_PARADO} dias)</h3>
        {!par.length ? <p className="placeholder">Nenhum cliente parado no onboarding no momento.</p> : (
          <>
            <div className="lista-atrasados">
              {par.slice(0, LIMITE_VISIVEL).map(({ c, dias }) => (
                <LinhaClicavel key={c.id} className="lista-atrasados-item" rotulo={`Abrir ${c.cliente || c.idcentral}`}
                  aoClicar={() => abrirCliente(c)}>
                  <span className="lista-atrasados-nome">
                    {c.cliente || c.idcentral || "(sem nome)"}
                    <span className="lista-atrasados-etapa">
                      {nomeCurtoEtapa(c.etapa)}{responsavelExibido(c) ? ` · ${responsavelExibido(c)}` : ""}
                    </span>
                  </span>
                  <span className="lista-atrasados-dias lista-parados-dias">{dias} dias sem atividade</span>
                </LinhaClicavel>
              ))}
            </div>
            {restoPar > 0 && (
              <div className="lista-atrasados-mais">
                {restoPar === 1 ? "+ 1 outro cliente parado" : `+ ${restoPar} outros clientes parados`}
              </div>
            )}
          </>
        )}
      </div>

      <div className="insight-card">
        <h3>Tempo nos marcos</h3>
        <div className="tempo-marcos-grid">
          <div className="tempo-marcos-bloco destaque">
            <div className="tempo-marcos-rotulo">TTV médio (até a Quick Win)</div>
            <div className="tempo-marcos-valor">{tempo.ttv.media === null ? "–" : plural(tempo.ttv.media, "dia")}</div>
            <div className="tempo-marcos-detalhe">{plural(tempo.ttv.qtd, "cliente")}</div>
          </div>
          {tempo.marcos.map((m) => (
            <div key={m.marco} className="tempo-marcos-bloco">
              <div className="tempo-marcos-rotulo">{nomeCurtoEtapa(m.marco)}</div>
              <div className="tempo-marcos-valor">{m.media === null ? "–" : plural(m.media, "dia")}</div>
              <div className="tempo-marcos-detalhe">meta {m.meta} dias · {plural(m.qtd, "cliente")}</div>
            </div>
          ))}
        </div>
        {tempo.semDados && (
          <p className="placeholder tempo-marcos-aviso">
            As datas de conclusão dos marcos começaram a ser registradas agora — os números aparecem conforme os clientes forem concluindo marcos.
          </p>
        )}
      </div>

      <div className="insight-card">
        <h3>Funil do Onboarding (marcos)</h3>
        <BarraDistribuicao ordem={ETAPAS_ORDEM} cores={COR_ETAPA} contagens={contagemFunil} total={lista.length}
          rotulos={ETAPA_ROTULO} />
      </div>
    </>
  );
}
