import { useEffect, useState } from "react";
import { Card, EstadoCard, ItemLista, LinkCard } from "../../componentes/Card";
import { ModalOcorrenciasRadar } from "./ModalOcorrencias";
import { carregarRadar, dataDaOcorrencia, numeroComHash } from "./dados";
import type { DadosRadar } from "./tipos";

// Card compacto "Ocorrências do Radar" da Visão Geral (2026-12-14): número
// de ocorrências + a mais recente; "Ver todas" abre o modal com a lista,
// as atualizações e "Registrar atualização". Lê só do banco (a sync com o
// Radar roda em segundo plano no servidor); dados novos aparecem na próxima
// abertura da Ficha, igual ao NPS da Wootric.
export function CardRadar({ clienteId }: { clienteId: number }) {
  const [dados, setDados] = useState<DadosRadar | null | "erro">(null);
  const [modalAberto, setModalAberto] = useState(false);

  useEffect(() => {
    let vivo = true;
    carregarRadar(clienteId).then((d) => vivo && setDados(d)).catch(() => vivo && setDados("erro"));
    return () => { vivo = false; };
  }, [clienteId]);

  // Sempre aparece (mesmo sem ocorrência), 2026-12-14.
  if (dados === null || dados === "erro") {
    return (
      <Card titulo="Ocorrências do Radar" className="vg-radar">
        {dados === null ? <EstadoCard tipo="carregando" />
          : <EstadoCard tipo="erro" texto="Não foi possível carregar as ocorrências do Radar agora." />}
      </Card>
    );
  }

  const total = dados.ocorrencias.length;
  const recente = dados.ocorrencias[0];
  let aviso: string | null = null;
  if (!dados.configurado) aviso = total ? "Integração com o Radar não configurada — mostrando as ocorrências já copiadas."
    : "Integração com o Radar não configurada.";
  else if (!dados.tem_codigo) aviso = "Sem Código IdCentral — não dá pra consultar o Radar.";

  return (
    <>
      <Card titulo="Ocorrências do Radar" contador={total || null} className="vg-radar"
        rodape={total ? <LinkCard aoClicar={() => setModalAberto(true)}>Ver todas →</LinkCard> : undefined}>
        {aviso ? <EstadoCard tipo="vazio" texto={aviso} /> : null}
        {!total && !aviso ? <EstadoCard tipo="vazio" texto="Nenhuma ocorrência do Treinamento." /> : null}
        {recente ? (
          <div className="vg-lista">
            <ItemLista titulo={recente.tipo || "Ocorrência"}
              sub={[numeroComHash(recente.numero), recente.departamento, dataDaOcorrencia(recente)]
                .filter(Boolean).join(" · ")}
              aoClicar={() => setModalAberto(true)} />
          </div>
        ) : null}
        {dados.pendentes.length ? (
          <p className="radar-aviso-pendente">
            {dados.pendentes.length === 1 ? "1 atualização não chegou ao Radar" : `${dados.pendentes.length} atualizações não chegaram ao Radar`}
            {" — abra a lista para tentar de novo."}
          </p>
        ) : null}
      </Card>
      {modalAberto ? (
        <ModalOcorrenciasRadar clienteId={clienteId} dados={dados} aoMudar={setDados}
          aoFechar={() => setModalAberto(false)} />
      ) : null}
    </>
  );
}
