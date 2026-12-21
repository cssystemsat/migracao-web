import { api } from "../../api";

// Acompanhar job longo (estado no banco, ver jobs_sql.py). Mesmo contrato do
// acompanharJob do static/js/ferramentas.js: consulta a cada 1,5 s pedindo só
// os logs novos (?logs_desde=N), avisa o progresso a cada volta e o fim
// quando o status sai de "rodando". Devolve a função que para o polling.

export type Job = {
  ok: boolean;
  error?: string;
  status: "rodando" | "concluido" | "erro" | "interrompido" | string;
  atual: number;
  total: number;
  sucessos: number;
  erros: number;
  erro?: string | null;
  logs?: string[];
  logs_total?: number;
  saldo?: number | string | null;
};

export function textoFimJob(job: Job) {
  const rotulo = job.status === "interrompido" ? "Interrompido" : "Erro";
  return `${rotulo}: ${job.erro || "falha desconhecida"} (sucessos: ${job.sucessos}, erros: ${job.erros})`;
}

export const pctJob = (job: Job) => (job.total ? Math.min(Math.round((job.atual / job.total) * 100), 100) : 0);

export function acompanharJob(urlStatus: string, opcoes: {
  aoLogs: (linhas: string[]) => void;
  aoProgresso: (job: Job) => void;
  aoTerminar: (job: Job) => void;
  aoFalharConsulta: (mensagem: string) => void;
  intervaloMs?: number;
}) {
  let logsDesde = 0;
  let consultando = false;
  let parado = false;
  const timer = setInterval(async () => {
    if (consultando || parado) return; // consulta anterior ainda não voltou: não repete logs
    consultando = true;
    try {
      const job = await api<Job>(`${urlStatus}?logs_desde=${logsDesde}`);
      if (parado) return;
      if (!job.ok) {
        parar();
        opcoes.aoFalharConsulta(job.error || "falha desconhecida");
        return;
      }
      if (job.logs?.length) opcoes.aoLogs(job.logs);
      logsDesde = job.logs_total ?? logsDesde + (job.logs || []).length;
      opcoes.aoProgresso(job);
      if (job.status === "rodando") return;
      parar();
      opcoes.aoTerminar(job);
    } catch (e) {
      if (parado) return;
      parar();
      opcoes.aoFalharConsulta(e instanceof Error ? e.message : String(e));
    } finally {
      consultando = false;
    }
  }, opcoes.intervaloMs ?? 1500);
  function parar() {
    parado = true;
    clearInterval(timer);
  }
  return parar;
}

export const mensagemDeErro = (e: unknown) => (e instanceof Error ? e.message : String(e));
