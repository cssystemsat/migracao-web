import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { irParaFicha } from "../../acoesApp";
import { EstadoCard } from "../../componentes/Card";
import { IndicadorClicavel, type TomIndicador } from "../../componentes/Dashboard";
import { SelectFiltro } from "../../componentes/Filtros";
import { abrirDetalhesTarefa, abrirModalTarefa } from "../../tarefas/acoes";
import { EVENTO_TAREFAS_MUDOU } from "../../tarefas/api";
import { podeOperar } from "../../tarefas/usuario";
import type { Carga } from "./cargaPainel";
import {
  FILTRO_SEM_IMPLANTADOR, SEM_IMPLANTADOR, agrupar, avisosDoGrupo, blocosDaBarra, descricaoBarra, doImplantador, FILTRO_VAZIO, fimDoDia, memoria, opcoesImplantador, oQueResolver,
  rascunhoDaAcao, rotuloSituacao, subCliente, textoDiasCliente, textoPrazo, textoResumo, type ClienteHoje, type FiltroHoje, type RespostaHoje, type Situacao,
} from "./dadosPainelImplantacao";

// Dashboard de Implantação, "Onde agir primeiro": quem está em implantação hoje
// e o que resolver em cada cliente. CSS: bloco .dimp-* de static/css/dashboard.css.

const POR_VEZ = 10;
const TOM_SITUACAO: Partial<Record<Situacao, TomIndicador>> = { travado: "atencao", vencido: "perigo", no_ritmo: "marca" };
const LEGENDA = [
  ["sem_valor", "Sem primeiro valor"], ["com_valor", "Com valor entregue"], ["travado", "Impedimento"], ["vencido", "Prazo vencido"],
] as const;
const em = (esquerda: number, largura?: number): CSSProperties =>
  ({ left: `${esquerda}%`, width: largura === undefined ? undefined : `${largura}%` });
const maiuscula = (t: string) => t[0].toUpperCase() + t.slice(1);

function Barra({ c, meta }: { c: ClienteHoje; meta: number }) {
  if (c.dias === null) return <span className="dimp-barra dimp-sem-barra">{textoDiasCliente(c)}</span>;
  const { blocos, corte, fim } = blocosDaBarra(c.trechos, c.dias);
  return (
    <span className="dimp-barra" role="img" aria-label={descricaoBarra(c)}>
      <span className="dimp-meta" style={em(fimDoDia(meta))} />
      <span className="dimp-trilho">
        {blocos.map((b) => <span key={b.esquerda} className={`dimp-trecho dimp-${b.estado}`} style={em(b.esquerda, b.largura)} />)}
        {corte && <span className={`dimp-trecho dimp-corte dimp-${corte.estado}`} style={em(corte.esquerda, corte.largura)} />}
      </span>
      <span className="dimp-total" style={em(fim)}>{textoDiasCliente(c)}</span>
    </span>
  );
}

// Três estados: tarefa marcada aberta, só o texto do impedimento, ou nada.
function Proxima({ c, hoje }: { c: ClienteHoje; hoje: string }) {
  const acao = c.proxima_acao;
  if (!acao) return <span />;
  if (acao.tarefa) {
    const { id, titulo, responsavel, prazo } = acao.tarefa;
    const { texto, vencido } = textoPrazo(prazo, hoje);
    return (
      <button type="button" className="dimp-tarefa" title={`Abrir a tarefa: ${titulo}`} onClick={() => void abrirDetalhesTarefa(id, undefined, c.id)}>
        <span className="material-symbols-outlined" aria-hidden="true">check_box_outline_blank</span>
        <span className="dimp-texto">
          <span>{titulo}</span>
          <small className={vencido ? "dimp-tarefa-vencida" : undefined}>{[responsavel, texto].filter(Boolean).join(" · ")}</small>
        </span>
      </button>
    );
  }
  const criar = () => abrirModalTarefa({
    clienteId: c.id, clienteNome: c.nome, responsavelId: c.implantador_id ?? "", rascunho: rascunhoDaAcao(acao.texto),
    proximaAcao: { ligadaA: acao.ligada_a, impedimentoId: acao.impedimento_id, objetivoId: acao.objetivo_id },
  });
  return (
    <span className="dimp-texto">
      {acao.texto && <span title={acao.texto}>{acao.texto}</span>}
      {podeOperar()
        ? <button type="button" className="dimp-link" aria-label={`${acao.texto ? "Criar tarefa" : "Definir próxima ação"} para ${c.nome}`} onClick={criar}>
            {acao.texto ? "Criar tarefa" : "Definir próxima ação"}
          </button>
        : !acao.texto && <small>Não definida</small>}
    </span>
  );
}

function Linha({ c, meta, hoje }: { c: ClienteHoje; meta: number; hoje: string }) {
  const { titulo, sub } = oQueResolver(c);
  return (
    <li className="dimp-grade dimp-linha">
      <button type="button" className="dimp-texto dimp-nome" title={`Abrir a ficha de ${c.nome}`} onClick={() => irParaFicha(c.idcentral)}>
        <strong>{c.nome}</strong><small>{subCliente(c)}</small>
      </button>
      <Barra c={c} meta={meta} />
      <span className="dimp-texto"><span title={titulo}>{titulo}</span>{sub && <small>{sub}</small>}</span>
      <Proxima c={c} hoje={hoje} />
    </li>
  );
}

type Grupo = ReturnType<typeof agrupar>[number];

function GrupoSituacao({ grupo, meta, hoje, filtro, filtrar }: {
  grupo: Grupo; meta: number; hoje: string; filtro: FiltroHoje; filtrar: (f: Partial<FiltroHoje>) => void;
}) {
  const { situacao, todos, visiveis } = grupo;
  const [limite, setLimite] = useState(POR_VEZ);
  const [expandido, setExpandido] = useState(false);
  // "No ritmo" começa recolhido; filtrar por ele (ou por um aviso dele) abre.
  const recolhe = situacao === "no_ritmo" && filtro.situacao !== "no_ritmo";
  const aberto = !recolhe || expandido;
  return (
    <section className={`dimp-grupo dimp-tom-${situacao}`} aria-label={maiuscula(rotuloSituacao(situacao, meta))}>
      <div className="dimp-grupo-topo">
        <h4>{maiuscula(rotuloSituacao(situacao, meta))} ({todos.length})</h4>
        {avisosDoGrupo(todos).map((a) => {
          const ativo = filtro.situacao === situacao && filtro.aviso === a.id;
          return (
            <button key={a.id} type="button" className="dimp-aviso" aria-pressed={ativo}
              title={ativo ? "Tirar este filtro" : "Mostrar só estes clientes"}
              onClick={() => filtrar(ativo ? { situacao: null, aviso: null } : { situacao, aviso: a.id })}>
              {a.qtd} {a.rotulo}
            </button>
          );
        })}
        {recolhe && (
          <button type="button" className="dimp-link dimp-alternar" aria-expanded={expandido} onClick={() => setExpandido((x) => !x)}>
            {expandido ? "Ocultar" : "Mostrar"}
          </button>
        )}
      </div>
      {aberto && <ul>{visiveis.slice(0, limite).map((c) => <Linha key={c.id} c={c} meta={meta} hoje={hoje} />)}</ul>}
      {aberto && visiveis.length > limite && (
        <button type="button" className="dimp-link dimp-mais" onClick={() => setLimite((n) => n + POR_VEZ)}>
          Mostrar mais {visiveis.length - limite > POR_VEZ ? `${POR_VEZ} de ${visiveis.length - limite}` : visiveis.length - limite}
        </button>
      )}
    </section>
  );
}

export function HojeImplantacao({ carga }: { carga: Carga<RespostaHoje> }) {
  const { dados, erro, recarregar, atualizar } = carga;
  // Criar, concluir, reabrir ou excluir uma tarefa muda a linha do cliente.
  useEffect(() => {
    window.addEventListener(EVENTO_TAREFAS_MUDOU, atualizar);
    return () => window.removeEventListener(EVENTO_TAREFAS_MUDOU, atualizar);
  }, [atualizar]);
  const [filtro, setFiltro] = useState<FiltroHoje>(memoria.filtro);
  const filtrar = (f: Partial<FiltroHoje>) => {
    memoria.filtro = { ...filtro, ...f };
    setFiltro(memoria.filtro);
  };

  const clientes = dados?.clientes ?? [];
  const grupos = useMemo(() => agrupar(clientes, filtro), [dados, filtro]);
  if (erro) {
    return (
      <section className="dimp-parte" aria-label="Onde agir primeiro">
        <h2>Onde agir primeiro</h2>
        <EstadoCard tipo="erro" texto={`Não foi possível carregar os clientes em implantação: ${erro}`} />
        <button type="button" className="dimp-link" onClick={recarregar}>Tentar de novo</button>
      </section>
    );
  }
  if (!dados) return <section className="dimp-parte" aria-label="Onde agir primeiro"><EstadoCard tipo="carregando" /></section>;

  const meta = dados.meta_dias;
  const comLinhas = grupos.filter((g) => g.visiveis.length);
  const situar = (s: Situacao) => filtrar({ situacao: filtro.situacao === s && !filtro.aviso ? null : s, aviso: null });
  // Implantador guardado que não aparece mais: a opção continua, para dar para tirar.
  const opcoes = opcoesImplantador(clientes);
  if (filtro.implantador && !opcoes.some((o) => o.valor === filtro.implantador)) {
    opcoes.push({ valor: filtro.implantador, rotulo: filtro.implantador === FILTRO_SEM_IMPLANTADOR ? SEM_IMPLANTADOR : filtro.implantador });
  }

  return (
    <section className="dimp-parte" aria-label="Onde agir primeiro">
      <div className="dimp-topo">
        <div>
          <h2>Onde agir primeiro</h2>
          {clientes.length > 0 && <p className="dimp-resumo">{textoResumo(doImplantador(clientes, filtro.implantador))}</p>}
        </div>
        <SelectFiltro rotulo="Implantador" placeholder="Todos" valor={filtro.implantador} opcoes={opcoes}
          aoMudar={(implantador) => filtrar({ implantador, aviso: null })} />
      </div>

      <div className="dimp-situacoes" role="group" aria-label="Filtrar por situação">
        {grupos.map((g) => (
          <IndicadorClicavel key={g.situacao} rotuloAoLado rotulo={rotuloSituacao(g.situacao, meta)} valor={g.todos.length} tom={TOM_SITUACAO[g.situacao]}
            selecionado={filtro.situacao === g.situacao} aoClicar={() => situar(g.situacao)} />
        ))}
      </div>

      {!clientes.length ? <EstadoCard tipo="vazio" texto="Nenhum cliente em implantação hoje." /> : (
        <div className="dimp-quadro">
          <div className="dimp-quadro-topo">
            <h3>Os dias de cada cliente</h3>
            <ul className="dimp-legenda" aria-label="Legenda da barra">
              {LEGENDA.map(([estado, rotulo]) => <li key={estado}><span className={`dimp-${estado}`} aria-hidden="true" />{rotulo}</li>)}
            </ul>
          </div>
          <div className="dimp-grade dimp-eixo" aria-hidden="true">
            <span>Cliente</span>
            <span className="dimp-escala">
              <span style={em(0)}>0</span>
              <strong style={em(fimDoDia(meta))}>meta {meta}</strong>
              {[30, 60, 90].map((n) => <span key={n} style={em(fimDoDia(n))}>{n === 90 ? "90 dias" : n}</span>)}
            </span>
            <span>O que resolver</span>
            <span>Próxima ação</span>
          </div>
          {comLinhas.map((g) => (
            // A chave reinicia o "Mostrar mais" quando o filtro muda.
            <GrupoSituacao key={`${g.situacao}-${filtro.implantador}-${filtro.situacao}-${filtro.aviso}`}
              grupo={g} meta={meta} hoje={dados.data} filtro={filtro} filtrar={filtrar} />
          ))}
          {!comLinhas.length && (
            <div className="dimp-vazio">
              <EstadoCard tipo="vazio" texto="Nenhum cliente com este filtro." />
              <button type="button" className="dimp-link" onClick={() => filtrar(FILTRO_VAZIO)}>Limpar filtros</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
