import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { Botao } from "../../componentes/Botao";
import { BarraFiltros, BarraFiltrosTabela, CampoFiltro, FiltrosAtivos } from "../../componentes/Filtros";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import {
  filtrarLinhas, useFiltrosTabela, VALOR_VAZIO, type DefFiltro, type OpcaoFiltro, type ValoresFiltro,
} from "../../componentes/tabela/filtros";
import { useOrdemLocal } from "../../componentes/tabela/useOrdem";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { BotaoAdiar, LinkAdiados } from "./Adiar";
import { BotaoContato } from "./BotaoContato";
import {
  CAMPOS_ORDEM_TABELA, CHAVE_ORDEM, dataBr, desempateContatos, FILTROS_STATUS, GRUPOS, modoDaOrdem, ORDEM_ATRASO,
  ORDEM_URGENCIA, ordemTabelaDoLegado, pct, ROTULO_GRUPO, rotuloSemana, semanasRecentes, textoDias,
  type Cobertura, type Filtros, type Grupo, type ItemContato, type LinhaMetrica, type OrdemTabelaContatos,
} from "./dados";
import { BadgeUrgencia, ChipsFatores, SwitchOrdem } from "./Urgencia";

// Página CRM → Contatos (controle de contatos ativos, 2026-12-07).
// Aba Lista: todos os clientes ativos na Tabela padrão (tipo A: ordenação,
// filtros, contagem e filtros ativos), com o botão de contato e o Adiar em
// cada linha. Os filtros valem só para a tabela: Busca e Status na barra
// (ferramentas), Responsável e Grupo no funil das colunas. Aba Supervisão
// (supervisor/admin): métricas por grupo e responsável (tipo C, com total).

declare global {
  interface Window {
    irParaFicha?: (idcentral: string) => void;
  }
}

type RespostaLista = {
  ok: boolean; error?: string; contatos?: ItemContato[]; eu?: string; responsaveis?: string[];
  pode_supervisionar?: boolean; hoje?: string;
};
type RespostaCobertura = Cobertura & { ok: boolean; error?: string };

function mensagemDeErro(e: unknown) {
  return e instanceof ErroApi || e instanceof Error ? e.message : String(e);
}

const normalizar = (t: string) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// Filtros da lista. Mesma regra do filtrarItens (dados.ts), agora com vários
// valores em Responsável e Grupo.
const DEF_BUSCA: DefFiltro<ItemContato> = {
  chave: "busca", rotulo: "Buscar", tipo: "busca", placeholder: "Nome ou IdCentral…",
  casa: (i, v) => normalizar(i.cliente).includes(normalizar(v)) || normalizar(i.idcentral).includes(normalizar(v)),
};
const DEF_STATUS: DefFiltro<ItemContato> = {
  chave: "status", rotulo: "Status", tipo: "select", multiplo: false,
  opcoes: FILTROS_STATUS.filter((s) => s.valor).map((s) => ({ valor: s.valor, rotulo: s.rotulo })),
  casa: (i, v) => (FILTROS_STATUS.find((s) => s.valor === v)?.status ?? []).includes(i.status),
  rotuloValor: (v) => FILTROS_STATUS.find((s) => s.valor === v)?.rotulo ?? v,
};
const DEF_RESPONSAVEL: DefFiltro<ItemContato> = {
  chave: "responsavel", rotulo: "Responsável", tipo: "select",
  casa: (i, v) => (v === VALOR_VAZIO ? !i.responsaveis.length : i.responsaveis.includes(v)),
};
const DEF_GRUPO: DefFiltro<ItemContato> = {
  chave: "grupo", rotulo: "Grupo", tipo: "select",
  casa: (i, v) => i.grupo === v, rotuloValor: (v) => ROTULO_GRUPO[v as Grupo] ?? v,
};
const DEFS = [DEF_BUSCA, DEF_STATUS, DEF_RESPONSAVEL, DEF_GRUPO];

// Filtros do painel (filtrosIniciais) e do clique na Supervisão: um valor por chave.
function valoresDe(f: Partial<Filtros>): ValoresFiltro {
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v ? [v] : []]));
}

type Props = { filtrosIniciais?: Partial<Filtros> | null };

export function TelaContatos({ filtrosIniciais }: Props) {
  const [aba, setAba] = useState<"lista" | "supervisao">("lista");
  const [itens, setItens] = useState<ItemContato[]>([]);
  const [responsaveis, setResponsaveis] = useState<string[]>([]);
  const [podeSupervisionar, setPodeSupervisionar] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const filtros = useFiltrosTabela(DEFS);
  const [ordem, setOrdem] = useOrdemLocal<OrdemTabelaContatos["campo"]>(
    CHAVE_ORDEM, ORDEM_URGENCIA, CAMPOS_ORDEM_TABELA, ordemTabelaDoLegado);
  const [hoje, setHoje] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [jaFiltrou, setJaFiltrou] = useState(false);

  useEffect(() => {
    let vivo = true;
    api<RespostaLista>("/api/contatos")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar contatos.");
        setItens(r.contatos || []);
        setResponsaveis(r.responsaveis || []);
        setPodeSupervisionar(!!r.pode_supervisionar);
        setHoje(r.hoje || "");
        // Padrão: o usuário logado, se ele tem carteira (só na 1ª carga;
        // recarregar depois de adiar mantém os filtros).
        if (!jaFiltrou) {
          const eu = r.eu && (r.responsaveis || []).includes(r.eu) ? r.eu : "";
          filtros.definir(valoresDe({ responsavel: eu, ...(filtrosIniciais || {}) }));
          setJaFiltrou(true);
        }
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e)))
      .finally(() => vivo && setCarregando(false));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtrosIniciais, tentativa]);

  // Adiado sai da lista (volta sozinho na data); fica em "Adiados (N)".
  const filtrados = useMemo(() => filtros.filtrar(itens), [filtros, itens]);
  const visiveis = useMemo(() => filtrados.filter((i) => !i.adiamento), [filtrados]);
  const adiados = filtrados.length - visiveis.length;
  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);

  const atualizarItem = useCallback((novo: ItemContato) => {
    setItens((lista) => lista.map((i) => (i.cliente_id === novo.cliente_id ? { ...i, ...novo } : i)));
  }, []);

  const abrirListaDe = (responsavel: string, grupo: Grupo) => {
    filtros.definir(valoresDe({ responsavel, grupo }));
    setAba("lista");
  };

  if (carregando && !itens.length) return <p className="placeholder">Carregando contatos…</p>;
  if (erro) return <p className="placeholder erro">{erro}</p>;

  return (
    <div className="contatos-tela">
      {podeSupervisionar && (
        <div className="contatos-abas" role="tablist">
          <Botao papel={aba === "lista" ? "primary" : "secondary"} tamanho="sm" role="tab"
            aria-selected={aba === "lista"} onClick={() => setAba("lista")}>Lista</Botao>
          <Botao papel={aba === "supervisao" ? "primary" : "secondary"} tamanho="sm" role="tab"
            aria-selected={aba === "supervisao"} onClick={() => setAba("supervisao")}>Supervisão</Botao>
        </div>
      )}
      {aba === "lista" ? (
        <Lista itens={itens} visiveis={visiveis} filtros={filtros} responsaveis={responsaveis}
          aoMudar={atualizarItem} ordem={ordem} aoMudarOrdem={setOrdem}
          adiados={adiados} hoje={hoje} recarregar={recarregar} />
      ) : (
        <Supervisao aoAbrirResponsavel={abrirListaDe} />
      )}
    </div>
  );
}

function Lista({ itens, visiveis, filtros, responsaveis, aoMudar, ordem, aoMudarOrdem, adiados, hoje, recarregar }: {
  itens: ItemContato[]; visiveis: ItemContato[]; filtros: ReturnType<typeof useFiltrosTabela<ItemContato>>;
  responsaveis: string[]; aoMudar: (i: ItemContato) => void;
  ordem: OrdemTabelaContatos; aoMudarOrdem: (o: OrdemTabelaContatos) => void;
  adiados: number; hoje: string; recarregar: () => void;
}) {
  const { valores } = filtros;
  const modo = modoDaOrdem(ordem);
  const responsaveisMarcados = valores.responsavel ?? [];

  // Contagem do funil: clientes ativos (sem adiados) com os outros filtros.
  const opcoesFunil = useMemo(() => {
    const base = itens.filter((i) => !i.adiamento);
    const semResp = filtrarLinhas(base, DEFS, valores, "responsavel");
    const semGrupo = filtrarLinhas(base, DEFS, valores, "grupo");
    const resp: OpcaoFiltro[] = responsaveis.map((r) => ({
      valor: r, contagem: semResp.filter((i) => i.responsaveis.includes(r)).length,
    }));
    const semNinguem = semResp.filter((i) => !i.responsaveis.length).length;
    if (semNinguem) resp.push({ valor: VALOR_VAZIO, contagem: semNinguem });
    const grupo: OpcaoFiltro[] = GRUPOS.map((g) => ({
      valor: g, rotulo: ROTULO_GRUPO[g], contagem: semGrupo.filter((i) => i.grupo === g).length,
    }));
    return { resp, grupo };
  }, [itens, valores, responsaveis]);

  const colunas: Coluna<ItemContato>[] = [
    { id: "contato", rotulo: "Contato", ordenavel: false, className: "contatos-col-contato",
      celula: (i) => <BotaoContato item={i} aoMudar={aoMudar} /> },
    {
      id: "cliente", rotulo: "Cliente", valor: (i) => i.cliente,
      celula: (i) => (
        <>
          <button type="button" className="contatos-link" onClick={() => window.irParaFicha?.(i.idcentral)}>
            {i.cliente}
          </button>
          <span className="contatos-sub">{i.idcentral}</span>
          {modo === "urgencia" && <ChipsFatores fatores={i.urgencia?.fatores || []} />}
        </>
      ),
    },
    { id: "urgencia", rotulo: "Urgência", num: true, sentidoInicial: "desc", valor: (i) => i.urgencia?.nota ?? 0,
      celula: (i) => <BadgeUrgencia urgencia={i.urgencia} /> },
    { id: "responsaveis", rotulo: "Responsáveis", valor: (i) => i.responsaveis.join(" · ") || null,
      filtro: { ...DEF_RESPONSAVEL, opcoes: opcoesFunil.resp }, celula: (i) => i.responsaveis.join(" · ") },
    { id: "grupo", rotulo: "Grupo", valor: (i) => ROTULO_GRUPO[i.grupo],
      filtro: { ...DEF_GRUPO, opcoes: opcoesFunil.grupo } },
    {
      id: "ultimo", rotulo: "Último contato", sentidoInicial: "desc", valor: (i) => i.ultimo_contato,
      celula: (i) => (
        <>
          {dataBr(i.ultimo_contato)}
          {i.ultimo_contato && (
            <span className="contatos-sub">
              {i.ultima_origem === "importado_planilha" ? "Planilha antiga" : i.ultimo_por || "—"}
            </span>
          )}
        </>
      ),
    },
    { id: "dias", rotulo: "Dias", num: true, sentidoInicial: "desc", valor: (i) => i.dias,
      className: undefined, celula: (i) => <span className={`contato-texto-${i.status}`}>{textoDias(i)}</span> },
    { id: "prazo", rotulo: "Prazo", num: true, sentidoInicial: "desc", valor: (i) => i.prazo, celula: (i) => `${i.prazo} d` },
    { id: "nota", rotulo: "Última nota", ordenavel: false, className: "contatos-nota",
      celula: (i) => <span title={i.ultima_nota}>{i.ultima_nota}</span> },
  ];

  const descricao = modo === "urgencia" ? " · da maior para a menor urgência"
    : modo === "tempo" ? " · do mais atrasado ao mais recente" : "";

  return (
    <>
      <div className="contatos-topo-lista">
        <SwitchOrdem ordem={modo ?? "urgencia"} marcado={modo}
          aoMudar={(m) => aoMudarOrdem(m === "urgencia" ? ORDEM_URGENCIA : ORDEM_ATRASO)} />
        <LinkAdiados quantos={adiados} alinhar="esquerda" aoMudar={recarregar}
          responsavel={responsaveisMarcados.length === 1 ? responsaveisMarcados[0] : ""}
          filtrarResponsaveis={responsaveisMarcados.length > 1 ? responsaveisMarcados : undefined} />
      </div>
      <Tabela
        linhas={visiveis}
        colunas={colunas}
        chave={(i) => String(i.cliente_id)}
        ordem={ordem}
        aoOrdenar={(o) => aoMudarOrdem(o as OrdemTabelaContatos)}
        desempate={desempateContatos}
        className="contatos-lista"
        filtros={{ valores, aoMudar: (chave, vs) => filtros.mudar(chave, vs) }}
        acao={(i) => (hoje ? <BotaoAdiar item={i} hoje={hoje} aoAdiar={recarregar} /> : null)}
        ferramentas={
          <>
            <BarraFiltrosTabela defs={[DEF_BUSCA, DEF_STATUS]} valores={valores} mudar={filtros.mudar} linhas={visiveis} />
            <FiltrosAtivos itens={filtros.ativos} aoRemover={(c) => filtros.limpar(c)} aoLimpar={() => filtros.limpar()} />
          </>
        }
        contagem={`${visiveis.length} de ${itens.length} clientes ativos${descricao}`}
        vazio="Nenhum cliente com esses filtros."
      />
    </>
  );
}

function Supervisao({ aoAbrirResponsavel }: { aoAbrirResponsavel: (r: string, g: Grupo) => void }) {
  const [semana, setSemana] = useState("");
  const [dados, setDados] = useState<Cobertura | null>(null);
  const [erro, setErro] = useState("");
  const [ordemMetricas, setOrdemMetricas] = useState<OrdemTabela | null>(null); // vale para os grupos

  useEffect(() => {
    let vivo = true;
    setErro("");
    api<RespostaCobertura>(`/api/contatos/cobertura${semana ? `?semana=${semana}` : ""}`)
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar a supervisão.");
        setDados(r);
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e)));
    return () => { vivo = false; };
  }, [semana]);

  if (erro) return <p className="placeholder erro">{erro}</p>;
  if (!dados) return <p className="placeholder">Carregando…</p>;
  const { metas } = dados;

  return (
    <>
      <BarraFiltros>
        <CampoFiltro rotulo="Semana">
          <select value={dados.semana_inicio} onChange={(e) => setSemana(e.target.value)} aria-label="Semana">
            {semanasRecentes(dados.semana_atual).map((s) => (
              <option key={s} value={s}>{rotuloSemana(s, dados.semana_atual)}</option>
            ))}
          </select>
        </CampoFiltro>
      </BarraFiltros>
      <p className="contatos-aviso">
        Metas: em dia {metas.em_dia}% · semana {metas.semana}% · mês {metas.mes}%.
        {dados.fechada && (dados.foto
          ? " Semana fechada: carteira, contatados e % em dia são do fechamento; % do mês recalculada até o domingo."
          : " Semana fechada sem foto gravada: números recalculados com a carteira de hoje.")}
      </p>
      <div className="contatos-resumo">
        {GRUPOS.map((g) => <CartaoResumo key={g} titulo={ROTULO_GRUPO[g]} linha={dados.grupos[g].total} metas={metas} />)}
        <CartaoResumo titulo="Geral" linha={dados.geral} metas={metas} />
      </div>
      {GRUPOS.map((g) => (
        <section key={g} className="contatos-grupo">
          <h3>{ROTULO_GRUPO[g]}</h3>
          <Tabela linhas={dados.grupos[g].linhas} colunas={colunasMetricas(metas, dados.grupos[g].total, (l) => aoAbrirResponsavel(l.responsavel, g))}
            chave={(l) => l.responsavel} linhaTotal={dados.grupos[g].total}
            ordem={ordemMetricas} aoOrdenar={setOrdemMetricas} vazio="Nenhum cliente neste grupo." />
        </section>
      ))}
    </>
  );
}

function classeMeta(valor: number | null, meta: number) {
  if (valor === null || valor === undefined) return "";
  return valor >= meta ? "contatos-meta-ok" : "contatos-meta-abaixo";
}

// Métricas por responsável: Tabela tipo C (só o visual), com a linha de total
// do grupo. O nome abre a Lista filtrada (menos "Sem responsável" e o total).
function colunasMetricas(
  metas: Cobertura["metas"], total: LinhaMetrica, aoAbrir: (l: LinhaMetrica) => void,
): Coluna<LinhaMetrica>[] {
  const percentual = (campo: "pct_em_dia" | "pct_semana" | "pct_mes", meta: number) => (l: LinhaMetrica) =>
    <span className={classeMeta(l[campo], meta)}>{pct(l[campo])}</span>;
  return [
    { id: "responsavel", rotulo: "Responsável", valor: (l) => l.responsavel, celula: (l) => (l !== total && l.responsavel !== "Sem responsável"
      ? <button type="button" className="contatos-link" onClick={() => aoAbrir(l)}>{l.responsavel}</button>
      : l.responsavel) },
    { id: "carteira", rotulo: "Carteira", num: true, valor: (l) => l.carteira, sentidoInicial: "desc", celula: (l) => l.carteira },
    { id: "em_dia", rotulo: "% em dia", num: true, valor: (l) => l.pct_em_dia, sentidoInicial: "desc", celula: percentual("pct_em_dia", metas.em_dia) },
    { id: "semana", rotulo: "Contatados na semana", num: true, valor: (l) => l.contatados_semana, sentidoInicial: "desc", celula: (l) => l.contatados_semana },
    { id: "pct_semana", rotulo: "% semana", num: true, valor: (l) => l.pct_semana, sentidoInicial: "desc", celula: percentual("pct_semana", metas.semana) },
    { id: "pct_mes", rotulo: "% mês", num: true, valor: (l) => l.pct_mes, sentidoInicial: "desc", celula: percentual("pct_mes", metas.mes) },
    { id: "meta", rotulo: "Meta", valor: (l) => (l.meta_atingida === null ? null : l.meta_atingida ? 1 : 0), sentidoInicial: "desc", celula: (l) => (
      <span className={l.meta_atingida ? "contatos-meta-ok" : "contatos-meta-abaixo"}>
        {l.meta_atingida === null ? "–" : l.meta_atingida ? "Atingida" : "Abaixo"}
      </span>
    ) },
  ];
}

function CartaoResumo({ titulo, linha, metas }: { titulo: string; linha: LinhaMetrica; metas: Cobertura["metas"] }) {
  return (
    <div className="contatos-resumo-card">
      <h4>{titulo}</h4>
      <dl>
        <dt>Carteira</dt><dd>{linha.carteira}</dd>
        <dt>% em dia</dt><dd className={classeMeta(linha.pct_em_dia, metas.em_dia)}>{pct(linha.pct_em_dia)}</dd>
        <dt>% semana</dt><dd className={classeMeta(linha.pct_semana, metas.semana)}>{pct(linha.pct_semana)}</dd>
        <dt>% mês</dt><dd className={classeMeta(linha.pct_mes, metas.mes)}>{pct(linha.pct_mes)}</dd>
      </dl>
    </div>
  );
}
