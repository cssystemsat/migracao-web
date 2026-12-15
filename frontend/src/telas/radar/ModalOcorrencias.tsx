import { useState } from "react";
import { Botao } from "../../componentes/Botao";
import { Modal } from "../../componentes/Modal";
import { atualizacoesEmOrdem, carregarRadar, dataDaOcorrencia, dataHoraBr, enviarAtualizacao, numeroComHash } from "./dados";
import type { DadosRadar, EnvioPendente, Ocorrencia } from "./tipos";

// Lista completa das ocorrências do Radar (modal no centro da tela, sem aba
// nova na Ficha). Cada ocorrência: dados, atualizações em linha do tempo e
// "Registrar atualização" (vai pro Radar). Falha no envio deixa a
// atualização pendente, com "Tentar de novo" (mesmo id_externo: não duplica).
// `somenteId`: só essa ocorrência (aberta pelo Histórico → Detalhado).
export function ModalOcorrenciasRadar({ clienteId, dados, aoMudar, aoFechar, somenteId }: {
  clienteId: number;
  dados: DadosRadar;
  aoMudar: (d: DadosRadar) => void;
  aoFechar: () => void;
  somenteId?: string;
}) {
  const lista = somenteId ? dados.ocorrencias.filter((o) => o.id === somenteId) : dados.ocorrencias;
  const titulo = somenteId
    ? `Ocorrência do Radar${numeroComHash(lista[0]?.numero) ? ` ${numeroComHash(lista[0]?.numero)}` : ""}`
    : `Ocorrências do Radar (${dados.ocorrencias.length})`;
  return (
    <Modal titulo={titulo} aoFechar={aoFechar} className="radar-modal" focarCampo={!!somenteId}>
      <div className="radar-lista">
        {!lista.length ? <p className="radar-vazio">Essa ocorrência não está mais disponível.</p> : null}
        {lista.map((o) => (
          <OcorrenciaRadar key={o.id} clienteId={clienteId} ocorrencia={o} dados={dados} aoMudar={aoMudar}
            pendentes={dados.pendentes.filter((p) => p.ocorrencia_id === o.id)} />
        ))}
      </div>
    </Modal>
  );
}

function OcorrenciaRadar({ clienteId, ocorrencia: o, dados, pendentes, aoMudar }: {
  clienteId: number;
  ocorrencia: Ocorrencia;
  dados: DadosRadar;
  pendentes: EnvioPendente[];
  aoMudar: (d: DadosRadar) => void;
}) {
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const limite = dados.limite_descricao || 2000;
  const atualizacoes = atualizacoesEmOrdem(o);

  async function enviar(corpo: { descricao?: string; id_externo?: string }) {
    setEnviando(corpo.id_externo || "novo");
    setErro("");
    try {
      const r = await enviarAtualizacao(clienteId, o.id, corpo);
      if (!r.ok) {
        setErro(r.error || "Não foi possível registrar a atualização.");
        // Falha no Radar: a atualização ficou guardada como pendente
        // ("Tentar de novo"); recarrega pra mostrar.
        if (r.pendente) {
          if (corpo.descricao) setTexto("");
          aoMudar(await carregarRadar(clienteId));
        }
        return;
      }
      setTexto("");
      const { ok: _ok, error: _e, pendente: _p, ...novos } = r;
      aoMudar(novos);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível registrar a atualização.");
    } finally {
      setEnviando(null);
    }
  }

  const cabecalho = [numeroComHash(o.numero), o.departamento, dataDaOcorrencia(o)].filter(Boolean).join(" · ");
  return (
    <article className="radar-ocorrencia">
      <header className="radar-ocorrencia-topo">
        <strong>{o.tipo || "Ocorrência"}</strong>
        <span className="radar-ocorrencia-meta">{cabecalho}</span>
      </header>
      {o.responsavel ? <p className="radar-ocorrencia-resp">Responsável: {o.responsavel}</p> : null}
      {o.descricao ? <p className="radar-ocorrencia-descricao">{o.descricao}</p> : null}

      {atualizacoes.length ? (
        <ol className="radar-timeline" aria-label="Atualizações">
          {atualizacoes.map((a, i) => (
            <li key={`${a.em}-${i}`}>
              <span className="radar-timeline-meta">
                {[dataHoraBr(a.em), a.autor, a.sistema && a.sistema !== "radar" ? a.sistema : null].filter(Boolean).join(" · ")}
              </span>
              <span className="radar-timeline-texto">{a.descricao}</span>
            </li>
          ))}
        </ol>
      ) : <p className="radar-vazio">Sem atualizações.</p>}

      {pendentes.map((p) => (
        <div key={p.id_externo} className="radar-pendente" role="status">
          <span>
            <strong>Não chegou ao Radar:</strong> {p.descricao}
            {p.erro ? <span className="radar-pendente-erro"> ({p.erro})</span> : null}
          </span>
          {dados.pode_registrar && dados.configurado ? (
            <Botao tamanho="sm" carregando={enviando === p.id_externo} onClick={() => enviar({ id_externo: p.id_externo })}>
              Tentar de novo
            </Botao>
          ) : null}
        </div>
      ))}

      {dados.pode_registrar && dados.configurado ? (
        <form className="radar-registrar" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) enviar({ descricao: texto }); }}>
          <label className="radar-registrar-rotulo" htmlFor={`radar-${o.id}`}>Registrar atualização</label>
          <textarea id={`radar-${o.id}`} rows={2} maxLength={limite} value={texto}
            onChange={(e) => setTexto(e.target.value)} />
          <div className="radar-registrar-rodape">
            <span className="radar-contador">{texto.length}/{limite}</span>
            <Botao papel="primary" tamanho="sm" type="submit" carregando={enviando === "novo"} disabled={!texto.trim()}>
              Enviar ao Radar
            </Botao>
          </div>
          {erro ? <p className="radar-erro" role="alert">{erro}</p> : null}
        </form>
      ) : erro ? <p className="radar-erro" role="alert">{erro}</p> : null}
    </article>
  );
}
