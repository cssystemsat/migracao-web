import { useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import {
  diasNaEtapa, etapaDe, ETAPA_PARALISADA, ETAPA_ROTULO, ETAPAS_KANBAN, numeros, progresso, textoDiasNaEtapa,
  type MigracaoControle,
} from "./dados";

// Kanban do Controle de Migração: barra de números + uma coluna por etapa.
// Mesmas classes de antes (.kanban-*, .migracao-card-*, .kmarcos-stat* em
// static/css/migracao.css). Com `aoMover`, o card é arrastável e cada coluna
// aceita soltar (arrastar e soltar nativo do HTML, como no quadro de Flags).

const ICONES: Record<"calendario" | "pessoa", ReactNode> = {
  calendario: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  pessoa: <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>,
};

function Linha({ icone, children }: { icone: keyof typeof ICONES; children: ReactNode }) {
  return (
    <div className="kmarcos-card-linha">
      <span className={`kmarcos-card-icone kmarcos-icone-${icone}`}>
        <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONES[icone]}</svg>
      </span>
      <span>{children}</span>
    </div>
  );
}

// Card (2026-12-14): nome, CSM (ou selo "Fora do CRM"), responsável pela
// migração, tempo na etapa, origem, barra de placas migradas e, se
// paralisada, o motivo.
function ConteudoCard({ c, hoje }: { c: MigracaoControle; hoje: Date }) {
  const dias = diasNaEtapa(c.etapa_desde, hoje);
  const { migradas, total, pct } = progresso(c);
  return (
    <div className="kanban-card-conteudo">
      <div className="kanban-card-nome">{c.nome}</div>
      {c.fora_crm ? (
        <span className="migracao-selo-fora-crm" title="Esta empresa não está no CRM — os dados ficam só no controle de Migração.">
          Fora do CRM
        </span>
      ) : (
        <Linha icone="pessoa">{c.cs ? `CSM: ${c.cs}` : "Sem CSM"}</Linha>
      )}
      <Linha icone="pessoa">
        {c.responsavel_operacional
          ? <>Responsável: <strong>{c.responsavel_operacional}</strong></>
          : <span className="migracao-card-sem-responsavel">Sem responsável pela migração</span>}
      </Linha>
      {dias !== null && <Linha icone="calendario">Na etapa há <strong>{textoDiasNaEtapa(dias)}</strong></Linha>}
      <div className="kanban-card-meta">Origem: <strong>{c.plataforma_origem || "-"}</strong></div>
      <div className="migracao-card-progresso">
        <div className="progresso-bar-bg"><div className="progresso-bar" style={{ width: `${pct}%` }} /></div>
        <span className="migracao-card-placas">
          {total ? `${migradas}/${total} placas migradas (${pct}%)` : "Nenhuma placa importada"}
        </span>
      </div>
      {c.etapa === ETAPA_PARALISADA && c.motivo_paralisacao && (
        <div className="migracao-card-motivo" title={`Por que está paralisada: ${c.motivo_paralisacao}`}>
          {c.motivo_paralisacao}
        </div>
      )}
    </div>
  );
}

// Só leitura (a versão antiga também não filtrava pelo clique).
export function BarraNumerosMigracao({ migracoes }: { migracoes: readonly MigracaoControle[] }) {
  const n = numeros(migracoes);
  const bloco = (rotulo: string, valor: number | string, classe: string) => (
    <div className={`kmarcos-stat ${classe}`}>
      <span className="kmarcos-stat-rotulo">{rotulo}</span>
      <span className="kmarcos-stat-valor">{valor}</span>
    </div>
  );
  return (
    <div className="kmarcos-stats">
      {bloco("Total", n.total, "kmarcos-stat-total")}
      {bloco("Em andamento", n.andamento, "kmarcos-stat-ok")}
      {bloco("Paralisadas", n.paralisadas, "kmarcos-stat-parado")}
      {bloco("Placas migradas", n.placas, "kmarcos-stat-total")}
      {bloco("Sem CSM", n.semCsm, "kmarcos-stat-parado")}
    </div>
  );
}

const chaveDe = (c: MigracaoControle) => String(c.migracao_id ?? c.id);

export function QuadroMigracao({ migracoes, hoje, aoAbrir, aoMover }: {
  migracoes: readonly MigracaoControle[];
  hoje: Date;
  aoAbrir: (c: MigracaoControle) => void;
  aoMover?: (c: MigracaoControle, etapa: string) => void;
}) {
  const [arrastando, setArrastando] = useState<MigracaoControle | null>(null);
  const [alvo, setAlvo] = useState<string | null>(null);

  const soltar = (e: DragEvent, etapa: string) => {
    e.preventDefault();
    const c = arrastando;
    setArrastando(null);
    setAlvo(null);
    if (c && etapaDe(c) !== etapa) aoMover?.(c, etapa);
  };

  return (
    <div className="kanban-board" style={{ gridTemplateColumns: `repeat(${ETAPAS_KANBAN.length}, minmax(200px, 1fr))` }}>
      {ETAPAS_KANBAN.map((etapa) => {
        const daColuna = migracoes.filter((c) => etapaDe(c) === etapa);
        return (
          <section key={etapa} className={`kanban-coluna${alvo === etapa ? " kanban-coluna-alvo" : ""}`} data-etapa={etapa}
            aria-label={ETAPA_ROTULO[etapa]}
            onDragOver={aoMover ? (e) => { if (!arrastando) return; e.preventDefault(); setAlvo(etapa); } : undefined}
            onDragLeave={aoMover ? (e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAlvo((a) => (a === etapa ? null : a));
            } : undefined}
            onDrop={aoMover ? (e) => soltar(e, etapa) : undefined}>
            <div className="kanban-coluna-cabecalho">
              <span className="kanban-coluna-nome">{ETAPA_ROTULO[etapa]}</span>
              <span className="kanban-coluna-contagem">{daColuna.length}</span>
            </div>
            {!daColuna.length && <div className="kanban-vazio">Nenhum cliente nesta etapa</div>}
            {daColuna.map((c) => {
              const teclar = (e: KeyboardEvent) => {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); aoAbrir(c); }
              };
              return (
                <div key={chaveDe(c)} role="button" tabIndex={0} aria-label={`Abrir ${c.nome || "migração"}`}
                  className={`kanban-card${arrastando && chaveDe(arrastando) === chaveDe(c) ? " kanban-card-arrastando" : ""}`}
                  title={c.fora_crm ? "Empresa fora do CRM — ver a migração" : "Abrir a Ficha do cliente na aba Migração"}
                  draggable={aoMover ? true : undefined}
                  onDragStart={aoMover ? (e) => {
                    setArrastando(c);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", chaveDe(c));
                  } : undefined}
                  onDragEnd={aoMover ? () => { setArrastando(null); setAlvo(null); } : undefined}
                  onClick={() => aoAbrir(c)} onKeyDown={teclar}>
                  <ConteudoCard c={c} hoje={hoje} />
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
