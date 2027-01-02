import { CampoCalendario } from "../../../componentes/CampoCalendario";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { lerRespostaJson } from "../../../api";
import { abrirAvulso } from "../../../ilhas";
import { dataBR } from "../historicoDados";
import { ModalAdicionarObjetivo } from "./ModalAdicionarObjetivo";
import {
  carregarImpedimentos, chaveDe, editarObjetivo, excluirObjetivo, hojeIso, impedimentosAbertos, impedimentosMudaram,
  mudarObjetivo, novoId, objetivoFeito, obterCategoriasImpedimento, RESPONSABILIDADE_ROTULOS, resumoProgresso,
  salvarObjetivos, useObjetivos, type Impedimento, type Objetivo, type Subatividade,
} from "./objetivos";

// Painel "Objetivos de Implantação" da aba Implantação (antes
// construirPainelObjetivosImplantacao/construirCartaoObjetivo no
// ficha-abas.js). Mesmas classes .ficha-objetivo* do ficha-abas.css.

const podeEditar = () => document.body.dataset.usuarioPerfil !== "visualizacao";
const dataOuIso = (iso?: string | null) => dataBR(iso) || iso || "";
const textoConclusao = (o: Objetivo) => (o.concluido_em ? `Concluído em ${dataOuIso(o.concluido_em)}` : "Sem data de conclusão");

function Icone({ nome, className }: { nome: string; className?: string }) {
  return <span className={["material-symbols-outlined", className].filter(Boolean).join(" ")} aria-hidden="true">{nome}</span>;
}

export function PainelObjetivos() {
  const { rascunho, alterado, erro } = useObjetivos();
  const editar = podeEditar();
  const r = resumoProgresso(rascunho);
  const textoResumo = `${r.objetivosConcluidos} de ${r.totalObjetivos} objetivos concluídos · ${r.subatividadesConcluidas} de ${r.totalSubatividades} sub-atividades`;

  return (
    <section className="ficha-painel ficha-objetivos-painel">
      <div className="ficha-objetivos-cabecalho">
        <div className="ficha-objetivos-titulo-grupo">
          <div className="ficha-objetivos-titulo-linha">
            <Icone nome="checklist" className="ficha-objetivos-icone" />
            <h3>Objetivos de Implantação</h3>
          </div>
          <p className="ficha-objetivos-descricao">Defina as metas essenciais e acompanhe a evolução desta conta</p>
        </div>
      </div>

      <div className={`ficha-objetivos-progresso-geral${r.totalObjetivos > 0 && r.percentual === 100 ? " concluido" : ""}`}>
        <div className="ficha-objetivos-progresso-geral-resumo">
          <span className="ficha-objetivos-progresso-geral-rotulo">Progresso geral</span>
          <div className="ficha-objetivos-progresso-geral-valores">
            <span className="ficha-objetivos-contador-texto">{textoResumo}</span>
            <strong className="ficha-objetivos-progresso-geral-percentual">{r.percentual}%</strong>
          </div>
        </div>
        <div className="ficha-objetivos-progresso-geral-trilho" role="progressbar"
          aria-label="Progresso geral dos objetivos de implantação"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.percentual}
          aria-valuetext={`${r.percentual}% de progresso geral; ${r.objetivosConcluidos} de ${r.totalObjetivos} objetivos e ${r.subatividadesConcluidas} de ${r.totalSubatividades} sub-atividades concluídas`}>
          <span className="ficha-objetivos-progresso-geral-preenchimento" style={{ width: `${r.percentual}%` }} />
        </div>
      </div>

      <div className={`ficha-objetivos-lista${rascunho.length ? "" : " vazia"}`}>
        {rascunho.length === 0 && (
          <div className="ficha-objetivos-vazio">
            <span className="ficha-objetivos-vazio-icone"><Icone nome="checklist" /></span>
            <div className="ficha-objetivos-vazio-texto">
              <strong>Nenhum objetivo cadastrado</strong>
              <p>
                {editar
                  ? "Adicione os objetivos definidos para esta implantação escolhendo um template pronto ou criando uma meta personalizada abaixo."
                  : "Ainda não há objetivos cadastrados para esta implantação."}
              </p>
            </div>
          </div>
        )}
        {rascunho.map((o) => <CartaoObjetivo key={chaveDe(o.id)} item={o} podeEditar={editar} />)}
      </div>

      {editar && (
        <div className="ficha-objetivos-acoes">
          <button type="button" className="btn-secondary ficha-objetivos-abrir-adicionar"
            onClick={() => abrirAvulso((fechar) => <ModalAdicionarObjetivo aoFechar={fechar} />)}>
            <Icone nome="add_circle" />Adicionar objetivo
          </button>
        </div>
      )}

      {/* Sem botão de salvar: toda alteração salva sozinha (mudarObjetivos);
          isso aqui só confirma que não ficou nada pendente. */}
      {editar && (
        <div className="ficha-objetivos-rodape">
          <span className={`ficha-objetivos-estado-salvamento${alterado || erro ? " pendente" : ""}`}>
            {erro ? "Erro ao salvar — tente de novo" : alterado ? "Salvando alterações..." : "Tudo salvo"}
          </span>
        </div>
      )}
    </section>
  );
}

// Campo de texto do modo de edição: grava ao sair do campo (como o "change"
// antigo) e recusa texto vazio.
function CampoTexto({ valor, rotulo, aoGravar }: { valor: string; rotulo: string; aoGravar: (v: string) => void }) {
  return (
    <input type="text" maxLength={300} defaultValue={valor} aria-label={rotulo}
      onBlur={(e) => {
        const novo = e.target.value.trim();
        if (!novo) { e.target.value = valor; return; }
        if (novo !== valor) aoGravar(novo);
      }} />
  );
}

function CartaoObjetivo({ item, podeEditar }: { item: Objetivo; podeEditar: boolean }) {
  const { emEdicao } = useObjetivos();
  const editando = emEdicao.has(String(item.id));
  const itens = item.itens || [];
  const concluidos = itens.filter((s) => s.feito).length;
  const percentual = itens.length ? Math.round(concluidos / itens.length * 100) : 0;
  const mudar = (fn: (o: Objetivo) => Objetivo) => mudarObjetivo(item.id, fn);
  const mudarItens = (fn: (lista: Subatividade[]) => Subatividade[]) => mudar((o) => ({ ...o, itens: fn(o.itens || []) }));
  const [novaSub, setNovaSub] = useState("");

  const classe = [
    "ficha-objetivo",
    item.universal && "universal",
    objetivoFeito(item) && "feito",
    editando && "editando",
    itens.length > 0 && concluidos === itens.length && "subatividades-concluidas",
  ].filter(Boolean).join(" ");

  const mover = (de: number, para: number) => mudarItens((lista) => {
    const nova = [...lista];
    [nova[de], nova[para]] = [nova[para], nova[de]];
    return nova;
  });

  const adicionarSub = (e: FormEvent) => {
    e.preventDefault();
    const texto = novaSub.trim();
    if (!texto) return;
    mudarItens((lista) => [...lista, { id: novoId(), texto, feito: false }]);
    setNovaSub("");
  };

  return (
    <article className={classe} data-objetivo-id={String(item.id)}>
      <div className="ficha-objetivo-cabecalho">
        {editando
          ? <CampoTexto valor={item.nome} rotulo="Nome do objetivo" aoGravar={(nome) => mudar((o) => ({ ...o, nome }))} />
          : <span className="ficha-objetivo-nome">{item.nome}</span>}
        {item.universal && (
          <span className="objetivo-template-prazo-chip" title="Objetivo obrigatório de todo cliente de Implantação — não pode ser excluído.">Universal</span>
        )}
        {podeEditar && !editando && (
          <button type="button" className="btn-secondary ficha-objetivo-editar" aria-expanded="false"
            aria-label={`Editar objetivo ${item.nome}`} onClick={() => editarObjetivo(item.id)}>Editar</button>
        )}
      </div>

      <p className="ficha-objetivo-progresso">
        <span className="ficha-objetivo-progresso-texto">{`${concluidos} de ${itens.length} sub-atividades concluídas (${percentual}%)`}</span>
        <span className="ficha-objetivo-progresso-barra">
          <span className="ficha-objetivo-progresso-barra-fill" style={{ width: `${percentual}%` }} />
        </span>
      </p>

      {/* Conclusão e prazo são manuais e independentes das sub-atividades.
          Marcar concluído carimba a data de hoje se ainda vazia. */}
      <div className="ficha-objetivo-controle">
        <label className={`ficha-objetivo-feito${item.feito ? " marcado" : ""}`}>
          <input type="checkbox" checked={item.feito === true} disabled={!podeEditar}
            aria-label={`Marcar objetivo "${item.nome}" como concluído`}
            onChange={(e) => {
              const feito = e.target.checked;
              mudar((o) => ({ ...o, feito, concluido_em: feito ? (o.concluido_em || hojeIso()) : "" }));
            }} />
          Objetivo concluído
          <span className="ficha-objetivo-data-resumo">{textoConclusao(item)}</span>
          <CampoCalendario className="ficha-objetivo-data-conclusao" valor={item.concluido_em || ""} disabled={!podeEditar}
            rotulo={`Data de conclusão de "${item.nome}"`}
            aoMudar={(d) => mudar((o) => ({ ...o, concluido_em: d }))} />
        </label>
        <label className="ficha-objetivo-prazo ficha-objetivo-edicao">
          Prazo (dias)
          <input key={String(item.prazo_dias ?? "")} type="number" min={1} max={3650} placeholder="—"
            defaultValue={item.prazo_dias ?? ""} disabled={!podeEditar}
            aria-label={`Prazo em dias de "${item.nome}"`}
            onBlur={(e) => {
              const valor = parseInt(e.target.value, 10);
              const prazo = Number.isFinite(valor) && valor > 0 ? valor : null;
              e.target.value = prazo == null ? "" : String(prazo);
              if (prazo !== (item.prazo_dias ?? null)) mudar((o) => ({ ...o, prazo_dias: prazo }));
            }} />
        </label>
        {!!item.prazo_dias && (item.dias_impedimento ?? 0) > 0 && (
          <span className="ficha-objetivo-prazo-ajustado-chip"
            title={`Prazo original: ${item.prazo_dias} dia(s) — ${item.dias_impedimento} dia(s) em impedimento.`}>
            {`Prazo ajustado: ${item.prazo_ajustado_dias} dia${item.prazo_ajustado_dias === 1 ? "" : "s"}`}
          </span>
        )}
      </div>

      {itens.length ? (
        <div className="ficha-objetivo-subatividades">
          {itens.map((s, i) => (
            <div key={chaveDe(s.id)} className={`ficha-objetivo-subatividade${s.feito ? " feito" : ""}`}>
              <input type="checkbox" checked={s.feito === true} disabled={!podeEditar}
                aria-label={`Marcar "${s.texto}" como ${s.feito ? "pendente" : "concluída"}`}
                onChange={(e) => {
                  const feito = e.target.checked;
                  mudarItens((lista) => lista.map((x) => (x.id === s.id
                    ? { ...x, feito, concluido_em: feito ? (x.concluido_em || hojeIso()) : "" } : x)));
                }} />
              {editando
                ? <CampoTexto valor={s.texto} rotulo="Descrição da sub-atividade"
                    aoGravar={(texto) => mudarItens((lista) => lista.map((x) => (x.id === s.id ? { ...x, texto } : x)))} />
                : <span className="ficha-objetivo-subatividade-texto">{s.texto}</span>}
              <span className="ficha-objetivo-subatividade-data">{s.feito && s.concluido_em ? dataOuIso(s.concluido_em) : ""}</span>
              <button type="button" className="btn-secondary ficha-objetivo-edicao" title="Mover sub-atividade para cima"
                aria-label="Mover sub-atividade para cima" disabled={!podeEditar || i === 0} onClick={() => mover(i - 1, i)}>↑</button>
              <button type="button" className="btn-secondary ficha-objetivo-edicao" title="Mover sub-atividade para baixo"
                aria-label="Mover sub-atividade para baixo" disabled={!podeEditar || i === itens.length - 1} onClick={() => mover(i, i + 1)}>↓</button>
              <button type="button" className="btn-remover-item-marco ficha-objetivo-edicao" title="Remover sub-atividade"
                aria-label="Remover sub-atividade" disabled={!podeEditar}
                onClick={() => mudarItens((lista) => lista.filter((x) => x.id !== s.id))}>×</button>
            </div>
          ))}
        </div>
      ) : (
        <p className="placeholder ficha-objetivo-sem-subatividades ficha-objetivo-edicao">Sem sub-atividades cadastradas.</p>
      )}

      {!objetivoFeito(item) && <Impedimentos item={item} podeEditar={podeEditar} />}

      {podeEditar && editando && (
        <>
          <form className="marco-extra-form ficha-objetivo-subatividade-form ficha-objetivo-edicao" onSubmit={adicionarSub}>
            <input type="text" maxLength={300} placeholder="Nova sub-atividade..." aria-label={`Nova sub-atividade para ${item.nome}`}
              value={novaSub} onChange={(e) => setNovaSub(e.target.value)} />
            <button type="submit" className="btn-add-inline btn-sm">Adicionar etapa</button>
          </form>
          <div className="ficha-objetivo-acoes-edicao">
            {!item.universal && (
              <button type="button" className="btn-secondary ficha-objetivo-excluir" onClick={() => excluirObjetivo(item)}>Excluir objetivo</button>
            )}
            <button type="button" className="btn-primary ficha-objetivo-salvar-edicao"
              title="As alterações já salvam sozinhas — isso só fecha o modo de edição."
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                // Grava o campo em edição antes de fechar (o blur não chega a tempo).
                (document.activeElement as HTMLElement | null)?.blur();
                void salvarObjetivos(item.id);
              }}>Concluir edição</button>
          </div>
        </>
      )}
    </article>
  );
}

type CargaImpedimentos = { estado: "carregando" } | { estado: "erro"; mensagem: string } | { estado: "ok"; lista: Impedimento[] };

function Impedimentos({ item, podeEditar }: { item: Objetivo; podeEditar: boolean }) {
  const idStr = String(item.id);
  const [aberto, setAberto] = useState(() => impedimentosAbertos.has(idStr));
  const [carga, setCarga] = useState<CargaImpedimentos>({ estado: "carregando" });

  const carregar = useCallback(async () => {
    setCarga({ estado: "carregando" });
    try {
      setCarga({ estado: "ok", lista: await carregarImpedimentos(item.id) });
    } catch (e) {
      setCarga({ estado: "erro", mensagem: String(e instanceof Error ? e.message : e) });
    }
  }, [item.id]);

  useEffect(() => { if (aberto) void carregar(); }, [aberto, carregar]);

  const alternar = () => {
    const abrir = !aberto;
    if (abrir) impedimentosAbertos.add(idStr);
    else impedimentosAbertos.delete(idStr);
    setAberto(abrir);
  };

  const mudou = async () => {
    await impedimentosMudaram(item.id);
    await carregar();
  };

  const ativos = item.impedimentos_ativos ?? 0;
  return (
    <div className="ficha-objetivo-impedimentos">
      <button type="button" className="ficha-objetivo-impedimentos-toggle ficha-disclosure-toggle" aria-expanded={aberto} onClick={alternar}>
        {ativos ? `Impedimentos (${ativos} ativo${ativos === 1 ? "" : "s"})` : "Impedimentos"}
        <Icone nome="expand_more" className="ficha-objetivo-impedimentos-seta" />
      </button>
      <div className={`ficha-objetivo-impedimentos-corpo${aberto ? "" : " hidden"}`}>
        {aberto && carga.estado === "carregando" && <p className="placeholder">Carregando impedimentos...</p>}
        {aberto && carga.estado === "erro" && <p className="placeholder">{carga.mensagem}</p>}
        {aberto && carga.estado === "ok" && (
          <>
            {carga.lista.length === 0
              ? <p className="placeholder">Nenhum impedimento registrado.</p>
              : (
                <div className="ficha-objetivo-impedimentos-lista">
                  {carga.lista.map((imp) => <LinhaImpedimento key={imp.id} item={item} impedimento={imp} podeEditar={podeEditar} aoMudar={mudou} />)}
                </div>
              )}
            {podeEditar && <FormImpedimento item={item} aoSalvar={mudou} />}
          </>
        )}
      </div>
    </div>
  );
}

function LinhaImpedimento({ item, impedimento: imp, podeEditar, aoMudar }: {
  item: Objetivo; impedimento: Impedimento; podeEditar: boolean; aoMudar: () => Promise<void>;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [editando, setEditando] = useState(false);
  const resolvido = imp.status === "resolvido";
  const inicio = imp.data_inicio ? dataOuIso(imp.data_inicio) : "—";
  const fim = imp.data_resolucao ? dataOuIso(imp.data_resolucao) : "em aberto";

  const alternar = async () => {
    setOcupado(true);
    try {
      const resp = await fetch(`/api/impedimentos/${imp.id}/${resolvido ? "reabrir" : "resolver"}`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await lerRespostaJson<{ ok: boolean; error?: string }>(resp);
      if (!data.ok) { alert(data.error || "Falha ao atualizar impedimento."); return; }
      await aoMudar();
    } catch (e) {
      alert(String(e instanceof Error ? e.message : e));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <article className={`ficha-impedimento${resolvido ? " resolvido" : ""}`}>
      <div className="ficha-impedimento-cabecalho">
        <strong>{`${imp.categoria} — ${RESPONSABILIDADE_ROTULOS[imp.responsabilidade] || imp.responsabilidade}`}</strong>
        <span className={`ficha-impedimento-status ${imp.status}`}>{resolvido ? "Resolvido" : "Ativo"}</span>
      </div>
      <p className="ficha-impedimento-datas">{`De ${inicio} até ${fim}`}</p>
      {imp.descricao && <p>{imp.descricao}</p>}
      {imp.proxima_acao && <p className="ficha-impedimento-proxima-acao">{`Próxima ação: ${imp.proxima_acao}`}</p>}
      {editando && <FormImpedimento item={item} impedimento={imp} aoSalvar={aoMudar} aoCancelar={() => setEditando(false)} />}
      {podeEditar && !editando && (
        <div className="ficha-impedimento-acoes">
          <button type="button" className="btn-secondary" disabled={ocupado} onClick={() => setEditando(true)}>Editar</button>
          <button type="button" className="btn-secondary" disabled={ocupado} onClick={alternar}>
            {resolvido ? "Reabrir" : "Marcar como resolvido"}
          </button>
        </div>
      )}
    </article>
  );
}

// Registrar um impedimento novo ou, com `impedimento`, editar um que já existe.
function FormImpedimento({ item, impedimento: imp, aoSalvar, aoCancelar }: {
  item: Objetivo; impedimento?: Impedimento; aoSalvar: () => Promise<void>; aoCancelar?: () => void;
}) {
  const [responsabilidade, setResponsabilidade] = useState(imp?.responsabilidade ?? "");
  const [categorias, setCategorias] = useState<string[]>(imp ? [imp.categoria] : []);
  const [categoria, setCategoria] = useState(imp?.categoria ?? "");
  const [descricao, setDescricao] = useState(imp?.descricao ?? "");
  const [proximaAcao, setProximaAcao] = useState(imp?.proxima_acao ?? "");
  const [dataInicio, setDataInicio] = useState(imp?.data_inicio ?? "");
  const [enviando, setEnviando] = useState(false);
  const { clienteId } = useObjetivos();

  useEffect(() => {
    if (!imp) return;
    let vivo = true;
    void obterCategoriasImpedimento().then((todas) => vivo && todas[imp.responsabilidade] && setCategorias(todas[imp.responsabilidade]));
    return () => { vivo = false; };
  }, [imp]);

  const trocarResponsabilidade = async (valor: string) => {
    setResponsabilidade(valor);
    setCategoria("");
    setCategorias([]);
    if (!valor) return;
    const todas = await obterCategoriasImpedimento();
    setCategorias(todas[valor] || []);
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!responsabilidade || !categoria) {
      alert("Selecione a responsabilidade e a categoria do impedimento.");
      return;
    }
    setEnviando(true);
    try {
      const resp = await fetch(imp ? `/api/impedimentos/${imp.id}` : `/api/clientes/${clienteId}/objetivos/${item.id}/impedimentos`, {
        method: imp ? "PUT" : "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          responsabilidade, categoria, descricao: descricao.trim(), proxima_acao: proximaAcao.trim(), data_inicio: dataInicio || "",
        }),
      });
      const data = await lerRespostaJson<{ ok: boolean; error?: string }>(resp);
      if (!data.ok) { alert(data.error || imp ? "Falha ao salvar impedimento." : "Falha ao registrar impedimento."); return; }
      if (!imp) {
        setResponsabilidade("");
        setCategoria("");
        setCategorias([]);
        setDescricao("");
        setProximaAcao("");
        setDataInicio("");
      }
      aoCancelar?.();
      await aoSalvar();
    } catch (err) {
      alert(String(err instanceof Error ? err.message : err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="marco-extra-form ficha-impedimento-form" onSubmit={enviar}>
      <select aria-label="Responsabilidade do impedimento" value={responsabilidade} onChange={(e) => void trocarResponsabilidade(e.target.value)}>
        <option value="">Responsabilidade...</option>
        <option value="cliente">Cliente</option>
        <option value="systemsat">Systemsat</option>
        <option value="terceiro">Terceiro</option>
      </select>
      <select aria-label="Categoria do impedimento" disabled={!responsabilidade} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
        <option value="">Categoria...</option>
        {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      <input type="text" maxLength={2000} placeholder="Descrição do impedimento..." aria-label="Descrição do impedimento"
        value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      <input type="text" maxLength={1000} placeholder="Próxima ação..." aria-label="Próxima ação do impedimento"
        value={proximaAcao} onChange={(e) => setProximaAcao(e.target.value)} />
      <CampoCalendario rotulo="Data de início do impedimento" valor={dataInicio} aoMudar={setDataInicio} />
      <button type="submit" className="btn-add-inline btn-sm" disabled={enviando}>{imp ? "Salvar impedimento" : "Registrar impedimento"}</button>
      {aoCancelar && <button type="button" className="btn-secondary btn-sm" disabled={enviando} onClick={aoCancelar}>Cancelar</button>}
    </form>
  );
}
