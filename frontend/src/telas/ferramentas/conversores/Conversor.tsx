import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api } from "../../../api";
import { StatTile } from "../../../componentes/Painel";
import { Tabela, type Coluna } from "../../../componentes/Tabela";
import { Paginacao, recortarPagina, totalPaginas } from "../../../componentes/tabela/Paginacao";
import { ordenarLinhas, type OrdemTabela } from "../../../componentes/tabela/ordenacao";
import { mensagemDeErro } from "../jobs";
import type { AcoesAjuste } from "./Ajustes";
import type { ConfigConversor } from "./configs";
import {
  aplicarAlterados, classeDestaque, destaquesPorCampo, iconeProblema, linhaVazia, mapeamentoPorOrdem, marcaObrigatorio,
  nomeBaseDosClaims, postarJson, problemaCombinado, problemasPorIndice, TAMANHOS_PAGINA_CONVERSOR, temErro, temProblema,
  textoProblemas, valoresDistintos,
  type Campo, type Problema, type ProblemasPorIndice, type Registro, type RespostaTransformar, type ResultadoValidacao,
} from "./dados";
import { ModalImportacao, type OrigemConversor } from "../importacao/ModalImportacao";
import { AvisoBaixarComErro, ModalLoginSsx, ModalReferencias, type EscolhaBaixar, type ItemReferencia } from "./Modais";

// Conversor de planilha → layout da SSX (um componente para os 7 tipos,
// configurado em configs.tsx). React desde 2026-12-21; antes
// static/js/conversores/<tipo>.js. Fluxo: 1) carregar a planilha, 2) mapear
// as colunas (pela ordem do layout), 3) ajustar, validar e exportar (baixar o
// arquivo ou importar pela API). A planilha fica no servidor (file_id); toda
// edição vai para lá e a validação roda de novo.

declare global {
  interface Window {
    tornarColunasRedimensionaveis?: (tabela: HTMLTableElement, chave: string, larguraFixa?: Record<number, number>) => void;
  }
}

type Mensagem = { erro: boolean; texto: string };
type Ssx = { login: string; base: string; claims: unknown };
type Resumo = { n_ok: number; n_erro: number; total: number };

// Campos de cada tipo: buscados uma vez por página.
const camposCache = new Map<string, Campo[]>();

// Largura das colunas guardada no navegador; mesma chave da versão antiga.
const CHAVE_LARGURAS: Record<string, string> = {
  clientes: "larguraColunas_convcliClientes",
  veiculos: "larguraColunas_convveiVeiculos",
  rastreadores: "larguraColunas_convrstRastreadores",
  simcards: "larguraColunas_convsimSimcards",
  colaboradores: "larguraColunas_convcolColaboradores",
  uo: "larguraColunas_convuoUnidadesOrganizacionais",
  areas: "larguraColunas_convareAreas",
};

function CelulaEditavel({ valor, rotulo, destaque, aoSalvar }: {
  valor: string; rotulo: string; destaque?: Problema; aoSalvar: (v: string) => void;
}) {
  const [texto, setTexto] = useState(valor);
  // Valor novo do servidor (ajuste em massa, revalidação) entra no mesmo
  // render, não num efeito depois: sem um instante mostrando o valor antigo.
  const [anterior, setAnterior] = useState(valor);
  if (valor !== anterior) {
    setAnterior(valor);
    setTexto(valor);
  }
  return (
    <input type="text" value={texto} aria-label={rotulo} title={destaque?.mensagem}
      className={destaque ? classeDestaque(destaque) : undefined}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => { if (texto !== valor) aoSalvar(texto); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
  );
}

// Altura da área da tabela = altura visível do main.conteudo (a tabela rola
// por dentro, com o cabeçalho e as duas primeiras colunas grudados).
function useAlturaDaArea() {
  const [altura, setAltura] = useState<number | undefined>(undefined);
  useEffect(() => {
    const principal = document.querySelector<HTMLElement>("main.conteudo");
    if (!principal) return;
    const medir = () => setAltura(principal.clientHeight - 24);
    medir();
    const observador = typeof ResizeObserver !== "undefined" ? new ResizeObserver(medir) : null;
    observador?.observe(principal);
    window.addEventListener("resize", medir);
    return () => { observador?.disconnect(); window.removeEventListener("resize", medir); };
  }, []);
  return altura;
}

export function ConversorPlanilha({ config }: { config: ConfigConversor }) {
  const base = `/api/conversor-${config.tipo}`;
  const fileRef = useRef<string | null>(null);
  const [fileId, setFileIdEstado] = useState<string | null>(null);
  const setFileId = (id: string | null) => { fileRef.current = id; setFileIdEstado(id); };

  const [campos, setCampos] = useState<Campo[]>(camposCache.get(config.tipo) || []);
  const [arquivoNome, setArquivoNome] = useState("Nenhum arquivo selecionado");
  const [colunasOrigem, setColunasOrigem] = useState<string[]>([]);
  const [mapa, setMapa] = useState<Record<string, string>>({});
  const [mapaFechado, setMapaFechado] = useState(false);
  const [mapeando, setMapeando] = useState(false);
  const [camposMapeados, setCamposMapeados] = useState<Campo[]>([]);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [problemas, setProblemas] = useState<ProblemasPorIndice>({});
  const [problemasSsx, setProblemasSsx] = useState<ProblemasPorIndice>({});
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  const [ssx, setSsx] = useState<Ssx | null>(null);
  // Login aberto; `depois` roda uma vez ao entrar (sem ele, "Verificar na SSX").
  const [login, setLogin] = useState<{ depois: (() => void) | null } | null>(null);
  const [importando, setImportando] = useState<OrigemConversor | null>(null);
  const [verificando, setVerificando] = useState(false);
  const [refAberto, setRefAberto] = useState(false);
  const [refResultado, setRefResultado] = useState<ItemReferencia[][] | null>(null);
  const [refVerificando, setRefVerificando] = useState(false);
  const [avisoBaixar, setAvisoBaixar] = useState<number | null>(null);
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(50);
  const [destaque, setDestaque] = useState<number | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const altura = useAlturaDaArea();

  const erro = useCallback((texto: string) => setMensagem({ erro: true, texto }), []);
  const info = (texto: string) => setMensagem({ erro: false, texto });

  const postar = async <T,>(acao: string, corpo: Record<string, unknown>, falha: string) => {
    const { dados } = await postarJson<T>(`${base}/${acao}`, { file_id: fileRef.current, ...corpo });
    if (!dados.ok) throw new Error(dados.error || falha);
    return dados;
  };

  const validar = async (): Promise<ResultadoValidacao | null> => {
    if (!fileRef.current) return null;
    try {
      const d = await postar<ResultadoValidacao>("validar", {}, "Falha ao validar.");
      setProblemas(problemasPorIndice(d.problemas));
      setResumo({ n_ok: d.n_ok, n_erro: d.n_erro, total: d.total });
      setMensagem(null);
      return d;
    } catch (e) {
      erro(mensagemDeErro(e));
      return null;
    }
  };

  // --- 1. Carregar planilha ---
  const enviarArquivo = async (file?: File) => {
    if (!file) return;
    setArquivoNome("Enviando...");
    setCamposMapeados([]);
    setColunasOrigem([]);
    setSsx(null);
    setProblemasSsx({});
    setRefResultado(null);
    setMensagem(null);
    try {
      let lista = camposCache.get(config.tipo);
      if (!lista) {
        const r = await api<{ ok: boolean; error?: string; campos?: Campo[] }>(`${base}/campos`);
        if (!r.ok) throw new Error(r.error || "Falha ao carregar os campos da SSX.");
        lista = r.campos || [];
        camposCache.set(config.tipo, lista);
        setCampos(lista);
      }
      const dados = new FormData();
      dados.append("arquivo", file);
      const r = await api<{ ok: boolean; error?: string; file_id?: string; colunas?: string[]; total_linhas?: number }>(
        `${base}/upload`, { method: "POST", body: dados });
      if (!r.ok) throw new Error(r.error || "Falha ao enviar arquivo.");
      setFileId(r.file_id || null);
      setColunasOrigem(r.colunas || []);
      setMapa(mapeamentoPorOrdem(lista, r.colunas || []));
      setMapaFechado(false);
      setArquivoNome(`${file.name} (${r.total_linhas} linha(s))`);
    } catch (e) {
      setArquivoNome("Nenhum arquivo selecionado");
      erro(mensagemDeErro(e));
    }
  };

  // --- 2. Mapeamento ---
  const aplicarMapeamento = async () => {
    const mapping = Object.fromEntries(Object.entries(mapa).filter(([, v]) => v));
    if (!Object.keys(mapping).length) return erro("Mapeie ao menos uma coluna antes de continuar.");
    setMapeando(true);
    try {
      const d = await postar<{ registros: Registro[] }>("mapear", { mapping }, "Falha ao aplicar o mapeamento.");
      setRegistros(d.registros);
      setCamposMapeados(campos.filter((c) => mapping[c.chave]));
      setProblemas({});
      setProblemasSsx({});
      setPagina(1);
      setOrdem(null);
      setMapaFechado(true);
      await validar();
    } catch (e) {
      erro(mensagemDeErro(e));
    } finally {
      setMapeando(false);
    }
  };

  // --- 3. Ajustar ---
  const transformar = async (acao: string, params: Record<string, unknown> = {}, montar?: (d: RespostaTransformar) => string) => {
    if (!fileRef.current) return;
    try {
      const d = await postar<RespostaTransformar>("transformar", { acao, params }, "Falha ao aplicar a transformação.");
      setRegistros((atual) => aplicarAlterados(atual, d.registros));
      await validar();
      info(montar ? montar(d) : `${d.total_alterados ?? 0} registro(s) alterado(s).`);
    } catch (e) {
      erro(mensagemDeErro(e));
    }
  };

  const editar = async (indice: number, campo: string, valor: string) => {
    setRegistros((atual) => atual.map((r) => (r.indice === indice ? { ...r, dados: { ...r.dados, [campo]: valor } } : r)));
    try {
      await postar("editar", { indice, campo, valor }, "Falha ao salvar a edição.");
      await validar();
    } catch (e) {
      erro(mensagemDeErro(e));
    }
  };

  const excluirLinha = async (indice: number) => {
    if (!confirm(`Excluir a linha ${indice}? Essa ação não pode ser desfeita.`)) return;
    try {
      await postar("excluir-linha", { indice }, "Falha ao excluir a linha.");
      setRegistros((atual) => atual.filter((r) => r.indice !== indice));
      setProblemasSsx((atual) => {
        const novo = { ...atual };
        delete novo[indice];
        return novo;
      });
      await validar();
      info(`Linha ${indice} excluída.`);
    } catch (e) {
      erro(mensagemDeErro(e));
    }
  };

  const adicionarLinha = async () => {
    try {
      const d = await postar<{ registro: Registro }>("adicionar-linha", {}, "Falha ao adicionar a linha.");
      setRegistros((atual) => [...atual, d.registro]);
      setOrdem(null);
      setPagina(totalPaginas(registros.length + 1, porPagina)); // a linha nova fica na última página
      await validar();
      info(`Linha ${d.registro.indice} adicionada — preencha os campos.`);
    } catch (e) {
      erro(mensagemDeErro(e));
    }
  };

  const limparVazias = async () => {
    try {
      const d = await postar<{ removidos?: number }>("limpar-vazias", {}, "Falha ao limpar as linhas vazias.");
      setRegistros((atual) => atual.filter((r) => !linhaVazia(r)));
      setPagina(1);
      await validar();
      info(d.removidos ? `${d.removidos} linha(s) vazia(s) removida(s).` : "Nenhuma linha vazia encontrada.");
    } catch (e) {
      erro(mensagemDeErro(e));
    }
  };

  // --- Verificar na SSX (opcional) ---
  // A sessão é a avulsa da SSX, mas a confirmação vale só para esta planilha:
  // começa deslogado e volta a deslogado ao trocar de arquivo.
  const consultarSsx = async () => {
    if (!fileRef.current) return;
    setVerificando(true);
    try {
      const { status, dados } = await postarJson<{ problemas: ResultadoValidacao["problemas"]; total_duplicados: number; total_verificados: number }>(
        `${base}/verificar-duplicidade`, { file_id: fileRef.current });
      if (!dados.ok) {
        if (status === 401 || status === 409) {
          setSsx(null);
          setLogin({ depois: null });
          return;
        }
        throw new Error(dados.error || config.erroVerificar);
      }
      setProblemasSsx(problemasPorIndice(dados.problemas));
      info(config.resultadoVerificar(dados.total_duplicados, dados.total_verificados));
    } catch (e) {
      erro(mensagemDeErro(e));
    } finally {
      setVerificando(false);
    }
  };

  const verificarSsx = () => {
    if (!fileRef.current) return;
    if (!ssx) return setLogin({ depois: null });
    consultarSsx();
  };

  const entrouNaSsx = (usuario: string, claims: unknown) => {
    setSsx({ login: usuario, base: nomeBaseDosClaims(claims), claims });
    const depois = login?.depois;
    setLogin(null);
    if (depois) depois(); else consultarSsx();
  };

  const sairDaSsx = async () => {
    await fetch("/api/logout-avulso", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
    setSsx(null);
    setProblemasSsx({});
    info("Sessão da SSX encerrada.");
  };

  // --- Templates / Categorias (referências que precisam existir na SSX) ---
  const ref = config.referencias;
  const consultarReferencias = async () => {
    if (!ref || !fileRef.current) return;
    setRefVerificando(true);
    try {
      const { status, dados } = await postarJson<Record<string, ItemReferencia[]>>(`${base}/${ref.rota}`, { file_id: fileRef.current });
      if (!dados.ok) {
        if (status === 401 || status === 409) {
          setSsx(null);
          setLogin({ depois: consultarReferencias });
          return;
        }
        throw new Error(dados.error || ref.erro);
      }
      setRefResultado(ref.listas.map((l) => dados[l.chave] || []));
    } catch (e) {
      erro(mensagemDeErro(e));
    } finally {
      setRefVerificando(false);
    }
  };
  const listasReferencia = useMemo(
    () => refResultado ?? (ref?.listas || []).map((l) => valoresDistintos(registros, l.campos, l.separarVirgula).map((valor) => ({ valor }))),
    [refResultado, ref, registros],
  );

  // --- Exportar ---
  const baixarArquivo = (modo: "todos" | "validos") => {
    const a = document.createElement("a");
    a.href = `${base}/exportar/${fileRef.current}/${modo}`;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const baixar = async () => {
    if (!fileRef.current) return;
    const resultado = await validar();
    if (!resultado) return;
    if (resultado.n_erro > 0) setAvisoBaixar(resultado.n_erro);
    else baixarArquivo("todos");
  };
  const escolherBaixar = (escolha: EscolhaBaixar) => {
    setAvisoBaixar(null);
    if (escolha !== "cancelar") baixarArquivo(escolha === "com-erros" ? "todos" : "validos");
  };

  // Modal de importação da SSX (importacao/ModalImportacao.tsx) com os
  // registros já carregados aqui, sem pedir upload de novo.
  const abrirImportacao = () => {
    const id = fileRef.current;
    if (id) setImportando({ rota: `conversor-${config.tipo}`, nome: config.nome, fileId: id });
  };
  const importar = () => {
    if (!fileRef.current) return erro(`Carregue e mapeie uma planilha no ${config.nome} antes.`);
    if (!ssx) return setLogin({ depois: abrirImportacao });
    abrirImportacao();
  };

  // --- Tabela ---
  const combinado = useCallback((indice: number) => problemaCombinado(problemas[indice], problemasSsx[indice]), [problemas, problemasSsx]);

  const colunas = useMemo<Coluna<Registro>[]>(() => [
    { id: "indice", rotulo: "Linha", valor: (r) => r.indice, className: "conv-col-linha" },
    {
      id: "problema", rotulo: "Prob.", className: "conv-col-problema",
      valor: (r) => (temProblema(combinado(r.indice)) ? 1 : 0),
      celula: (r) => {
        const p = combinado(r.indice);
        const icone = iconeProblema(p);
        return icone ? <span title={p ? textoProblemas(p) : undefined} aria-label={p && temErro(p) ? "Com erro" : p && temProblema(p) ? "Com aviso" : "Sem problema"}>{icone}</span> : null;
      },
    },
    ...camposMapeados.map<Coluna<Registro>>((c) => ({
      id: c.chave, rotulo: c.rotulo, className: "conv-col-campo",
      valor: (r) => r.dados[c.chave] ?? "",
      celula: (r) => (
        <CelulaEditavel valor={r.dados[c.chave] || ""} rotulo={`${c.rotulo}, linha ${r.indice}`}
          destaque={destaquesPorCampo(combinado(r.indice))[c.rotulo]} aoSalvar={(v) => editar(r.indice, c.chave, v)} />
      ),
    })),
  // `editar` só usa refs e setters: não precisa refazer as colunas por ela.
  ], [camposMapeados, combinado]);

  const ordenados = useMemo(() => ordenarLinhas(registros, colunas, ordem), [registros, colunas, ordem]);
  const paginaAtual = Math.min(pagina, totalPaginas(registros.length, porPagina));
  const linhasPagina = recortarPagina(ordenados, paginaAtual, porPagina);

  const irParaPrimeiroErro = () => {
    const posicao = ordenados.findIndex((r) => temErro(combinado(r.indice)));
    if (posicao === -1) return;
    setPagina(Math.floor(posicao / porPagina) + 1);
    setDestaque(ordenados[posicao].indice);
  };
  useEffect(() => {
    if (destaque == null) return;
    areaRef.current?.querySelector("tr.convcli-linha-destacada")?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    const t = setTimeout(() => setDestaque(null), 2200);
    return () => clearTimeout(t);
  }, [destaque]);

  // Colunas redimensionáveis por arrasto, com a largura salva no navegador
  // (tornarColunasRedimensionaveis, static/js/migracao.js; "Linha" e "Prob."
  // têm largura fixa por causa das colunas congeladas). Idempotente: roda a
  // cada renderização para alcançar as linhas novas.
  useLayoutEffect(() => {
    const tabela = areaRef.current?.querySelector<HTMLTableElement>("table");
    if (tabela && window.tornarColunasRedimensionaveis) {
      window.tornarColunasRedimensionaveis(tabela, CHAVE_LARGURAS[config.tipo], { 0: 52, 1: 40 });
    }
  });

  const acoes: AcoesAjuste = { transformar, erro, registros, fileId: fileId || "" };
  const { Ajustes } = config;

  return (
    <div className="convcli-layout">
      <div className="passo">
        <span className="passo-num">1</span>
        <label htmlFor={`conv-${config.tipo}-arquivo`} className="file-label">{config.rotuloArquivo}</label>
        <input type="file" id={`conv-${config.tipo}-arquivo`} accept=".xlsx,.xls,.csv"
          onChange={(e) => { enviarArquivo(e.target.files?.[0]); e.target.value = ""; }} />
        <span className="arquivo-nome">{arquivoNome}</span>
      </div>

      {!camposMapeados.length && mensagem && (
        <div className="conversor-resultado">
          <p className="placeholder" style={mensagem.erro ? { color: "#b91c1c" } : undefined} role={mensagem.erro ? "alert" : "status"}>
            {mensagem.erro ? `Erro: ${mensagem.texto}` : mensagem.texto}
          </p>
        </div>
      )}

      {fileId && colunasOrigem.length > 0 && (
        <div className="convcli-secao">
          <div className="passo">
            <span className="passo-num">2</span>
            <span>Mapeamento de colunas — associe cada campo da SSX a uma coluna da sua planilha</span>
          </div>
          {mapaFechado ? (
            <div className="convcli-mapa-resumo">
              <span className="placeholder">{camposMapeados.length} campo{camposMapeados.length === 1 ? "" : "s"} mapeado{camposMapeados.length === 1 ? "" : "s"}.</span>
              <button type="button" className="btn-secondary" onClick={() => setMapaFechado(false)}>Editar mapeamento</button>
            </div>
          ) : (
            <div>
              <p className="placeholder">{config.dicaMapeamento}</p>
              <div className="convcli-mapa-campos">
                {campos.map((c) => {
                  const rotulo = c.rotulo + marcaObrigatorio(c);
                  return (
                    <div key={c.chave} className="convcli-mapa-linha">
                      <span className="convcli-mapa-nome" title={rotulo}>{rotulo}</span>
                      <select aria-label={`Coluna para ${c.rotulo}`} value={mapa[c.chave] ?? ""}
                        onChange={(e) => setMapa((m) => ({ ...m, [c.chave]: e.target.value }))}>
                        <option value="">— não mapear —</option>
                        {colunasOrigem.map((col) => <option key={col} value={col}>{col}</option>)}
                      </select>
                    </div>
                  );
                })}
              </div>
              <div className="convcli-mapa-acoes">
                <button type="button" className="btn-primary" disabled={mapeando} onClick={aplicarMapeamento}>
                  {mapeando ? "Aplicando..." : "Aplicar mapeamento"}
                </button>
                <button type="button" className="btn-secondary" onClick={() => setMapa(mapeamentoPorOrdem(campos, colunasOrigem))}>Mapear automaticamente</button>
                <button type="button" className="btn-secondary" onClick={() => setMapa({})}>Limpar mapeamento</button>
              </div>
            </div>
          )}
        </div>
      )}

      {camposMapeados.length > 0 && (
        <div className="convcli-secao">
          <div className="passo">
            <span className="passo-num">3</span>
            <span>Ajustar, validar e exportar</span>
          </div>

          <div className="convcli-toolbar">
            <Ajustes acoes={acoes} />
          </div>

          <div className="convcli-toolbar-validar">
            <span className={`status-pill ${ssx ? "status-on" : "status-off"}`} title={ssx?.claims ? JSON.stringify(ssx.claims) : undefined}>
              {ssx ? `Autenticado na SSX (${ssx.login}${ssx.base ? ` — ${ssx.base}` : ""})` : "Não autenticado na SSX"}
            </span>
            {ssx && <button type="button" className="btn-secondary" onClick={sairDaSsx}>Sair</button>}
            <button type="button" className="btn-primary" title={config.dicaVerificar} disabled={verificando} onClick={verificarSsx}>
              {verificando ? "Verificando..." : "Verificar na SSX"}
            </button>
            {ref && (
              <button type="button" className="btn-secondary" title={ref.dicaBotao} onClick={() => setRefAberto(true)}>{ref.botao}</button>
            )}
            <button type="button" className="btn-primary" onClick={() => validar()}>Validar planilha</button>
          </div>

          <div className="conversor-resultado">
            {resumo && (
              <>
                <div className="dashboard-tiles">
                  <StatTile rotulo="Válidos" valor={resumo.n_ok} />
                  {resumo.n_erro > 0 ? (
                    <button type="button" className="stat-tile stat-tile-clicavel conv-tile-botao" title="Ir para o primeiro registro com erro" onClick={irParaPrimeiroErro}>
                      <span className="stat-tile-label">Com erro</span>
                      <span className="stat-tile-valor">{resumo.n_erro}</span>
                    </button>
                  ) : <StatTile rotulo="Com erro" valor={resumo.n_erro} />}
                </div>
                <p className="placeholder">{resumo.n_ok} de {resumo.total} registro(s) válidos para importar.</p>
              </>
            )}
            {mensagem && (
              <p className="placeholder" style={mensagem.erro ? { color: "#b91c1c" } : undefined} role={mensagem.erro ? "alert" : "status"}>
                {mensagem.erro ? `Erro: ${mensagem.texto}` : mensagem.texto}
              </p>
            )}
          </div>

          <div className="convcli-tabela-area" ref={areaRef} style={altura ? { height: altura } : undefined}>
            <div className="convcli-tabela-wrap">
              <Tabela linhas={linhasPagina} colunas={colunas} chave={(r) => String(r.indice)} className="convcli-tabela" densa
                ordem={ordem} aoOrdenar={(o) => { setOrdem(o); setPagina(1); }}
                tituloLinha={(r) => { const p = combinado(r.indice); return p ? textoProblemas(p) : ""; }}
                classeLinha={(r) => [temErro(combinado(r.indice)) && "conversor-edicao-linha-erro", destaque === r.indice && "convcli-linha-destacada"].filter(Boolean).join(" ") || undefined}
                acao={(r) => (
                  <button type="button" className="btn-secondary convcli-btn-excluir-linha" title="Excluir esta linha"
                    aria-label={`Excluir a linha ${r.indice}`} onClick={() => excluirLinha(r.indice)}>🗑️</button>
                )}
                vazio="Nenhuma linha na planilha." />
            </div>
            <div className="convcli-tabela-rodape">
              <div className="convcli-tabela-cabecalho">
                <div className="convcli-tabela-cabecalho-esquerda">
                  <button type="button" className="btn-add-inline" onClick={adicionarLinha}>+ Adicionar linha</button>
                  <button type="button" className="btn-secondary" onClick={limparVazias}>🧹 Limpar linhas vazias</button>
                </div>
                {registros.length > 0 && (
                  <Paginacao pagina={paginaAtual} porPagina={porPagina} total={registros.length} rotuloItens="linhas"
                    tamanhos={TAMANHOS_PAGINA_CONVERSOR} aoMudarPagina={setPagina}
                    aoMudarPorPagina={(n) => { setPorPagina(n); setPagina(1); }} />
                )}
              </div>
              <div className="conversor-downloads">
                {config.baixar && <button type="button" className="btn-secondary" onClick={baixar}>Baixar arquivo para importação</button>}
                <button type="button" className="btn-primary" title={config.dicaImportar} onClick={importar}>Importar via API</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {importando && (
        <ModalImportacao tipo={config.tipoImportacao} origem={importando} aoFechar={() => setImportando(null)} aoErroOrigem={erro} />
      )}
      {login && <ModalLoginSsx texto={config.textoLogin} aoFechar={() => setLogin(null)} aoEntrar={entrouNaSsx} />}
      {refAberto && ref && (
        <ModalReferencias config={ref} listas={listasReferencia} verificado={!!refResultado} verificando={refVerificando}
          aoVerificar={() => (ssx ? consultarReferencias() : setLogin({ depois: consultarReferencias }))}
          aoFechar={() => setRefAberto(false)} />
      )}
      {avisoBaixar != null && config.baixar && (
        <AvisoBaixarComErro titulo={config.baixar.titulo} texto={config.baixar.texto(avisoBaixar)} aoEscolher={escolherBaixar} />
      )}
    </div>
  );
}
