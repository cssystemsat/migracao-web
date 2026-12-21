import { useCallback, useEffect, useRef, useState } from "react";
import { acompanharJob, pctJob, textoFimJob, type Job } from "../jobs";

// Barra de progresso + log das operações longas (importação, exclusão e
// associação em massa), com as mesmas classes do JS antigo.

export type LinhaLog = { texto: string; classe: "log-linha" | "resumo-final" | "resumo-final resumo-final-erro" };

export function BarraProgresso({ pct, status }: { pct: number; status: string }) {
  return (
    <div className="progresso-container">
      <div className="progresso-bar-bg"><div className="progresso-bar" style={{ width: `${pct}%` }} /></div>
      <div className="progresso-info">
        <span role="status">{status}</span>
        <span>{pct}%</span>
      </div>
    </div>
  );
}

export function LogMassa({ linhas }: { linhas: readonly LinhaLog[] }) {
  return (
    <div className="log-massa">
      {linhas.map((l, i) => <div key={i} className={l.classe}>{l.texto}</div>)}
    </div>
  );
}

// Estado de um job acompanhado: progresso, status e log. Em "erro" ou
// "interrompido" deixa a mensagem no fim do log (como o acompanharJob antigo).
// O polling para ao desmontar quem usa.
export function useJobMassa() {
  const [log, setLog] = useState<LinhaLog[]>([]);
  const [pct, setPct] = useState(0);
  const [status, setStatus] = useState("Iniciando...");
  const parar = useRef<(() => void) | null>(null);

  useEffect(() => () => parar.current?.(), []);

  const adicionar = useCallback((texto: string, classe: LinhaLog["classe"]) => setLog((l) => [...l, { texto, classe }]), []);

  const reiniciar = useCallback(() => {
    parar.current?.();
    parar.current = null;
    setLog([]);
    setPct(0);
    setStatus("Iniciando...");
  }, []);

  const acompanhar = useCallback((url: string, opcoes: {
    textoProgresso: (job: Job) => string;
    aoTerminar: (job: Job) => void;
    aoFalharConsulta: (mensagem: string) => void;
  }) => {
    parar.current?.();
    parar.current = acompanharJob(url, {
      aoLogs: (linhas) => setLog((l) => [...l, ...linhas.map((texto) => ({ texto, classe: "log-linha" as const }))]),
      aoProgresso: (job) => {
        setPct(pctJob(job));
        setStatus(opcoes.textoProgresso(job));
      },
      aoTerminar: (job) => {
        if (job.status !== "concluido") adicionar(textoFimJob(job), "resumo-final resumo-final-erro");
        opcoes.aoTerminar(job);
      },
      aoFalharConsulta: opcoes.aoFalharConsulta,
    });
  }, [adicionar]);

  return { log, pct, status, setStatus, adicionar, reiniciar, acompanhar };
}
