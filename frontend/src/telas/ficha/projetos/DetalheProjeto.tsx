import { CampoCalendario } from "../../../componentes/CampoCalendario";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { dataBr } from "../../clientes-crm/dados";
import { ROTULO_STATUS } from "../../projetos-crm/dados";
import type { NavegacaoProjetos } from "./AbaProjetos";
import {
  dataHoraProjeto, ehAdmin, ESTADOS_ETAPA, mudancasVisiveis, podeOperar, requisicaoProjeto, STATUS_ATIVOS,
  type EtapaProjeto, type LogProjeto, type ProjetoFicha,
} from "./projetosFicha";
import { IconeMais } from "../../../componentes/Botao";

// Detalhe de um projeto na Ficha: cabeçalho com ações, KPIs, Dados, Etapas
// e Histórico (log de auditoria). Encerrado (concluído/cancelado) é só
// leitura, com "Reabrir"; "Excluir" só para administrador.

type Executar = (chave: string, fn: () => Promise<unknown>, antes?: () => void) => Promise<void>;

const textoPrazo = (p: ProjetoFicha) => (p.prazo ? dataBr(p.prazo) || p.prazo : "Sem prazo");
const dataSimples = (iso?: string | null) => dataBr(iso) || iso || "";

// `navegar` troca a tela (voltar à lista); `avisar` só guarda na Ficha
// onde a aba deve reabrir depois do recarregar (reabrir, excluir).
export function DetalheProjeto({ clienteId, projeto: p, navegar, avisar, recarregar }: {
  clienteId: number;
  projeto: ProjetoFicha;
  navegar: (estado: NavegacaoProjetos) => void;
  avisar: (estado: NavegacaoProjetos) => void;
  recarregar: () => Promise<void> | void;
}) {
  const operador = podeOperar();
  const podeEditar = operador && p.ativo;
  const base = `/api/clientes/${clienteId}/projetos/${p.id}`;
  const [ocupado, setOcupado] = useState<string | null>(null);

  // Escreve, avisa a Ficha da navegação (se mudar) e recarrega a aba.
  // Erro: alert com a mensagem e o botão volta a funcionar.
  const executar: Executar = async (chave, fn, antes) => {
    setOcupado(chave);
    try {
      await fn();
      antes?.();
      await recarregar();
    } catch (e) {
      alert(String(e instanceof Error ? e.message : e));
      setOcupado(null);
    }
  };

  const concluir = () => {
    if (!confirm(`Concluir o projeto "${p.titulo}"? Ele vai pro Histórico e fica só leitura.`)) return;
    executar("concluir", () => requisicaoProjeto(`${base}/encerrar`, "POST", { status: "concluido" }));
  };
  const cancelar = () => {
    const motivo = prompt(`Cancelar o projeto "${p.titulo}"? Ele vai pro Histórico (nada é apagado).\n\nMotivo do cancelamento (opcional):`);
    if (motivo === null) return;
    executar("cancelar", () => requisicaoProjeto(`${base}/encerrar`, "POST", { status: "cancelado", motivo }));
  };
  const reabrir = () => {
    if (!confirm(`Reabrir o projeto "${p.titulo}"? Ele volta como Em andamento.`)) return;
    executar("reabrir", () => requisicaoProjeto(`${base}/reabrir`, "POST"), () => avisar({ visao: "ativos", abertoId: p.id }));
  };
  const excluir = () => {
    if (!confirm(`Excluir DE VEZ o projeto "${p.titulo}"? Use só pra cadastro feito por engano — o normal é cancelar.`)) return;
    executar("excluir", () => requisicaoProjeto(base, "DELETE"), () => avisar({ visao: p.ativo ? "ativos" : "historico", abertoId: null }));
  };

  return (
    <div className="proj-detalhe">
      <div className="proj-detalhe-topo">
        <button type="button" className="btn-secondary"
          onClick={() => navegar({ visao: p.ativo ? "ativos" : "historico", abertoId: null })}>← Projetos</button>
        <h3 className="proj-detalhe-titulo">{p.titulo}</h3>
        <span className={`proj-selo proj-selo-${p.status}`}>{ROTULO_STATUS[p.status] || p.status}</span>
        <div className="proj-detalhe-acoes">
          {operador && p.ativo && (
            <>
              <button type="button" className="btn-primary" disabled={ocupado === "concluir"} onClick={concluir}>Concluir projeto</button>
              <button type="button" className="btn-secondary" disabled={ocupado === "cancelar"} onClick={cancelar}>Cancelar projeto</button>
            </>
          )}
          {operador && !p.ativo && (
            <button type="button" className="btn-primary" disabled={ocupado === "reabrir"} onClick={reabrir}>Reabrir</button>
          )}
          {ehAdmin() && (
            <button type="button" className="btn-secondary proj-btn-excluir" disabled={ocupado === "excluir"} onClick={excluir}
              title="Só administrador. No uso normal, cancele em vez de excluir.">Excluir</button>
          )}
        </div>
      </div>

      {!p.ativo && (
        <p className="proj-aviso-encerrado">
          {`Projeto ${(ROTULO_STATUS[p.status] || p.status).toLowerCase()} em ${dataSimples(p.data_fim) || "?"} — só leitura. Pra alterar, reabra.`}
        </p>
      )}

      <div className="proj-kpis">
        <Kpi rotulo="Progresso" valor={`${p.progresso}%`} />
        <Kpi rotulo="Etapas" valor={`${p.etapas_concluidas}/${p.etapas_total}`} />
        <Kpi rotulo={p.prazo_vencido ? "Prazo vencido" : "Prazo"} valor={textoPrazo(p)} alerta={p.prazo_vencido} />
        {p.sem_movimentacao && <Kpi rotulo="Sem movimentação" valor={`${p.dias_sem_movimentacao} dias`} alerta />}
      </div>

      <DadosProjeto projeto={p} podeEditar={podeEditar} base={base} executar={executar} ocupado={ocupado} />
      <EtapasProjeto projeto={p} podeEditar={podeEditar} base={base} executar={executar} ocupado={ocupado} />
      <HistoricoProjeto base={base} />
    </div>
  );
}

function Kpi({ rotulo, valor, alerta }: { rotulo: string; valor: string; alerta?: boolean }) {
  return (
    <div className={`proj-kpi${alerta ? " alerta" : ""}`}>
      <strong>{valor}</strong>
      <span>{rotulo}</span>
    </div>
  );
}

type PropsSecao = { projeto: ProjetoFicha; podeEditar: boolean; base: string; executar: Executar; ocupado: string | null };
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function Campo({ rotulo, largo, oculto, children }: { rotulo: string; largo?: boolean; oculto?: boolean; children: ReactNode }) {
  return (
    <label className={["proj-campo", largo && "largo", oculto && "hidden"].filter(Boolean).join(" ")}>
      <span className="proj-campo-rotulo">{rotulo}</span>
      {children}
    </label>
  );
}

function DadosProjeto({ projeto: p, podeEditar, base, executar, ocupado }: PropsSecao) {
  const ro = !podeEditar;
  const [v, setV] = useState({
    titulo: texto(p.titulo), status: p.status as string, qtd_placas: texto(p.qtd_placas), hardware: texto(p.hardware),
    prazo: texto(p.prazo), o_que_falta: texto(p.o_que_falta), motivo_parado: texto(p.motivo_parado), anotacoes: texto(p.anotacoes),
  });
  const mudar = (campo: keyof typeof v) => (e: { target: { value: string } }) => setV((atual) => ({ ...atual, [campo]: e.target.value }));
  const paralisado = v.status === "paralisado";
  const opcoesStatus = p.ativo ? STATUS_ATIVOS : [p.status];

  const salvar = () => {
    if (paralisado && !v.motivo_parado.trim()) {
      alert("Informe por que o projeto parou.");
      document.querySelector<HTMLTextAreaElement>(".proj-dados textarea[name=motivo_parado]")?.focus();
      return;
    }
    executar("dados", () => requisicaoProjeto(base, "PUT", v));
  };

  const criado = p.criado_em ? dataHoraProjeto(p.criado_em) : "";
  const atualizado = p.atualizado_em ? dataHoraProjeto(p.atualizado_em) : "";
  const meta = `Criado${p.criado_por_nome ? ` por ${p.criado_por_nome}` : ""}${criado ? ` em ${criado}` : ""}`
    + ` · Início ${dataBr(p.data_inicio) || "—"}`
    + (atualizado ? ` · Última mudança ${atualizado}${p.atualizado_por_nome ? ` (${p.atualizado_por_nome})` : ""}` : "");

  return (
    <section className="ficha-painel proj-dados">
      <h3>Dados do projeto</h3>
      <div className="proj-dados-grade">
        <Campo rotulo="Título" largo><input type="text" maxLength={200} disabled={ro} value={v.titulo} onChange={mudar("titulo")} /></Campo>
        <Campo rotulo="Estado atual">
          <select disabled={ro} value={v.status} onChange={mudar("status")}>
            {opcoesStatus.map((s) => <option key={s} value={s}>{ROTULO_STATUS[s]}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Quantidade de placas"><input type="number" min={0} disabled={ro} value={v.qtd_placas} onChange={mudar("qtd_placas")} /></Campo>
        <Campo rotulo="Hardware"><input type="text" maxLength={200} disabled={ro} value={v.hardware} onChange={mudar("hardware")} /></Campo>
        <Campo rotulo="Prazo"><CampoCalendario disabled={ro} valor={v.prazo} aoMudar={(d) => mudar("prazo")({ target: { value: d } })} /></Campo>
        <Campo rotulo="O que falta" largo><textarea rows={3} disabled={ro} value={v.o_que_falta} onChange={mudar("o_que_falta")} /></Campo>
        {/* "Por que parou" só aparece quando faz sentido (paralisado, ou já tem texto). */}
        <Campo rotulo={paralisado ? "Por que parou *" : "Por que parou"} largo oculto={!paralisado && !v.motivo_parado.trim()}>
          <textarea name="motivo_parado" rows={3} disabled={ro} value={v.motivo_parado} onChange={mudar("motivo_parado")} />
        </Campo>
        <Campo rotulo="Anotações gerais" largo><textarea rows={3} disabled={ro} value={v.anotacoes} onChange={mudar("anotacoes")} /></Campo>
      </div>
      <p className="proj-meta">{meta}</p>
      {podeEditar && (
        <div className="ficha-acoes">
          <button type="button" className="btn-primary" disabled={ocupado === "dados"} onClick={salvar}>Salvar dados</button>
        </div>
      )}
    </section>
  );
}

function EtapasProjeto({ projeto: p, podeEditar, base, executar, ocupado }: PropsSecao) {
  const [nome, setNome] = useState("");
  const [data, setData] = useState("");
  const adicionar = (e: FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;
    executar("nova-etapa", () => requisicaoProjeto(`${base}/etapas`, "POST", { nome, data }));
  };
  return (
    <section className="ficha-painel proj-etapas">
      <h3>Acompanhamento por etapas</h3>
      {!p.etapas.length && <p className="placeholder">Nenhuma etapa.</p>}
      {p.etapas.map((e, i) => (
        <LinhaEtapa key={e.id} etapa={e} numero={i + 1} podeEditar={podeEditar} base={base} executar={executar} ocupado={ocupado} />
      ))}
      {podeEditar && (
        <form className="proj-etapa-nova" onSubmit={adicionar}>
          <input type="text" placeholder="Nome da nova etapa" maxLength={200} aria-label="Nome da nova etapa" required
            value={nome} onChange={(e) => setNome(e.target.value)} />
          <CampoCalendario rotulo="Data da nova etapa" valor={data} aoMudar={setData} />
          <button type="submit" className="btn-secondary" disabled={ocupado === "nova-etapa"}><IconeMais />Adicionar etapa</button>
        </form>
      )}
    </section>
  );
}

function LinhaEtapa({ etapa: e, numero, podeEditar, base, executar, ocupado }: {
  etapa: EtapaProjeto; numero: number; podeEditar: boolean; base: string; executar: Executar; ocupado: string | null;
}) {
  const ro = !podeEditar;
  const [v, setV] = useState({ nome: texto(e.nome), estado: e.estado as string, data: texto(e.data), observacao: texto(e.observacao) });
  const mudar = (campo: keyof typeof v) => (ev: { target: { value: string } }) => setV((atual) => ({ ...atual, [campo]: ev.target.value }));
  const url = `${base}/etapas/${e.id}`;
  return (
    <div className={`proj-etapa estado-${e.estado}`}>
      <span className="proj-etapa-num">{numero}</span>
      <input type="text" className="proj-etapa-nome" maxLength={200} aria-label="Nome da etapa" disabled={ro} value={v.nome} onChange={mudar("nome")} />
      <select aria-label="Estado da etapa" disabled={ro} value={v.estado} onChange={mudar("estado")}>
        {ESTADOS_ETAPA.map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
      </select>
      <CampoCalendario rotulo="Data da etapa" disabled={ro} valor={v.data} aoMudar={(d) => mudar("data")({ target: { value: d } })} />
      <input type="text" className="proj-etapa-obs" placeholder="Observação" aria-label="Observação" disabled={ro} value={v.observacao} onChange={mudar("observacao")} />
      {podeEditar ? (
        <>
          <button type="button" className="btn-secondary" disabled={ocupado === `etapa-${e.id}`}
            onClick={() => executar(`etapa-${e.id}`, () => requisicaoProjeto(url, "PUT", v))}>Salvar</button>
          <button type="button" className="btn-secondary proj-etapa-excluir" title="Excluir etapa" aria-label="Excluir etapa"
            disabled={ocupado === `excluir-etapa-${e.id}`}
            onClick={() => {
              if (!confirm(`Excluir a etapa "${e.nome}"?`)) return;
              executar(`excluir-etapa-${e.id}`, () => requisicaoProjeto(url, "DELETE"));
            }}>
            <span className="material-symbols-outlined" aria-hidden="true">delete</span>
          </button>
        </>
      ) : e.concluida_em ? (
        <span className="proj-etapa-quando">Concluída em {dataHoraProjeto(e.concluida_em)}</span>
      ) : null}
    </div>
  );
}

type CargaHistorico = { estado: "carregando" } | { estado: "erro"; mensagem: string } | { estado: "ok"; itens: LogProjeto[] };

// Linha do tempo do projeto = log de auditoria (quem, quando, antes → depois).
function HistoricoProjeto({ base }: { base: string }) {
  const [carga, setCarga] = useState<CargaHistorico>({ estado: "carregando" });
  useEffect(() => {
    let vivo = true;
    requisicaoProjeto<{ historico?: LogProjeto[] }>(`${base}/historico`)
      .then((data) => { if (vivo) setCarga({ estado: "ok", itens: data.historico || [] }); })
      .catch((e) => { if (vivo) setCarga({ estado: "erro", mensagem: String(e instanceof Error ? e.message : e) }); });
    return () => { vivo = false; };
  }, [base]);

  const aviso = carga.estado === "carregando" ? "Carregando..."
    : carga.estado === "erro" ? `Erro ao carregar o histórico: ${carga.mensagem}`
      : carga.itens.length ? null : "Nenhum registro.";
  return (
    <section className="ficha-painel proj-historico">
      <h3>Histórico do projeto</h3>
      <ol className="proj-historico-lista">
        {aviso !== null ? <li className="placeholder">{aviso}</li> : carga.estado === "ok" && carga.itens.map((log, i) => {
          const mudancas = mudancasVisiveis(log);
          return (
            <li key={i} className="proj-historico-item">
              <div className="proj-historico-cab">
                <strong>{log.titulo || log.acao}</strong>
                <span>{`${dataHoraProjeto(log.timestamp)}${log.usuario_nome ? ` · ${log.usuario_nome}` : ""}`}</span>
              </div>
              {mudancas.length > 0 && (
                <ul className="proj-historico-mudancas">
                  {mudancas.map((m, j) => (
                    <li key={j}>
                      <span className="proj-historico-rotulo">{`${m.rotulo}: `}</span>
                      {m.valor_de && log.acao !== "criar" && <><s>{m.valor_de}</s>{" → "}</>}
                      <span>{m.valor_para || "(vazio)"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
