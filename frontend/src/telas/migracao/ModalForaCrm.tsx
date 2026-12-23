import { CampoCalendario } from "../../componentes/CampoCalendario";
import { Fragment, useState, type FormEvent } from "react";
import { api, ErroApi } from "../../api";
import { Modal } from "../../componentes/Modal";
import { podeOperar } from "../../responsaveis";
import { dataMigracao, ETAPA_PARALISADA, ETAPA_ROTULO, urlAcao, type MigracaoControle } from "./dados";

// Empresa FORA DO CRM (2026-12-15): não tem Ficha, então o clique no Controle
// ou no Dashboard mostra o resumo com o aviso e, se a migração ainda estiver
// ativa, deixa finalizar ou cancelar. Antes: abrirModalMigracaoForaCrm do
// static/js/migracao.js (modais/migracao-fora-crm.html).

export type MigracaoForaCrm = MigracaoControle & {
  resultado?: string | null; // rótulo ("Concluída"...) quando finalizada
  motivo?: string | null; // do cancelamento
};

type Passo = "acoes" | "finalizar" | "cancelar";

const hojeIso = () => new Date().toLocaleDateString("sv-SE");

export function ModalForaCrm({ c, ativa, aoFechar, aoMudar }: {
  c: MigracaoForaCrm; ativa: boolean; aoFechar: () => void; aoMudar: () => void;
}) {
  const [passo, setPasso] = useState<Passo>("acoes");
  const [resultado, setResultado] = useState("concluida");
  const [resumo, setResumo] = useState("");
  const [pendencias, setPendencias] = useState("");
  const [dataFim, setDataFim] = useState(hojeIso);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const situacao = ativa
    ? (c.etapa === ETAPA_PARALISADA ? "Paralisada" : "Em andamento")
    : (c.data_fim && c.resultado ? "Finalizada" : c.data_fim ? "Cancelada" : "-");
  const campos: [string, string | null | undefined][] = [
    ["Situação", situacao],
    ["Etapa", ativa ? (ETAPA_ROTULO[c.etapa || ""] || "-") : null],
    ["Plataforma de origem", c.plataforma_origem || "-"],
    ["Início", dataMigracao(c.data_inicio)],
    ["Fim", ativa ? null : dataMigracao(c.data_fim)],
    ["Placas", c.qtd_placas ? String(c.qtd_placas) : null],
    ["Motivo da paralisação", c.etapa === ETAPA_PARALISADA ? c.motivo_paralisacao : null],
    ["Resultado", c.resultado || null],
    ["Motivo do cancelamento", !ativa && !c.resultado ? c.motivo : null],
  ];

  const enviar = async (acao: "finalizar" | "cancelar", corpo: Record<string, string>) => {
    setEnviando(true);
    setErro("");
    try {
      const r = await api<{ ok: boolean; error?: string }>(urlAcao({ ...c, fora_crm: true }, acao), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      if (!r.ok) throw new Error(r.error || "Falha ao salvar.");
      aoFechar();
      aoMudar();
    } catch (e) {
      setErro(e instanceof ErroApi || e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  };

  const finalizar = (e: FormEvent) => {
    e.preventDefault();
    void enviar("finalizar", { resultado, resumo: resumo.trim(), pendencias: pendencias.trim(), data_fim: dataFim });
  };
  const cancelar = (e: FormEvent) => {
    e.preventDefault();
    void enviar("cancelar", { motivo: motivo.trim() });
  };
  const voltar = () => { setPasso("acoes"); setErro(""); };

  return (
    <Modal titulo={c.nome || "(sem nome)"} aoFechar={aoFechar} className="mig-fora-crm-modal" focarCampo={passo !== "acoes"}>
      <p className="mig-fora-crm-aviso" role="note">
        Esta empresa não está no CRM. Os dados desta migração ficam só no controle de Migração.
      </p>
      <dl className="mig-fora-crm-dados">
        {campos.filter(([, v]) => v).map(([rotulo, valor]) => (
          <Fragment key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></Fragment>
        ))}
        {c.link_planilha && (
          <><dt>Planilha</dt><dd><a href={c.link_planilha} target="_blank" rel="noopener">Abrir planilha</a></dd></>
        )}
      </dl>

      {ativa && podeOperar() && passo === "acoes" && (
        <div className="mig-fora-crm-acoes">
          <button type="button" className="btn-primary" onClick={() => setPasso("finalizar")}>Finalizar migração</button>
          <button type="button" className="btn-secondary" onClick={() => setPasso("cancelar")}>Cancelar migração</button>
        </div>
      )}

      {passo === "finalizar" && (
        <form className="form-migracao mig-fora-crm-form" onSubmit={finalizar}>
          <label className="campo-migracao">Resultado
            <select value={resultado} onChange={(e) => setResultado(e.target.value)} required>
              <option value="concluida">Concluída</option>
              <option value="concluida_pendencias">Concluída com pendências</option>
            </select>
          </label>
          <label className="campo-migracao">O que aconteceu na migração
            <textarea rows={3} required value={resumo} onChange={(e) => setResumo(e.target.value)} />
          </label>
          {resultado === "concluida_pendencias" && (
            <label className="campo-migracao">Pendências
              <textarea rows={2} value={pendencias} onChange={(e) => setPendencias(e.target.value)} />
            </label>
          )}
          <label className="campo-migracao">Data de término
            <CampoCalendario required valor={dataFim} aoMudar={setDataFim} />
          </label>
          <div className="form-credencial-botoes">
            <button type="button" className="btn-secondary" onClick={voltar}>Voltar</button>
            <button type="submit" className="btn-primary" disabled={enviando}>Confirmar finalização</button>
          </div>
        </form>
      )}

      {passo === "cancelar" && (
        <form className="form-migracao mig-fora-crm-form" onSubmit={cancelar}>
          <label className="campo-migracao">Motivo do cancelamento
            <textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </label>
          <div className="form-credencial-botoes">
            <button type="button" className="btn-secondary" onClick={voltar}>Voltar</button>
            <button type="submit" className="btn-primary" disabled={enviando}>Confirmar cancelamento</button>
          </div>
        </form>
      )}

      {erro && <p className="acesso-erro" role="alert">{erro}</p>}
    </Modal>
  );
}
