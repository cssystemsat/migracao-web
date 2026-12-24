import { useEffect } from "react";
import type { ClienteDescricao } from "./descricao";
import { DescricaoImplantacao } from "./DescricaoImplantacao";
import { iniciarDiagnostico, textoResumoDiagnostico, useDiagnostico } from "./diagnostico";
import { DiagnosticoImplantacao } from "./DiagnosticoImplantacao";
import type { ClienteObjetivos, Objetivo } from "./objetivos";
import { PainelObjetivos } from "./PainelObjetivos";

// Aba Implantação da Ficha (antes construirFichaImplantacao no ficha.js e os
// painéis no ficha-abas.js). A TelaFicha monta os props (status, etapa e
// implantador de dadosFicha.ts); o estadoFicha inicia os rascunhos da descrição
// e dos objetivos (iniciarDescricao, iniciarObjetivos) antes de desenhar. O
// diagnóstico não vem na resposta da Ficha: a aba busca ao abrir.

export type ClienteImplantacao = ClienteObjetivos & ClienteDescricao;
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
    objetivosSalvos: (lista: Objetivo[]) => void;
  };
};

const podeEditar = () => document.body.dataset.usuarioPerfil !== "visualizacao";

export function AbaImplantacao({ implantacao, resumo, acoes }: PropsImplantacao) {
  const clienteId = implantacao?.id;
  const d = useDiagnostico();
  useEffect(() => { if (clienteId != null) iniciarDiagnostico(clienteId); }, [clienteId]);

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
                {d.clienteId !== clienteId || d.carga === "carregando" ? "Carregando..." : d.carga === "ok" ? textoResumoDiagnostico(d.salvo) : "-"}
              </div>
            </div>
          </div>
        </div>
      )}
      <DescricaoImplantacao key={implantacao.id} clienteId={implantacao.id} podeEditar={podeEditar()} />
      <DiagnosticoImplantacao clienteId={implantacao.id} podeEditar={podeEditar()} />
      <PainelObjetivos />
    </div>
  );
}
