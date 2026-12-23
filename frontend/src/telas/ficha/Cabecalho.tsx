import { useEffect, useRef, useState, type ReactNode } from "react";
import { BotaoContato } from "../contatos/BotaoContato";
import { flagApi } from "../flags/api";
import { TagsRadar } from "../radar/TagsRadar";
import { podeOperar } from "../../tarefas/usuario";
import { dataBR, NIVEL_FLAG, rotuloStatusFlag, type FlagFicha } from "./historicoDados";
import { abrirModalAcontecimento } from "./ModalAcontecimento";
import { PainelAnotacoes } from "./PainelAnotacoes";
import { definirVisaoHistorico, notasDe, obterNotas, useRegistros } from "./registros";
import { abrirEncerrarFlag, abrirModalTarefa, abrirOcorrenciaFlag } from "../../acoesApp";

// Cabeçalho da Ficha do cliente (React desde 2026-12-21): nome + IdCentral,
// lápis, contato ativo, Anotações, "⋯" e "Adicionar"; embaixo as tags
// (Cancelado, Migração, Momento, Persona, flag, Atrasado, Radar). Fica fora
// do conteúdo que troca a cada aba. As regras de marco e atraso e as ações
// vêm da TelaFicha (tela/TelaFicha.tsx, dadosFicha.ts).

export type ImplantacaoCabecalho = {
  id: number;
  cliente?: string;
  idcentral?: string | number;
  momento?: string | null;
  persona?: string | null;
  flags?: FlagFicha[];
  churn?: { data_saida?: string; motivo_cancelamento?: string | null; tipo?: string | null } | null;
};

export type AcoesCabecalho = {
  abrirConfig: () => void;
  // Troca de aba (o JS confere rascunho não salvo antes de sair).
  irParaAba: (aba: string) => void;
  iniciarMigracao: () => void;
  novoProjeto: () => void;
  registrarCancelamento: () => void;
  // Flag aberta/encerrada/mudou de nível: o JS rebusca e redesenha.
  flagsMudaram: () => void;
  tarefaSalva: () => void;
};

export type PropsCabecalho = {
  implantacao: ImplantacaoCabecalho | null;
  migracao: { nome?: string; idcentral?: string | number } | null;
  // Regras da jornada de Implantação (dadosFicha.ts): só quem usa marcos.
  usaMarcos: boolean;
  atrasado: boolean;
  diasAtraso: number | null;
  momentoCritico: boolean;
  cancelado: boolean;
  painelNotas: boolean;
  acoes: AcoesCabecalho;
};

const FLAG_NIVEIS_ORDEM = ["yellow", "red", "black"];

function classeFlagTag(flag: string) {
  if (flag === "Yellow Flag") return "tag-flag-yellow";
  if (flag === "Red Flag") return "tag-flag-red";
  if (flag === "Black Flag") return "tag-flag-black";
  return "tag-momento";
}
const diasFlag = (f: FlagFicha) => `${f.data_aproximada ? "~" : ""}${f.dias_em_flag}d`;

// Menu suspenso do cabeçalho: abre/fecha no botão, clique fora fecha.
function useMenu() {
  const [aberto, setAberto] = useState(false);
  const wrap = useRef<HTMLDivElement & HTMLSpanElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("click", fora);
    return () => document.removeEventListener("click", fora);
  }, [aberto]);
  return { aberto, setAberto, wrap };
}

function ItemMenu({ aoClicar, classe, children }: { aoClicar: () => void; classe?: string; children: ReactNode }) {
  return <button type="button" role="menuitem" className={`app-menu-item${classe ? ` ${classe}` : ""}`} onClick={aoClicar}>{children}</button>;
}

const Svg = ({ children, tamanho = 10, w = 2 }: { children: ReactNode; tamanho?: number; w?: number }) => (
  <svg viewBox="0 0 24 24" width={tamanho} height={tamanho} fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

// Tag da flag aberta (com menu) ou o botão discreto "Sinalizar".
function TagFlag({ implantacao, aoMudar }: { implantacao: ImplantacaoCabecalho; aoMudar: () => void }) {
  const { aberto, setAberto, wrap } = useMenu();
  const [nivel, setNivel] = useState("yellow");
  const [problema, setProblema] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const texto = useRef<HTMLTextAreaElement>(null);
  const flagAberta = (implantacao.flags || []).find((f) => f.aberta) || null;
  const pode = podeOperar();
  useEffect(() => { if (aberto && !flagAberta) texto.current?.focus(); }, [aberto, flagAberta]);
  if (!flagAberta && !pode) return null;
  // Cliente cancelado não abre flag nova (o servidor também recusa).
  if (!flagAberta && implantacao.churn) return null;

  if (flagAberta) {
    const f = flagAberta;
    const comCliente = { ...f, cliente: { id: implantacao.id, nome: implantacao.cliente || "", idcentral: implantacao.idcentral } };
    return (
      <span ref={wrap} className="ficha-header-nova-tarefa-wrap ficha-flag-wrap">
        <button type="button" className={`tag-resumo ${classeFlagTag(f.flag)} ficha-flag-tag`} aria-haspopup="menu" aria-expanded={aberto}
          title={`${rotuloStatusFlag(f.status)} · ${f.dias_no_status}d no status`} onClick={() => setAberto((x) => !x)}>
          <span className="tag-resumo-bolinha" /><span>{`${f.flag} · ${diasFlag(f)}`}</span>
        </button>
        <div className={`app-menu-dropdown ficha-header-nova-tarefa-menu${aberto ? "" : " hidden"}`} role="menu">
          <ItemMenu aoClicar={() => { setAberto(false); abrirOcorrenciaFlag(f.id, { aoMudar }); }}>Ver tratativa</ItemMenu>
          {pode && FLAG_NIVEIS_ORDEM.filter((n) => n !== f.nivel).map((n) => {
            const subir = FLAG_NIVEIS_ORDEM.indexOf(n) > FLAG_NIVEIS_ORDEM.indexOf(f.nivel);
            return (
              <ItemMenu key={n} aoClicar={async () => {
                setAberto(false);
                try {
                  await flagApi(`/api/flags/${f.id}/nivel`, "PUT", { nivel: n });
                  aoMudar();
                } catch (e) {
                  window.alert((e as Error).message);
                }
              }}>
                {`${subir ? "Escalar" : "Rebaixar"} para ${NIVEL_FLAG[n]}`}
              </ItemMenu>
            );
          })}
          {pode && (
            <ItemMenu classe="ficha-flag-menu-encerrar" aoClicar={() => { setAberto(false); abrirEncerrarFlag(comCliente, aoMudar); }}>
              Encerrar flag
            </ItemMenu>
          )}
        </div>
      </span>
    );
  }

  async function abrirFlag() {
    setErro("");
    setEnviando(true);
    try {
      // Sem acompanhantes: o servidor sugere o supervisor da fase.
      await flagApi("/api/flags", "POST", { cliente_id: implantacao.id, nivel, problema });
      setAberto(false);
      aoMudar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <span ref={wrap} className="ficha-header-nova-tarefa-wrap ficha-flag-wrap">
      <button type="button" className="btn-ghost btn-sm ficha-flag-sinalizar" title="Abrir uma flag para este cliente"
        aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto((x) => !x)}>
        <span className="material-symbols-outlined" aria-hidden="true">flag</span><span>Sinalizar</span>
      </button>
      <div className={`app-menu-dropdown ficha-header-nova-tarefa-menu ficha-flag-popover${aberto ? "" : " hidden"}`} role="dialog" aria-label="Sinalizar flag">
        <label className="flags-campo"><span>Nível</span>
          <select value={nivel} onChange={(e) => setNivel(e.target.value)}>
            <option value="yellow">Yellow</option><option value="red">Red</option><option value="black">Black</option>
          </select>
        </label>
        <label className="flags-campo"><span>Problema</span>
          <textarea ref={texto} rows={3} maxLength={4000} placeholder="Qual é o problema do cliente?" value={problema}
            onChange={(e) => setProblema(e.target.value)} />
        </label>
        {erro && <p className="feed-erro">{erro}</p>}
        <div className="form-credencial-botoes">
          <button type="button" className="btn-primary btn-sm" disabled={enviando} onClick={abrirFlag}>Abrir flag</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => setAberto(false)}>Cancelar</button>
        </div>
      </div>
    </span>
  );
}

// "⋯": copiar link, copiar IdCentral e (por último, em vermelho) registrar
// cancelamento, só para quem opera e cliente ativo.
function MaisAcoes({ idcentral, implantacao, acoes }: { idcentral: string | number; implantacao: ImplantacaoCabecalho | null; acoes: AcoesCabecalho }) {
  const { aberto, setAberto, wrap } = useMenu();
  const [copiado, setCopiado] = useState<string | null>(null);
  const copiar = async (rotulo: string, texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(rotulo);
      setTimeout(() => { setAberto(false); setCopiado(null); }, 700);
    } catch (err) {
      setAberto(false);
      window.alert(`Não foi possível copiar: ${String((err as Error).message || err)}`);
    }
  };
  return (
    <div ref={wrap} className="ficha-header-nova-tarefa-wrap">
      <button type="button" className="btn-engrenagem-pagina ficha-engrenagem" title="Mais ações" aria-label="Mais ações"
        aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto((x) => !x)}>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      <div className={`app-menu-dropdown ficha-header-nova-tarefa-menu${aberto ? "" : " hidden"}`} role="menu">
        {([["Copiar link da ficha", () => window.location.href], ["Copiar IdCentral", () => String(idcentral)]] as const).map(([rotulo, texto]) => (
          <ItemMenu key={rotulo} aoClicar={() => void copiar(rotulo, texto())}>{copiado === rotulo ? "Copiado" : rotulo}</ItemMenu>
        ))}
        {implantacao && implantacao.id && !implantacao.churn && podeOperar() && (
          <ItemMenu classe="app-menu-perigo" aoClicar={() => { setAberto(false); acoes.registrarCancelamento(); }}>Registrar cancelamento</ItemMenu>
        )}
      </div>
    </div>
  );
}

// "Adicionar": o lugar de criar coisas para o cliente.
function Adicionar({ implantacao, temMigracao, acoes }: { implantacao: ImplantacaoCabecalho; temMigracao: boolean; acoes: AcoesCabecalho }) {
  const { aberto, setAberto, wrap } = useMenu();
  const item = (rotulo: string, f: () => void) => <ItemMenu aoClicar={() => { setAberto(false); f(); }}>{rotulo}</ItemMenu>;
  return (
    <div ref={wrap} className="ficha-header-nova-tarefa-wrap">
      <button type="button" className="btn-primary ficha-header-nova-tarefa" aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto((x) => !x)}>
        <Svg tamanho={14}><path d="M12 5v14" /><path d="M5 12h14" /></Svg>
        <span>Adicionar</span>
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ficha-header-nova-tarefa-seta">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <div className={`app-menu-dropdown ficha-header-nova-tarefa-menu${aberto ? "" : " hidden"}`} role="menu">
        {item("Nova tarefa", () => void abrirModalTarefa({
          clienteId: implantacao.id, clienteNome: implantacao.cliente || "", aoSalvar: acoes.tarefaSalva,
        }))}
        {item("Adicionar acontecimento", () => abrirModalAcontecimento(implantacao))}
        {/* Só uma migração ativa por cliente: com uma em andamento, o item some. */}
        {!temMigracao && item("Iniciar migração", acoes.iniciarMigracao)}
        {item("Novo projeto", acoes.novoProjeto)}
      </div>
    </div>
  );
}

// Botão "Anotações (N)" + o painel lateral.
function BotaoAnotacoes({ implantacao, acoes }: { implantacao: ImplantacaoCabecalho; acoes: AcoesCabecalho }) {
  useRegistros();
  const [aberto, setAberto] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const notas = notasDe(implantacao.id);
  useEffect(() => {
    if (notasDe(implantacao.id) === null) obterNotas(implantacao.id).catch(() => undefined);
  }, [implantacao.id]);
  // Sair da Ficha (navegacao.js) ou trocar de cliente fecha o painel.
  useEffect(() => {
    const fechar = () => setAberto(false);
    window.addEventListener("ficha:fechar-anotacoes", fechar);
    return () => window.removeEventListener("ficha:fechar-anotacoes", fechar);
  }, []);
  const fechar = () => {
    setAberto(false);
    // Sem rolar: o foco volta ao botão sem mexer na posição da página.
    botao.current?.focus({ preventScroll: true });
  };
  const n = notas?.length ?? null;
  return (
    <>
      <button ref={botao} type="button" id="ficha-header-notas" className="btn-secondary ficha-header-notas"
        title={n === null ? "Anotações do cliente" : `Anotações do cliente (${n} nota${n === 1 ? "" : "s"})`}
        aria-label={n === null ? undefined : `Anotações do cliente: ${n} nota${n === 1 ? "" : "s"}`}
        aria-expanded={aberto} onClick={() => setAberto(true)}>
        <span className="material-symbols-outlined" aria-hidden="true">sticky_note_2</span>
        <span className="ficha-header-notas-texto">{n === null ? "Anotações" : `Anotações (${n})`}</span>
      </button>
      {aberto && (
        <PainelAnotacoes cliente={implantacao} aoFechar={fechar} aoVerHistorico={() => {
          setAberto(false);
          definirVisaoHistorico("detalhado");
          acoes.irParaAba("historico");
        }} />
      )}
    </>
  );
}

export function Cabecalho(props: PropsCabecalho) {
  const { implantacao: impl, migracao, acoes } = props;
  const idcentral = impl?.idcentral || migracao?.idcentral;
  const churn = impl?.churn;

  const tags: ReactNode[] = [];
  if (impl && churn) {
    const motivo = String(churn.motivo_cancelamento || "") || "sem categoria";
    tags.push(
      <button key="churn" type="button" className="tag-resumo tag-cancelado ficha-flag-tag"
        title={[churn.tipo && `Fase: ${churn.tipo}`, `Motivo: ${motivo}`, "Abrir a aba Churn"].filter(Boolean).join("\n")}
        onClick={() => acoes.irParaAba("churn")}>
        {`Cancelado em ${dataBR(churn.data_saida) || churn.data_saida}`}
      </button>,
    );
  }
  if (impl && props.usaMarcos && impl.momento) {
    tags.push(
      <span key="momento" className={`tag-resumo ${props.momentoCritico ? "tag-momento-critico" : "tag-momento"}`}>
        <Svg><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></Svg>
        {impl.momento}
      </span>,
    );
  }
  if (impl && props.usaMarcos && impl.persona) {
    tags.push(
      <span key="persona" className="tag-resumo tag-persona">
        <Svg><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.5-7 8-7s8 3 8 7" /></Svg>
        {impl.persona}
      </span>,
    );
  }
  // Flag aberta, ou "Sinalizar" para quem opera (cliente cancelado não abre flag).
  const temFlagAberta = !!impl && (impl.flags || []).some((f) => f.aberta);
  if (impl && impl.id && (temFlagAberta || (podeOperar() && !churn))) {
    tags.push(<TagFlag key="flag" implantacao={impl} aoMudar={acoes.flagsMudaram} />);
  }
  if (impl && props.usaMarcos && props.atrasado) {
    const d = props.diasAtraso;
    tags.push(
      <span key="atraso" className="tag-resumo tag-atrasado-solido">
        <Svg><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2" /><path d="M9 3h6" /></Svg>
        {d !== null ? `Atrasado há ${d} dia${d === 1 ? "" : "s"}` : "Atrasado"}
      </span>,
    );
  }

  return (
    <div className="ficha-header">
      <div className="ficha-header-topo">
        <div className="ficha-header-titulo">
          <h2>{impl?.cliente || migracao?.nome || "Cliente"}</h2>
          {idcentral && <span className="ficha-header-idcentral">{`IdCentral: ${idcentral}`}</span>}
        </div>
        <div className="ficha-header-acoes">
          {/* Lápis (só aqui; no resto do app é a engrenagem). */}
          <button type="button" className="btn-engrenagem-pagina ficha-engrenagem" title="Editar dados do cliente" aria-label="Editar dados do cliente"
            onClick={acoes.abrirConfig}>
            <Svg tamanho={14} w={1.75}><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z" /></Svg>
          </button>
          {impl && impl.id && !props.cancelado && (
            <span className="ficha-header-contato">
              {/* Contato com comentário entra como nota no Detalhado/painel. */}
              <BotaoContato item={{ cliente_id: impl.id }} variante="completo"
                aoMudar={() => { obterNotas(impl.id, true).catch(() => undefined); }} />
            </span>
          )}
          {impl && props.painelNotas && <BotaoAnotacoes implantacao={impl} acoes={acoes} />}
          {idcentral && <MaisAcoes idcentral={idcentral} implantacao={impl} acoes={acoes} />}
          {/* "Adicionar" cria coisas: não aparece para o perfil Visualização. */}
          {impl && podeOperar() && <Adicionar implantacao={impl} temMigracao={!!migracao} acoes={acoes} />}
        </div>
      </div>
      <div className="ficha-header-badges">
        {migracao && <span className="tag-resumo tag-migracao">Migração</span>}
        {tags.length > 0 && <div className="ficha-tags-resumo">{tags}</div>}
        {impl && <span className="ficha-tags-resumo ficha-tags-radar"><TagsRadar key={impl.id} clienteId={impl.id} /></span>}
      </div>
    </div>
  );
}
