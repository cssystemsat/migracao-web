import { useEffect, useState } from "react";
import { carregarRadar, tagsDaSituacao } from "./dados";
import type { ClienteRadar } from "./tipos";

// Tags do cabeçalho da Ficha (2026-12-14): "Suspenso no treinamento" e
// "Risco de churn (Treinamento)" enquanto o Radar disser que é assim. Somem
// sozinhas quando o Radar encerrar (situação atualizada pelo webhook).
export function TagsRadar({ clienteId }: { clienteId: number }) {
  const [situacoes, setSituacoes] = useState<ClienteRadar[]>([]);
  useEffect(() => {
    let vivo = true;
    carregarRadar(clienteId).then((d) => vivo && setSituacoes(d.situacoes)).catch(() => undefined);
    return () => { vivo = false; };
  }, [clienteId]);
  const tags = tagsDaSituacao(situacoes);
  if (!tags.length) return null;
  return (
    <>
      {tags.map((t) => (
        <span key={t.chave} className={`tag-resumo tag-radar-${t.chave}`} title="Informação do Radar (Treinamento)">
          {t.texto}
        </span>
      ))}
    </>
  );
}
