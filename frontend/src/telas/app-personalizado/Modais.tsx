import { CampoCalendario } from "../../componentes/CampoCalendario";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { api } from "../../api";
import { Botao } from "../../componentes/Botao";
import { Tabela } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import {
  CHECKLIST, dataBr, dataHoraBr, pendencias as calcularPendencias, relatorio as calcularRelatorio,
  rotuloPlataforma, textoPendencias, tituloCard,
  type Card, type ClienteCadastro, type Dados, type Etapa, type Movimento,
} from "./dados";

// Janelas da tela App Personalizado. Mesmo visual dos modais do sistema
// (static/css/base.css: .overlay / .modal / .modal-header / .modal-body).

export function mensagemDeErro(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

export function Modal({ titulo, subtitulo, aoFechar, children, largura = "media" }: {
  titulo: string; subtitulo?: string; aoFechar: () => void; children: ReactNode;
  largura?: "estreita" | "media" | "larga";
}) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") aoFechar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aoFechar]);
  return (
    <div className="overlay app-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className={`modal app-modal app-modal-${largura}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="modal-header">
          <div>
            <h3>{titulo}</h3>
            {subtitulo && <p className="modal-subtitulo">{subtitulo}</p>}
          </div>
          <button type="button" className="app-card-icone" aria-label="Fechar" onClick={aoFechar}>
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

function Erro({ texto }: { texto: string }) {
  return texto ? <p className="feed-erro" role="alert">{texto}</p> : null;
}

// --- Escolha de empresa do cadastro (Adicionar Empresa e Editar) ----------

function useClientes() {
  const [clientes, setClientes] = useState<ClienteCadastro[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    api<{ ok: boolean; error?: string; clientes?: ClienteCadastro[] }>("/api/app-personalizado/clientes")
      .then((r) => {
        if (!r.ok) throw new Error(r.error || "Falha ao carregar as empresas.");
        if (vivo) setClientes(r.clientes || []);
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e)));
    return () => { vivo = false; };
  }, []);
  return { clientes, erro };
}

function rotuloCliente(c: ClienteCadastro) {
  return `${c.nome} (${c.idcentral})`;
}

function EscolherCliente({ clientes, valor, aoMudar }: {
  clientes: ClienteCadastro[]; valor: number | null; aoMudar: (c: ClienteCadastro | null) => void;
}) {
  const atual = clientes.find((c) => c.id === valor);
  const [texto, setTexto] = useState(atual ? rotuloCliente(atual) : "");
  useEffect(() => { if (atual) setTexto(rotuloCliente(atual)); }, [atual]);
  return (
    <>
      <input type="text" list="app-clientes-cadastro" value={texto} autoComplete="off"
        placeholder="Digite o nome ou IdCentral…"
        onChange={(e) => {
          setTexto(e.target.value);
          aoMudar(clientes.find((c) => rotuloCliente(c) === e.target.value) || null);
        }} />
      <datalist id="app-clientes-cadastro">
        {clientes.map((c) => <option key={c.id} value={rotuloCliente(c)} />)}
      </datalist>
    </>
  );
}

// --- Adicionar Empresa -------------------------------------------------------

export function ModalAdicionar({ aoFechar, aoCriar }: {
  aoFechar: () => void; aoCriar: (card: Card) => void;
}) {
  const { clientes, erro: erroLista } = useClientes();
  const [cliente, setCliente] = useState<ClienteCadastro | null>(null);
  const [csm, setCsm] = useState("");
  const [comercial, setComercial] = useState("");
  const [inicio, setInicio] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const escolher = (c: ClienteCadastro | null) => {
    setCliente(c);
    if (c) { setCsm(c.csm); setComercial(c.comercial); }
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!cliente) { setErro("Escolha uma empresa da lista do cadastro."); return; }
    setSalvando(true);
    setErro("");
    try {
      const r = await api<{ ok: boolean; error?: string; card?: Card }>("/api/app-personalizado/cards", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cliente_id: cliente.id, csm, comercial, start_date: inicio }),
      });
      if (!r.ok || !r.card) throw new Error(r.error || "Falha ao adicionar a empresa.");
      aoCriar(r.card);
    } catch (err) {
      setErro(mensagemDeErro(err));
      setSalvando(false);
    }
  };

  return (
    <Modal titulo="Adicionar empresa" subtitulo="O card entra em Formulário respondido." aoFechar={aoFechar}>
      {!clientes && !erroLista && <p className="placeholder">Carregando empresas…</p>}
      <Erro texto={erroLista} />
      {clientes && (
        <form className="app-form" onSubmit={enviar}>
          <label className="app-form-campo"><span>Empresa do cadastro</span>
            <EscolherCliente clientes={clientes} valor={cliente?.id ?? null} aoMudar={escolher} />
          </label>
          <div className="app-form-linha">
            <label className="app-form-campo"><span>CSM</span>
              <input type="text" value={csm} onChange={(e) => setCsm(e.target.value)} />
            </label>
            <label className="app-form-campo"><span>Comercial</span>
              <input type="text" value={comercial} onChange={(e) => setComercial(e.target.value)} />
            </label>
          </div>
          <label className="app-form-campo"><span>Data de início</span>
            <CampoCalendario valor={inicio} aoMudar={setInicio} />
          </label>
          <Erro texto={erro} />
          <div className="app-form-botoes">
            <Botao onClick={aoFechar}>Cancelar</Botao>
            <Botao papel="primary" type="submit" carregando={salvando}>Adicionar</Botao>
          </div>
        </form>
      )}
    </Modal>
  );
}

// --- Editar --------------------------------------------------------------------

export function ModalEditar({ card, etapas, aoFechar, aoSalvar, aoMover }: {
  card: Card; etapas: Etapa[]; aoFechar: () => void;
  aoSalvar: (mudancas: Record<string, unknown>) => Promise<void>;
  aoMover: (stage: string) => Promise<void>;
}) {
  const { clientes, erro: erroLista } = useClientes();
  const [clienteId, setClienteId] = useState<number | null>(card.cliente_id);
  const [csm, setCsm] = useState(card.csm);
  const [comercial, setComercial] = useState(card.comercial);
  const [inicio, setInicio] = useState((card.start_date || "").slice(0, 10));
  const [etapa, setEtapa] = useState(card.stage);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const mudancas: Record<string, unknown> = {};
    if (clienteId !== card.cliente_id && clienteId) mudancas.cliente_id = clienteId;
    if (csm.trim() !== card.csm) mudancas.csm = csm;
    if (comercial.trim() !== card.comercial) mudancas.comercial = comercial;
    if (inicio !== (card.start_date || "").slice(0, 10)) mudancas.start_date = inicio;
    setSalvando(true);
    setErro("");
    try {
      if (Object.keys(mudancas).length) await aoSalvar(mudancas);
      if (etapa !== card.stage) await aoMover(etapa);
      aoFechar();
    } catch (err) {
      setErro(mensagemDeErro(err));
      setSalvando(false);
    }
  };

  return (
    <Modal titulo={`Editar — ${tituloCard(card)}`}
      subtitulo="CSM, comercial, início e empresa valem para os cards iOS e Android do cliente." aoFechar={aoFechar}>
      <form className="app-form" onSubmit={enviar}>
        <label className="app-form-campo"><span>Empresa do cadastro</span>
          {clientes
            ? <EscolherCliente clientes={clientes} valor={clienteId} aoMudar={(c) => setClienteId(c?.id ?? card.cliente_id)} />
            : <input type="text" disabled value={erroLista || "Carregando empresas…"} />}
          {!card.cliente_id && <small className="app-form-dica">Este card ainda não está ligado a uma empresa do cadastro.</small>}
        </label>
        <div className="app-form-linha">
          <label className="app-form-campo"><span>CSM</span>
            <input type="text" value={csm} onChange={(e) => setCsm(e.target.value)} />
          </label>
          <label className="app-form-campo"><span>Comercial</span>
            <input type="text" value={comercial} onChange={(e) => setComercial(e.target.value)} />
          </label>
        </div>
        <div className="app-form-linha">
          <label className="app-form-campo"><span>Data de início</span>
            <CampoCalendario valor={inicio} aoMudar={setInicio} />
          </label>
          <label className="app-form-campo"><span>Coluna</span>
            <select value={etapa} onChange={(e) => setEtapa(e.target.value)}>
              {etapas.map((et) => <option key={et.codigo} value={et.codigo}>{et.rotulo}</option>)}
            </select>
          </label>
        </div>
        <Erro texto={erro} />
        <div className="app-form-botoes">
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao papel="primary" type="submit" carregando={salvando}>Salvar</Botao>
        </div>
      </form>
    </Modal>
  );
}

// --- Ligar empresa do cadastro ---------------------------------------------------

// Sugere a empresa do cadastro com o nome mais parecido com o do card (os
// nomes do sistema antigo nem sempre batem exatamente com o cadastro).
function sugestoes(clientes: ClienteCadastro[], empresa: string): ClienteCadastro[] {
  const limpar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/\b(rastreamento|rastreadores|rastreio|monitoramento|tecnologia|telemetria|ltda|me|eireli)\b/g, "")
    .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const alvo = limpar(empresa);
  if (!alvo) return [];
  const palavras = alvo.split(" ").filter((p) => p.length > 1);
  return clientes
    .map((c) => {
      const nome = limpar(c.nome);
      const comuns = palavras.filter((p) => nome.split(" ").includes(p)).length;
      const pontos = (nome === alvo ? 100 : 0) + (nome.includes(alvo) || alvo.includes(nome) ? 50 : 0) + comuns * 10;
      return { c, pontos };
    })
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, 5)
    .map((x) => x.c);
}

export function ModalVincular({ card, aoFechar, aoSalvar }: {
  card: Card; aoFechar: () => void; aoSalvar: (clienteId: number) => Promise<void>;
}) {
  const { clientes, erro: erroLista } = useClientes();
  const [escolhido, setEscolhido] = useState<ClienteCadastro | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const sugeridos = useMemo(() => (clientes ? sugestoes(clientes, card.empresa) : []), [clientes, card.empresa]);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!escolhido) { setErro("Escolha uma empresa da lista."); return; }
    setSalvando(true);
    setErro("");
    try {
      await aoSalvar(escolhido.id);
      aoFechar();
    } catch (err) {
      setErro(mensagemDeErro(err));
      setSalvando(false);
    }
  };

  return (
    <Modal titulo={`Ligar empresa — ${card.empresa}`}
      subtitulo="Vale para os cards iOS e Android deste cliente. O nome do card passa a ser o do cadastro."
      aoFechar={aoFechar}>
      {!clientes && !erroLista && <p className="placeholder">Carregando empresas…</p>}
      <Erro texto={erroLista} />
      {clientes && (
        <form className="app-form" onSubmit={enviar}>
          {sugeridos.length > 0 && (
            <div className="app-form-campo"><span>Sugestões pelo nome</span>
              <div className="app-sugestoes">
                {sugeridos.map((c) => (
                  <button key={c.id} type="button"
                    className={`app-chip${escolhido?.id === c.id ? " ativo" : ""}`} onClick={() => setEscolhido(c)}>
                    {c.nome} <small>{c.idcentral}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="app-form-campo"><span>Ou procure no cadastro</span>
            <EscolherCliente clientes={clientes} valor={escolhido?.id ?? null} aoMudar={setEscolhido} />
          </label>
          <Erro texto={erro} />
          <div className="app-form-botoes">
            <Botao onClick={aoFechar}>Cancelar</Botao>
            <Botao papel="primary" type="submit" carregando={salvando} disabled={!escolhido}>Ligar</Botao>
          </div>
        </form>
      )}
    </Modal>
  );
}

// --- Comentário (Formulário respondido) -----------------------------------------

export function ModalComentario({ card, podeEditar, aoFechar, aoSalvar }: {
  card: Card; podeEditar: boolean; aoFechar: () => void; aoSalvar: (texto: string) => Promise<void>;
}) {
  const [texto, setTexto] = useState(card.comentario);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      await aoSalvar(texto);
      aoFechar();
    } catch (err) {
      setErro(mensagemDeErro(err));
      setSalvando(false);
    }
  };
  return (
    <Modal titulo={`Comentário — ${card.empresa}`} aoFechar={aoFechar}>
      <form className="app-form" onSubmit={enviar}>
        <textarea rows={6} value={texto} disabled={!podeEditar} maxLength={4000}
          placeholder="Escreva um comentário sobre o formulário deste cliente…"
          onChange={(e) => setTexto(e.target.value)} aria-label="Comentário" />
        <Erro texto={erro} />
        {podeEditar && (
          <div className="app-form-botoes">
            <Botao onClick={aoFechar}>Cancelar</Botao>
            <Botao papel="primary" type="submit" carregando={salvando}>Salvar</Botao>
          </div>
        )}
      </form>
    </Modal>
  );
}

// --- Info (movimentações) ---------------------------------------------------------

export function ModalInfo({ card, aoFechar }: { card: Card; aoFechar: () => void }) {
  const [movs, setMovs] = useState<Movimento[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    api<{ ok: boolean; error?: string; movimentos?: Movimento[] }>(
      `/api/app-personalizado/grupos/${card.grupo_id}/movimentos`)
      .then((r) => {
        if (!r.ok) throw new Error(r.error || "Falha ao carregar o histórico.");
        if (vivo) setMovs(r.movimentos || []);
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e)));
    return () => { vivo = false; };
  }, [card.grupo_id]);

  return (
    <Modal titulo={`Info — ${card.empresa}`} subtitulo="Movimentações no kanban" aoFechar={aoFechar}>
      <dl className="app-info-resumo">
        <div><dt>Início</dt><dd>{dataBr(card.start_date)}</dd></div>
        <div><dt>Na etapa desde</dt><dd>{dataHoraBr(card.etapa_desde)}</dd></div>
        {card.entregue_em && <div><dt>Entregue em</dt><dd>{dataHoraBr(card.entregue_em)}</dd></div>}
        {card.publicado_em && <div><dt>Publicado em</dt><dd>{dataHoraBr(card.publicado_em)}</dd></div>}
        {card.chave_virada_em && <div><dt>Chave virada em</dt><dd>{dataHoraBr(card.chave_virada_em)}</dd></div>}
      </dl>
      <Erro texto={erro} />
      {!movs && !erro && <p className="placeholder">Carregando…</p>}
      {movs && !movs.length && (
        <p className="placeholder">Nenhuma movimentação registrada ainda. O histórico começa a contar a partir das
          mudanças feitas nesta tela.</p>
      )}
      {movs && movs.length > 0 && (
        <ol className="app-info-lista">
          {movs.map((m, i) => (
            <li key={i}>
              <span className="app-info-quando">{dataHoraBr(m.quando)}</span>
              <span>
                {m.de ? <>{m.de_rotulo} → <strong>{m.para_rotulo}</strong></> : <>Criado em <strong>{m.para_rotulo}</strong></>}
                {m.plataforma && <span className="app-info-plataforma">{rotuloPlataforma(m.plataforma)}</span>}
              </span>
              <span className="app-info-quem">{m.usuario || "—"}</span>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

// --- Dados (checklist) --------------------------------------------------------------

export function ModalDados({ card, dados, podeEditar, aoFechar, aoSalvar }: {
  card: Card; dados: Dados; podeEditar: boolean; aoFechar: () => void;
  aoSalvar: (valores: Partial<Dados>) => Promise<void>;
}) {
  const [erro, setErro] = useState("");
  const [loja, setLoja] = useState({ nome_app_loja: dados.nome_app_loja, qual_loja: dados.qual_loja });
  const salvar = (valores: Partial<Dados>) => {
    setErro("");
    aoSalvar(valores).catch((e) => setErro(mensagemDeErro(e)));
  };
  const salvarLoja = (campo: "nome_app_loja" | "qual_loja") => {
    if (loja[campo] !== dados[campo]) salvar({ [campo]: loja[campo] });
  };

  return (
    <Modal titulo={`Dados — ${card.empresa}`} largura="estreita" aoFechar={aoFechar}>
      <p className="app-dados-titulo">Checklist de requisitos</p>
      <ul className="app-dados-lista">
        {CHECKLIST.map(({ campo, rotulo }) => (
          <li key={campo} className={dados[campo] ? "feito" : undefined}>
            <label>
              <input type="checkbox" checked={!!dados[campo]} disabled={!podeEditar}
                onChange={(e) => salvar({ [campo]: e.target.checked })} />
              <span>{rotulo}</span>
            </label>
          </li>
        ))}
        <li className={dados.loja_propria ? "feito app-dados-loja" : "app-dados-loja"}>
          <label>
            <input type="checkbox" checked={dados.loja_propria} disabled={!podeEditar}
              onChange={(e) => salvar({ loja_propria: e.target.checked })} />
            <span>Possui loja própria <small>(não contabiliza)</small></span>
          </label>
          {dados.loja_propria && (
            <div className="app-dados-loja-campos">
              <input type="text" placeholder="Nome do app na loja" value={loja.nome_app_loja} disabled={!podeEditar}
                onChange={(e) => setLoja({ ...loja, nome_app_loja: e.target.value })}
                onBlur={() => salvarLoja("nome_app_loja")} aria-label="Nome do app na loja" />
              <input type="text" placeholder="Qual a loja?" value={loja.qual_loja} disabled={!podeEditar}
                onChange={(e) => setLoja({ ...loja, qual_loja: e.target.value })}
                onBlur={() => salvarLoja("qual_loja")} aria-label="Qual a loja" />
            </div>
          )}
        </li>
      </ul>
      <p className="app-dados-total">{dados.concluidos}/{dados.total} requisitos concluídos</p>
      <Erro texto={erro} />
    </Modal>
  );
}

// --- Gerar pendências ---------------------------------------------------------------

export function ModalPendencias({ cards, dados, etapas, aoFechar }: {
  cards: Card[]; dados: Record<string, Dados>; etapas: Etapa[]; aoFechar: () => void;
}) {
  const lista = useMemo(() => calcularPendencias(cards, dados, etapas), [cards, dados, etapas]);
  const texto = textoPendencias(lista);
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    await navigator.clipboard.writeText(texto);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };
  return (
    <Modal titulo="Pendências" largura="larga" aoFechar={aoFechar}
      subtitulo={`${lista.length} cliente(s) em andamento com itens faltando no checklist de Dados`}>
      {lista.length ? (
        <div className="app-pendencias">
          {lista.map((p) => (
            <section key={p.grupo_id} className="app-pendencia">
              <h4>{p.empresa} <small>{p.etapas.join(", ")}</small></h4>
              <ul>{p.faltando.map((f) => <li key={f}>{f}</li>)}</ul>
            </section>
          ))}
        </div>
      ) : <p className="placeholder">{texto}</p>}
      <div className="app-form-botoes">
        <Botao onClick={aoFechar}>Fechar</Botao>
        {lista.length > 0 && <Botao papel="primary" onClick={copiar}>{copiado ? "Copiado!" : "Copiar texto"}</Botao>}
      </div>
    </Modal>
  );
}

// --- Relatório ------------------------------------------------------------------------

export function ModalRelatorio({ cards, etapas, aoFechar }: { cards: Card[]; etapas: Etapa[]; aoFechar: () => void }) {
  const r = useMemo(() => calcularRelatorio(cards, etapas), [cards, etapas]);
  const [ordemEtapas, setOrdemEtapas] = useState<OrdemTabela | null>(null);
  const [ordemPublicados, setOrdemPublicados] = useState<OrdemTabela | null>(null);
  type LinhaEtapa = { etapa: Etapa; apps: number; clientes: number };
  return (
    <Modal titulo="Relatório de apps personalizados" largura="larga" aoFechar={aoFechar}
      subtitulo={`Gerado em ${new Date().toLocaleString("pt-BR")} · ${r.totalApps} apps de ${r.totalClientes} clientes`}>
      <div className="app-relatorio">
        <section>
          <h4>Apps por etapa</h4>
          <Tabela<LinhaEtapa> linhas={r.porEtapa} chave={(l) => l.etapa.codigo}
            ordem={ordemEtapas} aoOrdenar={setOrdemEtapas}
            colunas={[
              { id: "etapa", rotulo: "Etapa", valor: (l) => etapas.indexOf(l.etapa), celula: (l) => l.etapa.rotulo },
              { id: "clientes", rotulo: "Clientes", num: true, valor: (l) => l.clientes, sentidoInicial: "desc" },
              { id: "apps", rotulo: "Apps", num: true, valor: (l) => l.apps, sentidoInicial: "desc" },
            ]}
            linhaTotal={{ etapa: { ...r.porEtapa[0]?.etapa, rotulo: "Total" } as Etapa, clientes: r.totalClientes, apps: r.totalApps }} />
        </section>
        <section>
          <h4>Últimos 5 publicados</h4>
          {r.ultimosPublicados.length ? (
            <Tabela linhas={r.ultimosPublicados} chave={(c) => String(c.id)}
              ordem={ordemPublicados} aoOrdenar={setOrdemPublicados}
              colunas={[
                { id: "app", rotulo: "App", valor: (c) => tituloCard(c) },
                { id: "publicado", rotulo: "Publicado em", valor: (c) => c.publicado_em || null,
                  celula: (c) => dataHoraBr(c.publicado_em), sentidoInicial: "desc" },
                { id: "link", rotulo: "Link", valor: (c) => c.url_loja?.split(/\s+/)[0] || null, celula: (c) => (c.url_loja
                  ? <a href={c.url_loja.split(/\s+/)[0]} target="_blank" rel="noreferrer">{c.url_loja.split(/\s+/)[0]}</a>
                  : "—") },
              ]} />
          ) : <p className="placeholder">Nenhum app com data de publicação registrada.</p>}
        </section>
        <section>
          <h4>Entregues sem chave virada ({r.semVirada.length})</h4>
          {r.semVirada.length ? (
            <ul className="app-relatorio-lista">
              {r.semVirada.map((c) => (
                <li key={c.id}><input type="checkbox" disabled aria-label="Chave não virada" /> {tituloCard(c)}
                  <small> · entregue em {dataBr(c.entregue_em)}</small></li>
              ))}
            </ul>
          ) : <p className="placeholder">Todos os apps entregues estão com a chave virada.</p>}
        </section>
      </div>
      <div className="app-form-botoes app-nao-imprimir">
        <Botao onClick={aoFechar}>Fechar</Botao>
        <Botao papel="primary" onClick={() => window.print()}>Imprimir / PDF</Botao>
      </div>
    </Modal>
  );
}
