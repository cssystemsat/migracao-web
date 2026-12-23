import { CampoCalendario } from "../../componentes/CampoCalendario";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { api } from "../../api";
import { Modal } from "../../componentes/Modal";
import {
  CANAIS, canalInfo, estadoOtimista, guardarCanal, haDias, isoLocal, JANELA_DIAS, NOTA_MAX, somarDias,
  textoOutrosHoje, tituloBotao, validarData, valoresIniciais, type EstadoContato, type ValoresContato,
} from "./botaoContatoDados";
import { dataBr, type ItemContato, type RegistroContato } from "./dados";

// Componente único "botão de contato" (React desde 2026-12-15; antes em
// static/js/contatos.js). Usado na página Contatos, no painel do Dashboard,
// na carteira do Meu painel e no cabeçalho da Ficha (telas/ficha/Cabecalho.tsx).
//
// - Clique: abre o modal "Registrar contato" (canal, resultado, data, nota).
//   O caso comum (hoje, falei, último canal) é abrir e dar Enter.
// - Já tenho registro hoje: o modal abre preenchido, com Salvar e Desfazer.
//   Registro de outra pessoa hoje vira uma linha informativa.
// - Ícone: ✓ verde com contato "falei" hoje; senão o canal do último
//   contato, com o ponto de status (a cor fica só no ponto).
// - "Últimos contatos": chevron (variante completo) ou link no modal
//   (compacto). Contato com nota entra como nota no Histórico da Ficha.

type RespostaCliente = { ok: boolean; error?: string; contatos?: RegistroContato[]; estado?: EstadoContato };
type RespostaEstado = { ok: boolean; error?: string; estado: EstadoContato };

async function pedir<T extends { ok: boolean; error?: string }>(url: string, metodo = "GET", corpo?: unknown) {
  const r = await api<T>(url, {
    method: metodo,
    headers: corpo ? { "Content-Type": "application/json" } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (!r.ok) throw new Error(r.error || (metodo === "GET" ? "Falha ao carregar." : "Falha ao salvar o contato."));
  return r;
}
const buscarCliente = (clienteId: number, limite: number) =>
  pedir<RespostaCliente>(`/api/clientes/${clienteId}/contatos?limite=${limite}`);

export type Variante = "completo" | "compacto";

export function BotaoContato({ item, aoMudar, variante = "compacto" }: {
  item: EstadoContato; aoMudar?: (novo: ItemContato) => void; variante?: Variante;
}) {
  const completo = variante === "completo";
  const podeOperar = document.body.dataset.usuarioPerfil !== "visualizacao";
  const [atual, setAtual] = useState<EstadoContato>(item);
  const atualRef = useRef(atual);
  atualRef.current = atual;
  const [modal, setModal] = useState<{ valores?: ValoresContato; erro?: string } | null>(null);
  const [historicoAberto, setHistoricoAberto] = useState(false);
  const chevron = useRef<HTMLButtonElement>(null);
  const aoMudarRef = useRef(aoMudar);
  aoMudarRef.current = aoMudar;

  // Item novo vindo de fora (lista recarregada): vale o de fora.
  useEffect(() => { setAtual(item); }, [item]);

  // Sem status (ex.: Ficha só manda o cliente_id): busca o estado.
  useEffect(() => {
    if (item.status || !item.cliente_id) return;
    let vivo = true;
    buscarCliente(item.cliente_id, 1)
      .then((r) => { if (vivo && r.estado) setAtual((a) => ({ ...a, ...r.estado })); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [item]);

  const hoje = atual.hoje || isoLocal(new Date());

  const aplicar = useCallback((novo: EstadoContato) => {
    const junto = { ...atualRef.current, ...novo };
    atualRef.current = junto;
    setAtual(junto);
    aoMudarRef.current?.(junto as ItemContato);
  }, []);

  // Envia (POST, ou PUT quando já tenho o meu de hoje). Otimista: fecha na
  // hora e, se for "falei" hoje, já vira ✓; se o servidor recusar, volta e
  // reabre com o erro.
  const enviar = async (v: ValoresContato) => {
    guardarCanal(v.canal);
    const anterior = atualRef.current;
    const meu = anterior.meu_contato_hoje;
    setModal(null);
    const otimista = estadoOtimista(anterior, v, hoje);
    if (otimista) aplicar(otimista);
    try {
      const r = meu
        ? await pedir<RespostaEstado>(`/api/contatos/${meu.id}`, "PUT", v)
        : await pedir<RespostaEstado>(`/api/clientes/${anterior.cliente_id}/contatos`, "POST", v);
      aplicar(r.estado);
    } catch (e) {
      aplicar(anterior);
      setModal({ valores: v, erro: (e as Error).message });
    }
  };

  const desfazer = async () => {
    const meu = atualRef.current.meu_contato_hoje;
    if (!meu) return;
    const r = await pedir<RespostaEstado>(`/api/contatos/${meu.id}`, "DELETE");
    setModal(null);
    aplicar(r.estado);
  };

  const status = atual.status || "carregando";
  const feito = status === "hoje";
  const titulo = tituloBotao(atual);
  const icone = feito ? "check" : atual.ultimo_canal ? canalInfo(atual.ultimo_canal)[2] : "call";
  const desabilitado = !podeOperar || !atual.status;

  const botao = (
    <button type="button"
      className={`btn-secondary ${completo ? "contato-split-principal" : "contato-compacto"} contato-status-${status}${feito ? " contato-feito" : ""}`}
      title={podeOperar && atual.status ? `${titulo}\nClique para registrar um contato` : titulo}
      aria-label={podeOperar ? "Registrar contato" : titulo} aria-disabled={desabilitado}
      onClick={() => { if (!desabilitado) setModal({}); }}>
      <span className={`contato-ponto${feito ? " hidden" : ""}`} aria-hidden="true" />
      <span className={`material-symbols-outlined contato-icone${feito ? " text-success" : ""}`} aria-hidden="true">{icone}</span>
      {completo && (
        <span className={`contato-texto${feito ? " text-success" : ""}`}>
          {!atual.status ? "Contato" : feito ? "Contato hoje" : `Contato · ${haDias(atual)}`}
        </span>
      )}
    </button>
  );

  return (
    <span className={completo ? "contato-split" : "contato-compacto-wrap"}>
      {botao}
      {completo && (
        <button ref={chevron} type="button" className="btn-secondary contato-split-chevron" title="Últimos contatos"
          aria-label="Últimos contatos" aria-haspopup="dialog" aria-expanded={historicoAberto}
          onClick={() => setHistoricoAberto((a) => !a)}>
          <span className="material-symbols-outlined" aria-hidden="true">expand_more</span>
        </button>
      )}
      {historicoAberto && chevron.current && (
        <PopoverHistorico ancora={chevron.current} clienteId={atual.cliente_id} aoFechar={() => setHistoricoAberto(false)} />
      )}
      {modal && (
        <ModalContato estado={atual} hoje={hoje} inicial={modal} comHistorico={!completo}
          aoEnviar={enviar} aoDesfazer={desfazer} aoFechar={() => setModal(null)}
          aoAtualizarEstado={(e) => setAtual((a) => ({ ...a, ...e }))} />
      )}
    </span>
  );
}

// --- Modal "Registrar contato" ----------------------------------------------

function ModalContato({ estado, hoje, inicial, comHistorico, aoEnviar, aoDesfazer, aoFechar, aoAtualizarEstado }: {
  estado: EstadoContato; hoje: string; inicial: { valores?: ValoresContato; erro?: string }; comHistorico: boolean;
  aoEnviar: (v: ValoresContato) => void; aoDesfazer: () => Promise<void>; aoFechar: () => void;
  aoAtualizarEstado: (e: EstadoContato) => void;
}) {
  const id = useId();
  const [valores, setValores] = useState<ValoresContato>(inicial.valores || valoresIniciais(estado, hoje));
  const [escolher, setEscolher] = useState(false);
  const [erro, setErro] = useState(inicial.erro || "");
  const [ocupado, setOcupado] = useState(false);
  const [verHistorico, setVerHistorico] = useState(false);
  const tocado = useRef(false);
  const btnEnviar = useRef<HTMLButtonElement>(null);
  const canais = useRef<HTMLDivElement>(null);
  const editando = !!estado.meu_contato_hoje;
  const ontem = somarDias(hoje, -1);
  const atalho = escolher ? "escolher" : valores.data === hoje ? "hoje" : valores.data === ontem ? "ontem" : "escolher";

  const mudar = (parcial: Partial<ValoresContato>) => {
    tocado.current = true;
    setValores((v) => ({ ...v, ...parcial }));
  };

  // Foco no botão principal: o caso comum é clique + Enter. (Este efeito
  // roda depois do Modal, que foca o primeiro campo.)
  useEffect(() => { btnEnviar.current?.focus(); }, []);

  // Busca o estado atualizado (meu registro / outros de hoje); se o
  // formulário ainda não foi mexido e meu registro apareceu/sumiu, ajusta.
  useEffect(() => {
    if (inicial.erro) return;
    let vivo = true;
    const tinhaMeu = !!estado.meu_contato_hoje;
    buscarCliente(estado.cliente_id, 1).then((r) => {
      if (!vivo || !r.estado) return;
      aoAtualizarEstado(r.estado);
      if (!tocado.current && tinhaMeu !== !!r.estado.meu_contato_hoje) {
        setValores(valoresIniciais({ ...estado, ...r.estado }, hoje));
      }
    }).catch(() => {});
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submeter = () => {
    if (ocupado) return;
    const v = { ...valores, nota: valores.nota.trim(), data: valores.data || hoje };
    const problema = validarData(v.data, hoje);
    if (problema) { setErro(problema); return; }
    setErro("");
    aoEnviar(v);
  };

  const clicarDesfazer = async () => {
    if (ocupado) return;
    setOcupado(true);
    try { await aoDesfazer(); } catch (e) { setOcupado(false); setErro((e as Error).message); }
  };

  // Enter (fora da textarea) registra; Ctrl+Enter na textarea registra.
  // Botões com data-enter-proprio (Cancelar, Desfazer, X, histórico) mantêm
  // o Enter deles.
  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    const alvo = e.target as HTMLElement;
    if (alvo.tagName === "TEXTAREA") { if (!(e.ctrlKey || e.metaKey)) return; }
    else if (alvo.closest("[data-enter-proprio], .modal-fechar")) return;
    e.preventDefault();
    submeter();
  };

  // Setas trocam o canal (padrão de radiogroup).
  const teclarCanal = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const i = CANAIS.findIndex((c) => c[0] === valores.canal);
    const passo = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
    const novo = CANAIS[(i + passo + CANAIS.length) % CANAIS.length][0];
    mudar({ canal: novo });
    canais.current?.querySelector<HTMLElement>(`[data-canal="${novo}"]`)?.focus();
  };

  const outros = textoOutrosHoje(estado.outros_hoje);

  return (
    <Modal titulo={`Registrar contato · ${estado.cliente || estado.idcentral || "cliente"}`} aoFechar={aoFechar}
      className="contato-modal" classeOverlay="contato-overlay" classeCorpo="contato-modal-corpo"
      rodape={
        <>
          {editando && (
            <button type="button" className="btn-ghost modal-acao-esquerda contato-desfazer" data-enter-proprio
              disabled={ocupado} onClick={clicarDesfazer}>Desfazer</button>
          )}
          <button type="button" className="btn-secondary contato-cancelar" data-enter-proprio onClick={aoFechar}>Cancelar</button>
          <button ref={btnEnviar} type="button" className="btn-primary contato-enviar" disabled={ocupado}
            onClick={submeter}>{editando ? "Salvar" : "Registrar"}</button>
        </>
      }>
      {/* Wrapper só para o teclado (Enter registra) — o corpo é o do Modal. */}
      <div className="contato-modal-campos" onKeyDown={aoTeclar}>
        {outros && <p className="contato-modal-info">{outros}</p>}
        <div className="contato-campo">
          <span className="contato-campo-rotulo" id={`${id}-canal`}>Canal</span>
          <div ref={canais} className="contato-canais" role="radiogroup" aria-labelledby={`${id}-canal`} onKeyDown={teclarCanal}>
            {CANAIS.map(([valor, rotulo, icone]) => {
              const ativo = valores.canal === valor;
              return (
                <button key={valor} type="button" role="radio" aria-checked={ativo} tabIndex={ativo ? 0 : -1}
                  data-canal={valor} className={`contato-canal${ativo ? " ativo" : ""}`} onClick={() => mudar({ canal: valor })}>
                  <span className="material-symbols-outlined" aria-hidden="true">{icone}</span><span>{rotulo}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="contato-campo" role="radiogroup" aria-labelledby={`${id}-resultado`}>
          <span className="contato-campo-rotulo" id={`${id}-resultado`}>Resultado</span>
          <div className="contato-resultados">
            {([["falei", "Falei com o cliente"], ["sem_resposta", "Sem resposta"]] as const).map(([v, r]) => (
              <label key={v}>
                <input type="radio" name={`${id}-res`} value={v} checked={valores.resultado === v}
                  onChange={() => mudar({ resultado: v })} /> {r}
              </label>
            ))}
          </div>
        </div>
        <div className="contato-campo">
          <span className="contato-campo-rotulo">Data</span>
          <div className="contato-datas">
            <button type="button" className={`btn-secondary btn-sm${atalho === "hoje" ? " ativo" : ""}`}
              onClick={() => { setEscolher(false); mudar({ data: hoje }); }}>Hoje</button>
            <button type="button" className={`btn-secondary btn-sm${atalho === "ontem" ? " ativo" : ""}`}
              onClick={() => { setEscolher(false); mudar({ data: ontem }); }}>Ontem</button>
            <button type="button" className={`btn-secondary btn-sm${atalho === "escolher" ? " ativo" : ""}`}
              onClick={() => { tocado.current = true; setEscolher(true); }}>Escolher</button>
            {atalho === "escolher" && (
              <CampoCalendario className="contato-data-input" rotulo="Data do contato" autoFocus={escolher}
                min={somarDias(hoje, -JANELA_DIAS)} max={hoje} valor={valores.data}
                aoMudar={(data) => mudar({ data })} />
            )}
          </div>
        </div>
        <label className="contato-campo">
          <span className="contato-campo-rotulo">Nota <span className="contato-opcional">(opcional)</span></span>
          <textarea className="contato-nota-texto" rows={3} maxLength={NOTA_MAX} value={valores.nota}
            onChange={(e) => mudar({ nota: e.target.value })} />
          <small className="contato-contador">{valores.nota.length}/{NOTA_MAX}</small>
        </label>
        {erro && <p className="contato-modal-erro" role="alert">{erro}</p>}
        {comHistorico && !verHistorico && (
          <button type="button" className="contato-link-historico" data-enter-proprio onClick={() => setVerHistorico(true)}>
            Ver últimos contatos
          </button>
        )}
        {verHistorico && (
          <div className="contato-modal-historico">
            <div className="contato-popover-titulo">Últimos contatos</div>
            <ListaHistorico clienteId={estado.cliente_id} />
          </div>
        )}
      </div>
    </Modal>
  );
}

// --- "Últimos contatos" -----------------------------------------------------

function ListaHistorico({ clienteId }: { clienteId: number }) {
  const [contatos, setContatos] = useState<RegistroContato[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    buscarCliente(clienteId, 10)
      .then((r) => vivo && setContatos(r.contatos || []))
      .catch((e) => vivo && setErro((e as Error).message));
    return () => { vivo = false; };
  }, [clienteId]);

  let corpo;
  if (erro) corpo = erro;
  else if (!contatos) corpo = <p className="contato-popover-texto">Carregando…</p>;
  else if (!contatos.length) corpo = <p className="contato-popover-texto">Nenhum contato registrado.</p>;
  else {
    corpo = (
      <ul className="contato-historico-lista">
        {contatos.map((c) => {
          const [, rotulo, icone] = canalInfo(c.canal);
          return (
            <li key={c.id}>
              <div className="contato-historico-topo">
                <span className="material-symbols-outlined contato-historico-canal" aria-hidden="true" title={rotulo}>{icone}</span>
                <strong>{dataBr(c.data)}</strong>
                {c.resultado === "sem_resposta" && <span className="contato-tag-sem-resposta">Sem resposta</span>}
                <span className="contato-historico-quem">
                  {c.origem === "importado_planilha" ? "Planilha antiga" : c.usuario_nome || "—"}
                </span>
              </div>
              {c.nota && <div className="contato-historico-nota">{c.nota}</div>}
            </li>
          );
        })}
      </ul>
    );
  }
  return <div className="contato-historico-corpo">{corpo}</div>;
}

// Popover flutuante (só na variante completa), preso ao chevron: abaixo dele
// se couber, senão acima. Fecha com clique fora ou Esc.
function PopoverHistorico({ ancora, clienteId, aoFechar }: { ancora: HTMLElement; clienteId: number; aoFechar: () => void }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const r = ancora.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - el.offsetWidth - 8));
    const abaixo = r.bottom + 6 + el.offsetHeight < window.innerHeight;
    setPos({ left, top: abaixo ? r.bottom + 6 : Math.max(8, r.top - el.offsetHeight - 6) });
  }, [ancora]);

  useEffect(() => {
    const fora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (!caixa.current?.contains(alvo) && !ancora.contains(alvo)) fechar.current();
    };
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); fechar.current(); } };
    document.addEventListener("mousedown", fora, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", fora, true);
      document.removeEventListener("keydown", esc, true);
    };
  }, [ancora]);

  return createPortal(
    <div ref={caixa} className="contato-popover" role="dialog" aria-label="Últimos contatos"
      style={pos ? { left: pos.left, top: pos.top } : { visibility: "hidden" }}>
      <div className="contato-historico">
        <div className="contato-popover-titulo">Últimos contatos</div>
        <ListaHistorico clienteId={clienteId} />
      </div>
    </div>,
    document.body,
  );
}
