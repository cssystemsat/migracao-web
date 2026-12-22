import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { EstadoVazio } from "../../componentes/EstadoVazio";
import { podeOperar } from "../../tarefas/usuario";
import { acoesChat, ChatLista, ComposerNota } from "./Chat";
import { FiltroExcelCheckbox, FiltroExcelUnico } from "./FiltroExcel";
import {
  agruparAtendimentosChat, dataLocalIso, EVENTO_TAGS_FILTRAVEIS, eventosDetalhado,
  eventosTimeline, FICHA_DETALHADO_FILTROS, FICHA_DETALHADO_PERIODOS, FICHA_SUPORTE_FILTROS_CATEGORIA,
  FICHA_TIMELINE_SEM_TAG, filtrarFichaDetalhado, mostrarFiltroSuporte, opcoesFiltroSetorHistorico, opcoesFiltroTags,
  setorHistoricoExcluido, type AvaliacaoWootric, type ChamadoConcluido, type FlagFicha,
  type Migracao, type TipoDetalhado,
} from "./historicoDados";
import { abrirModalAcontecimento, type ClienteAcontecimento } from "./ModalAcontecimento";
import { CaminhoTimeline } from "./Timeline";
import {
  definirVisaoHistorico, eventosDe, filtrosDoCliente, mudarFiltros, notasDe, obterEventos, obterNotas, obterRadar,
  obterTarefas, radarDe, tarefasDe, useRegistros, visaoHistorico, type VisaoHistorico,
} from "./registros";

// Aba Histórico da Ficha: [Timeline | Detalhado].
// - Timeline: "Caminho do cliente" (acontecimentos registrados, chamados
//   "Geral" do SSXDesk, NPS e marcos das flags); filtros de Setor e Tags.
// - Detalhado: tudo em formato de chat (acontecimentos, notas, tarefas,
//   chamados e atendimentos, Radar, NPS, flags e migração), com tipo,
//   setor, tags, período e, com registro do Suporte, Chamado/Atendimento.
// Os dados do SSXDesk e da Wootric chegam do JS da Ficha (static/js/ficha.js,
// carregados em segundo plano); o resto, de ./registros.

export type ImplantacaoHistorico = ClienteAcontecimento & {
  data_entrada?: string | null;
  flags?: FlagFicha[];
};
type Assincrono<T> = T | null | "erro";
export type PropsHistorico = {
  implantacao: ImplantacaoHistorico | null;
  migracoes: Migracao[];
  // null = ainda não chegou; "erro" = falhou.
  chamados: Assincrono<{ concluidos?: ChamadoConcluido[] }>;
  chamadosErro?: string | null;
  wootric: Assincrono<AvaliacaoWootric[]>;
};

const VISOES: [VisaoHistorico, string][] = [["timeline", "Timeline"], ["detalhado", "Detalhado"]];

// Controle segmentado da Ficha (.ficha-detalhado-filtros); a aba Projetos também usa.
export function Segmentado<T extends string>({ opcoes, ativa, aoTrocar, rotulo, contadores }: {
  opcoes: [T, string][]; ativa: T; aoTrocar: (v: T) => void; rotulo: string; contadores?: Partial<Record<T, number>>;
}) {
  return (
    <div className="ficha-detalhado-filtros" role="tablist" aria-label={rotulo}>
      {opcoes.map(([chave, r]) => (
        <button key={chave} type="button" role="tab" aria-selected={chave === ativa}
          className={`ficha-detalhado-filtro${chave === ativa ? " ativo" : ""}`}
          onClick={() => { if (chave !== ativa) aoTrocar(chave); }}>
          <span>{r}</span>
          {contadores && <span className="ficha-detalhado-filtro-contador">{contadores[chave] ?? "–"}</span>}
        </button>
      ))}
    </div>
  );
}

function BotaoAtualizar({ aoClicar }: { aoClicar: () => void }) {
  return (
    <button type="button" className="btn-secondary ficha-historico-btn-icone" title="Atualizar" aria-label="Atualizar" onClick={aoClicar}>
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" />
        <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" />
      </svg>
    </button>
  );
}

function Info({ texto }: { texto: string }) {
  return <span className="material-symbols-outlined ficha-historico-info" tabIndex={0} title={texto} aria-label={texto}>info</span>;
}

function Erro({ texto }: { texto: string }) {
  return <p className="placeholder" style={{ color: "#b91c1c" }}>{`Erro: ${texto}`}</p>;
}

function SemImplantacao({ texto }: { texto: string }) {
  return <div className="ficha-painel"><EstadoVazio titulo="Sem Implantação" texto={texto} /></div>;
}

// Carrega (ou recarrega, com forcar) e guarda carregando/erro.
function useCarga(carregar: (forcar: boolean) => Promise<unknown>, pronto: boolean) {
  const [estado, setEstado] = useState<{ carregando: boolean; erro: string | null }>({ carregando: !pronto, erro: null });
  const montado = useRef(true);
  useEffect(() => () => { montado.current = false; }, []);
  const rodar = useCallback(async (forcar: boolean) => {
    setEstado({ carregando: true, erro: null });
    try {
      await carregar(forcar);
      if (montado.current) setEstado({ carregando: false, erro: null });
    } catch (err) {
      if (montado.current) setEstado({ carregando: false, erro: String(err) });
    }
  }, [carregar]);
  return { ...estado, rodar };
}

function Timeline({ props, topo }: { props: PropsHistorico; topo: ReactNode }) {
  const impl = props.implantacao!;
  const filtros = filtrosDoCliente(impl.id);
  const reais = eventosDe(impl.id);
  const carregar = useCallback((forcar: boolean) => obterEventos(impl.id, forcar), [impl.id]);
  const carga = useCarga(carregar, reais !== null);
  const { rodar } = carga;
  const semEventos = reais === null;
  useEffect(() => { if (semEventos) void rodar(false); }, [semEventos, rodar]);

  const concluidos = props.chamados && props.chamados !== "erro" ? props.chamados.concluidos || [] : [];
  const wootric = Array.isArray(props.wootric) ? props.wootric : [];
  const todos = eventosTimeline(reais || [], concluidos, wootric, impl.flags || []);
  const eventos = todos
    .filter((ev) => !filtros.tagsExcluidas.has(ev.tag || FICHA_TIMELINE_SEM_TAG))
    .filter((ev) => !setorHistoricoExcluido(ev.setor, filtros.setoresExcluidos))
    .sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")));
  const filtroAtivo = filtros.tagsExcluidas.size > 0 || filtros.setoresExcluidos.size > 0;

  return (
    <>
      <div className="ficha-historico-topo">
        {topo}
        <div className="ficha-historico-topo-direita">
          {podeOperar() && (
            <button type="button" className="btn-secondary" onClick={() => abrirModalAcontecimento(impl)}>Adicionar acontecimento</button>
          )}
          <FiltroExcelCheckbox rotulo="Setor" opcoes={opcoesFiltroSetorHistorico()} excluidos={filtros.setoresExcluidos}
            aoMudar={(s) => mudarFiltros(() => ({ setoresExcluidos: s }))} />
          <FiltroExcelCheckbox rotulo="Tags" opcoes={opcoesFiltroTags()} excluidos={filtros.tagsExcluidas}
            aoMudar={(s) => mudarFiltros(() => ({ tagsExcluidas: s }))} />
          <BotaoAtualizar aoClicar={() => void rodar(true)} />
          <Info texto="Timeline: acontecimentos registrados, chamados do SSXDesk e avaliações NPS, em ordem de data. Notas não aparecem aqui." />
        </div>
      </div>
      <div className="ficha-painel">
        <div className="ficha-timeline-toolbar">
          <div className="ficha-timeline-legenda">
            <span className="ficha-timeline-legenda-titulo">TAGS</span>
            {EVENTO_TAGS_FILTRAVEIS.map(([nome, cor]) => (
              <span key={nome} className="ficha-timeline-legenda-item">
                <span className="ficha-timeline-legenda-bolinha" style={{ backgroundColor: cor }} />{nome}
              </span>
            ))}
          </div>
        </div>
        <div className="ficha-timeline-corpo">
          <div className="ficha-timeline-cabecalho">
            <div className="ficha-timeline-cabecalho-titulo">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 13v8" /><path d="M12 3v3" />
                <path d="M4 6a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h13a2 2 0 0 0 1.152-.365l3.424-2.317a1 1 0 0 0 0-1.635l-3.424-2.318A2 2 0 0 0 17 6z" />
              </svg>
              <span>Caminho do cliente</span>
            </div>
            <span className="ficha-timeline-contador">
              {carga.carregando || carga.erro ? "" : `${eventos.length} acontecimento${eventos.length === 1 ? "" : "s"}`}
            </span>
          </div>
          {carga.carregando ? <div className="ficha-timeline-caminho"><p className="placeholder">Carregando...</p></div>
            : carga.erro ? <div className="ficha-timeline-caminho"><Erro texto={carga.erro} /></div>
            : <CaminhoTimeline eventos={eventos} dataEntrada={impl.data_entrada} filtroAtivo={filtroAtivo} />}
        </div>
      </div>
    </>
  );
}


// Avisos de fonte que não carregou (ou está carregando), só quando o filtro
// atual mostraria dados dela.
function avisosDetalhado(props: PropsHistorico, tipo: TipoDetalhado, setores: Set<string>, clienteId: number) {
  const avisos: string[] = [];
  const comExternos = tipo === "tudo" || tipo === "outras";
  if (comExternos && !setores.has("suporte")) {
    if (props.chamados === null) avisos.push("Buscando chamados e atendimentos do SSXDesk...");
    else if (props.chamados === "erro") avisos.push(`Não foi possível carregar chamados do SSXDesk: ${props.chamadosErro || "tente novamente mais tarde."}`);
  }
  if ((tipo === "tudo" || tipo === "tarefas") && tarefasDe(clienteId)?.erro) {
    avisos.push("Não foi possível carregar as tarefas do cliente. Clique em Atualizar para tentar de novo.");
  }
  if (comExternos && !setores.has("treinamento") && radarDe(clienteId)?.erro) {
    avisos.push("Não foi possível carregar as ocorrências do Radar. Clique em Atualizar para tentar de novo.");
  }
  if (comExternos && !setores.has("nps") && props.wootric === "erro") {
    avisos.push("Não foi possível carregar as avaliações da Wootric. Os acontecimentos NPS registrados continuam disponíveis.");
  }
  return avisos;
}

function Detalhado({ props, topo }: { props: PropsHistorico; topo: ReactNode }) {
  const impl = props.implantacao!;
  const filtros = filtrosDoCliente(impl.id);
  const lista = useRef<HTMLDivElement>(null);
  const pronto = eventosDe(impl.id) !== null && notasDe(impl.id) !== null && tarefasDe(impl.id) !== null && radarDe(impl.id) !== null;
  const carregar = useCallback((forcar: boolean) => Promise.all([
    obterEventos(impl.id, forcar), obterNotas(impl.id, forcar), obterTarefas(impl.id, forcar), obterRadar(impl.id, forcar),
  ]), [impl.id]);
  const carga = useCarga(carregar, pronto);
  const { rodar } = carga;
  useEffect(() => { if (!pronto) void rodar(false); }, [pronto, rodar]);

  const concluidos = props.chamados && props.chamados !== "erro" ? props.chamados.concluidos || [] : [];
  const wootric = Array.isArray(props.wootric) ? props.wootric : [];
  const eventos = eventosDetalhado(eventosDe(impl.id) || [], props.migracoes || [], concluidos, wootric, impl.flags || [],
    tarefasDe(impl.id)?.lista || [], radarDe(impl.id)?.lista || [], impl.id);
  const notas = notasDe(impl.id) || [];
  const comSuporte = mostrarFiltroSuporte(filtros.tipo, eventos, filtros.setoresExcluidos);
  const porTipo = filtrarFichaDetalhado(eventos, notas, {
    setoresExcluidos: filtros.setoresExcluidos, tagsExcluidas: filtros.tagsExcluidas,
    categoriaSuporte: comSuporte ? filtros.categoriaSuporte : "", periodo: filtros.periodo,
    hoje: dataLocalIso(Date.now()), dataLocal: dataLocalIso,
  });
  const carregado = !carga.carregando && !carga.erro;
  const contadores = carregado
    ? Object.fromEntries(FICHA_DETALHADO_FILTROS.map(([k]) => [k, porTipo[k].eventos.length + porTipo[k].notas.length]))
    : {};
  const filtroAtivo = filtros.setoresExcluidos.size > 0 || (comSuporte && !!filtros.categoriaSuporte)
    || filtros.tagsExcluidas.size > 0 || filtros.periodo !== "tudo";
  const tipo = filtros.tipo;
  const atual = porTipo[tipo] || porTipo.tudo;

  return (
    <>
      <div className="ficha-historico-topo">
        {topo}
        <Segmentado opcoes={FICHA_DETALHADO_FILTROS} ativa={tipo} rotulo="Tipo de registro" contadores={contadores}
          aoTrocar={(t) => mudarFiltros(() => ({ tipo: t }))} />
        {comSuporte && (
          <select className={`ficha-historico-select${filtros.categoriaSuporte ? " ativo" : ""}`} aria-label="Tipo no suporte"
            value={filtros.categoriaSuporte} onChange={(e) => mudarFiltros(() => ({ categoriaSuporte: e.target.value }))}>
            {FICHA_SUPORTE_FILTROS_CATEGORIA.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select>
        )}
        <div className="ficha-historico-topo-direita">
          <FiltroExcelCheckbox rotulo="Setor" opcoes={opcoesFiltroSetorHistorico()} excluidos={filtros.setoresExcluidos}
            aoMudar={(s) => mudarFiltros(() => ({ setoresExcluidos: s }))} />
          <FiltroExcelCheckbox rotulo="Tags" opcoes={opcoesFiltroTags()} excluidos={filtros.tagsExcluidas}
            aoMudar={(s) => mudarFiltros(() => ({ tagsExcluidas: s }))} />
          <FiltroExcelUnico rotulo="Período" opcoes={FICHA_DETALHADO_PERIODOS} valor={filtros.periodo}
            aoMudar={(p) => mudarFiltros(() => ({ periodo: p }))} />
          <BotaoAtualizar aoClicar={() => void rodar(true)} />
          <Info texto="Acontecimento: entra na Timeline. Nota: anotação interna, só aparece aqui. Equipe: acontecimentos + notas. Tarefa: momentos das tarefas vinculadas ao cliente, só leitura. Outras áreas: chamados e atendimentos do SSXDesk, ocorrências do Radar e NPS." />
        </div>
      </div>
      <div className="ficha-painel ficha-detalhado-card">
        <div className="ficha-detalhado-avisos">
          {carregado && avisosDetalhado(props, tipo, filtros.setoresExcluidos, impl.id).map((t) => <p key={t} className="placeholder">{t}</p>)}
        </div>
        <div ref={lista} className="ficha-chat-lista">
          {carga.carregando ? <p className="placeholder">Carregando...</p>
            : carga.erro ? <Erro texto={carga.erro} />
            : (
              <ChatLista listaRef={lista} eventos={agruparAtendimentosChat(atual.eventos) as typeof atual.eventos} notas={atual.notas}
                acoes={acoesChat(impl)}
                vazioTitulo={filtroAtivo ? "Nada com esses filtros"
                  : tipo === "notas" ? "Nenhuma nota ainda"
                  : tipo === "tarefas" ? "Nenhuma tarefa deste cliente ainda"
                  : tipo === "outras" ? "Nada de outras áreas ainda" : "Nada registrado ainda"}
                vazioTexto={filtroAtivo ? "Troque o período, o setor ou as tags para ver mais registros."
                  : tipo === "outras" ? "Chamados e atendimentos do SSXDesk, ocorrências do Radar e NPS aparecem aqui."
                  : tipo === "notas" ? "Escreva no campo abaixo — notas ficam só aqui, fora da Timeline."
                  : tipo === "tarefas" ? "Tarefas vinculadas a este cliente aparecem aqui quando são criadas, concluídas, canceladas ou reabertas."
                  : "Registre um acontecimento ou escreva uma nota no campo abaixo."} />
            )}
        </div>
        {podeOperar() && (
          <ComposerNota cliente={impl} chaveRascunho="detalhado" comAcontecimento
            placeholder="Escreva uma nota… (não entra na Timeline)" />
        )}
      </div>
    </>
  );
}

export function Historico(props: PropsHistorico) {
  useRegistros();
  const visao = visaoHistorico();
  const raiz = useRef<HTMLDivElement>(null);
  if (props.implantacao) filtrosDoCliente(props.implantacao.id);

  // A lista do Detalhado trava a altura do painel na tela e só ela rola
  // (#tela-ficha-cliente.ficha-historico-detalhado-ativo, static/css/ficha.css).
  useLayoutEffect(() => {
    const tela = raiz.current?.closest("#tela-ficha-cliente");
    tela?.classList.toggle("ficha-historico-detalhado-ativo", visao === "detalhado");
  }, [visao]);
  useLayoutEffect(() => () => {
    document.getElementById("tela-ficha-cliente")?.classList.remove("ficha-historico-detalhado-ativo");
  }, []);

  const topo = <Segmentado opcoes={VISOES} ativa={visao} aoTrocar={definirVisaoHistorico} rotulo="Visualização do histórico" />;
  let conteudo: ReactNode;
  if (!props.implantacao) {
    conteudo = (
      <>
        <div className="ficha-historico-topo">{topo}</div>
        <SemImplantacao texto={visao === "detalhado"
          ? "Esse cliente não tem Implantação — não há histórico detalhado pra mostrar."
          : "Esse cliente não tem Implantação — não há linha do tempo pra mostrar."} />
      </>
    );
  } else {
    conteudo = visao === "detalhado"
      ? <Detalhado key={`d${props.implantacao.id}`} props={props} topo={topo} />
      : <Timeline key={`t${props.implantacao.id}`} props={props} topo={topo} />;
  }
  return <div ref={raiz} className="ficha-historico-wrap">{conteudo}</div>;
}
