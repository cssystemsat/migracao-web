import { useEffect, useId, useRef, useState } from "react";
import { Botao } from "../componentes/Botao";
import { Modal } from "../componentes/Modal";
import type { Finalizacao, ResultadoTarefa, Tarefa } from "./tipos";

// Concluída ou Cancelada; cancelada exige o motivo (a rota também exige).
export function TarefaFinalizarModal({ tarefa, resultadoInicial, focarBotao, aoResponder }: {
  tarefa: Tarefa; resultadoInicial: ResultadoTarefa; focarBotao?: boolean; aoResponder: (f: Finalizacao | null) => void;
}) {
  const id = useId();
  const botao = useRef<HTMLButtonElement>(null);
  // Roda depois do efeito do Modal (filho), que foca o 1º campo.
  useEffect(() => { if (focarBotao) botao.current?.focus(); }, [focarBotao]);
  const [resultado, setResultado] = useState<ResultadoTarefa>(resultadoInicial);
  const [descricao, setDescricao] = useState("");
  const [erro, setErro] = useState("");
  const cancelada = resultado === "cancelada";

  const enviar = () => {
    if (cancelada && !descricao.trim()) {
      setErro("Descreva por que a tarefa não pôde ser concluída.");
      return;
    }
    aoResponder({ resultado, descricao: descricao.trim() });
  };

  return (
    <Modal titulo="Finalizar tarefa" aoFechar={() => aoResponder(null)} className="tarefa-modal"
      rodape={<>
        <Botao onClick={() => aoResponder(null)}>Cancelar</Botao>
        <Botao ref={botao} papel="primary" type="submit" form={`${id}-form`}>Finalizar</Botao>
      </>}>
      <form id={`${id}-form`} className="tarefa-form" noValidate onSubmit={(e) => { e.preventDefault(); enviar(); }}>
        <p className="tarefa-form-contexto">{tarefa.titulo}</p>
        <div className="tarefa-desfecho-opcoes" role="radiogroup" aria-label="Desfecho">
          {(["concluida", "cancelada"] as const).map((r) => (
            <label key={r} className={`tarefa-desfecho-opcao${resultado === r ? " ativo" : ""}`}>
              <input type="radio" name={`${id}-resultado`} value={r} checked={resultado === r}
                onChange={() => { setResultado(r); setErro(""); }} />
              {r === "concluida" ? "Concluída" : "Cancelada"}
            </label>
          ))}
        </div>
        <label className="campo-migracao">
          <span>{cancelada ? "Por que não pôde ser concluída? (obrigatório)" : "Descrição (opcional)"}</span>
          <textarea rows={3} value={descricao} maxLength={1000} aria-invalid={!!erro || undefined}
            onChange={(e) => { setDescricao(e.target.value); setErro(""); }} />
          {erro ? <span className="tarefa-form-erro" role="alert">{erro}</span> : null}
        </label>
      </form>
    </Modal>
  );
}
