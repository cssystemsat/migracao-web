import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { lerRespostaJson } from "../../../api";
import { Tabela, type Coluna } from "../../../componentes/Tabela";
import { useFiltrosTabela, type DefFiltro } from "../../../componentes/tabela/filtros";
import { ordenarLinhas, type OrdemTabela } from "../../../componentes/tabela/ordenacao";
import { nomeBaseDosClaims, postarJson } from "../conversores/dados";
import { ModalLoginSsx } from "../conversores/Modais";
import { mensagemDeErro, textoFimJob } from "../jobs";
import { BarraProgresso, LogMassa, useJobMassa } from "./Progresso";

// Central de Importação → Operações em massa (Atalhos): login próprio na SSX
// (flag desta tela, nunca a da Área de Importação; zera quando a tela é aberta
// pelo card) e a Exclusão em massa: lista da SSX, seleção dos elegíveis (com
// código de integração) e job de exclusão com progresso e log. Associação e
// Desassociação continuam "Ainda não implementado". React desde 2026-12-21.

type Tipo = "cliente" | "veiculo" | "rastreador" | "simcard" | "area";
type Registro = { nome: string; codigo: string; elegivel: boolean; cliente?: string; id_rastreador?: string };
type Linha = Registro & { chave: string };
type Lista =
  | { estado: "inicial" | "carregando" }
  | { estado: "info" | "erro"; texto: string }
  | { estado: "pronta"; linhas: Linha[] };
type SessaoAtalhos = { login: string; base: string; claims: unknown } | null;

const TIPOS: readonly [Tipo, string][] = [
  ["cliente", "Clientes"], ["veiculo", "Veículos"], ["rastreador", "Rastreadores"], ["simcard", "SIM Cards"], ["area", "Áreas"],
];
const ROTULO_TIPO: Record<string, string> = { cliente: "cliente(s)", veiculo: "veículo(s)", rastreador: "rastreador(es)", simcard: "SIM card(s)" };
const DICA_SEM_CODIGO = "Não pode ser excluído por esta operação: a SSX exige código de integração pra excluir.";

declare global {
  interface Window {
    tornarColunasRedimensionaveis?: (tabela: HTMLTableElement, chave: string, larguraFixa?: Record<number, number>) => void;
  }
}

function colunasDo(tipo: Tipo): Coluna<Linha>[] {
  const colunas: Coluna<Linha>[] = [{ id: "nome", rotulo: tipo === "veiculo" ? "Veículo" : "Cadastro", valor: (r) => r.nome }];
  if (tipo === "veiculo") {
    colunas.push(
      { id: "cliente", rotulo: "Cliente", valor: (r) => r.cliente || "(sem cliente)" },
      { id: "id_rastreador", rotulo: "ID do rastreador", valor: (r) => r.id_rastreador || "(sem ID do rastreador)" },
    );
  }
  colunas.push({
    id: "codigo", rotulo: "Código", valor: (r) => (r.elegivel ? r.codigo : "Sem código de integração"),
    celula: (r) => (r.elegivel ? r.codigo : <span title={DICA_SEM_CODIGO} style={{ color: "#b45309" }}>Sem código de integração</span>),
  });
  return colunas.map((c) => ({
    ...c,
    filtro: { chave: c.id, rotulo: c.rotulo, tipo: "select", valorDaLinha: (r: Linha) => String(c.valor?.(r) ?? "") } satisfies DefFiltro<Linha>,
  }));
}

export function Atalhos() {
  const [sessao, setSessao] = useState<SessaoAtalhos>(null);
  const [login, setLogin] = useState<{ depois: (() => void) | null } | null>(null);
  const [painel, setPainel] = useState(false);
  const [tipo, setTipo] = useState<Tipo>("cliente");
  const [lista, setLista] = useState<Lista>({ estado: "inicial" });
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [ancora, setAncora] = useState<string | null>(null);
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);
  const [excluir, setExcluir] = useState<{ codigos: string[]; tipo: Tipo } | null>(null);
  const [fase, setFase] = useState<"confirmar" | "rodando" | "fim">("confirmar");
  const [erroExcluir, setErroExcluir] = useState("");
  const job = useJobMassa();
  const tabelaRef = useRef<HTMLDivElement>(null);
  const sessaoRef = useRef(sessao);
  sessaoRef.current = sessao;

  const colunas = useMemo(() => colunasDo(tipo), [tipo]);
  const defs = useMemo(() => colunas.map((c) => c.filtro!), [colunas]);
  const filtros = useFiltrosTabela(defs);
  const linhas = lista.estado === "pronta" ? lista.linhas : [];
  const filtradas = useMemo(() => filtros.filtrar(linhas), [filtros, linhas]);
  // Mesma ordem que a tabela mostra: base do Shift+clique (intervalo).
  const exibidas = useMemo(() => ordenarLinhas(filtradas, colunas, ordem), [filtradas, colunas, ordem]);
  const elegiveis = linhas.filter((r) => r.elegivel).length;

  const pedirLogin = (depois: (() => void) | null) => setLogin({ depois });

  const carregar = async (t: Tipo) => {
    setMarcados(new Set());
    setAncora(null);
    setOrdem(null);
    filtros.limpar();
    // "Áreas" não tem endpoint de consulta (List) na SSX: nem tenta.
    if (t === "area") {
      return setLista({ estado: "info", texto: "Não é possível listar Áreas — a SSX não tem endpoint de consulta (List) pra esse cadastro, só Insert/Update/Delete." });
    }
    if (!sessaoRef.current) return pedirLogin(() => carregar(t));
    setLista({ estado: "carregando" });
    try {
      const r = await fetch(`/api/atalhos/listar/${t}`, { method: "POST", credentials: "same-origin" });
      const data = await lerRespostaJson<{ ok: boolean; error?: string; registros: Registro[] }>(r);
      if (!data.ok) {
        if (r.status === 401 || r.status === 409) {
          setSessao(null);
          sessaoRef.current = null;
          setLista({ estado: "inicial" });
          return pedirLogin(() => carregar(t));
        }
        return setLista({ estado: "erro", texto: data.error || "Falha ao listar os registros." });
      }
      setLista({
        estado: "pronta",
        linhas: data.registros.map((reg, i) => ({ ...reg, chave: reg.elegivel ? `c:${reg.codigo}` : `s:${i}` })),
      });
    } catch (e) {
      setLista({ estado: "erro", texto: mensagemDeErro(e) });
    }
  };

  const sair = async () => {
    await fetch("/api/logout-avulso", { method: "POST" }).catch(() => undefined);
    setSessao(null);
  };

  const alternar = (linha: Linha, marcado: boolean, { shift }: { shift: boolean }) => {
    const novo = new Set(marcados);
    const iAncora = exibidas.findIndex((r) => r.chave === ancora);
    const iAtual = exibidas.findIndex((r) => r.chave === linha.chave);
    if (shift && iAncora !== -1) {
      exibidas.slice(Math.min(iAncora, iAtual), Math.max(iAncora, iAtual) + 1)
        .filter((r) => r.elegivel)
        .forEach((r) => (marcado ? novo.add(r.chave) : novo.delete(r.chave)));
    } else {
      if (marcado) novo.add(linha.chave); else novo.delete(linha.chave);
      setAncora(linha.chave);
    }
    setMarcados(novo);
  };

  const selecionarFiltrados = () => {
    const novo = new Set(marcados);
    filtradas.filter((r) => r.elegivel).forEach((r) => novo.add(r.chave));
    setMarcados(novo);
  };

  const abrirExcluir = () => {
    const codigos = [...new Set(linhas.filter((r) => marcados.has(r.chave)).map((r) => r.codigo))];
    if (!codigos.length) return;
    setErroExcluir("");
    setFase("confirmar");
    job.reiniciar();
    setExcluir({ codigos, tipo });
  };

  const confirmarExcluir = async () => {
    if (!excluir) return;
    setErroExcluir("");
    setFase("rodando");
    try {
      const { dados } = await postarJson<{ job_id: string }>("/api/atalhos/excluir/executar", { tipo: excluir.tipo, codigos: excluir.codigos });
      if (!dados.ok) throw new Error(dados.error || "Falha ao iniciar a exclusão em massa.");
      // O acompanhamento fica aqui (não no modal): fechar o modal no meio não
      // para o polling, e a lista recarrega no fim.
      job.acompanhar(`/api/atalhos/excluir/status/${dados.job_id}`, {
        textoProgresso: (j) => `${j.atual} de ${j.total} (sucessos: ${j.sucessos}, erros: ${j.erros})`,
        aoTerminar: (j) => {
          if (j.status === "concluido") job.adicionar(`Concluído! Excluídos: ${j.sucessos} | Erros: ${j.erros}`, "resumo-final");
          else job.setStatus(textoFimJob(j));
          setFase("fim");
          carregar(excluir.tipo); // os excluídos com sucesso somem da lista
        },
        aoFalharConsulta: (m) => {
          setErroExcluir(`Erro ao consultar andamento: ${m}`);
          setFase("fim");
        },
      });
    } catch (e) {
      setErroExcluir(`Erro: ${mensagemDeErro(e)}`);
      setFase("confirmar");
    }
  };

  // Largura das colunas por arrasto, com a mesma chave de antes.
  useLayoutEffect(() => {
    const tabela = tabelaRef.current?.querySelector<HTMLTableElement>("table");
    if (tabela) window.tornarColunasRedimensionaveis?.(tabela, "larguraColunas_atalhosExclusao", { 0: 36 });
  });

  const pill = sessao
    ? `Autenticado na SSX (${sessao.login}${sessao.base ? " — " + sessao.base : ""})`
    : "Não autenticado na SSX";

  return (
    <>
      <div className="conteudo-header"><div /></div>
      <div className="convcli-toolbar-validar">
        <span className={`status-pill ${sessao ? "status-on" : "status-off"}`} title={sessao?.claims ? JSON.stringify(sessao.claims) : undefined}>{pill}</span>
        {sessao
          ? <button type="button" className="btn-secondary" onClick={sair}>Sair</button>
          : <button type="button" className="btn-secondary" onClick={() => pedirLogin(null)}>Entrar na SSX</button>}
      </div>

      <div className="atalhos-operacoes">
        <div className="atalhos-operacoes-grid">
          <button type="button" className={`atalhos-operacao-card${painel ? " atalhos-operacao-card-ativo" : ""}`} aria-pressed={painel}
            onClick={() => {
              setPainel(!painel);
              if (!painel) carregar(tipo);
            }}>
            <svg className="atalhos-operacao-icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></svg>
            <span className="atalhos-operacao-label">Exclusão</span>
          </button>
          <button type="button" className="atalhos-operacao-card" disabled title="Ainda não implementado">
            <svg className="atalhos-operacao-icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg>
            <span className="atalhos-operacao-label">Associação</span>
          </button>
          <button type="button" className="atalhos-operacao-card" disabled title="Ainda não implementado">
            <svg className="atalhos-operacao-icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="m18.84 12.25 1.72-1.71a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71" /><path d="m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71" /><line x1="8" y1="2" x2="8" y2="5" /><line x1="2" y1="8" x2="5" y2="8" /><line x1="16" y1="19" x2="16" y2="22" /><line x1="19" y1="16" x2="22" y2="16" /></svg>
            <span className="atalhos-operacao-label">Desassociação</span>
          </button>
        </div>
      </div>

      {painel && (
        <div className="atalhos-exclusao-painel">
          <div className="atalhos-tipo-cadastro" role="radiogroup" aria-label="Tipo de cadastro">
            <span className="atalhos-tipo-cadastro-titulo">Tipo de cadastro</span>
            <div className="atalhos-tipo-cadastro-opcoes">
              {TIPOS.map(([valor, rotulo]) => (
                <label key={valor} className="atalhos-radio-opcao">
                  <input type="radio" name="atalhos-exclusao-tipo" value={valor} checked={tipo === valor}
                    onChange={() => { setTipo(valor); carregar(valor); }} />
                  {rotulo}
                </label>
              ))}
            </div>
          </div>
          <div id="atalhos-exclusao-resultado">
            {lista.estado === "inicial" && <p className="placeholder">Selecione um tipo de cadastro acima pra listar os registros da SSX.</p>}
            {lista.estado === "carregando" && <p className="placeholder">Carregando...</p>}
            {lista.estado === "info" && <p className="placeholder">{lista.texto}</p>}
            {lista.estado === "erro" && <p className="placeholder" style={{ color: "#b91c1c" }}>Erro: {lista.texto}</p>}
            {lista.estado === "pronta" && !linhas.length && <p className="placeholder">Nenhum registro encontrado na SSX pra esse tipo de cadastro.</p>}
            {lista.estado === "pronta" && linhas.length > 0 && (
              <>
                <div className="convcli-toolbar-validar">
                  <button type="button" className="btn-secondary" onClick={selecionarFiltrados}>Selecionar elegíveis filtrados</button>
                  <button type="button" className="btn-secondary" onClick={() => setMarcados(new Set())}>Desmarcar todos</button>
                  <span className={`status-pill ${marcados.size ? "status-on" : "status-off"} atalhos-exclusao-contador`}>{marcados.size} selecionado(s)</span>
                </div>
                <p className="placeholder">
                  {filtradas.length} de {linhas.length} registro(s) exibido(s) — {elegiveis} elegível(eis), {linhas.length - elegiveis} sem código de integração.
                </p>
                <div className="convcli-tabela-wrap atalhos-exclusao-tabela-wrap" ref={tabelaRef}>
                  <Tabela linhas={filtradas} colunas={colunas} chave={(r) => r.chave} ordem={ordem} aoOrdenar={setOrdem} densa
                    filtros={{ valores: filtros.valores, aoMudar: filtros.mudar, linhas }}
                    vazio="Nenhum registro corresponde aos filtros."
                    selecao={{
                      marcados, aoAlternar: alternar, desabilitada: (r) => !r.elegivel,
                      rotulo: (r) => `Selecionar ${r.nome}`,
                    }} />
                </div>
                <div className="convcli-toolbar-validar atalhos-exclusao-toolbar-inferior">
                  <button type="button" className="btn-danger btn-sm atalhos-exclusao-btn-excluir" disabled={!marcados.size} onClick={abrirExcluir}>
                    Excluir selecionados ({marcados.size})
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {login && (
        <ModalLoginSsx texto="Necessário pra fazer operações em massa direto na SSX." aoFechar={() => setLogin(null)}
          aoEntrar={(l, claims) => {
            const nova = { login: l, base: nomeBaseDosClaims(claims), claims };
            setSessao(nova);
            sessaoRef.current = nova;
            const depois = login.depois;
            setLogin(null);
            depois?.();
          }} />
      )}

      {excluir && (
        <ModalExcluir texto={`Isso vai excluir permanentemente ${excluir.codigos.length} ${ROTULO_TIPO[excluir.tipo] || "registro(s)"} da SSX. Essa ação NÃO pode ser desfeita.`}
          fase={fase} erro={erroExcluir} pct={job.pct} status={job.status} log={job.log}
          aoConfirmar={confirmarExcluir} aoFechar={() => setExcluir(null)} />
      )}
    </>
  );
}

function ModalExcluir({ texto, fase, erro, pct, status, log, aoConfirmar, aoFechar }: {
  texto: string;
  fase: "confirmar" | "rodando" | "fim";
  erro: string;
  pct: number;
  status: string;
  log: ReturnType<typeof useJobMassa>["log"];
  aoConfirmar: () => void;
  aoFechar: () => void;
}) {
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") fechar.current(); };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);

  return createPortal(
    <div className="overlay">
      <div className="modal modal-aviso-erro" role="alertdialog" aria-modal="true" aria-labelledby="atalhos-excluir-titulo">
        <div className="modal-aviso-erro-corpo">
          <span className="modal-aviso-erro-icone" aria-hidden="true">!</span>
          <div>
            <h3 className="modal-aviso-erro-titulo" id="atalhos-excluir-titulo">Confirmar exclusão em massa</h3>
            <p className="modal-aviso-erro-texto">{texto}</p>
          </div>
        </div>
        {fase !== "confirmar" && <BarraProgresso pct={pct} status={status} />}
        {erro && <p className="placeholder" style={{ color: "#b91c1c" }} role="alert">{erro}</p>}
        <LogMassa linhas={log} />
        <div className="modal-aviso-erro-acoes">
          {fase === "confirmar" && <button type="button" className="btn-danger" onClick={aoConfirmar}>Excluir</button>}
          {fase !== "rodando" && <button type="button" className="btn-secondary" onClick={aoFechar}>{fase === "fim" ? "Fechar" : "Cancelar"}</button>}
        </div>
        <button type="button" className="modal-aviso-erro-fechar" aria-label="Fechar" onClick={aoFechar}>✕</button>
      </div>
    </div>,
    document.body,
  );
}
