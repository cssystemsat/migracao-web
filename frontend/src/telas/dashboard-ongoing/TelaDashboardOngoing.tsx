import { Fragment, useEffect, useState, type ReactNode } from "react";
import { api } from "../../api";
import { EstadoCard } from "../../componentes/Card";
import { IndicadorClicavel, LinkIndicador, PaginaDashboard } from "../../componentes/Dashboard";
import { Grafico } from "../dashboard/CardIndicador";
import { numero, type CardIndicador } from "../dashboard/indicadores";
import { ModalListaKpi } from "../dashboard/ModalListaKpi";
import { irParaFicha } from "../../acoesApp";

// Dashboard de Ongoing: cobertura da base, Health médio e flags só dos clientes
// em Ongoing (/api/dashboard-ongoing). Cartões no padrão dos dashboards das áreas
// (componentes/Dashboard.tsx); só o Health tem gráfico, dentro do próprio card.

type Estado = { cards: CardIndicador[] } | { erro: string } | null;
type AbrirLista = (card: CardIndicador, chave: string) => void;

const juntar = (...partes: (string | false | undefined)[]) => partes.filter(Boolean).join(" · ");

function apoio(card: CardIndicador, aoAbrirLista: AbrirLista): ReactNode {
  const meta = card.meta?.valor != null && `meta ${numero(card.meta.valor)}${card.unidade === "%" ? "%" : ""}`;
  if (card.chave === "cobertura") {
    return juntar(card.total !== undefined && `${numero(card.contatados)} de ${numero(card.total)} clientes no mês`, meta);
  }
  if (card.chave === "health") {
    const medidos = card.subs?.[0]?.valor;
    return juntar(!!medidos && `${numero(medidos)} ${medidos === 1 ? "cliente medido" : "clientes medidos"}`, meta);
  }
  return (card.subs || []).map((s, i) => {
    const texto = `${numero(s.valor)} ${s.rotulo.replace(" abertas", "").toLowerCase()}`;
    return (
      <Fragment key={s.rotulo}>
        {i > 0 && ", "}
        {s.lista && s.valor
          ? <LinkIndicador aoClicar={() => aoAbrirLista(card, s.lista!)}>{texto}</LinkIndicador>
          : texto}
      </Fragment>
    );
  });
}

function Bloco({ card, aoAbrirLista }: { card: CardIndicador; aoAbrirLista: AbrirLista }) {
  const valor = `${numero(card.valor)}${card.unidade === "%" && card.valor != null ? "%" : ""}`;
  const health = card.chave === "health";
  const abrivel = !card.erro && card.lista;
  const indicador = (
    <IndicadorClicavel rotulo={card.titulo} tom={card.chave === "red_flags" ? "perigo" : undefined}
      valor={card.erro ? "–" : valor} apoio={card.erro || apoio(card, aoAbrirLista)}
      aoClicar={abrivel ? () => aoAbrirLista(card, card.lista!) : undefined}>
      {health && !card.erro && <GraficoHealth card={card} />}
    </IndicadorClicavel>
  );
  return health ? <div className="dash-ongoing-health">{indicador}</div> : indicador;
}

// Número e evolução do Health no mesmo card.
function GraficoHealth({ card }: { card: CardIndicador }) {
  const serie = card.serie || [];
  return (
    <div className="dash-evolucao">
      <Grafico card={card} />
      {serie.length > 1 && (
        <div className="dash-evolucao-datas"><span>{serie[0].rotulo}</span><span>{serie[serie.length - 1].rotulo}</span></div>
      )}
    </div>
  );
}

export function TelaDashboardOngoing() {
  const [estado, setEstado] = useState<Estado>(null);
  const [lista, setLista] = useState<{ card: CardIndicador; chave: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    api<{ ok: boolean; error?: string; cards?: CardIndicador[] }>("/api/dashboard-ongoing")
      .then((r) => {
        if (!r.ok) throw new Error(r.error || "Falha ao carregar indicadores.");
        if (vivo) setEstado({ cards: r.cards || [] });
      })
      .catch((e: unknown) => { if (vivo) setEstado({ erro: e instanceof Error ? e.message : String(e) }); });
    return () => { vivo = false; };
  }, []);

  const cards = estado && "cards" in estado ? estado.cards : [];
  return (
    <PaginaDashboard>
      <div className="dash-ongoing" aria-live="polite">
        {estado === null && <EstadoCard tipo="carregando" />}
        {estado && "erro" in estado && <EstadoCard tipo="erro" texto={`Não foi possível carregar os indicadores: ${estado.erro}`} />}
        {cards.map((c) => <Bloco key={c.chave} card={c} aoAbrirLista={(card, chave) => setLista({ card, chave })} />)}
      </div>
      {lista && <ModalListaKpi card={lista.card} chave={lista.chave} aoFechar={() => setLista(null)} aoAbrirFicha={irParaFicha} />}
    </PaginaDashboard>
  );
}
