import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { api } from "../../api";
import { Botao } from "../../componentes/Botao";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { abrirCliente, CardApp, type AcoesCard } from "./CardApp";
import {
  clientesEmDesenvolvimento, dataBr, diasDesde, ETAPA_ENTREGUE, filtrar, porEtapa, rotuloPlataforma,
  semChaveVirada, type Card, type Dados, type Etapa, type Filtros,
} from "./dados";
import {
  mensagemDeErro, ModalAdicionar, ModalComentario, ModalDados, ModalEditar, ModalInfo, ModalPendencias,
  ModalRelatorio, ModalVincular,
} from "./Modais";

// Tela App Personalizado (2026-12-08): kanban dos aplicativos personalizados
// vendidos. Colunas e regras em app_personalizado_sql.py; documentação em
// docs/DOCUMENTACAO_FUNCIONAL.md ("App Personalizado").

type Lista = {
  ok: boolean; error?: string; pode_editar?: boolean; cards: Card[]; dados: Record<string, Dados>;
  etapas: Etapa[]; comerciais: string[];
};

type Janela =
  | { tipo: "editar" | "vincular" | "info" | "dados" | "comentario"; card: Card }
  | { tipo: "adicionar" | "pendencias" | "relatorio" };

const JSON_HEADERS = { "Content-Type": "application/json" };

declare global {
  interface Window { invalidarCacheFichaTimeline?: (clienteId: unknown) => void }
}

// A Ficha (ficha-historico.js) guarda em memória a Timeline do último cliente
// aberto. Toda ação do kanban pode gerar acontecimento lá: limpa esse cache
// pra Ficha buscar de novo e mostrar o evento na hora.
function limparTimelineDaFicha(...ids: (number | null | undefined)[]) {
  for (const id of ids) if (id != null) window.invalidarCacheFichaTimeline?.(id);
}
const MARGEM_INFERIOR = 16;

// O kanban (ou a lista) ocupa a altura livre até o fim da janela. A página
// inteira tem zoom (--ui-zoom no base.css): getBoundingClientRect e
// innerHeight vêm em pixels da tela, e a altura em CSS precisa ser dividida
// pelo zoom.
function useAlturaLivre(ativo: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const ajustar = () => {
      const el = ref.current;
      if (!el) return;
      const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ui-zoom")) || 1;
      const livre = window.innerHeight - el.getBoundingClientRect().top - MARGEM_INFERIOR;
      el.style.height = `${Math.max(320, livre / zoom)}px`;
    };
    ajustar();
    window.addEventListener("resize", ajustar);
    return () => window.removeEventListener("resize", ajustar);
  }, [ativo]);
  return ref;
}

export function TelaAppPersonalizado() {
  const [lista, setLista] = useState<Lista | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [visao, setVisao] = useState<"kanban" | "lista">("kanban");
  const [filtros, setFiltros] = useState<Filtros>({ busca: "", comercial: "" });
  const [semVirada, setSemVirada] = useState(false);
  const [soSemVinculo, setSoSemVinculo] = useState(false);
  const areaRef = useAlturaLivre(`${visao}-${!!lista}-${!!aviso}`);
  const [janela, setJanela] = useState<Janela | null>(null);
  const [arrastandoSobre, setArrastandoSobre] = useState("");

  const aplicarLista = useCallback((r: Lista) => {
    if (!r.ok) throw new Error(r.error || "Falha ao carregar o kanban.");
    setLista(r);
  }, []);

  useEffect(() => {
    api<Lista>("/api/app-personalizado").then(aplicarLista).catch((e) => setErro(mensagemDeErro(e)));
  }, [aplicarLista]);

  // Troca os cards de um grupo (resposta do PATCH) sem recarregar tudo.
  const trocarGrupo = useCallback((novos: Card[]) => {
    if (!novos.length) return;
    const grupo = novos[0].grupo_id;
    setLista((l) => l && { ...l, cards: [...l.cards.filter((c) => c.grupo_id !== grupo), ...novos] });
  }, []);

  const mostrarErro = (e: unknown) => {
    setAviso(mensagemDeErro(e));
    setTimeout(() => setAviso(""), 6000);
  };

  const salvar = useCallback(async (card: Card, mudancas: Record<string, unknown>) => {
    const r = await api<{ ok: boolean; error?: string; cards?: Card[] }>(`/api/app-personalizado/cards/${card.id}`, {
      method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify(mudancas),
    });
    if (!r.ok) throw new Error(r.error || "Falha ao salvar.");
    trocarGrupo(r.cards || []);
    limparTimelineDaFicha(card.cliente_id, mudancas.cliente_id as number | undefined);
  }, [trocarGrupo]);

  const mover = useCallback(async (card: Card, stage: string) => {
    if (card.stage === stage) return;
    const r = await api<Lista>(`/api/app-personalizado/cards/${card.id}/mover`, {
      method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ stage }),
    });
    aplicarLista(r);
    limparTimelineDaFicha(card.cliente_id);
  }, [aplicarLista]);

  const acoes: AcoesCard = useMemo(() => ({
    editar: (card) => setJanela({ tipo: "editar", card }),
    info: (card) => setJanela({ tipo: "info", card }),
    vincular: (card) => setJanela({ tipo: "vincular", card }),
    dados: (card) => setJanela({ tipo: "dados", card }),
    comentario: (card) => setJanela({ tipo: "comentario", card }),
    salvar: (card, mudancas) => { salvar(card, mudancas).catch(mostrarErro); },
    prioridade: (card, valor) => {
      api<{ ok: boolean; error?: string; prioridades?: Record<string, number> }>(
        `/api/app-personalizado/grupos/${card.grupo_id}/prioridade`,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ prioridade: valor }) })
        .then((r) => {
          if (!r.ok) throw new Error(r.error || "Falha ao mudar a prioridade.");
          const p = r.prioridades || {};
          setLista((l) => l && { ...l, cards: l.cards.map((c) => (String(c.id) in p ? { ...c, prioridade: p[c.id] } : c)) });
        })
        .catch(mostrarErro);
    },
    excluir: (card) => {
      const quais = card.plataforma ? `o card ${rotuloPlataforma(card.plataforma)} de ${card.empresa}` : `o card de ${card.empresa}`;
      if (!window.confirm(`Excluir ${quais}? Isso não pode ser desfeito.`)) return;
      api<Lista>(`/api/app-personalizado/cards/${card.id}`, { method: "DELETE" })
        .then((r) => { aplicarLista(r); limparTimelineDaFicha(card.cliente_id); }).catch(mostrarErro);
    },
  }), [salvar, aplicarLista]);

  if (erro) return <p className="placeholder erro">{erro}</p>;
  if (!lista) return <p className="placeholder">Carregando o kanban…</p>;

  const podeEditar = !!lista.pode_editar;
  const filtrados = filtrar(lista.cards, filtros);
  const qtdSemVinculo = new Set(filtrados.filter((c) => !c.cliente_id).map((c) => c.grupo_id)).size;
  const visiveis = soSemVinculo ? filtrados.filter((c) => !c.cliente_id) : filtrados;
  const colunas = porEtapa(visiveis, lista.etapas);
  const maxPrioridade = clientesEmDesenvolvimento(lista.cards);
  const qtdSemVirada = semChaveVirada(visiveis).length;

  const soltar = (stage: string, idTexto: string) => {
    setArrastandoSobre("");
    const card = lista.cards.find((c) => String(c.id) === idTexto);
    if (card) mover(card, stage).catch(mostrarErro);
  };

  const fechar = () => setJanela(null);
  const cardAtual = (card: Card) => lista.cards.find((c) => c.id === card.id) || card;

  return (
    <div className="app-tela">
      <div className="app-barra">
        <div className="app-filtros">
          <input type="search" className="app-busca" placeholder="Buscar cliente…" value={filtros.busca}
            onChange={(e) => setFiltros({ ...filtros, busca: e.target.value })} aria-label="Buscar cliente" />
          <select value={filtros.comercial} onChange={(e) => setFiltros({ ...filtros, comercial: e.target.value })}
            aria-label="Comercial">
            <option value="">Todos os comerciais</option>
            {lista.comerciais.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {(qtdSemVinculo > 0 || soSemVinculo) && (
            <button type="button" className={`app-chip app-chip-vinculo${soSemVinculo ? " ativo" : ""}`}
              aria-pressed={soSemVinculo} onClick={() => setSoSemVinculo(!soSemVinculo)}
              title="Mostrar só os clientes que ainda não estão ligados a uma empresa do cadastro">
              <span className="material-symbols-outlined" aria-hidden="true">link_off</span>
              Sem empresa ligada ({qtdSemVinculo})
            </button>
          )}
        </div>
        <div className="app-botoes">
          <div className="app-alternar" role="tablist" aria-label="Visão">
            <button type="button" role="tab" aria-selected={visao === "kanban"}
              className={visao === "kanban" ? "ativo" : ""} onClick={() => setVisao("kanban")}>
              <span className="material-symbols-outlined" aria-hidden="true">view_kanban</span>Kanban
            </button>
            <button type="button" role="tab" aria-selected={visao === "lista"}
              className={visao === "lista" ? "ativo" : ""} onClick={() => setVisao("lista")}>
              <span className="material-symbols-outlined" aria-hidden="true">list</span>Lista
            </button>
          </div>
          <Botao onClick={() => setJanela({ tipo: "pendencias" })}>
            <span className="material-symbols-outlined" aria-hidden="true">assignment_late</span>Gerar pendências
          </Botao>
          <Botao onClick={() => setJanela({ tipo: "relatorio" })}>
            <span className="material-symbols-outlined" aria-hidden="true">summarize</span>Relatório
          </Botao>
          {podeEditar && (
            <Botao papel="primary" onClick={() => setJanela({ tipo: "adicionar" })}>
              <span className="material-symbols-outlined" aria-hidden="true">add</span>Adicionar empresa
            </Botao>
          )}
        </div>
      </div>
      {aviso && <p className="feed-erro app-aviso" role="alert">{aviso}</p>}

      {visao === "kanban" ? (
        <div className="app-kanban" ref={areaRef}>
          {lista.etapas.map((etapa) => {
            const doStage = colunas[etapa.codigo] || [];
            const entregue = etapa.codigo === ETAPA_ENTREGUE;
            const mostrados = entregue && semVirada ? doStage.filter((c) => !c.chave_virada) : doStage;
            return (
              <section key={etapa.codigo}
                className={`app-coluna${arrastandoSobre === etapa.codigo ? " app-coluna-alvo" : ""}`}
                aria-label={etapa.rotulo}
                onDragOver={(e) => { if (podeEditar) { e.preventDefault(); setArrastandoSobre(etapa.codigo); } }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setArrastandoSobre("");
                }}
                onDrop={(e) => { e.preventDefault(); soltar(etapa.codigo, e.dataTransfer.getData("text/plain")); }}>
                <header className="app-coluna-topo">
                  <div>
                    <h3>{etapa.rotulo}</h3>
                    <span className="app-coluna-qtd">
                      {doStage.length} {doStage.length === 1 ? "card" : "cards"}
                      {entregue && (
                        <button type="button" className={`app-chip${semVirada ? " ativo" : ""}`} aria-pressed={semVirada}
                          onClick={() => setSemVirada(!semVirada)} title="Mostrar só os entregues sem chave virada">
                          Sem virada ({qtdSemVirada})
                        </button>
                      )}
                    </span>
                  </div>
                  <a className={`app-xlsx${doStage.length ? "" : " desabilitado"}`}
                    href={`/api/app-personalizado/exportar?stage=${etapa.codigo}`}
                    aria-disabled={!doStage.length} title={`Exportar ${etapa.rotulo} (XLSX)`}
                    onClick={(e) => { if (!doStage.length) e.preventDefault(); }}>
                    <span className="material-symbols-outlined" aria-hidden="true">table_view</span>XLSX
                  </a>
                </header>
                <div className="app-coluna-cards">
                  {mostrados.map((card) => (
                    <CardApp key={card.id} card={card} dados={lista.dados[String(card.grupo_id)]}
                      maxPrioridade={maxPrioridade} podeEditar={podeEditar} acoes={acoes} />
                  ))}
                  {!mostrados.length && <p className="app-coluna-vazia">Nenhum card</p>}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <VisaoLista cards={visiveis} etapas={lista.etapas} dados={lista.dados} podeEditar={podeEditar} acoes={acoes}
          areaRef={areaRef} />
      )}
      {janela?.tipo === "vincular" && (
        <ModalVincular card={cardAtual(janela.card)} aoFechar={fechar}
          aoSalvar={(clienteId) => salvar(cardAtual(janela.card), { cliente_id: clienteId })} />
      )}

      {janela?.tipo === "adicionar" && (
        <ModalAdicionar aoFechar={fechar} aoCriar={(card) => {
          setLista((l) => l && { ...l, cards: [...l.cards, card] });
          limparTimelineDaFicha(card.cliente_id);
          api<Lista>("/api/app-personalizado").then(aplicarLista).catch(mostrarErro);
          fechar();
        }} />
      )}
      {janela?.tipo === "editar" && (
        <ModalEditar card={cardAtual(janela.card)} etapas={lista.etapas} aoFechar={fechar}
          aoSalvar={(m) => salvar(cardAtual(janela.card), m)} aoMover={(s) => mover(cardAtual(janela.card), s)} />
      )}
      {janela?.tipo === "comentario" && (
        <ModalComentario card={cardAtual(janela.card)} podeEditar={podeEditar} aoFechar={fechar}
          aoSalvar={(texto) => salvar(cardAtual(janela.card), { pending_comment: texto })} />
      )}
      {janela?.tipo === "info" && <ModalInfo card={cardAtual(janela.card)} aoFechar={fechar} />}
      {janela?.tipo === "dados" && (
        <ModalDados card={janela.card} dados={lista.dados[String(janela.card.grupo_id)]} podeEditar={podeEditar}
          aoFechar={fechar} aoSalvar={async (valores) => {
            const r = await api<{ ok: boolean; error?: string; dados?: Dados }>(
              `/api/app-personalizado/grupos/${janela.card.grupo_id}/dados`,
              { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(valores) });
            if (!r.ok || !r.dados) throw new Error(r.error || "Falha ao salvar os dados.");
            const novos = r.dados;
            setLista((l) => l && { ...l, dados: { ...l.dados, [String(novos.grupo_id)]: novos } });
          }} />
      )}
      {janela?.tipo === "pendencias" && (
        <ModalPendencias cards={lista.cards} dados={lista.dados} etapas={lista.etapas} aoFechar={fechar} />
      )}
      {janela?.tipo === "relatorio" && <ModalRelatorio cards={lista.cards} etapas={lista.etapas} aoFechar={fechar} />}
    </div>
  );
}

function VisaoLista({ cards, etapas, dados, podeEditar, acoes, areaRef }: {
  cards: Card[]; etapas: Etapa[]; dados: Record<string, Dados>; podeEditar: boolean; acoes: AcoesCard;
  areaRef: RefObject<HTMLDivElement | null>;
}) {
  // Tabela padrão (<Tabela>): toda coluna ordena. Sem ordem escolhida, vale a
  // ordem de antes (etapa do kanban → empresa → plataforma), que também
  // desempata.
  const [ordemTabela, setOrdemTabela] = useState<OrdemTabela | null>(null);
  const posicao = useMemo(() => Object.fromEntries(etapas.map((e, i) => [e.codigo, i])), [etapas]);
  const rotulo = useMemo(() => Object.fromEntries(etapas.map((e) => [e.codigo, e.rotulo])), [etapas]);
  const desempate = useCallback((a: Card, b: Card) =>
    posicao[a.stage] - posicao[b.stage] || a.empresa.localeCompare(b.empresa, "pt-BR")
    || (a.plataforma || "").localeCompare(b.plataforma || "") * -1, [posicao]);
  const colunas = useMemo((): Coluna<Card>[] => [
    { id: "empresa", rotulo: "Empresa", valor: (c) => c.empresa, celula: (c) => (
      <>
        {c.idcentral
          ? <button type="button" className="app-card-nome" onClick={(e) => { e.stopPropagation(); abrirCliente(c, acoes, podeEditar); }}
            title="Abrir a ficha do cliente">{c.empresa}</button>
          : c.empresa}
        {c.idcentral
          ? <span className="app-sub">{c.idcentral}</span>
          : podeEditar && (
            <button type="button" className="app-vincular-link" onClick={() => acoes.vincular(c)}>
              Ligar empresa do cadastro
            </button>
          )}
      </>
    ) },
    { id: "plataforma", rotulo: "Plataforma", valor: (c) => rotuloPlataforma(c.plataforma) || null,
      celula: (c) => rotuloPlataforma(c.plataforma) || "—" },
    { id: "etapa", rotulo: "Etapa", valor: (c) => posicao[c.stage] ?? null, celula: (c) => rotulo[c.stage] || c.stage },
    { id: "csm", rotulo: "CSM", valor: (c) => c.csm || null, celula: (c) => c.csm || "—" },
    { id: "comercial", rotulo: "Comercial", valor: (c) => c.comercial || null, celula: (c) => c.comercial || "—" },
    { id: "inicio", rotulo: "Início", valor: (c) => c.start_date || null, celula: (c) => dataBr(c.start_date),
      sentidoInicial: "desc" },
    { id: "dias_inicio", rotulo: "Dias desde o início", num: true, valor: (c) => diasDesde(c.start_date) ?? null,
      celula: (c) => diasDesde(c.start_date) ?? "—", sentidoInicial: "desc" },
    { id: "dias_etapa", rotulo: "Dias na etapa", num: true, valor: (c) => diasDesde(c.etapa_desde) ?? null,
      celula: (c) => diasDesde(c.etapa_desde) ?? "—", sentidoInicial: "desc" },
    { id: "dados", rotulo: "Dados", valor: (c) => { const d = dados[String(c.grupo_id)]; return d && d.total ? d.concluidos / d.total : null; },
      celula: (c) => { const d = dados[String(c.grupo_id)]; return d ? `${d.concluidos}/${d.total}` : "—"; } },
    { id: "situacao", rotulo: "Situação", className: "app-situacao", valor: (c) => situacao(c) },
  ], [acoes, podeEditar, posicao, rotulo, dados]);
  return (
    <div className="app-tabela-rolavel" ref={areaRef}>
      <Tabela linhas={cards} colunas={colunas} chave={(c) => String(c.id)}
        ordem={ordemTabela} aoOrdenar={setOrdemTabela} desempate={desempate}
        acao={(c) => (
          <span className="app-tabela-acoes">
            <button type="button" className="btn-ghost btn-sm" disabled={!podeEditar} onClick={() => acoes.editar(c)}>Editar</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => acoes.info(c)}>Info</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => acoes.dados(c)}>Dados</button>
          </span>
        )}
        className="app-lista-tabela" vazio="Nenhum card com esses filtros." />
    </div>
  );
}

function situacao(c: Card): string {
  if (c.stage === "em_desenvolvimento") return c.prioridade ? `Prioridade ${c.prioridade}` : "Sem prioridade";
  if (c.stage === "recusado_loja") return c.motivo_recusa || "Sem motivo informado";
  if (c.stage === ETAPA_ENTREGUE) {
    return [c.chave_virada ? "Chave virada" : "Sem chave virada", c.publicado ? "Publicado" : "Não publicado"].join(" · ");
  }
  if (c.stage === "formulario" && c.comentario) return c.comentario;
  return "";
}
