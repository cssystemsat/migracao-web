import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import { Botao } from "../../componentes/Botao";
import { SwitchOrdem } from "../contatos/Urgencia";
import type { Ordem } from "../contatos/dados";
import { Segmentado } from "../../componentes/Segmentado";
import { abrirModalTarefa, concluirRapido } from "../../tarefas/acoes";
import { EVENTO_TAREFAS_MUDOU } from "../../tarefas/api";
import type { Tarefa } from "../../tarefas/tipos";
import { useTarefas } from "../../tarefas/useTarefas";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import {
  atencaoForaDeTarefa, compararCarteira, dataPorExtenso, gravarOrdem, gravarVisao, LIMITE_ATENCAO, lerOrdem, lerVisao, normalizar,
  passaFiltro, saudacao, type Carteira, type Contadores, type Filtro, type Visao,
} from "./dados";
import { AbaSemana } from "./AbaSemana";
import { gravarAba, lerAba, type Aba } from "./semana";
import { TabelaCarteira } from "./TabelaCarteira";

// Meu painel (2026-12-08), unificado em 2026-12-14: saudação, 4 contadores
// que filtram e a "Minha carteira" — uma linha por cliente com os sinais já
// calculados (GET /api/meu-painel/carteira; regras em meu_painel_sql.carteira).
// Substituiu a fila "Fazer hoje" e os painéis de contatos, URs, health e
// "Meus clientes". Abas "Carteira | Semana" (Semana = minhas tarefas abertas
// por dia, AbaSemana.tsx). As tarefas completas vêm de
// /api/tarefas?apenas_minhas=1; tudo recarrega com o evento "tarefas:mudou".

const TEMPO_RISCADO_MS = 700;

declare global {
  interface Window {
    abrirOcorrenciaFlag?: (flagId: number, opcoes?: { aoMudar?: () => void }) => void;
    abrirCaminhoApp?: (caminho: string) => void;
  }
}

type Resposta = Carteira & { ok: boolean; error?: string };
type Estado = { tipo: "carregando" } | { tipo: "erro"; mensagem: string } | { tipo: "ok"; carteira: Carteira };

export function TelaMeuPainel({ agora = new Date() }: { agora?: Date }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const [nome, setNome] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);
  const { estado: estadoTarefas } = useTarefas({ visao: "apenas_minhas" });
  const [filtro, setFiltro] = useState<Filtro | null>(null);
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>(lerOrdem);
  // Clique num cabeçalho (Health, URs, Último contato) sobrepõe o switch.
  const [ordemColuna, setOrdemColuna] = useState<OrdemTabela | null>(null);
  const [visao, setVisao] = useState<Visao>(lerVisao);
  const [aba, setAba] = useState<Aba>(lerAba);
  const [destaque, setDestaque] = useState<number | null>(null);
  const [focoHoje, setFocoHoje] = useState(0);
  // Concluir na Semana: a tarefa fica riscada um instante antes de sair.
  const [riscando, setRiscando] = useState<Set<number>>(new Set());
  // Um clique conclui (sem modal) e o aviso oferece "Desfazer".
  const concluir = (t: Tarefa) => concluirRapido(t, {
    antesDeAvisar: async () => {
      setRiscando((r) => new Set(r).add(t.id));
      await new Promise((ok) => setTimeout(ok, TEMPO_RISCADO_MS));
    },
  }).finally(() => setRiscando((r) => { const n = new Set(r); n.delete(t.id); return n; }));

  useEffect(() => {
    window.addEventListener(EVENTO_TAREFAS_MUDOU, recarregar);
    return () => window.removeEventListener(EVENTO_TAREFAS_MUDOU, recarregar);
  }, [recarregar]);

  useEffect(() => {
    let vivo = true;
    api<Resposta>("/api/meu-painel/carteira")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar.");
        setNome(r.primeiro_nome || "");
        setEstado({ tipo: "ok", carteira: r });
      })
      .catch((e) => vivo && setEstado({ tipo: "erro", mensagem: e instanceof Error ? e.message : String(e) }));
    return () => { vivo = false; };
  }, [tentativa]);

  // Minhas tarefas abertas, por cliente (para a linha expandida).
  const tarefas = useMemo(() => (estadoTarefas.tipo === "ok" ? estadoTarefas.tarefas.filter((t) => !t.concluida) : []),
    [estadoTarefas]);
  const porCliente = useMemo(() => {
    const m = new Map<number, Tarefa[]>();
    [...tarefas].sort((a, b) => (a.data_limite || "9999").localeCompare(b.data_limite || "9999"))
      .forEach((t) => { if (t.cliente_id) m.set(t.cliente_id, [...(m.get(t.cliente_id) ?? []), t]); });
    return m;
  }, [tarefas]);

  const carteira = estado.tipo === "ok" ? estado.carteira : null;
  const hoje = carteira?.hoje ?? "";
  const termo = normalizar(busca.trim());
  const total = carteira?.clientes.length ?? 0;
  const comExcecao = carteira ? carteira.clientes.filter((l) => l.atencao) : [];
  const desempate = useMemo(() => compararCarteira(ordem), [ordem]);
  // Busca e filtro valem nas duas visões. "Precisa de atenção": só quem tem
  // exceção, no máximo 10 (ordenados antes de cortar). Completa: todos, os
  // sem exceção no fim e discretos.
  const filtrados = (visao === "atencao" ? comExcecao : carteira?.clientes ?? [])
    .filter((l) => passaFiltro(l, filtro) && (!termo || normalizar(l.cliente).includes(termo)));
  const visiveis = visao === "atencao" ? [...filtrados].sort(desempate).slice(0, LIMITE_ATENCAO) : filtrados;
  const urgencia = useMemo(() => new Map((carteira?.clientes ?? []).filter((l) => !l.cancelado)
    .map((l) => [l.cliente_id, l.urgencia])), [carteira]);
  const mudarOrdem = (o: Ordem) => { setOrdem(o); gravarOrdem(o); setOrdemColuna(null); };
  const refCarteira = useRef<HTMLElement>(null);
  // A troca fica no cabeçalho do cartão (sempre à mão); o "Recolher" do fim
  // da lista completa volta para a visão curta e rola até o topo do cartão.
  const mudarVisao = (v: Visao, rolar = false) => {
    setVisao(v); gravarVisao(v);
    if (rolar) refCarteira.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };
  const mudarAba = (a: Aba) => { setAba(a); gravarAba(a); if (a === "carteira") setDestaque(null); };
  // "Tarefas hoje" abre a Semana em "Hoje"; os outros indicadores filtram a
  // Carteira (vindo da Semana, já voltam com o filtro aplicado).
  const aoIndicador = (f: Filtro) => {
    if (f === "tarefas") { mudarAba("semana"); setDestaque(null); setFocoHoje((n) => n + 1); return; }
    if (aba === "semana") { mudarAba("carteira"); setFiltro(f); return; }
    setFiltro(filtro === f ? null : f);
  };
  // Selo de tarefa na Carteira: Semana com as tarefas daquele cliente em destaque.
  const verNaSemana = (clienteId: number) => { mudarAba("semana"); setDestaque(clienteId); };
  // "Também pedem atenção" da Semana: abre a Carteira em "Precisa de atenção", sem filtro.
  const outrosAtencao = carteira ? carteira.clientes.filter(atencaoForaDeTarefa).length : 0;
  const verAtencao = () => { mudarAba("carteira"); mudarVisao("atencao"); setFiltro(null); setBusca(""); };

  return (
    <div className="meu-painel">
      <header className="meu-painel-cabecalho">
        <div>
          <h2 className="meu-painel-saudacao">{saudacao(agora)}{nome ? `, ${nome}` : ""}</h2>
          <p className="meu-painel-data">{dataPorExtenso(agora)}</p>
        </div>
        <Botao papel="primary" onClick={() => abrirModalTarefa()}>+ Nova tarefa</Botao>
      </header>

      {estado.tipo === "carregando" && <p className="placeholder">Carregando…</p>}
      {estado.tipo === "erro" && (
        <div className="fazer-hoje-erro">
          <p>{estado.mensagem}</p>
          <Botao papel="secondary" tamanho="sm" onClick={recarregar}>Tentar de novo</Botao>
        </div>
      )}

      {carteira && (
        <>
          <FaixaIndicadores contadores={carteira.contadores} filtro={aba === "carteira" ? filtro : null} aoFiltrar={aoIndicador} />

          <Segmentado rotulo="Visão do painel" comoAbas idPainel="meu-painel-aba"
            opcoes={[{ valor: "semana", rotulo: "Semana" }, { valor: "carteira", rotulo: "Carteira" }]}
            valor={aba} aoMudar={mudarAba} />

          <div id="meu-painel-aba" role="tabpanel" aria-label={aba === "carteira" ? "Carteira" : "Semana"}>
          {aba === "semana" ? (
            <AbaSemana tarefas={tarefas} urgencia={urgencia} hoje={hoje} riscando={riscando} aoConcluir={concluir}
              destaque={destaque} focoHoje={focoHoje} outrosAtencao={outrosAtencao} aoVerAtencao={verAtencao} />
          ) : (
          <section className="meu-painel-card carteira" aria-labelledby="carteira-titulo" ref={refCarteira}>
            <div className="fazer-hoje-topo">
              <h3 id="carteira-titulo">
                {visao === "atencao"
                  ? <>Precisa de atenção <span className="carteira-total">· {comExcecao.length} de {total} clientes</span></>
                  : <>Minha carteira <span className="carteira-total">· {total} clientes</span></>}
              </h3>
              <div className="carteira-ferramentas">
                {total > 0 && (
                  <Segmentado rotulo="Mostrar" valor={visao} aoMudar={(v) => mudarVisao(v)} opcoes={[
                    { valor: "atencao", rotulo: `Precisa de atenção (${comExcecao.length})` },
                    { valor: "completa", rotulo: `Carteira completa (${total})` },
                  ]} />
                )}
                <input type="search" className="carteira-busca" placeholder="Buscar cliente" aria-label="Buscar cliente"
                  value={busca} onChange={(e) => setBusca(e.target.value)} />
                <SwitchOrdem ordem={ordem} aoMudar={mudarOrdem} marcado={ordemColuna ? null : ordem} />
              </div>
            </div>
            {filtro && (
              <p className="carteira-filtro-ativo">
                Filtrando: {ROTULO_FILTRO[filtro]}
                <button type="button" className="btn-ghost btn-sm" onClick={() => setFiltro(null)}>Limpar</button>
              </p>
            )}
            {total === 0
              ? <p className="placeholder">Nenhum cliente na sua carteira.</p>
              : visao === "atencao" && !comExcecao.length && !filtro && !termo
                ? <p className="fazer-hoje-vazio">Nenhum cliente precisa de atenção agora 🎉</p>
                : (
                  <TabelaCarteira linhas={visiveis} tarefasPorCliente={porCliente} hoje={hoje} ordem={ordemColuna}
                    aoOrdenar={setOrdemColuna} desempate={desempate} aoMudar={recarregar} aoVerNaSemana={verNaSemana} />
                )}
            {total > 0 && (
              <div className="carteira-rodape">
                {visao === "atencao" ? (
                  <>
                    <span>
                      {filtrados.length > LIMITE_ATENCAO && `Mostrando ${LIMITE_ATENCAO} de ${filtrados.length} · `}
                      {total - comExcecao.length} cliente{total - comExcecao.length === 1 ? "" : "s"} sem exceção
                    </span>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => mudarVisao("completa")}>
                      Ver carteira completa ({total})
                    </button>
                  </>
                ) : (
                  <>
                    <span>{total} clientes</span>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => mudarVisao("atencao", true)}>
                      Recolher ↑
                    </button>
                  </>
                )}
              </div>
            )}
          </section>
          )}
          </div>
        </>
      )}
    </div>
  );
}

// Faixa fina de indicadores (uma linha, com divisórias), nas duas abas. Só
// contam. "Tarefas hoje" abre a Semana; os outros filtram a Carteira.
const ROTULO_FILTRO: Record<Filtro, string> = {
  tarefas: "Tarefas hoje", flags: "Flags abertas", contato: "Contato vencido", health: "Health vermelho",
  urs: "Queda de URs", pendencias: "Pendências",
};

// Barra verde/âmbar/vermelho: proporção de clientes em cada faixa de Health.
function BarraHealth({ faixas }: { faixas?: Contadores["health_faixas"] }) {
  const total = faixas ? faixas.verde + faixas.ambar + faixas.vermelho : 0;
  if (!faixas || !total) return null;
  return (
    <span className="carteira-health-barra" aria-hidden="true"
      title={`${faixas.verde} verde, ${faixas.ambar} âmbar, ${faixas.vermelho} vermelho`}>
      {(["verde", "ambar", "vermelho"] as const).map((cor) => faixas[cor]
        ? <span key={cor} className={`barra-${cor}`} style={{ flexGrow: faixas[cor] }} /> : null)}
    </span>
  );
}

function FaixaIndicadores({ contadores: c, filtro, aoFiltrar }: {
  contadores: Contadores; filtro: Filtro | null; aoFiltrar: (f: Filtro) => void;
}) {
  const itens: { f: Filtro; valor: string; rotulo: string; extra?: string; classeValor?: string; titulo: string; barra?: boolean }[] = [
    { f: "tarefas", valor: String(c.tarefas_hoje), rotulo: "Tarefas hoje",
      extra: c.tarefas_atrasadas ? `${c.tarefas_atrasadas} atrasada${c.tarefas_atrasadas === 1 ? "" : "s"}` : undefined,
      titulo: "Abrir a Semana em Hoje" },
    { f: "flags", valor: String(c.flags), rotulo: "Flags abertas", titulo: "Filtrar: clientes com flag aberta" },
    { f: "contato", valor: c.contato_em_dia_pct === null ? "—" : `${String(c.contato_em_dia_pct).replace(".", ",")}%`,
      rotulo: "Contato em dia", titulo: "Filtrar: clientes com contato vencido" },
    { f: "health", valor: c.health_medio ? String(c.health_medio.score) : "—", rotulo: "Health médio",
      barra: true, titulo: "Filtrar: clientes com Health na faixa vermelha" },
    { f: "urs", valor: String(c.queda_urs), rotulo: "Queda de URs", titulo: "Filtrar: clientes com queda de URs de 5% ou mais" },
    { f: "pendencias", valor: String(c.pendencias), rotulo: "Pendências", titulo: "Filtrar: churn sem motivo ou boleto" },
  ];
  return (
    <div className="carteira-faixa" role="group" aria-label="Resumo">
      {itens.map((i) => (
        <button key={i.f} type="button" className={`carteira-faixa-item${filtro === i.f ? " ativo" : ""}`}
          aria-pressed={filtro === i.f} title={i.titulo} onClick={() => aoFiltrar(i.f)}
          aria-label={`${i.rotulo}: ${i.valor}${i.extra ? `, ${i.extra}` : ""}`}>
          <span className={`carteira-faixa-valor${i.classeValor ? ` ${i.classeValor}` : ""}`}>{i.valor}</span>
          <span className="carteira-faixa-rotulo">{i.rotulo}</span>
          {i.extra && <span className="carteira-faixa-extra">{i.extra}</span>}
          {i.barra && <BarraHealth faixas={c.health_faixas} />}
        </button>
      ))}
    </div>
  );
}
