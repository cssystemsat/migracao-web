import { useState } from "react";
import { api } from "../../../api";
import { Modal } from "../../../componentes/Modal";
import { postarJson } from "../conversores/dados";
import { mensagemDeErro, textoFimJob } from "../jobs";
import { BarraProgresso, LogMassa, useJobMassa } from "./Progresso";

// Deletar veículos e Associar rastreadores em massa (Área de Importação e
// Consulta): planilha de códigos → job no servidor com progresso e log.
// Mesmos textos e rotas do static/js/ferramentas.js; os erros aparecem no
// próprio modal (antes eram alert).

type ConfigMassa = {
  titulo: string;
  instrucao: string;
  rota: string; // /api/<rota>/{upload,executar,status/<id>}
  rotuloItens: string; // "código(s)" / "par(es)"
  botao: string;
  andamento: string;
  classeBotao: string;
  confirmacao: (n: number) => string;
  concluido: string; // "Excluídos" / "Associados"
  erroIniciar: string;
};

export const DELETAR_VEICULOS: ConfigMassa = {
  titulo: "Deletar veículos em massa",
  instrucao: "Planilha: uma única coluna (A), com o Código de integração de um veículo por linha. A primeira linha é o cabeçalho e é ignorada.",
  rota: "deletar-veiculos",
  rotuloItens: "código(s)",
  botao: "Excluir veículos",
  andamento: "Excluindo...",
  classeBotao: "btn-danger",
  confirmacao: (n) => `Isso vai excluir permanentemente ${n} veículo(s) da SSX. Essa ação NÃO pode ser desfeita. Confirma?`,
  concluido: "Excluídos",
  erroIniciar: "Falha ao iniciar exclusão em massa.",
};

export const ASSOCIAR_RASTREADORES: ConfigMassa = {
  titulo: "Associar rastreadores em massa",
  instrucao: "Planilha: coluna A = Código de integração do veículo, coluna B = Código de integração do rastreador. A primeira linha é o cabeçalho e é ignorada.",
  rota: "associar-rastreadores",
  rotuloItens: "par(es)",
  botao: "Associar rastreadores",
  andamento: "Associando...",
  classeBotao: "btn-primary",
  confirmacao: (n) => `Isso vai associar ${n} par(es) de veículo/rastreador na SSX. Confirma?`,
  concluido: "Associados",
  erroIniciar: "Falha ao iniciar associação em massa.",
};

const SEM_ARQUIVO = "Nenhum arquivo selecionado";

export function ModalOperacaoMassa({ config, aoFechar }: { config: ConfigMassa; aoFechar: () => void }) {
  const [arquivo, setArquivo] = useState<{ fileId: string; total: number } | null>(null);
  const [nomeArquivo, setNomeArquivo] = useState(SEM_ARQUIVO);
  const [inputKey, setInputKey] = useState(0);
  const [rodando, setRodando] = useState(false);
  const [iniciou, setIniciou] = useState(false);
  const [erro, setErro] = useState("");
  const job = useJobMassa();
  const idInput = `${config.rota}-input-arquivo`;

  const enviar = async (file: File | undefined) => {
    if (!file) return;
    setErro("");
    setNomeArquivo("Enviando...");
    const form = new FormData();
    form.append("arquivo", file);
    try {
      const data = await api<{ ok: boolean; error?: string; file_id: string; total_linhas: number }>(`/api/${config.rota}/upload`, { method: "POST", body: form });
      if (!data.ok) throw new Error(data.error || "falha desconhecida");
      setArquivo({ fileId: data.file_id, total: data.total_linhas });
      setNomeArquivo(`${file.name} (${data.total_linhas} ${config.rotuloItens})`);
    } catch (e) {
      setArquivo(null);
      setNomeArquivo(SEM_ARQUIVO);
      setErro(`Erro ao enviar arquivo: ${mensagemDeErro(e)}`);
    }
  };

  const executar = async () => {
    if (!arquivo || !window.confirm(config.confirmacao(arquivo.total))) return;
    setErro("");
    setRodando(true);
    setIniciou(true);
    job.reiniciar();
    try {
      const { dados } = await postarJson<{ job_id: string }>(`/api/${config.rota}/executar`, { file_id: arquivo.fileId, idcentral: null });
      if (!dados.ok) throw new Error(dados.error || config.erroIniciar);
      job.acompanhar(`/api/${config.rota}/status/${dados.job_id}`, {
        textoProgresso: (j) => `Linha ${j.atual} de ${j.total} (sucessos: ${j.sucessos}, erros: ${j.erros})`,
        aoTerminar: (j) => {
          if (j.status === "concluido") job.adicionar(`Concluído! ${config.concluido}: ${j.sucessos} | Erros: ${j.erros}`, "resumo-final");
          else job.setStatus(textoFimJob(j));
          setRodando(false);
          setArquivo(null);
          setNomeArquivo(SEM_ARQUIVO);
          setInputKey((k) => k + 1);
        },
        aoFalharConsulta: (m) => {
          setErro(`Erro ao consultar andamento: ${m}`);
          setRodando(false);
        },
      });
    } catch (e) {
      setErro(`Erro: ${mensagemDeErro(e)}`);
      setRodando(false);
    }
  };

  return (
    <Modal titulo={config.titulo} aoFechar={aoFechar} focarCampo={false}>
      <p className="placeholder">{config.instrucao}</p>
      <div className="passo">
        <span className="passo-num">1</span>
        <label htmlFor={idInput} className="file-label">Carregar Excel</label>
        <input key={inputKey} type="file" id={idInput} accept=".xlsx,.xls" disabled={rodando} onChange={(e) => enviar(e.target.files?.[0])} />
        <span className="arquivo-nome">{nomeArquivo}</span>
      </div>
      <button type="button" className={config.classeBotao} disabled={!arquivo || rodando} onClick={executar}>
        {rodando ? config.andamento : config.botao}
      </button>
      {erro && <p className="placeholder" style={{ color: "var(--crm-perigo-text)" }} role="alert">{erro}</p>}
      {iniciou && <BarraProgresso pct={job.pct} status={job.status} />}
      <LogMassa linhas={job.log} />
    </Modal>
  );
}
