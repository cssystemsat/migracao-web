import { useEffect, useState } from "react";
import { lerRespostaJson } from "../../../api";
import type { ClienteObjetivos, Objetivo } from "./objetivos";
import { PainelObjetivos } from "./PainelObjetivos";

// Aba Implantação da Ficha (antes construirFichaImplantacao no ficha.js e os
// painéis no ficha-abas.js). O ficha.js monta os props (status, etapa,
// implantador já calculados pelas regras de lá) pela ponte
// window.montarImplantacaoFicha, que inicia o rascunho dos objetivos
// (iniciarObjetivos) antes de desenhar.

export type ClienteImplantacao = ClienteObjetivos & { descricao_implantacao?: string | null };
export type ResumoImplantacao = {
  status: { label: string; cor: string; desde?: string };
  etapa: string;
  // Cliente que usa marcos: "Ver onboarding →" ao lado da etapa.
  linkOnboarding: boolean;
  implantador: string;
};
export type PropsImplantacao = {
  implantacao: ClienteImplantacao | null;
  resumo: ResumoImplantacao | null;
  acoes: {
    irParaOnboarding: () => void;
    descricaoSalva: (texto: string) => void;
    objetivosSalvos: (lista: Objetivo[]) => void;
  };
};

export type Diagnostico = {
  classificacao: string;
  nota?: number | null;
  observacoes?: string | null;
  [campo: string]: unknown;
};

export const DIAGNOSTICO_PERGUNTAS: [string, string][] = [
  ["possui_equipamentos", "Possui equipamentos?"],
  ["possui_chips", "Possui chips/SIM cards?"],
  ["possui_operacao_definida", "Possui operação definida?"],
  ["possui_clientes_proprios", "Possui clientes para iniciar?"],
  ["equipe_disponivel_treinamento", "Possui equipe disponível para treinamento?"],
  ["estrutura_para_operar", "Já possui estrutura para começar a operar?"],
];
const CLASSIFICACOES: Record<string, string> = {
  pronto: "Pronto para iniciar",
  parcial: "Parcialmente preparado",
  nao_preparado: "Não preparado para iniciar",
  nao_avaliado: "Não avaliado",
};

export function textoResumoDiagnostico(d: Diagnostico) {
  const rotulo = CLASSIFICACOES[d.classificacao] || d.classificacao;
  return d.nota != null ? `Nota ${d.nota.toFixed(1)}/10 — ${rotulo}` : rotulo;
}

const podeEditar = () => document.body.dataset.usuarioPerfil !== "visualizacao";

type CargaDiagnostico = { estado: "carregando" } | { estado: "erro"; mensagem: string } | { estado: "ok"; diagnostico: Diagnostico };

export function AbaImplantacao({ implantacao, resumo, acoes }: PropsImplantacao) {
  const [diag, setDiag] = useState<CargaDiagnostico>({ estado: "carregando" });
  const clienteId = implantacao?.id;

  useEffect(() => {
    if (clienteId == null) return;
    let vivo = true;
    setDiag({ estado: "carregando" });
    fetch(`/api/clientes/${clienteId}/diagnostico-prontidao`, { credentials: "same-origin" })
      .then((r) => lerRespostaJson<{ ok: boolean; error?: string; diagnostico: Diagnostico }>(r))
      .then((data) => {
        if (!vivo) return;
        setDiag(data.ok ? { estado: "ok", diagnostico: data.diagnostico } : { estado: "erro", mensagem: data.error || "Falha ao carregar" });
      })
      .catch((e) => { if (vivo) setDiag({ estado: "erro", mensagem: String(e instanceof Error ? e.message : e) }); });
    return () => { vivo = false; };
  }, [clienteId]);

  if (!implantacao) {
    return <div><p className="placeholder">Esse cliente não tem registro em Implantação.</p></div>;
  }

  return (
    <div>
      {resumo && (
        <div className="ficha-secao">
          <div className="info-grid">
            <div className={`info-item info-item-status info-item-status-${resumo.status.cor}`}>
              <div className="info-item-label">Status de Implantação</div>
              <div className="info-item-valor">{resumo.status.label}</div>
              {resumo.status.desde && <div className="info-item-subtitulo">desde {resumo.status.desde}</div>}
            </div>
            <div className="info-item">
              <div className="info-item-label">Etapa</div>
              <div className="info-item-valor">
                {resumo.etapa || "-"}
                {resumo.linkOnboarding && (
                  <>
                    {" "}
                    <button type="button" className="btn-link-inline" onClick={acoes.irParaOnboarding}>Ver onboarding →</button>
                  </>
                )}
              </div>
            </div>
            {/* Mostra sempre o implantador, mesmo depois de implantado (2026-12-09). */}
            <div className="info-item">
              <div className="info-item-label">Implantador</div>
              <div className="info-item-valor">{resumo.implantador || "-"}</div>
            </div>
            <div className="info-item">
              <div className="info-item-label">Score de implantação</div>
              <div className="info-item-valor">
                {diag.estado === "carregando" ? "Carregando..." : diag.estado === "ok" ? textoResumoDiagnostico(diag.diagnostico) : "-"}
              </div>
            </div>
          </div>
        </div>
      )}
      <DescricaoImplantacao key={implantacao.id} implantacao={implantacao} aoSalvar={acoes.descricaoSalva} />
      <DiagnosticoProntidao clienteId={implantacao.id} carga={diag} aoSalvar={(d) => setDiag({ estado: "ok", diagnostico: d })} />
      <PainelObjetivos />
    </div>
  );
}

// Texto livre: o que está sendo implantado. Endpoint próprio (PUT
// .../descricao-implantacao), separado do formulário geral.
function DescricaoImplantacao({ implantacao, aoSalvar }: { implantacao: ClienteImplantacao; aoSalvar: (texto: string) => void }) {
  const [texto, setTexto] = useState(implantacao.descricao_implantacao || "");
  const [salvando, setSalvando] = useState(false);
  const editar = podeEditar();

  const salvar = async () => {
    setSalvando(true);
    try {
      const resp = await fetch(`/api/clientes/${implantacao.id}/descricao-implantacao`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ descricao_implantacao: texto.trim() }),
      });
      const data = await lerRespostaJson<{ ok: boolean; error?: string; descricao_implantacao: string }>(resp);
      if (!data.ok) { alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`); return; }
      aoSalvar(data.descricao_implantacao);
    } catch (e) {
      alert(`Erro ao salvar: ${String(e instanceof Error ? e.message : e)}`);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <section className="ficha-painel ficha-descricao-implantacao">
      <h3>Descrição da implantação</h3>
      <textarea className="ficha-descricao-implantacao-textarea" rows={4} maxLength={4000} disabled={!editar}
        aria-label="Descrição da implantação"
        placeholder="Descreva o que está sendo implantado para esse cliente..."
        value={texto} onChange={(e) => setTexto(e.target.value)} />
      {editar && (
        <button type="button" className="btn-secondary ficha-descricao-implantacao-salvar" disabled={salvando} onClick={salvar}>Salvar</button>
      )}
    </section>
  );
}

// Fechado por padrão e recolhido de novo depois de salvar: o resumo no botão
// basta para a leitura rápida (pedido da usuária).
function DiagnosticoProntidao({ clienteId, carga, aoSalvar }: {
  clienteId: number;
  carga: CargaDiagnostico;
  aoSalvar: (d: Diagnostico) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const pronto = carga.estado !== "carregando";
  const classe = carga.estado === "ok" ? ` ficha-diagnostico-classificacao-${carga.diagnostico.classificacao}` : "";
  const texto = carga.estado === "carregando" ? "Carregando..." : carga.estado === "erro" ? carga.mensagem : textoResumoDiagnostico(carga.diagnostico);

  return (
    <section className="ficha-painel ficha-diagnostico-secao">
      <h3>Diagnóstico de Implantação</h3>
      <button type="button" className="btn-secondary ficha-objetivo-impedimentos-toggle" disabled={!pronto}
        aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
        Ver/editar
        <span className={`ficha-diagnostico-classificacao${classe}`}>{texto}</span>
      </button>
      <div className="ficha-diagnostico-corpo" hidden={!aberto}>
        {carga.estado === "ok" && (
          <FormDiagnostico key={JSON.stringify(carga.diagnostico)} clienteId={clienteId} diagnostico={carga.diagnostico}
            aoSalvar={(d) => { aoSalvar(d); setAberto(false); }} />
        )}
      </div>
    </section>
  );
}

const valorSelect = (v: unknown) => (v === true ? "true" : v === false ? "false" : "");

function FormDiagnostico({ clienteId, diagnostico, aoSalvar }: { clienteId: number; diagnostico: Diagnostico; aoSalvar: (d: Diagnostico) => void }) {
  const editar = podeEditar();
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(DIAGNOSTICO_PERGUNTAS.map(([campo]) => [campo, valorSelect(diagnostico[campo])])));
  const [observacoes, setObservacoes] = useState(diagnostico.observacoes || "");
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    setSalvando(true);
    try {
      const corpo: Record<string, unknown> = { observacoes: observacoes.trim() };
      DIAGNOSTICO_PERGUNTAS.forEach(([campo]) => {
        const v = valores[campo];
        corpo[campo] = v === "" ? null : v === "true";
      });
      const resp = await fetch(`/api/clientes/${clienteId}/diagnostico-prontidao`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const data = await lerRespostaJson<{ ok: boolean; error?: string; diagnostico: Diagnostico }>(resp);
      if (!data.ok) { alert(data.error || "Falha ao salvar o diagnóstico."); return; }
      aoSalvar(data.diagnostico);
    } catch (e) {
      alert(String(e instanceof Error ? e.message : e));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="ficha-diagnostico-form">
      {DIAGNOSTICO_PERGUNTAS.map(([campo, pergunta]) => (
        <label key={campo} className="ficha-diagnostico-campo">
          {pergunta}
          <select disabled={!editar} value={valores[campo]} onChange={(e) => setValores((v) => ({ ...v, [campo]: e.target.value }))}>
            <option value="">Não avaliado</option>
            <option value="true">Sim</option>
            <option value="false">Não</option>
          </select>
        </label>
      ))}
      <label className="ficha-diagnostico-campo ficha-diagnostico-campo-largo">
        Observações
        <textarea maxLength={2000} rows={2} disabled={!editar} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
      </label>
      {editar && <button type="button" className="btn-primary" disabled={salvando} onClick={salvar}>Salvar diagnóstico</button>}
    </div>
  );
}
