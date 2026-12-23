import { useEffect, useRef, useState } from "react";
import { api } from "../../../api";
import { Modal } from "../../../componentes/Modal";
import { postarJson } from "../conversores/dados";
import { mensagemDeErro, textoFimJob } from "../jobs";
import { sugerirMapeamento, type CampoImportacao } from "./mapeamento";
import { BarraProgresso, LogMassa, useJobMassa } from "./Progresso";

// Importação genérica na SSX (/api/import/*): 1) planilha, 2) mapeamento das
// colunas para os campos da API (sugerido automaticamente), 3) job com
// progresso e log. Aberto pela Área de Importação e Consulta (upload de um
// Excel) e pelo "Importar via API" dos conversores de planilha (`origem`:
// usa os registros já carregados no conversor, via
// /api/<rota>/usar-como-upload, com o mapeamento que o servidor já conhece).
// Antes: modal #overlay do static/js/ferramentas.js.

export type OrigemConversor = { rota: string; nome: string; fileId: string };

type Planilha = { fileId: string; colunas: string[] };
const SEM_ARQUIVO = "Nenhum arquivo selecionado";
const BOTAO_INICIAR = "Iniciar Importação";

export function ModalImportacao({ tipo, origem, aoFechar, aoErroOrigem }: {
  tipo: string;
  origem?: OrigemConversor;
  aoFechar: () => void;
  // Com `origem`: erro antes de o modal ficar pronto volta para o conversor (e o modal fecha).
  aoErroOrigem?: (mensagem: string) => void;
}) {
  const [titulo, setTitulo] = useState("Importação");
  const [campos, setCampos] = useState<CampoImportacao[]>([]);
  const [planilha, setPlanilha] = useState<Planilha | null>(null);
  const [mapa, setMapa] = useState<Record<string, string>>({});
  const [nomeArquivo, setNomeArquivo] = useState(SEM_ARQUIVO);
  const [textoOrigem, setTextoOrigem] = useState(origem ? `Carregando a planilha do ${origem.nome}...` : "");
  const [erro, setErro] = useState("");
  const [botao, setBotao] = useState({ texto: BOTAO_INICIAR, ativo: false });
  const [iniciou, setIniciou] = useState(false);
  const job = useJobMassa();
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;
  const aoErroRef = useRef(aoErroOrigem);
  aoErroRef.current = aoErroOrigem;

  const aplicarPlanilha = (p: Planilha, camposApi: CampoImportacao[], sugeridoServidor?: Record<string, string> | null) => {
    setPlanilha(p);
    // Mapeamento do servidor (conversores): correspondência por significado
    // (ex.: "Registro" = "IE / RG"), que a sugestão por nome não acertaria.
    setMapa(sugeridoServidor || sugerirMapeamento(camposApi, p.colunas));
    setBotao({ texto: BOTAO_INICIAR, ativo: true });
  };

  useEffect(() => {
    let vivo = true;
    const falhar = (mensagem: string) => {
      if (!vivo) return;
      if (origem) {
        aoErroRef.current?.(mensagem);
        aoFecharRef.current();
      } else setErro(mensagem);
    };
    (async () => {
      try {
        const params = await api<{ ok: boolean; error?: string; titulo: string; campos: CampoImportacao[] }>(`/api/import/params/${tipo}`);
        if (!vivo) return;
        if (!params.ok) return falhar(params.error || "Tipo desconhecido.");
        setTitulo(`Mapeamento: ${params.titulo}`);
        setCampos(params.campos);
        if (!origem) return;
        const { dados } = await postarJson<{ file_id: string; colunas: string[]; total_linhas: number; mapeamento_sugerido?: Record<string, string> | null }>(
          `/api/${origem.rota}/usar-como-upload`, { file_id: origem.fileId });
        if (!vivo) return;
        if (!dados.ok) return falhar(dados.error || "Falha ao preparar os dados pra importação.");
        setTextoOrigem(`Usando a planilha do ${origem.nome} (${dados.total_linhas} linha(s))`);
        aplicarPlanilha({ fileId: dados.file_id, colunas: dados.colunas }, params.campos, dados.mapeamento_sugerido);
      } catch (e) {
        falhar(mensagemDeErro(e));
      }
    })();
    return () => { vivo = false; };
    // Abre uma vez por montagem (tipo/origem não mudam com o modal aberto).
  }, []);

  const enviar = async (file: File | undefined) => {
    if (!file) return;
    setErro("");
    setNomeArquivo("Enviando...");
    const form = new FormData();
    form.append("arquivo", file);
    try {
      const data = await api<{ ok: boolean; error?: string; file_id: string; colunas: string[]; total_linhas: number }>("/api/import/upload", { method: "POST", body: form });
      if (!data.ok) throw new Error(data.error || "Falha ao enviar arquivo.");
      setNomeArquivo(`${file.name} (${data.total_linhas} linhas)`);
      aplicarPlanilha({ fileId: data.file_id, colunas: data.colunas }, campos);
    } catch (e) {
      setNomeArquivo(SEM_ARQUIVO);
      setErro(mensagemDeErro(e));
    }
  };

  const iniciar = async () => {
    const mapping = Object.fromEntries(Object.entries(mapa).filter(([, col]) => col));
    if (!Object.keys(mapping).length) return setErro("Mapeie ao menos uma coluna antes de iniciar.");
    setErro("");
    setBotao({ texto: "Importando...", ativo: false });
    setIniciou(true);
    job.reiniciar();
    try {
      const { dados } = await postarJson<{ job_id: string }>("/api/import/run", { tipo, idcentral: null, file_id: planilha?.fileId, mapping });
      if (!dados.ok) throw new Error(dados.error || "Falha ao iniciar importação.");
      job.acompanhar(`/api/import/run/status/${dados.job_id}`, {
        textoProgresso: (j) => `Processando ${j.atual} de ${j.total} (sucessos: ${j.sucessos}, erros: ${j.erros})`,
        // Fica aberto mostrando o resultado; fecha só no Fechar.
        aoTerminar: (j) => {
          if (j.status !== "concluido") {
            job.setStatus(textoFimJob(j));
            setBotao({ texto: "Encerrado — clique em Fechar", ativo: false });
            return;
          }
          const resumo = `Concluído! Sucessos: ${j.sucessos} | Erros: ${j.erros}`;
          job.adicionar(resumo, "resumo-final");
          job.setStatus(resumo);
          setBotao({ texto: "Concluído — clique em Fechar", ativo: false });
        },
        aoFalharConsulta: (m) => {
          setErro(m);
          setBotao({ texto: BOTAO_INICIAR, ativo: true });
        },
      });
    } catch (e) {
      setErro(mensagemDeErro(e));
      setIniciou(false);
      setBotao({ texto: BOTAO_INICIAR, ativo: true });
    }
  };

  const colunas = planilha?.colunas ?? [];

  return (
    <Modal titulo={titulo} aoFechar={aoFechar} focarCampo={false}>
      {origem ? (
        <div className="passo">
          <span className="passo-num">1</span>
          <span>{textoOrigem}</span>
        </div>
      ) : (
        <div className="passo">
          <span className="passo-num">1</span>
          <label htmlFor="importacao-input-arquivo" className="file-label">Carregar Excel</label>
          <input type="file" id="importacao-input-arquivo" accept=".xlsx,.xls" disabled={iniciou} onChange={(e) => enviar(e.target.files?.[0])} />
          <span className="arquivo-nome">{nomeArquivo}</span>
        </div>
      )}
      <div className="passo">
        <span className="passo-num">2</span>
        <span>Mapeie as colunas</span>
      </div>
      <div className="mapa-campos">
        {campos.map((c) => (
          <div key={c.nome} className="mapa-linha">
            <span className="campo-nome" title={c.nome}>{c.rotulo}</span>
            <select aria-label={c.rotulo} value={mapa[c.nome] ?? ""} disabled={iniciou}
              onChange={(e) => setMapa((m) => ({ ...m, [c.nome]: e.target.value }))}>
              <option value="">(Não mapeado)</option>
              {colunas.map((col) => <option key={col} value={col}>{col}</option>)}
            </select>
          </div>
        ))}
      </div>
      {erro && <p className="placeholder" style={{ color: "var(--crm-perigo-text)" }} role="alert">Erro: {erro}</p>}
      {iniciou && <BarraProgresso pct={job.pct} status={job.status} />}
      <LogMassa linhas={job.log} />
      <button type="button" className="btn-primary" disabled={!botao.ativo} onClick={iniciar}>{botao.texto}</button>
    </Modal>
  );
}
