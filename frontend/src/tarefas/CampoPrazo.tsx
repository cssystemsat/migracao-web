import { CampoCalendario } from "../componentes/CampoCalendario";
import { useState } from "react";
import { atalhosPrazo } from "./datas";
import { hojeSP } from "./status";

// Campo de prazo padrão das tarefas (2026-12-14): atalhos Hoje / Amanhã /
// Sexta / Escolher data; o campo de data só aparece em "Escolher data" (ou
// quando o prazo atual não bate com nenhum atalho, ex.: na edição). Usado no
// TarefaFormModal e no adicionar rápido (TarefaRapida): todo formulário de
// tarefa usa este, sempre com os atalhos. Classes .campo-prazo* em
// static/css/tarefas.css.

export function CampoPrazo({ valor, aoMudar, id, hoje = hojeSP(), invalido, descritoPor }: {
  valor: string;
  aoMudar: (v: string) => void;
  id?: string;
  hoje?: string;
  invalido?: boolean;
  descritoPor?: string;
}) {
  const atalhos = atalhosPrazo(hoje);
  const [escolher, setEscolher] = useState(() => !atalhos.some((a) => a.valor === valor));
  return (
    <div className="campo-prazo">
      <div className="campo-prazo-atalhos" role="group" aria-label="Atalhos de prazo">
        {atalhos.map((a) => {
          const ativo = !escolher && valor === a.valor;
          return (
            <button key={a.rotulo} type="button" className={`campo-prazo-atalho${ativo ? " ativo" : ""}`}
              aria-pressed={ativo} onClick={() => { setEscolher(false); aoMudar(a.valor); }}>{a.rotulo}</button>
          );
        })}
        <button type="button" className={`campo-prazo-atalho${escolher ? " ativo" : ""}`} aria-pressed={escolher}
          onClick={() => setEscolher(true)}>Escolher data</button>
      </div>
      {escolher && (
        <CampoCalendario id={id} rotulo="Prazo" valor={valor}
          aria-invalid={invalido || undefined} aria-describedby={descritoPor}
          aoMudar={aoMudar} />
      )}
    </div>
  );
}
