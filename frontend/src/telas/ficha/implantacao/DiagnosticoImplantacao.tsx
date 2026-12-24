import { useEffect, useRef } from "react";
import { Botao } from "../../../componentes/Botao";
import { Card, EstadoCard } from "../../../componentes/Card";
import { Segmentado, type OpcaoSegmentado } from "../../../componentes/Segmentado";
import { dataBr } from "../../radar/dados";
import {
  cancelarDiagnostico, carregarDiagnostico, diagnosticoAlterado, editarDiagnostico, mudarObservacoes, PERGUNTAS, responder,
  respostaDe, rotuloClassificacao, salvarDiagnostico, textoNota, textoRespondidas, useDiagnostico,
  type Diagnostico, type Rascunho, type Resposta,
} from "./diagnostico";

// Card "Diagnóstico de Implantação": as 6 condições de entrada do cliente, em
// três estados (respostas, edição e não avaliado). Estado em diagnostico.ts;
// CSS em ficha-abas.css.

const TITULO = "Diagnóstico de Implantação";
const ICONES: Record<Resposta, string> = { sim: "check_circle", nao: "cancel", "": "help" };
const OPCOES: OpcaoSegmentado<Resposta>[] = [
  { valor: "sim", rotulo: "Sim", icone: ICONES.sim, cor: "sucesso" },
  { valor: "nao", rotulo: "Não", icone: ICONES.nao, cor: "perigo" },
  { valor: "", rotulo: "Não avaliado", icone: ICONES[""] },
];
// O que falta vem primeiro.
const ORDEM: Resposta[] = ["nao", "", "sim"];

export function DiagnosticoImplantacao({ clienteId, podeEditar }: { clienteId: number; podeEditar: boolean }) {
  const e = useDiagnostico();
  if (e.clienteId !== clienteId || e.carga === "carregando") {
    return <Card titulo={TITULO} className="ficha-resumo"><EstadoCard tipo="carregando" /></Card>;
  }
  if (e.carga === "erro") {
    return (
      <Card titulo={TITULO} className="ficha-resumo"
        acoes={<Botao tamanho="sm" onClick={() => { void carregarDiagnostico(clienteId); }}>Tentar de novo</Botao>}>
        <EstadoCard tipo="erro" texto={e.erro} />
      </Card>
    );
  }
  if (podeEditar && e.rascunho) return <Edicao rascunho={e.rascunho} />;

  const d = e.salvo;
  const observacoes = d.observacoes?.trim() && <p className="ficha-diagnostico-observacoes">{d.observacoes}</p>;
  if (d.classificacao === "nao_avaliado") {
    return (
      <Card titulo={TITULO} className="ficha-resumo"
        acoes={podeEditar ? <Botao tamanho="sm" onClick={editarDiagnostico}>Avaliar cliente</Botao> : undefined}>
        <EstadoCard tipo="vazio" texto="Seis perguntas rápidas para saber se o cliente está pronto para começar." />
        {observacoes}
      </Card>
    );
  }
  return (
    <Card titulo={TITULO} className="ficha-resumo"
      direita={(
        <>
          <span className="ficha-diagnostico-nota">{textoNota(d)}</span>
          <span className={`selo selo-neutro ficha-diagnostico-classificacao-${d.classificacao}`}>{rotuloClassificacao(d)}</span>
        </>
      )}
      acoes={podeEditar ? <Botao tamanho="sm" onClick={editarDiagnostico}>Editar</Botao> : undefined}>
      <Respostas diagnostico={d} />
      {observacoes}
      {d.atualizado_em && (
        <p className="ficha-diagnostico-autor">Avaliado{d.atualizado_por ? ` por ${d.atualizado_por}` : ""} em {dataBr(d.atualizado_em)}</p>
      )}
    </Card>
  );
}

function Respostas({ diagnostico }: { diagnostico: Diagnostico }) {
  const itens = ORDEM.flatMap((resposta) => PERGUNTAS.filter(({ campo }) => respostaDe(diagnostico[campo]) === resposta)
    .map((p) => ({ ...p, resposta })));
  return (
    <div className="ficha-diagnostico-corpo">
      <ul className="ficha-diagnostico-respostas">
        {itens.map(({ campo, sim, nao, resposta }) => (
          <li key={campo} className={`ficha-diagnostico-resposta${resposta ? ` ficha-diagnostico-resposta-${resposta}` : ""}`}>
            <span className="material-symbols-outlined" aria-hidden="true">{ICONES[resposta]}</span>
            <span>{resposta === "nao" ? nao : sim}{!resposta && <small> não avaliado</small>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Edicao({ rascunho }: { rascunho: Rascunho }) {
  const e = useDiagnostico();
  const form = useRef<HTMLFieldSetElement>(null);
  useEffect(() => { form.current?.querySelector("button")?.focus({ preventScroll: true }); }, []);

  return (
    <Card titulo={TITULO} className="ficha-resumo ficha-resumo-editando"
      direita={(
        <>
          {diagnosticoAlterado(e) && <span>Alterações não salvas</span>}
          <span>{textoRespondidas(rascunho.respostas)}</span>
        </>
      )}>
      <fieldset ref={form} className="ficha-diagnostico-form" disabled={e.salvando} aria-label={TITULO}>
        {PERGUNTAS.map(({ campo, pergunta }) => (
          <div key={campo} className="ficha-diagnostico-linha">
            <span>{pergunta}</span>
            <Segmentado pequeno rotulo={pergunta} opcoes={OPCOES} valor={rascunho.respostas[campo]} aoMudar={(r) => responder(campo, r)} />
          </div>
        ))}
        <label htmlFor="ficha-diagnostico-observacoes">Observações</label>
        <textarea id="ficha-diagnostico-observacoes" className="ficha-resumo-campo" rows={3} maxLength={2000}
          value={rascunho.observacoes} onChange={(ev) => mudarObservacoes(ev.target.value)} />
      </fieldset>
      {e.erro && <p className="ficha-resumo-erro" role="alert">{e.erro}</p>}
      <div className="ficha-resumo-rodape">
        <div className="ficha-resumo-botoes">
          <Botao disabled={e.salvando} onClick={cancelarDiagnostico}>Cancelar</Botao>
          <Botao papel="primary" carregando={e.salvando} onClick={() => { void salvarDiagnostico(); }}>Salvar</Botao>
        </div>
      </div>
    </Card>
  );
}
