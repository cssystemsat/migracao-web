import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { Botao } from "../../componentes/Botao";
import { BarraFiltros, CampoFiltro, SelectFiltro } from "../../componentes/Filtros";
import { BotaoContato } from "./BotaoContato";
import {
  dataBr, filtrarItens, FILTROS_STATUS, GRUPOS, ordenarPorAtraso, pct, ROTULO_GRUPO, rotuloSemana, semanasRecentes,
  textoDias, type Cobertura, type Filtros, type Grupo, type ItemContato, type LinhaMetrica,
} from "./dados";

// Página CRM → Contatos (controle de contatos ativos, 2026-12-07).
// Aba Lista: todos os clientes ativos, do mais atrasado ao mais recente, com o
// botão de contato em cada linha. Aba Supervisão (supervisor/admin): métricas
// por grupo e responsável (GET /api/contatos/cobertura).

declare global {
  interface Window {
    irParaFicha?: (idcentral: string) => void;
  }
}

type RespostaLista = {
  ok: boolean; error?: string; contatos?: ItemContato[]; eu?: string; responsaveis?: string[];
  pode_supervisionar?: boolean;
};
type RespostaCobertura = Cobertura & { ok: boolean; error?: string };

function mensagemDeErro(e: unknown) {
  return e instanceof ErroApi || e instanceof Error ? e.message : String(e);
}

type Props = { filtrosIniciais?: Partial<Filtros> | null };

export function TelaContatos({ filtrosIniciais }: Props) {
  const [aba, setAba] = useState<"lista" | "supervisao">("lista");
  const [itens, setItens] = useState<ItemContato[]>([]);
  const [responsaveis, setResponsaveis] = useState<string[]>([]);
  const [podeSupervisionar, setPodeSupervisionar] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [filtros, setFiltros] = useState<Filtros>({ responsavel: "", grupo: "", status: "", busca: "" });

  useEffect(() => {
    let vivo = true;
    api<RespostaLista>("/api/contatos")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar contatos.");
        setItens(r.contatos || []);
        setResponsaveis(r.responsaveis || []);
        setPodeSupervisionar(!!r.pode_supervisionar);
        // Padrão: o usuário logado, se ele tem carteira.
        const eu = r.eu && (r.responsaveis || []).includes(r.eu) ? r.eu : "";
        setFiltros((f) => ({ ...f, responsavel: eu, ...(filtrosIniciais || {}) }));
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e)))
      .finally(() => vivo && setCarregando(false));
    return () => { vivo = false; };
  }, [filtrosIniciais]);

  const visiveis = useMemo(() => ordenarPorAtraso(filtrarItens(itens, filtros)), [itens, filtros]);

  const atualizarItem = useCallback((novo: ItemContato) => {
    setItens((lista) => lista.map((i) => (i.cliente_id === novo.cliente_id ? { ...i, ...novo } : i)));
  }, []);

  const abrirListaDe = (responsavel: string, grupo: Grupo) => {
    setFiltros({ responsavel, grupo, status: "", busca: "" });
    setAba("lista");
  };

  if (carregando) return <p className="placeholder">Carregando contatos…</p>;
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
        <Lista itens={visiveis} total={itens.length} filtros={filtros} setFiltros={setFiltros}
          responsaveis={responsaveis} aoMudar={atualizarItem} />
      ) : (
        <Supervisao aoAbrirResponsavel={abrirListaDe} />
      )}
    </div>
  );
}

function Lista({ itens, total, filtros, setFiltros, responsaveis, aoMudar }: {
  itens: ItemContato[]; total: number; filtros: Filtros; setFiltros: (f: Filtros) => void;
  responsaveis: string[]; aoMudar: (i: ItemContato) => void;
}) {
  const mudar = (campo: keyof Filtros) => (valor: string) => setFiltros({ ...filtros, [campo]: valor });
  return (
    <>
      <BarraFiltros>
        <CampoFiltro rotulo="Buscar">
          <input type="search" placeholder="Nome ou IdCentral…" value={filtros.busca}
            onChange={(e) => mudar("busca")(e.target.value)} />
        </CampoFiltro>
        <CampoFiltro rotulo="Responsável">
          <SelectFiltro valor={filtros.responsavel} aoMudar={mudar("responsavel")} opcoes={responsaveis}
            placeholder="Todos" rotuloAcessivel="Responsável" />
        </CampoFiltro>
        <CampoFiltro rotulo="Grupo">
          <select value={filtros.grupo} onChange={(e) => mudar("grupo")(e.target.value)} aria-label="Grupo">
            <option value="">Todos</option>
            {GRUPOS.map((g) => <option key={g} value={g}>{ROTULO_GRUPO[g]}</option>)}
          </select>
        </CampoFiltro>
        <CampoFiltro rotulo="Status">
          <select value={filtros.status} onChange={(e) => mudar("status")(e.target.value)} aria-label="Status">
            {FILTROS_STATUS.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
          </select>
        </CampoFiltro>
      </BarraFiltros>
      <p className="contatos-aviso">{itens.length} de {total} clientes ativos · do mais atrasado ao mais recente</p>
      <div className="contatos-tabela-wrap">
        <table className="contatos-tabela">
          <thead>
            <tr>
              <th aria-label="Contato"></th><th>Cliente</th><th>Responsáveis</th><th>Grupo</th>
              <th>Último contato</th><th className="num">Dias</th><th className="num">Prazo</th><th>Última nota</th>
            </tr>
          </thead>
          <tbody>
            {itens.map((i) => (
              <tr key={i.cliente_id}>
                <td><BotaoContato item={i} aoMudar={aoMudar} /></td>
                <td>
                  <button type="button" className="contatos-link" onClick={() => window.irParaFicha?.(i.idcentral)}>
                    {i.cliente}
                  </button>
                  <span className="contatos-sub">{i.idcentral}</span>
                </td>
                <td>{i.responsaveis.join(" · ")}</td>
                <td>{ROTULO_GRUPO[i.grupo]}</td>
                <td>
                  {dataBr(i.ultimo_contato)}
                  {i.ultimo_contato && (
                    <span className="contatos-sub">
                      {i.ultima_origem === "importado_planilha" ? "Planilha antiga" : i.ultimo_por || "—"}
                    </span>
                  )}
                </td>
                <td className={`num contato-texto-${i.status}`}>{textoDias(i)}</td>
                <td className="num">{i.prazo} d</td>
                <td className="contatos-nota" title={i.ultima_nota}>{i.ultima_nota}</td>
              </tr>
            ))}
            {!itens.length && (
              <tr><td colSpan={8} className="placeholder">Nenhum cliente com esses filtros.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Supervisao({ aoAbrirResponsavel }: { aoAbrirResponsavel: (r: string, g: Grupo) => void }) {
  const [semana, setSemana] = useState("");
  const [dados, setDados] = useState<Cobertura | null>(null);
  const [erro, setErro] = useState("");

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
          <div className="contatos-tabela-wrap">
            <table className="contatos-tabela">
              <thead>
                <tr>
                  <th>Responsável</th><th className="num">Carteira</th><th className="num">% em dia</th>
                  <th className="num">Contatados na semana</th><th className="num">% semana</th>
                  <th className="num">% mês</th><th>Meta</th>
                </tr>
              </thead>
              <tbody>
                {dados.grupos[g].linhas.map((l) => (
                  <LinhaSupervisao key={l.responsavel} linha={l} metas={metas}
                    aoClicar={() => aoAbrirResponsavel(l.responsavel, g)} />
                ))}
                {!dados.grupos[g].linhas.length && (
                  <tr><td colSpan={7} className="placeholder">Nenhum cliente neste grupo.</td></tr>
                )}
                {dados.grupos[g].linhas.length > 0 && <LinhaSupervisao linha={dados.grupos[g].total} metas={metas} total />}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}

function classeMeta(valor: number | null, meta: number) {
  if (valor === null || valor === undefined) return "";
  return valor >= meta ? "contatos-meta-ok" : "contatos-meta-abaixo";
}

function LinhaSupervisao({ linha, metas, aoClicar, total }: {
  linha: LinhaMetrica; metas: Cobertura["metas"]; aoClicar?: () => void; total?: boolean;
}) {
  return (
    <tr className={total ? "total" : undefined}>
      <td>
        {aoClicar && linha.responsavel !== "Sem responsável"
          ? <button type="button" className="contatos-link" onClick={aoClicar}>{linha.responsavel}</button>
          : linha.responsavel}
      </td>
      <td className="num">{linha.carteira}</td>
      <td className={`num ${classeMeta(linha.pct_em_dia, metas.em_dia)}`}>{pct(linha.pct_em_dia)}</td>
      <td className="num">{linha.contatados_semana}</td>
      <td className={`num ${classeMeta(linha.pct_semana, metas.semana)}`}>{pct(linha.pct_semana)}</td>
      <td className={`num ${classeMeta(linha.pct_mes, metas.mes)}`}>{pct(linha.pct_mes)}</td>
      <td className={linha.meta_atingida ? "contatos-meta-ok" : "contatos-meta-abaixo"}>
        {linha.meta_atingida === null ? "–" : linha.meta_atingida ? "Atingida" : "Abaixo"}
      </td>
    </tr>
  );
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
