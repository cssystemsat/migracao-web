import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { api } from "../../api";
import { EstadoVazio } from "../../componentes/EstadoVazio";
import { podeOperar } from "../../tarefas/usuario";
import {
  corChatEvento, dadosAcontecimentoDaNota, dataBR, dataLocalIso, EVENTO_TAG_CHIP, eventoHistoricoExterno, horaLocal,
  horaOrdemEventoChat, iniciaisNome, resumoLinhaCompacta, SETORES_ACONTECIMENTO, type Evento, type Nota,
} from "./historicoDados";
import { abrirModalAcontecimento, type ClienteAcontecimento } from "./ModalAcontecimento";
import {
  editarNota, excluirEvento, excluirNota, gravarRascunho, lerRascunho, radarMudou, salvarNota, voltarEventoANota,
} from "./registros";

// Lista em formato de chat (Histórico → Detalhado e painel de Anotações):
// mais antigo em cima, mais recente embaixo, um divisor por dia. Mesmas
// classes de antes (.ficha-chat-*, .ficha-comentario*, static/css/ficha-historico.css).

const IconeTarefa = () => (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="3" /><path d="m8 12 3 3 5-6" />
  </svg>
);
const IconeLapis = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </svg>
);
const IconeLixeira = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 6h18" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" />
    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </svg>
);
const IconeVoltarNota = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);
export const IconeAcontecimento = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 13v8" /><path d="M12 3v3" />
    <path d="M4 6a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h13a2 2 0 0 0 1.152-.365l3.424-2.317a1 1 0 0 0 0-1.635l-3.424-2.318A2 2 0 0 0 17 6z" />
  </svg>
);

export type AcoesChat = {
  editarEvento?: (ev: Evento) => void;
  voltarANota?: (ev: Evento) => Promise<boolean>;
  excluirEvento?: (ev: Evento) => Promise<boolean>;
  excluirNota?: (nota: Nota) => Promise<boolean>;
  transformarNota?: (nota: Nota) => void;
  editarNota?: (nota: Nota, texto: string) => Promise<void>;
};

// Abre a tarefa onde a pessoa a vê: na lista do cliente e, se ela saiu do
// cliente, entre as públicas; senão pelo id. Só com pode_abrir.
async function abrirTarefaDoHistorico(clienteId: number, tarefaId: number) {
  if (typeof window.abrirDetalhesTarefa !== "function") return;
  let tarefa = null;
  for (const url of [`/api/tarefas?cliente_id=${encodeURIComponent(clienteId)}`, "/api/tarefas?publicas=1"]) {
    try {
      const data = await api<{ ok: boolean; tarefas?: { id: number }[] }>(url);
      tarefa = ((data.ok && data.tarefas) || []).find((t) => t.id === tarefaId) || null;
    } catch { tarefa = null; }
    if (tarefa) break;
  }
  void window.abrirDetalhesTarefa(tarefa as never || tarefaId);
}

function abrirRadar(clienteId: number, ocorrenciaId: string) {
  void window.abrirOcorrenciaRadar?.(clienteId, ocorrenciaId, () => radarMudou(clienteId));
}

function ChipTag({ ev }: { ev: Evento }) {
  const chip = EVENTO_TAG_CHIP[ev.tag || ""];
  return (
    <span className="ficha-chat-mensagem-tag"
      style={{ backgroundColor: chip ? chip.bg : "var(--cinza-100)", color: chip ? chip.fg : "var(--cinza-700)" }}>
      {ev.tag || ev.setor || ""}
    </span>
  );
}

function RotuloTarefa() {
  return <span className="ficha-chat-mensagem-tarefa-rotulo"><IconeTarefa />Tarefa</span>;
}

// Nome da tarefa: link para os detalhes só se a pessoa ainda vê a tarefa.
function NomeTarefa({ ev }: { ev: Evento }) {
  const t = ev.tarefa!;
  const nome = t.titulo || "Tarefa sem título";
  if (t.existe && t.podeAbrir && t.id) {
    return (
      <button type="button" className="ficha-chat-mensagem-tarefa-link ficha-chat-mensagem-tarefa-nome" title="Abrir a tarefa"
        onClick={(e) => { e.stopPropagation(); void abrirTarefaDoHistorico(t.clienteId, t.id!); }}>
        {nome}
      </button>
    );
  }
  return (
    <span className="ficha-chat-mensagem-tarefa-excluida ficha-chat-mensagem-tarefa-nome" title={nome}>
      {`${nome} ${t.existe ? "(sem acesso)" : "(tarefa excluída)"}`}
    </span>
  );
}

function BotaoRadar({ ev, titulo }: { ev: Evento; titulo: string }) {
  const { clienteId, ocorrenciaId } = ev.radar!;
  return (
    <button type="button" className="ficha-chat-mensagem-tarefa-link" title={titulo}
      onClick={(e) => { e.stopPropagation(); abrirRadar(clienteId, ocorrenciaId); }}>
      Ver e comentar
    </button>
  );
}

// Botão de ação que fica desabilitado enquanto a ação roda (e volta se ela
// não terminar com sucesso).
function BotaoAcao({ classe, titulo, aoClicar, children }: {
  classe: string; titulo: string; aoClicar: () => Promise<boolean> | void; children: ReactNode;
}) {
  const [rodando, setRodando] = useState(false);
  const montado = useRef(true);
  useEffect(() => () => { montado.current = false; }, []);
  return (
    <button type="button" className={classe} title={titulo} aria-label={titulo} disabled={rodando}
      onClick={async (e) => {
        e.stopPropagation();
        const r = aoClicar();
        if (!r) return;
        setRodando(true);
        const ok = await r;
        if (!ok && montado.current) setRodando(false);
      }}>
      {children}
    </button>
  );
}

// Cartão do acontecimento em 2 linhas: tag + título + hora (+ editado, ações);
// autor · setor · origem · descrição (cortada; clicar mostra inteira).
function Mensagem({ ev, acoes }: { ev: Evento; acoes: AcoesChat }) {
  const [expandido, setExpandido] = useState(false);
  const pode = podeOperar();
  const horaEv = horaOrdemEventoChat(ev, dataLocalIso);
  const real = !ev.sintetico && !!ev.id;
  const partes: [string, string, string?][] = [];
  if (ev.responsavel) partes.push(["ficha-chat-mensagem-responsavel", ev.responsavel]);
  if (ev.setor) partes.push(["ficha-chat-mensagem-setor", ev.setor]);
  if (ev.sintetico && !ev.tarefa) partes.push(["ficha-chat-mensagem-sintetico-rotulo", ev.sinteticoRotulo || "registrado no cadastro de migração"]);
  if (ev.nota_id) {
    const quando = ev.nota_criado_em ? `${dataBR(dataLocalIso(ev.nota_criado_em))} às ${horaLocal(ev.nota_criado_em)}` : "";
    partes.push(["ficha-chat-mensagem-sintetico-rotulo ficha-chat-mensagem-veio-nota", "veio de uma nota",
      `Nota de ${ev.nota_autor_nome || "Usuário"}${quando ? ` em ${quando}` : ""}`]);
  }
  let editadoDica = "";
  if (ev.editado_em) {
    const quando = new Date(ev.editado_em);
    const txt = Number.isNaN(quando.getTime()) ? "" : `${quando.toLocaleDateString("pt-BR")} ${horaLocal(ev.editado_em)}`;
    editadoDica = `Editado em ${txt}${ev.editado_por ? ` por ${ev.editado_por}` : ""}`;
  }
  const comDescricao = !!ev.descricao;
  const classes = ["ficha-chat-mensagem", ev.sintetico && "sintetico", comDescricao && "com-descricao", expandido && "expandido"];
  return (
    <div className={classes.filter(Boolean).join(" ")} style={{ "--ficha-chat-acento": corChatEvento(ev) } as React.CSSProperties}
      title={comDescricao ? "Clique para ver a descrição inteira" : undefined}
      onClick={comDescricao ? () => setExpandido((x) => !x) : undefined}>
      <div className="ficha-chat-mensagem-linha1">
        {ev.tag && <ChipTag ev={ev} />}
        {ev.tarefa && <RotuloTarefa />}
        {ev.tarefa && <NomeTarefa ev={ev} />}
        <span className={`ficha-chat-mensagem-titulo${ev.tarefa ? " ficha-chat-mensagem-tarefa-resumo" : ""}`} title={ev.titulo || ""}>{ev.titulo}</span>
        {ev.radar && <BotaoRadar ev={ev} titulo="Abrir a ocorrência do Radar (atualizações e registrar atualização)" />}
        {ev.editado_em && <span className="ficha-chat-mensagem-editado" title={editadoDica}>(editado)</span>}
        {horaEv && (
          <time className="ficha-chat-mensagem-data" dateTime={horaEv} title={`${dataBR(ev.data)} ${horaLocal(horaEv)}`}>{horaLocal(horaEv)}</time>
        )}
        {real && acoes.editarEvento && pode && (
          <button type="button" className="ficha-chat-mensagem-editar" title="Editar acontecimento" aria-label="Editar acontecimento"
            onClick={(e) => { e.stopPropagation(); acoes.editarEvento!(ev); }}>
            <IconeLapis />
          </button>
        )}
        {real && acoes.excluirEvento && pode && (
          <BotaoAcao classe="ficha-chat-mensagem-editar ficha-chat-mensagem-excluir" titulo="Excluir acontecimento"
            aoClicar={() => acoes.excluirEvento!(ev)}>
            <IconeLixeira />
          </BotaoAcao>
        )}
        {real && ev.nota_id && acoes.voltarANota && pode && (
          <BotaoAcao classe="ficha-chat-mensagem-editar ficha-chat-mensagem-voltar-nota" titulo="Voltar a ser nota"
            aoClicar={() => acoes.voltarANota!(ev)}>
            <IconeVoltarNota />
          </BotaoAcao>
        )}
      </div>
      {(partes.length > 0 || comDescricao) && (
        <div className="ficha-chat-mensagem-linha2">
          {partes.map(([classe, texto, dica]) => <span key={classe} className={classe} title={dica}>{texto}</span>)}
          {comDescricao && <span className="ficha-chat-mensagem-descricao">{ev.descricao}</span>}
        </div>
      )}
    </div>
  );
}

// Linha compacta, sem borda de cartão: tarefas e Outras áreas (SSXDesk,
// Radar, NPS). Chamados, atendimentos, NPS e o grupo abrem a descrição ao clicar.
function LinhaCompacta({ ev }: { ev: Evento }) {
  const [expandido, setExpandido] = useState(false);
  const tituloRadar = ev.radar && ev.radarNumero ? `Ocorrência #${ev.radarNumero}${ev.radarTipo ? ` · ${ev.radarTipo}` : ""}` : "";
  const resumo = resumoLinhaCompacta(ev);
  let detalhe: ReactNode = null;
  if (ev.grupoAtendimentos) {
    detalhe = (
      <ul className="ficha-chat-compacta-detalhe ficha-chat-compacta-grupo">
        {ev.grupoAtendimentos.map((a) => {
          const texto = a.detalhe ?? a.descricao;
          return <li key={String(a.id)}><strong>{a.titulo}</strong>{texto ? ` — ${texto}` : null}</li>;
        })}
      </ul>
    );
  } else if (!ev.radar) {
    const texto = ev.detalhe ?? ev.descricao;
    if (texto) detalhe = <p className="ficha-chat-compacta-detalhe">{texto}</p>;
  }
  const alternar = () => setExpandido((x) => !x);
  const props = detalhe ? {
    tabIndex: 0, role: "button", "aria-expanded": expandido, onClick: alternar,
    onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); alternar(); }
    },
  } : {};
  const titulo = tituloRadar || (detalhe ? (ev.grupoAtendimentos ? "Clique para ver os atendimentos" : "Clique para ver a descrição") : undefined);
  return (
    <div className={["ficha-chat-compacta", detalhe && "com-descricao", expandido && "expandido"].filter(Boolean).join(" ")}
      style={{ "--ficha-chat-acento": corChatEvento(ev) } as React.CSSProperties} title={titulo} {...props}>
      <div className="ficha-chat-compacta-linha">
        {ev.tarefa ? <RotuloTarefa /> : <ChipTag ev={ev} />}
        {ev.tarefa && <NomeTarefa ev={ev} />}
        <span className="ficha-chat-compacta-resumo" title={tituloRadar ? undefined : resumo}>{resumo}</span>
        {ev.responsavel && <span className="ficha-chat-compacta-responsavel">{ev.responsavel}</span>}
        {ev.radar && <BotaoRadar ev={ev} titulo="Abrir a ocorrência do Radar (relatório completo, atualizações e registrar atualização)" />}
        {ev.criado_em && <time className="ficha-chat-mensagem-data" dateTime={ev.criado_em}>{horaLocal(ev.criado_em)}</time>}
      </div>
      {detalhe}
    </div>
  );
}

function ItemEvento({ ev, acoes, classeExtra }: { ev: Evento; acoes: AcoesChat; classeExtra?: string }) {
  const compacta = !!ev.tarefa || eventoHistoricoExterno(ev);
  return (
    <div className={["ficha-chat-item", compacta && "ficha-chat-item-compacto", classeExtra].filter(Boolean).join(" ")}>
      <div className="ficha-chat-rail"><span className="ficha-chat-rail-ponto" style={{ backgroundColor: corChatEvento(ev) }} /></div>
      {compacta ? <LinhaCompacta ev={ev} /> : <Mensagem ev={ev} acoes={acoes} />}
    </div>
  );
}

// Edição no próprio balão: Salvar/Cancelar, Ctrl+Enter salva, Esc cancela.
function EdicaoNota({ nota, aoEditar, aoFechar }: { nota: Nota; aoEditar: (nota: Nota, texto: string) => Promise<void>; aoFechar: () => void }) {
  const [texto, setTexto] = useState(nota.texto);
  const [salvando, setSalvando] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const c = campo.current;
    if (!c) return;
    c.focus();
    c.setSelectionRange(c.value.length, c.value.length);
  }, []);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    const novo = texto.trim();
    if (!novo) return;
    if (novo === nota.texto) { aoFechar(); return; }
    setSalvando(true);
    try {
      await aoEditar(nota, novo);
    } catch (err) {
      setSalvando(false);
      window.alert(`Erro ao editar nota: ${String((err as Error).message || err)}`);
    }
  }
  return (
    <form ref={form} className="ficha-comentario-edicao" onSubmit={salvar}>
      <textarea ref={campo} className="ficha-comentario-composer-texto" maxLength={4000} rows={3} aria-label="Editar nota"
        value={texto} onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); aoFechar(); }
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.current?.requestSubmit(); }
        }} />
      <div className="ficha-comentario-edicao-acoes">
        <button type="button" className="btn-secondary ficha-comentario-composer-btn" onClick={aoFechar}>Cancelar</button>
        <button type="submit" className="btn-primary ficha-comentario-composer-btn" disabled={salvando || !texto.trim()}>Salvar</button>
      </div>
    </form>
  );
}

// Balão de nota. Ações no canto (aparecem ao passar o mouse; no toque, menu "⋯").
function ItemNota({ nota, acoes, classeExtra }: { nota: Nota; acoes: AcoesChat; classeExtra?: string }) {
  const [menuAberto, setMenuAberto] = useState(false);
  const [editando, setEditando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const caixaAcoes = useRef<HTMLDivElement>(null);
  const pode = podeOperar();
  // Contato ativo com comentário: aparece como nota, sem ações.
  const ehContato = nota.origem === "contato";
  const podeRegistrar = !ehContato && !!acoes.transformarNota && pode;
  const podeExcluir = !!(nota.pode_excluir && acoes.excluirNota);
  const podeEditar = !!(nota.pode_excluir && acoes.editarNota && pode);

  useEffect(() => {
    if (!menuAberto) return;
    const fora = (e: MouseEvent) => { if (!caixaAcoes.current?.contains(e.target as Node)) setMenuAberto(false); };
    document.addEventListener("click", fora);
    return () => document.removeEventListener("click", fora);
  }, [menuAberto]);

  const editadoDica = nota.editado_em
    ? `Editado em ${dataBR(dataLocalIso(nota.editado_em))} ${horaLocal(nota.editado_em)}${nota.editado_por ? ` por ${nota.editado_por}` : ""}`
    : "";
  const quando = new Date(nota.criado_em);
  const dicaHora = Number.isNaN(quando.getTime()) ? "" : `${quando.toLocaleDateString("pt-BR")} às ${horaLocal(nota.criado_em)}`;
  return (
    <div className={["ficha-chat-item ficha-chat-item-comentario", classeExtra].filter(Boolean).join(" ")}>
      <div className="ficha-chat-rail"><span className="ficha-chat-rail-ponto comentario" /></div>
      <div className="ficha-comentario">
        <span className="ficha-comentario-avatar" aria-hidden="true">{iniciaisNome(nota.autor_nome) || "?"}</span>
        <div className="ficha-comentario-conteudo">
          <div className="ficha-comentario-topo">
            <span className="ficha-comentario-autor">{nota.autor_nome || "Usuário"}</span>
            <time className="ficha-comentario-hora" dateTime={nota.criado_em} title={dicaHora}>
              {`${dataBR(dataLocalIso(nota.criado_em))} às ${horaLocal(nota.criado_em)}`}
            </time>
            {nota.editado_em && <span className="ficha-chat-mensagem-editado" title={editadoDica}>(editado)</span>}
            {ehContato && (
              <span className="ficha-chat-mensagem-editado">{["Contato", nota.contato_canal, nota.contato_resultado].filter(Boolean).join(" · ")}</span>
            )}
          </div>
          {(podeRegistrar || podeExcluir || podeEditar) && (
            <div ref={caixaAcoes} className={`ficha-comentario-acoes${menuAberto ? " aberto" : ""}`}>
              <button type="button" className="ficha-comentario-acao ficha-comentario-mais" title="Ações da nota" aria-label="Ações da nota"
                aria-expanded={menuAberto} onClick={() => setMenuAberto((x) => !x)}>
                <span className="material-symbols-outlined" aria-hidden="true">more_horiz</span>
              </button>
              <div className="ficha-comentario-acoes-grupo">
                {podeEditar && (
                  <button type="button" className="ficha-comentario-acao" title="Editar nota" aria-label="Editar nota"
                    onClick={() => { setMenuAberto(false); setEditando(true); }}>
                    <IconeLapis /><span className="ficha-comentario-acao-rotulo">Editar nota</span>
                  </button>
                )}
                {podeRegistrar && (
                  <button type="button" className="ficha-comentario-acao" title="Transformar em acontecimento" aria-label="Transformar em acontecimento"
                    onClick={() => { setMenuAberto(false); acoes.transformarNota!(nota); }}>
                    <IconeAcontecimento /><span className="ficha-comentario-acao-rotulo">Transformar em acontecimento</span>
                  </button>
                )}
                {podeExcluir && (
                  <button type="button" className="ficha-comentario-acao ficha-comentario-excluir" title="Excluir nota" aria-label="Excluir nota"
                    disabled={excluindo}
                    onClick={async () => {
                      setMenuAberto(false);
                      setExcluindo(true);
                      const ok = await acoes.excluirNota!(nota);
                      if (!ok) setExcluindo(false);
                    }}>
                    <IconeLixeira /><span className="ficha-comentario-acao-rotulo">Excluir nota</span>
                  </button>
                )}
              </div>
            </div>
          )}
          {editando && acoes.editarNota
            ? <EdicaoNota nota={nota} aoEditar={async (n, t) => { await acoes.editarNota!(n, t); setEditando(false); }} aoFechar={() => setEditando(false)} />
            : <p className="ficha-comentario-texto">{nota.texto}</p>}
        </div>
      </div>
    </div>
  );
}

function Divisor({ dia }: { dia: string }) {
  const br = dataBR(dia);
  return (
    <div className="ficha-chat-divisor">
      <span>{!br ? "Sem data" : dia === dataLocalIso(Date.now()) ? `Hoje, ${br}` : br}</span>
    </div>
  );
}

// No mesmo dia: acontecimentos sem hora primeiro, depois o resto na ordem da
// hora (notas, tarefas e acontecimentos com hora).
export function ChatLista({ eventos, notas, acoes, vazioTitulo, vazioTexto, classeItem, listaRef }: {
  eventos: Evento[]; notas: Nota[]; acoes: AcoesChat; vazioTitulo?: string; vazioTexto?: string; classeItem?: string;
  listaRef: React.RefObject<HTMLDivElement | null>;
}) {
  const itens = eventos.map((ev) => {
    const hora = horaOrdemEventoChat(ev, dataLocalIso);
    return { dia: ev.data || "", chave: hora ? `${ev.data || ""} 1 ${hora}` : `${ev.data || ""} 0`, id: `e${ev.id}`, ev, nota: null as Nota | null };
  }).concat(notas.map((n) => {
    const dia = dataLocalIso(n.criado_em);
    return { dia, chave: `${dia} 1 ${n.criado_em}`, id: `n${n.id}`, ev: null as unknown as Evento, nota: n };
  }));
  itens.sort((a, b) => a.chave.localeCompare(b.chave));
  const assinatura = itens.map((i) => i.id).join(",");

  // Abre (e volta) rolado até o fim quando a lista muda.
  useLayoutEffect(() => {
    const lista = listaRef.current;
    if (!lista) return;
    const id = requestAnimationFrame(() => { lista.scrollTop = lista.scrollHeight; });
    return () => cancelAnimationFrame(id);
  }, [assinatura, listaRef]);

  if (!itens.length) {
    return (
      <EstadoVazio titulo={vazioTitulo || "Nenhum acontecimento ainda"}
        texto={vazioTexto || 'Clique em "Adicionar acontecimento" para registrar o primeiro.'} />
    );
  }
  const saida: ReactNode[] = [];
  let diaAnterior: string | null = null;
  itens.forEach((it) => {
    if (it.dia !== diaAnterior) {
      saida.push(<Divisor key={`d${it.dia}`} dia={it.dia} />);
      diaAnterior = it.dia;
    }
    saida.push(it.nota
      ? <ItemNota key={it.id} nota={it.nota} acoes={acoes} classeExtra={classeItem} />
      : <ItemEvento key={it.id} ev={it.ev} acoes={acoes} classeExtra={classeItem} />);
  });
  return <>{saida}</>;
}

// Caixa de escrita de nota (Detalhado e painel de Anotações). Cresce com o
// texto até ~5 linhas. Ctrl+Enter salva. O rascunho sobrevive ao redesenho.
export function ComposerNota({ cliente, chaveRascunho, placeholder, rotuloSalvar, dica, classe, comAcontecimento,
  rotuloAcontecimento, focar }: {
  cliente: ClienteAcontecimento; chaveRascunho: string; placeholder?: string; rotuloSalvar?: string; dica?: string;
  classe?: string; comAcontecimento?: boolean; rotuloAcontecimento?: string; focar?: boolean;
}) {
  const chave = `${chaveRascunho}:${cliente.id}`;
  const [texto, setTexto] = useState(() => lerRascunho(chave));
  const [enviando, setEnviando] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);

  useLayoutEffect(() => {
    const c = campo.current;
    if (!c) return;
    c.style.height = "auto";
    c.style.height = `${Math.min(c.scrollHeight, 112)}px`;
    c.style.overflowY = c.scrollHeight > 112 ? "auto" : "hidden";
  }, [texto]);
  useEffect(() => { if (focar) campo.current?.focus({ preventScroll: true }); }, [focar]);

  const mudar = (t: string) => { setTexto(t); gravarRascunho(chave, t); };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t || enviando) return;
    setEnviando(true);
    gravarRascunho(chave, "");
    try {
      await salvarNota(cliente.id, t);
      setTexto("");
      setEnviando(false);
      requestAnimationFrame(() => campo.current?.focus({ preventScroll: true }));
    } catch (err) {
      gravarRascunho(chave, t);
      window.alert(`Erro ao salvar nota: ${String((err as Error).message || err)}`);
      setEnviando(false);
    }
  }

  return (
    <form ref={form} className={`ficha-comentario-composer${classe ? ` ${classe}` : ""}`} onSubmit={enviar}>
      <textarea ref={campo} className="ficha-comentario-composer-texto" rows={1} maxLength={4000}
        placeholder={placeholder || "Escreva uma nota…"} aria-label="Nova nota" value={texto} disabled={enviando}
        onChange={(e) => mudar(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.current?.requestSubmit(); } }} />
      <div className="ficha-comentario-composer-acoes">
        <span className="ficha-comentario-composer-dica">{dica || "Ctrl + Enter salva a nota"}</span>
        {comAcontecimento && (
          <button type="button" className="btn-secondary ficha-comentario-composer-btn" title="Registrar um acontecimento (entra na Timeline)"
            onClick={() => abrirModalAcontecimento(cliente, null, {
              descricao: texto.trim(),
              // Registrou: limpa o rascunho e o campo.
              aoSalvar: () => mudar(""),
            })}>
            <IconeAcontecimento /><span>{rotuloAcontecimento || "Registrar acontecimento"}</span>
          </button>
        )}
        <button type="submit" className="btn-primary ficha-comentario-composer-btn" disabled={enviando || !texto.trim()}>
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>{rotuloSalvar || "Salvar nota"}</span>
        </button>
      </div>
    </form>
  );
}

// Ações do chat para o cliente (Detalhado e painel de Anotações).
export function acoesChat(cliente: ClienteAcontecimento): AcoesChat {
  return {
    editarEvento: (ev) => abrirModalAcontecimento(cliente, ev),
    voltarANota: (ev) => voltarEventoANota(cliente.id, ev),
    excluirEvento: (ev) => excluirEvento(cliente.id, ev),
    excluirNota: (nota) => excluirNota(cliente.id, nota),
    editarNota: (nota, texto) => editarNota(cliente.id, nota, texto),
    transformarNota: (nota: Nota) => {
      const dados = dadosAcontecimentoDaNota(nota, SETORES_ACONTECIMENTO, dataLocalIso);
      abrirModalAcontecimento(cliente, null, { ...dados, setor: dados.setor || undefined, registradoEm: nota.criado_em, nota });
    },
  };
}
