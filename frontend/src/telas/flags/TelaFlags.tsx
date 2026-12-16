import { useCallback, useEffect, useMemo, useState, type CSSProperties, type DragEvent } from "react";
import { api, ErroApi } from "../../api";
import { BarraFiltros, CampoFiltro, SelectFiltro } from "../../componentes/Filtros";
import { buscarNomesResponsaveis, opcoesDistintas, podeOperar } from "../../responsaveis";
import {
  colunaDe, COLUNAS, dataBR, dataSimplesBR, DESFECHO_ROTULO, diasTexto, FASES, filtrar, FILTROS_VAZIOS, FLAGS, NIVEL_ROTULO,
  ordenarColuna, prazoVencido, type Filtros, type FlagPonte, type FlagQuadro,
} from "./dados";

// Página CRM → Flags em React (Fase 4 do docs/PLANO_MIGRACAO_REACT.md,
// 2026-12-16): o QUADRO de ocorrências. Lê GET /api/flags; arrastar o cartão
// muda o status (PUT /api/flags/<id>/status); soltar em Resolvida abre o
// encerramento. Os modais (também React: detalhe/, encerrar/, nova/) são
// abertos pelas funções do window, as mesmas que a Ficha, o Histórico e o
// Meu painel usam: abrirOcorrenciaFlag, abrirEncerrarFlag, abrirNovaFlag;
// flagsRetirarDoQuadro segue no JS antigo (static/js/crm.js).
// Enquanto montada, a tela registra window.recarregarQuadroFlags (usado pelo
// aposChurnVindoDaFlag do JS antigo).

declare global {
  interface Window {
    irParaFicha?: (idcentral: string) => void;
    abrirOcorrenciaFlag?: (flagId: number, opcoes?: { aoMudar?: () => void }) => void;
    abrirEncerrarFlag?: (flag: FlagPonte, aoEncerrar?: () => void) => void;
    abrirNovaFlag?: (opcoes?: { aoCriar?: () => void }) => void;
    flagsRetirarDoQuadro?: (flag: FlagPonte) => Promise<boolean>;
    recarregarQuadroFlags?: () => void;
  }
}

type Resposta = { ok: boolean; flags?: FlagQuadro[]; usuario_id?: string | null; dias_resolvida?: number; error?: string };

// Filtros sobrevivem a sair e voltar (ex.: abrir a Ficha e voltar), como na
// tela antiga. Só na memória da página.
let filtrosGuardados: Filtros = { ...FILTROS_VAZIOS };

export function TelaFlags() {
  const [flags, setFlags] = useState<FlagQuadro[]>([]);
  const [usuarioId, setUsuarioId] = useState<string | null>(null);
  const [diasResolvida, setDiasResolvida] = useState(7);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [filtros, setFiltros] = useState<Filtros>(filtrosGuardados);
  const [nomesCs, setNomesCs] = useState<string[]>([]);
  const [alvo, setAlvo] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState<number | null>(null);
  const opera = podeOperar();

  const recarregar = useCallback(async () => {
    setErro("");
    try {
      const d = await api<Resposta>("/api/flags");
      if (!d.ok) throw new Error(d.error || "Falha na operação.");
      setFlags(d.flags || []);
      setUsuarioId(d.usuario_id ?? null);
      if (d.dias_resolvida) setDiasResolvida(d.dias_resolvida);
    } catch (e) {
      setErro(e instanceof ErroApi || e instanceof Error ? e.message : String(e));
    } finally {
      setCarregado(true);
    }
  }, []);

  useEffect(() => {
    recarregar();
    window.recarregarQuadroFlags = recarregar;
    let vivo = true;
    buscarNomesResponsaveis("cs").then((n) => vivo && setNomesCs(n));
    return () => {
      vivo = false;
      if (window.recarregarQuadroFlags === recarregar) delete window.recarregarQuadroFlags;
    };
  }, [recarregar]);

  useEffect(() => { filtrosGuardados = filtros; }, [filtros]);
  const mudar = <K extends keyof Filtros>(campo: K, valor: Filtros[K]) => setFiltros((f) => ({ ...f, [campo]: valor }));

  const opcoesCsm = useMemo(() => opcoesDistintas(flags.map((f) => f.cliente.csm), nomesCs), [flags, nomesCs]);
  const opcoesPersona = useMemo(() => opcoesDistintas(flags.map((f) => f.cliente.persona)), [flags]);
  // Valor guardado que não existe mais nas opções volta para "todos" (como o select antigo).
  const csm = filtros.csm && carregado && !opcoesCsm.includes(filtros.csm) ? "" : filtros.csm;
  const persona = filtros.persona && carregado && !opcoesPersona.includes(filtros.persona) ? "" : filtros.persona;
  const visiveis = useMemo(() => filtrar(flags, { ...filtros, csm, persona }, usuarioId), [flags, filtros, csm, persona, usuarioId]);

  async function mudarStatus(f: FlagQuadro, status: string) {
    try {
      const d = await api<{ ok: boolean; error?: string; flag?: Pick<FlagQuadro, "status" | "dias_no_status"> }>(
        `/api/flags/${f.id}/status`,
        { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      if (!d.ok || !d.flag) throw new Error(d.error || "Falha na operação.");
      const novo = d.flag;
      setFlags((lista) => lista.map((x) => (x.id === f.id ? { ...x, status: novo.status, dias_no_status: novo.dias_no_status } : x)));
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    }
  }

  function soltar(e: DragEvent, chave: string) {
    e.preventDefault();
    setAlvo(null);
    const f = flags.find((x) => String(x.id) === e.dataTransfer.getData("text/plain"));
    if (!f || !f.aberta || f.status === chave) return;
    if (chave === "resolvida") window.abrirEncerrarFlag?.(f, recarregar);
    else mudarStatus(f, chave);
  }

  async function retirar(f: FlagQuadro) {
    if (await window.flagsRetirarDoQuadro?.(f)) setFlags((lista) => lista.filter((x) => x.id !== f.id));
  }

  return (
    <>
      <div className="flags-topo">
        <BarraFiltros className="flags-filtros">
          <CampoFiltro rotulo="Buscar" className="filtro-busca filtro-busca-larga">
            <input type="search" placeholder="Cliente ou IdCentral..." autoComplete="off" value={filtros.busca}
              onChange={(e) => mudar("busca", e.target.value)} />
          </CampoFiltro>
          <CampoFiltro rotulo="Fase">
            <SelectFiltro valor={filtros.fase} aoMudar={(v) => mudar("fase", v)} placeholder="Todas"
              opcoes={FASES.map((o) => ({ valor: o.valor, rotulo: o.rotulo }))} />
          </CampoFiltro>
          <CampoFiltro rotulo="CSM">
            <SelectFiltro valor={csm} aoMudar={(v) => mudar("csm", v)} placeholder="Todos" opcoes={opcoesCsm} />
          </CampoFiltro>
          <CampoFiltro rotulo="Flag">
            <SelectFiltro valor={filtros.flag} aoMudar={(v) => mudar("flag", v)} placeholder="Todas"
              opcoes={FLAGS.map((o) => ({ valor: o.valor, rotulo: o.rotulo }))} />
          </CampoFiltro>
          <CampoFiltro rotulo="Persona">
            <SelectFiltro valor={persona} aoMudar={(v) => mudar("persona", v)} placeholder="Todas" opcoes={opcoesPersona} />
          </CampoFiltro>
          <label className="filtro-check" title="Mostrar só as flags que eu acompanho">
            <input type="checkbox" checked={filtros.acompanho} onChange={(e) => mudar("acompanho", e.target.checked)} />
            <span>Só as que acompanho</span>
          </label>
          <div className="filtros-acoes">
            <span className="flags-contagem filtros-contagem">{carregado ? `${visiveis.length} de ${flags.length} cards` : "–"}</span>
            <button type="button" className="btn-secondary flags-atualizar flags-atualizar-icone" title="Atualizar" aria-label="Atualizar"
              onClick={recarregar}>
              <span className="material-symbols-outlined" aria-hidden="true">sync</span>
            </button>
            {opera && (
              <button type="button" className="btn-primary flags-atualizar" onClick={() => window.abrirNovaFlag?.({ aoCriar: recarregar })}>
                <span className="material-symbols-outlined" aria-hidden="true">add</span>Nova flag
              </button>
            )}
          </div>
        </BarraFiltros>
        <div className="flags-legenda"><span>Arraste o cartão pra mudar o status</span></div>
      </div>
      {erro && <p className="feed-erro">{erro}</p>}
      <div className="flags-board">
        {COLUNAS.map((c) => {
          const doStatus = ordenarColuna(c.chave, visiveis.filter((f) => colunaDe(f) === c.chave));
          const resolvida = c.chave === "resolvida";
          return (
            <section key={c.chave} className={`flags-coluna${alvo === c.chave ? " alvo" : ""}`}
              style={{ "--flags-cor": c.cor } as CSSProperties} aria-label={c.rotulo}
              onDragOver={(e) => { e.preventDefault(); setAlvo(c.chave); }}
              onDragLeave={() => setAlvo((a) => (a === c.chave ? null : a))}
              onDrop={(e) => soltar(e, c.chave)}>
              <header className="flags-coluna-cabecalho"
                title={resolvida ? `Encerradas nos últimos ${diasResolvida} dias. Depois disso saem do quadro, mas continuam na Ficha do cliente.` : undefined}>
                <h3>{resolvida ? `${c.rotulo} · ${diasResolvida} dias` : c.rotulo}</h3>
                <span>{doStatus.length}</span>
              </header>
              <div className="flags-coluna-lista">
                {doStatus.length
                  ? doStatus.map((f) => (
                    <CartaoFlag key={f.id} f={f} opera={opera} arrastando={arrastando === f.id}
                      aoArrastar={setArrastando} aoAbrir={() => window.abrirOcorrenciaFlag?.(f.id, { aoMudar: recarregar })}
                      aoRetirar={() => retirar(f)} />
                  ))
                  : <p className="flags-vazio">Nenhuma flag</p>}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function Pilula({ icone, texto, titulo, extra }: { icone: string; texto: string; titulo: string; extra?: string }) {
  return (
    <span className={["flags-card-pilula", extra].filter(Boolean).join(" ")} title={titulo}>
      <span className="material-symbols-outlined" aria-hidden="true">{icone}</span><span>{texto}</span>
    </span>
  );
}

// O texto do problema fica só no detalhe (clique no cartão): o quadro mostra
// cliente, dias e responsável, para caber mais cartões.
function CartaoFlag({ f, opera, arrastando, aoArrastar, aoAbrir, aoRetirar }: {
  f: FlagQuadro; opera: boolean; arrastando: boolean; aoArrastar: (id: number | null) => void;
  aoAbrir: () => void; aoRetirar: () => void;
}) {
  const tituloDias = f.data_aproximada ? "Dias em flag (data de abertura aproximada — corrija no detalhe)" : "Dias em flag";
  const vencido = !!f.prazo && prazoVencido(f.prazo);
  return (
    <div className={`flags-card${f.aberta ? "" : " encerrada"}${arrastando ? " arrastando" : ""}`} data-id={f.id}
      draggable={f.aberta && opera} title="Abrir a ocorrência" role="button" tabIndex={0}
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(f.id)); aoArrastar(f.id); }}
      onDragEnd={() => aoArrastar(null)}
      onClick={aoAbrir}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); aoAbrir(); } }}>
      <div className="flags-card-topo">
        <button type="button" className="flags-card-nome" title="Abrir a Ficha do cliente"
          onClick={(e) => { e.stopPropagation(); window.irParaFicha?.(f.cliente.idcentral); }}>
          {f.cliente.nome}
        </button>
        <span className={`flags-badge flags-badge-${f.nivel}`}>{NIVEL_ROTULO[f.nivel] || f.nivel}</span>
      </div>
      <div className="flags-card-dias">
        {f.aberta ? (
          <>
            <Pilula icone="flag" texto={`${diasTexto(f)} em flag`} titulo={tituloDias} />
            <Pilula icone="hourglass_top" texto={`${f.dias_no_status}d no status`} titulo="Dias no status atual" />
          </>
        ) : (
          <>
            <Pilula icone="check_circle" texto={DESFECHO_ROTULO[f.desfecho || ""] || f.desfecho || ""}
              titulo={`Encerrada em ${dataBR(f.encerrada_em)}`} extra={`desfecho-${f.desfecho}`} />
            <Pilula icone="flag" texto={`durou ${diasTexto(f)}`} titulo={tituloDias} />
          </>
        )}
      </div>
      <p className="flags-card-csm">CSM: {f.cliente.csm || f.responsavel_nome || "-"}</p>
      {/* Cliente em implantação: o implantador também (a API só manda nessa fase). */}
      {f.cliente.implantador && <p className="flags-card-csm">Implantador: {f.cliente.implantador}</p>}
      {/* Encerrada: sai do quadro na hora, sem esperar os dias da Resolvida. */}
      {!f.aberta && opera && (
        <button type="button" className="flags-card-retirar" title="Retirar do quadro (continua na Ficha do cliente)"
          onClick={(e) => { e.stopPropagation(); aoRetirar(); }}>
          <span className="material-symbols-outlined" aria-hidden="true">visibility_off</span><span>Retirar do quadro</span>
        </button>
      )}
      {f.prazo && f.aberta && (
        <p className={`flags-card-prazo${vencido ? " vencido" : ""}`}>
          <span className="material-symbols-outlined" aria-hidden="true">calendar_month</span>
          <span>{`Prazo: ${dataSimplesBR(f.prazo)}${vencido ? " (vencido)" : ""}`}</span>
        </p>
      )}
    </div>
  );
}
