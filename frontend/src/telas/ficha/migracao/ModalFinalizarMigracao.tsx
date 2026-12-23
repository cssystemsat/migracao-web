import { CampoCalendario } from "../../../componentes/CampoCalendario";
import { useRef, useState, type FormEvent } from "react";
import { lerRespostaJson } from "../../../api";
import { Modal } from "../../../componentes/Modal";
import { dataLocalIso } from "../historicoDados";

// Formulário de finalização da migração (antes templates/modais/
// finalizar-migracao.html + ficha-abas.js). O registro vai para o Histórico
// e não muda mais; quem finalizou, plataforma, planilha e números de veículos
// o backend grava sozinho.

export function ModalFinalizarMigracao({ cliente, url, aoFechar, aoFinalizar }: {
  cliente: string;
  url: string;
  aoFechar: () => void;
  aoFinalizar: () => void | Promise<void>;
}) {
  const [resultado, setResultado] = useState("");
  const [resumo, setResumo] = useState("");
  const [pendencias, setPendencias] = useState("");
  const [data, setData] = useState(() => dataLocalIso(Date.now()));
  const [salvando, setSalvando] = useState(false);
  const resumoRef = useRef<HTMLTextAreaElement>(null);
  const pendenciasRef = useRef<HTMLTextAreaElement>(null);
  const comPendencias = resultado === "concluida_pendencias";

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const textoResumo = resumo.trim();
    const textoPendencias = pendencias.trim();
    if (!resultado) { alert("Escolha o resultado da migração."); return; }
    if (!textoResumo) { resumoRef.current?.focus(); alert("Descreva o que aconteceu na migração."); return; }
    if (comPendencias && !textoPendencias) { pendenciasRef.current?.focus(); alert("Descreva as pendências encontradas."); return; }
    setSalvando(true);
    try {
      const resp = await lerRespostaJson<{ ok: boolean; error?: string; aviso?: string }>(await fetch(url, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resultado, resumo: textoResumo, pendencias: textoPendencias, data_fim: data }),
      }));
      if (!resp.ok) {
        setSalvando(false);
        alert(`Erro ao finalizar: ${resp.error || "falha desconhecida"}`);
        return;
      }
      if (resp.aviso) alert(resp.aviso);
      await aoFinalizar();
    } catch (err) {
      setSalvando(false);
      alert(`Erro ao finalizar: ${String(err instanceof Error ? err.message : err)}`);
    }
  };

  return (
    <Modal titulo={`Finalizar migração — ${cliente}`} aoFechar={aoFechar} estreito focarCampo={false}>
      <form className="form-migracao form-finalizar-migracao" onSubmit={enviar} noValidate>
        <p className="adicionar-migracao-ajuda">Esse registro vai para o Histórico da migração e não pode ser alterado depois. Quem finalizou, a plataforma, a planilha e os números de veículos são registrados automaticamente.</p>
        <div className="campo-migracao">
          <span>Resultado *</span>
          <div className="finalizar-migracao-resultados" role="radiogroup" aria-label="Resultado">
            {[["concluida", "Concluída"], ["concluida_pendencias", "Concluída com pendências"]].map(([valor, rotulo]) => (
              <label key={valor}>
                <input type="radio" name="finalizar-migracao-resultado" value={valor} checked={resultado === valor}
                  onChange={() => setResultado(valor)} /> {rotulo}
              </label>
            ))}
          </div>
        </div>
        <label className="campo-migracao">
          <span>O que aconteceu na migração? *</span>
          <textarea ref={resumoRef} rows={4} value={resumo} onChange={(e) => setResumo(e.target.value)}
            placeholder="Como foi o processo, o que foi migrado, pontos de atenção..." />
        </label>
        <label className="campo-migracao">
          <span>Pendências ou problemas encontrados{comPendencias ? " *" : ""}</span>
          <textarea ref={pendenciasRef} rows={3} value={pendencias} onChange={(e) => setPendencias(e.target.value)}
            placeholder="O que ficou pendente, veículos que não comunicaram, problemas..." />
        </label>
        <label className="campo-migracao">
          <span>Data de término</span>
          <CampoCalendario valor={data} aoMudar={setData} />
        </label>
        <div className="finalizar-migracao-acoes">
          <button type="button" className="btn-secondary" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="btn-primary" disabled={salvando}>Finalizar migração</button>
        </div>
      </form>
    </Modal>
  );
}
