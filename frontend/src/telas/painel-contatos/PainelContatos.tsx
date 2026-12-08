import { useCallback, useEffect, useState } from "react";
import { Botao } from "../../componentes/Botao";
import { PainelLateral } from "../../componentes/PainelLateral";
import { BotaoAdiar, LinkAdiados } from "../contatos/Adiar";
import { carregarPainel } from "../contatos/api";
import { BotaoContato } from "../contatos/BotaoContato";
import {
  gravarOrdem, lerOrdem, ordenarFila, ROTULO_GRUPO,
  type FilaGrupo, type ItemContato, type ItemFila, type Ordem, type Painel,
} from "../contatos/dados";
import { BadgeUrgencia, ChipsFatores, SwitchOrdem } from "../contatos/Urgencia";

// Painel "Seus clientes sem contato" da coluna lateral do Dashboard inicial
// (2026-12-08). Resumo do usuário logado; a fila completa é a página
// Contatos. Montado por static/js/dashboard.js (window.montarPainelContatos).
// Não aparece para quem não tem carteira.

declare global {
  interface Window {
    irParaTela?: (tela: string, opcoes?: unknown) => void;
  }
}

const CHAVE_RECOLHIDO = "contatosPainelRecolhido";
const GRUPOS_FILA: [FilaGrupo, string, string][] = [
  ["nunca", "Nunca contatados", "critico"],
  ["atrasado", "Atrasados", "vermelho"],
  ["vencendo", "Vencendo em até 3 dias", "amarelo"],
];

export function pctTexto(pct: number | null | undefined) {
  if (pct === null || pct === undefined) return "–";
  return `${String(Math.round(pct * 10) / 10).replace(".", ",")}%`;
}

// verde = atingiu/no ritmo; amarelo = abaixo; vermelho = < 50% do alvo.
export function tomMeta(valor: number | null | undefined, alvo: number) {
  if (valor === null || valor === undefined) return "neutro";
  if (!alvo || valor >= alvo) return "ok";
  return valor < alvo * 0.5 ? "ruim" : "abaixo";
}

// Dias úteis (seg–sex) da semana até hoje, inclusive; fim de semana = 5.
export function diasUteisPassados(hojeIso: string) {
  const [a, m, d] = hojeIso.split("-").map(Number);
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return dow === 0 || dow === 6 ? 5 : dow;
}

type Estado = { tipo: "carregando" } | { tipo: "erro" } | { tipo: "oculto" } | { tipo: "ok"; painel: Painel };

export function PainelContatos({ responsavel }: { responsavel: string }) {
  const [ordem, setOrdem] = useState<Ordem>(lerOrdem);
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const [feitos, setFeitos] = useState<Set<number>>(new Set());
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let vivo = true;
    setEstado((e) => (e.tipo === "ok" ? e : { tipo: "carregando" }));
    carregarPainel(responsavel, ordem)
      .then((r) => {
        if (!vivo) return;
        setFeitos(new Set());
        setEstado(r.painel && r.painel.metricas.carteira ? { tipo: "ok", painel: r.painel } : { tipo: "oculto" });
      })
      .catch(() => vivo && setEstado({ tipo: "erro" }));
    return () => { vivo = false; };
  }, [responsavel, ordem, tentativa]);

  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);

  if (estado.tipo === "oculto") return null;

  const mudarOrdem = (o: Ordem) => { gravarOrdem(o); setOrdem(o); };
  const p = estado.tipo === "ok" ? estado.painel : null;
  const hojeQtd = p ? p.contatados_hoje + feitos.size : 0;

  return (
    <PainelLateral titulo="Seus clientes sem contato" chaveRecolhido={CHAVE_RECOLHIDO} className="contatos-painel"
      resumo={(recolhido) => p && (recolhido ? `Em dia ${pctTexto(p.metricas.pct_em_dia)} · ${hojeQtd} hoje` : `${hojeQtd} hoje`)}>
      {estado.tipo === "carregando" && <Esqueleto />}
      {estado.tipo === "erro" && (
        <div className="contatos-painel-erro">
          <p>Não foi possível carregar seus contatos.</p>
          <Botao papel="secondary" tamanho="sm" onClick={recarregar}>Tentar de novo</Botao>
        </div>
      )}
      {p && (
        <Conteudo painel={p} ordem={ordem} aoMudarOrdem={mudarOrdem} responsavel={responsavel}
          feitos={feitos} setFeitos={setFeitos} recarregar={recarregar} />
      )}
    </PainelLateral>
  );
}

function Esqueleto() {
  return (
    <div aria-busy="true" aria-label="Carregando">
      <div className="contatos-painel-metricas">
        <div className="skeleton skeleton-tile" /><div className="skeleton skeleton-tile" />
      </div>
      <div className="contatos-painel-skeleton-linhas">
        <div className="skeleton skeleton-linha" /><div className="skeleton skeleton-linha" /><div className="skeleton skeleton-linha" />
      </div>
    </div>
  );
}

function Conteudo({ painel: p, ordem, aoMudarOrdem, responsavel, feitos, setFeitos, recarregar }: {
  painel: Painel; ordem: Ordem; aoMudarOrdem: (o: Ordem) => void; responsavel: string;
  feitos: Set<number>; setFeitos: (f: (s: Set<number>) => Set<number>) => void; recarregar: () => void;
}) {
  const m = p.metricas;
  const faltam = Math.max(0, Math.ceil((m.metas.em_dia / 100) * m.carteira) - m.em_dia);
  const ritmo = Math.round((m.metas.semana * diasUteisPassados(p.hoje)) / 5);
  const fila = ordenarFila(p.fila, ordem);

  const aoContato = (cid: number) => (e: ItemContato) => {
    setFeitos((s) => {
      const novo = new Set(s);
      if (e.status === "hoje") novo.add(cid); else novo.delete(cid);
      return novo;
    });
  };

  return (
    <>
      <div className="contatos-painel-ordem">
        <SwitchOrdem ordem={ordem} aoMudar={aoMudarOrdem} />
      </div>
      <div className="contatos-painel-metricas">
        <Metrica rotulo="Em dia hoje" pct={m.pct_em_dia} meta={m.metas.em_dia} alvo={m.metas.em_dia}
          sub={faltam ? `faltam ${faltam} ${faltam === 1 ? "cliente" : "clientes"}` : "meta atingida"} />
        <Metrica rotulo="Cobertura da semana" pct={m.pct_semana} meta={m.metas.semana} alvo={ritmo}
          sub={`ritmo esperado hoje: ${ritmo}%`} />
      </div>

      {!fila.length ? (
        <div className="contatos-painel-vazio">
          <span className="material-symbols-outlined" aria-hidden="true">check_circle</span>
          <strong>Tudo em dia</strong>
          {p.proximo_vencimento && (
            <span className="contatos-painel-vazio-sub">
              Próximo vencimento: {p.proximo_vencimento.cliente}, {textoRestante(p.proximo_vencimento.dias_restantes)}
            </span>
          )}
        </div>
      ) : ordem === "urgencia" ? (
        <ul className="contatos-painel-lista">
          {fila.map((c) => (
            <Linha key={c.cliente_id} c={c} ordem={ordem} hoje={p.hoje} feito={feitos.has(c.cliente_id)}
              aoContato={aoContato(c.cliente_id)} aoAdiar={recarregar} />
          ))}
        </ul>
      ) : (
        <div className="contatos-painel-lista">
          {GRUPOS_FILA.map(([chave, rotulo, tom]) => {
            const itens = fila.filter((c) => c.fila === chave);
            if (!itens.length) return null;
            return (
              <div key={chave}>
                <div className="contatos-painel-grupo">
                  <span className={`contatos-painel-grupo-ponto contato-status-${tom}`} />
                  <span>{rotulo}</span>
                  <span className="contatos-painel-grupo-qtd">{itens.length}</span>
                </div>
                <ul>
                  {itens.map((c) => (
                    <Linha key={c.cliente_id} c={c} ordem={ordem} hoje={p.hoje} feito={feitos.has(c.cliente_id)}
                      aoContato={aoContato(c.cliente_id)} aoAdiar={recarregar} />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      <div className="contatos-painel-rodape">
        <Botao papel="secondary" tamanho="sm" className="btn-block"
          onClick={() => window.irParaTela?.("contatos-crm", { filtros: { responsavel, status: "atrasados" } })}>
          Ver fila completa ({p.total_fila}) →
        </Botao>
        {p.adiados > 0 && <LinkAdiados quantos={p.adiados} responsavel={responsavel} aoMudar={recarregar} />}
      </div>
    </>
  );
}

function textoRestante(n: number) {
  if (n === 0) return "hoje";
  return `em ${n} ${n === 1 ? "dia" : "dias"}`;
}

function Metrica({ rotulo, pct, meta, alvo, sub }: {
  rotulo: string; pct: number | null; meta: number; alvo: number; sub: string;
}) {
  return (
    <div className={`contatos-painel-metrica tom-${tomMeta(pct, alvo)}`}>
      <div className="contatos-painel-metrica-topo">
        <span>{rotulo}</span><span>meta {meta}%</span>
      </div>
      <div className="contatos-painel-metrica-valor">{pctTexto(pct)}</div>
      <div className="contatos-painel-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={pct ?? 0} aria-label={`${rotulo}: ${pctTexto(pct)}, meta ${meta}%`}>
        <span className="contatos-painel-barra-preenchida" style={{ width: `${Math.min(100, pct || 0)}%` }} />
        <span className="contatos-painel-barra-meta" style={{ left: `${Math.min(100, meta)}%` }} />
      </div>
      <div className="contatos-painel-metrica-sub">{sub}</div>
    </div>
  );
}

function textoDiasFila(c: ItemFila) {
  if (c.fila === "nunca") return "Nunca";
  if (c.fila === "vencendo") return `${c.dias} / ${c.prazo} dias`;
  return `${c.dias} ${c.dias === 1 ? "dia" : "dias"}`;
}

function Linha({ c, ordem, hoje, feito, aoContato, aoAdiar }: {
  c: ItemFila; ordem: Ordem; hoje: string; feito: boolean; aoContato: (e: ItemContato) => void; aoAdiar: () => void;
}) {
  const quem = c.ultima_origem === "importado_planilha" ? "Planilha antiga" : c.ultimo_por;
  const ultimo = [quem, c.ultima_nota].filter(Boolean).join(" · ");
  const urgencia = ordem === "urgencia";
  return (
    <li className={`contatos-painel-item${feito ? " feito" : ""}`} data-cliente={c.cliente}>
      <div className="contatos-painel-linha1">
        <button type="button" className="contatos-painel-nome" title={c.cliente}
          onClick={() => window.irParaFicha?.(c.idcentral)}>{c.cliente}</button>
        {urgencia && c.urgencia && <BadgeUrgencia urgencia={c.urgencia} />}
        <span className={`contatos-painel-dias dias-${c.fila}`}>{textoDiasFila(c)}</span>
      </div>
      <div className="contatos-painel-linha2">
        <span className="contatos-painel-chip">{ROTULO_GRUPO[c.grupo] || c.grupo}</span>
        <span className="contatos-painel-sub" title={ultimo}>{ultimo}</span>
        <BotaoAdiar item={c} hoje={hoje} aoAdiar={aoAdiar} compacto />
        <BotaoContato item={c} aoMudar={aoContato} marcarHoje />
      </div>
      {urgencia && !!c.urgencia?.fatores.some((f) => f.contribuicao > 0) && (
        <div className="contatos-painel-linha3">
          <ChipsFatores fatores={c.urgencia.fatores} />
        </div>
      )}
    </li>
  );
}
