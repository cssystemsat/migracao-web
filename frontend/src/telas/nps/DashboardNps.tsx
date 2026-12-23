import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api, ErroApi } from "../../api";
import { Botao } from "../../componentes/Botao";
import { LinhaMensal, Rosca } from "../../componentes/Graficos";
import { Modal } from "../../componentes/Modal";
import {
  agruparPorCliente, categoria, faseNuncaAvaliou, filtrarNuncaAvaliaram, formatarNumero, maisAvaliam, menoresMedias,
  META_NPS, rotuloMes, type Avaliacao, type GrupoCliente, type Metricas, type MesNps, type NuncaAvaliou,
} from "./dados";
import { irParaFicha } from "../../acoesApp";

// Aba Dashboard da página CRM → NPS (2026-12-16). Usa as avaliações do
// período que a tela já carregou (com busca e responsável aplicados) para a
// distribuição e os rankings por cliente; a evolução mensal (últimos 12
// meses, toda a base) e "Nunca avaliaram" vêm de /api/nps/dashboard, que
// depende do histórico inteiro. Clicar num cliente dos rankings abre um
// modal com as avaliações dele no período (ModalAvaliacoesCliente).

type RespostaDashboard = { ok: boolean; mensal?: MesNps[]; nunca_avaliaram?: NuncaAvaliou[]; error?: string };

// Uma busca por abertura da tela: trocar de aba não busca de novo.
let cacheDashboard: Promise<RespostaDashboard> | null = null;
export function limparCacheDashboardNps() {
  cacheDashboard = null;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function DashboardNps({ metricas, avaliacoes, responsavelFiltro, busca }: {
  metricas: Metricas | null; avaliacoes: Avaliacao[]; responsavelFiltro: string; busca: string;
}) {
  const [dados, setDados] = useState<RespostaDashboard | null>(null);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState<GrupoCliente | null>(null);

  useEffect(() => {
    let vivo = true;
    cacheDashboard ??= api<RespostaDashboard>("/api/nps/dashboard").then((d) => {
      if (!d.ok) throw new Error(d.error || "Falha ao carregar o dashboard de NPS.");
      return d;
    });
    cacheDashboard
      .then((d) => vivo && setDados(d))
      .catch((e: unknown) => {
        cacheDashboard = null;
        if (vivo) setErro(e instanceof ErroApi || e instanceof Error ? e.message : String(e));
      });
    return () => { vivo = false; };
  }, []);

  const grupos = useMemo(() => agruparPorCliente(avaliacoes), [avaliacoes]);
  const nunca = useMemo(
    () => filtrarNuncaAvaliaram(dados?.nunca_avaliaram ?? [], responsavelFiltro, busca),
    [dados, responsavelFiltro, busca]);
  const mensal = useMemo(() => (dados?.mensal ?? []).map((m) => ({ ...m, rotulo: rotuloMes(m.mes) })), [dados]);

  return (
    <div className="nps-dash">
      {erro && <p className="feed-erro">{erro}</p>}
      <div className="nps-dash-graficos">
        <CartaoDash titulo="Distribuição das notas NPS" sub="Faixas promotor (9–10), passivo (6–8) e detrator (0–5) no período e filtros atuais"
          selo={metricas ? plural(metricas.total, "resposta", "respostas") : null}>
          <div className="nps-dash-corpo">
            {metricas && (
              <Rosca rotuloValor="Distribuição das notas" fatias={[
                { nome: "Promotores", valor: metricas.promotores, cor: "var(--nps-promotor)" },
                { nome: "Passivos", valor: metricas.passivos, cor: "var(--nps-passivo)" },
                { nome: "Detratores", valor: metricas.detratores, cor: "var(--nps-detrator)" },
              ]} />
            )}
          </div>
        </CartaoDash>
        <CartaoDash titulo="Evolução do NPS por mês"
          sub={`Últimos 12 meses, toda a base (não muda com período nem filtros); o mês atual está em andamento. Linha de referência da meta: NPS ${META_NPS}`}
          selo={`Meta ${META_NPS}`} seloMeta>
          <div className="nps-dash-corpo">
            {dados
              ? <LinhaMensal dados={mensal} chave="nps" cor="var(--azul)" nome="NPS" dominio={[-100, 100]} espacoMinimoX={28}
                  referencia={{ valor: META_NPS, rotulo: `Meta ${META_NPS}` }} />
              : !erro && <p className="placeholder">Carregando...</p>}
          </div>
        </CartaoDash>
      </div>
      <div className="nps-dash-listas">
        <CartaoDash icone="show_chart" corIcone="azul" titulo="Clientes que mais avaliam"
          sub="Maior quantidade de avaliações no período; clique para ver as avaliações">
          <ListaDash vazio="Nenhuma avaliação no período.">
            {maisAvaliam(grupos).map((g) => (
              <ItemGrupo key={g.chave} g={g} selo={plural(g.qtd, "avaliação", "avaliações")} aoAbrir={() => setAberto(g)} />
            ))}
          </ListaDash>
        </CartaoDash>
        <CartaoDash icone="error" corIcone="vermelho" titulo="Menores médias de nota"
          sub="Ordenado pela média da nota (0–10); mostra também o NPS do cliente">
          <ListaDash vazio="Nenhuma avaliação no período.">
            {menoresMedias(grupos).map((g) => (
              <ItemGrupo key={g.chave} g={g} selo={`${formatarNumero(g.media)}/10 · NPS ${g.nps ?? "–"}`}
                aoAbrir={() => setAberto(g)} />
            ))}
          </ListaDash>
        </CartaoDash>
        <CartaoDash titulo="Nunca avaliaram" sub="Clientes ativos com ID central e sem avaliações no histórico armazenado"
          selo={dados ? String(nunca.length) : null}>
          <ListaDash vazio={dados ? "Todos os clientes já avaliaram." : "Carregando..."}>
            {nunca.map((c) => <ItemNunca key={c.idcentral || c.codigo} c={c} />)}
          </ListaDash>
        </CartaoDash>
      </div>
      {aberto && <ModalAvaliacoesCliente g={aberto} aoFechar={() => setAberto(null)} />}
    </div>
  );
}

// Cartão da aba Dashboard: ícone opcional, título, subtítulo e selo à direita.
function CartaoDash({ icone, corIcone, titulo, sub, selo, seloMeta, children }: {
  icone?: string; corIcone?: "azul" | "vermelho"; titulo: string; sub: string; selo?: string | null; seloMeta?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="nps-dash-card" aria-label={titulo}>
      <header className="nps-dash-card-topo">
        {icone && <span className={`material-symbols-outlined nps-dash-icone nps-dash-icone-${corIcone}`} aria-hidden="true">{icone}</span>}
        <div className="nps-dash-card-titulos">
          <h3>{titulo}</h3>
          <p>{sub}</p>
        </div>
        {selo && <span className={`nps-dash-selo${seloMeta ? " nps-dash-selo-meta" : ""}`}>{selo}</span>}
      </header>
      {children}
    </section>
  );
}

function ListaDash({ vazio, children }: { vazio: string; children: ReactNode[] }) {
  return children.length ? <ul className="nps-dash-lista">{children}</ul> : <p className="placeholder nps-dash-vazio">{vazio}</p>;
}

function linhaResponsavel(responsavel: string, emImplantacao: boolean) {
  return `${emImplantacao ? "Implantador" : "CSM"}: ${responsavel || "Não informado"}`;
}

function ItemGrupo({ g, selo, aoAbrir }: { g: GrupoCliente; selo: string; aoAbrir: () => void }) {
  return (
    <li>
      <button type="button" className="nps-dash-item" title="Ver as avaliações deste cliente" onClick={aoAbrir}>
        <span className="nps-dash-item-texto">
          <strong className={g.idcentral ? undefined : "nps-item-titulo-sem-cliente"}>{g.nome}</strong>
          <small>{g.idcentral ? linhaResponsavel(g.responsavel, g.emImplantacao) : `ID central ${g.codigo}`}</small>
        </span>
        <span className="nps-dash-selo">{selo}</span>
      </button>
    </li>
  );
}

function ItemNunca({ c }: { c: NuncaAvaliou }) {
  const texto = (
    <>
      <span className="nps-dash-item-texto">
        <strong>{c.nome}</strong>
        <small>{`${linhaResponsavel(c.responsavel, c.em_implantacao)} · ID ${c.codigo}`}</small>
      </span>
      <span className="nps-dash-selo nps-dash-selo-fase">{faseNuncaAvaliou(c)}</span>
    </>
  );
  return (
    <li>
      {c.idcentral
        ? <button type="button" className="nps-dash-item" title="Abrir a Ficha do cliente"
            onClick={() => irParaFicha(c.idcentral)}>{texto}</button>
        : <div className="nps-dash-item">{texto}</div>}
    </li>
  );
}

const CLASSE_NOTA = { detratores: "nps-dash-nota-detrator", passivos: "nps-dash-nota-passivo", promotores: "nps-dash-nota-promotor" };

function dataHora(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// Avaliações do cliente no período e filtros atuais, mais recentes primeiro
// (a ordem que vem do servidor). Cliente cadastrado: botão para a Ficha.
export function ModalAvaliacoesCliente({ g, aoFechar }: { g: GrupoCliente; aoFechar: () => void }) {
  const resumo = [
    plural(g.qtd, "avaliação", "avaliações"),
    `média ${formatarNumero(g.media)}/10`,
    `NPS ${g.nps ?? "–"}`,
    g.idcentral ? linhaResponsavel(g.responsavel, g.emImplantacao) : `ID central ${g.codigo}`,
  ].join(" · ");
  const idcentral = g.idcentral;
  return (
    <Modal aoFechar={aoFechar} focarCampo={false} className="nps-modal-cliente" classeCorpo="nps-modal-cliente-corpo"
      titulo={<>{g.nome}<span className="nps-modal-cliente-resumo">{resumo}</span></>}
      rodape={idcentral
        ? <Botao papel="secondary" onClick={() => { aoFechar(); irParaFicha(idcentral); }}>Abrir a Ficha do cliente</Botao>
        : undefined}>
      <ul className="nps-modal-cliente-lista">
        {g.avaliacoes.map((a) => (
          <li key={a.wootric_id} className="nps-modal-avaliacao">
            <div className="nps-modal-avaliacao-topo">
              <div className="nps-dash-item-texto">
                <strong>{g.nome}</strong>
                <small>{[g.responsavel, dataHora(a.criado_em), a.email, `ID central ${a.idcentral}`].filter(Boolean).join(" · ")}</small>
              </div>
              <span className={`nps-dash-selo ${CLASSE_NOTA[categoria(a.score)]}`}>{a.score}/10</span>
            </div>
            {a.texto && <p className="nps-modal-avaliacao-texto">{a.texto}</p>}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
