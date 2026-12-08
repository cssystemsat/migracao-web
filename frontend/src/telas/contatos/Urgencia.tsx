import { contaUrgencia, faixaUrgencia, type FatorUrgencia, type Ordem, type Urgencia } from "./dados";

// Peças da ordenação por urgência, usadas no painel do Dashboard e na página
// Contatos.

export function SwitchOrdem({ ordem, aoMudar }: { ordem: Ordem; aoMudar: (o: Ordem) => void }) {
  return (
    <div className="segmentado contatos-switch-ordem" role="group" aria-label="Ordenar por">
      {(["urgencia", "tempo"] as Ordem[]).map((o) => (
        <button key={o} type="button" className={ordem === o ? "ativo" : undefined}
          aria-pressed={ordem === o} onClick={() => aoMudar(o)}>
          {o === "urgencia" ? "Urgência" : "Tempo"}
        </button>
      ))}
    </div>
  );
}

export function BadgeUrgencia({ urgencia }: { urgencia?: Urgencia }) {
  const nota = urgencia?.nota ?? 0;
  return (
    <span className={`contatos-urgencia-badge urgencia-${faixaUrgencia(nota)}`} title={contaUrgencia(urgencia)}
      aria-label={`Urgência ${nota}: ${contaUrgencia(urgencia)}`}>
      {nota}
    </span>
  );
}

// Até 3 fatores que mais pesaram (só os que contribuíram).
export function ChipsFatores({ fatores, titulo }: { fatores: FatorUrgencia[]; titulo?: string }) {
  const top = fatores.filter((f) => f.contribuicao > 0 && f.texto).slice(0, 3);
  return (
    <span className="contatos-fatores" title={titulo}>
      {top.map((f) => (
        <span key={f.chave} className={`contatos-fator-chip fator-${f.chave}`}>{f.texto}</span>
      ))}
    </span>
  );
}
