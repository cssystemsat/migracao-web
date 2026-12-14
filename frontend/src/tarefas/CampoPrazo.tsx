import { atalhosPrazo } from "./datas";
import { hojeSP } from "./status";

// Campo de prazo padrão das tarefas (2026-12-14): atalhos Hoje / Amanhã /
// Sexta + campo de data. Usado no TarefaFormModal e no adicionar rápido
// (TarefaRapida) — qualquer formulário de tarefa usa este, sempre com os
// atalhos. Classes .campo-prazo* em static/css/tarefas.css.

export function CampoPrazo({ valor, aoMudar, id, hoje = hojeSP(), invalido, descritoPor }: {
  valor: string;
  aoMudar: (v: string) => void;
  id?: string;
  hoje?: string;
  invalido?: boolean;
  descritoPor?: string;
}) {
  return (
    <div className="campo-prazo" role="group" aria-label="Atalhos de prazo">
      {atalhosPrazo(hoje).map((a) => (
        <button key={a.rotulo} type="button" className={`campo-prazo-atalho${valor === a.valor ? " ativo" : ""}`}
          aria-pressed={valor === a.valor} onClick={() => aoMudar(a.valor)}>{a.rotulo}</button>
      ))}
      <input type="date" id={id} aria-label="Data do prazo" value={valor}
        aria-invalid={invalido || undefined} aria-describedby={descritoPor}
        onChange={(e) => aoMudar(e.target.value)} />
    </div>
  );
}
