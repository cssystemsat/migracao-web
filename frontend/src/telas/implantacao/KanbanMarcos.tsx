import type { KeyboardEvent, ReactNode } from "react";
import { clientesDaEtapa, contagens, somaPlacas, type EstadoControle } from "./controle";
import {
  atrasadoNoMarco, classeFlag, clienteParado, dataBr, diasDesde, diasSemAtividade, ETAPA_ROTULO, FLAGS,
  motivoAtrasoAtual, placas, possivelRisco, regrasMarcos, responsavelExibido, type ClienteMarcos, type Etapa,
} from "./marcos";

// Kanban do Controle de Marcos: barra de números (filtra o board) + uma coluna
// por marco e a "Concluídos". Mesmas classes .kmarcos-* de static/css/migracao.css
// que o Kanban antigo (static/js/implantacao.js, montarCardMarcos).

const ICONES: Record<"calendario" | "caminhao" | "pessoa", ReactNode> = {
  calendario: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  caminhao: <><path d="M1 3h15v13H1zM16 8h4l3 3v5h-7z" /><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" /></>,
  pessoa: <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>,
};

function IconeFlag({ tamanho }: { tamanho: number }) {
  return (
    <svg viewBox="0 0 24 24" width={tamanho} height={tamanho} fill="currentColor" aria-hidden="true">
      <path d="M5 3v18h2v-7h11l-3-4 3-4H7V3z" />
    </svg>
  );
}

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

function CardMarcos({ c, hoje, aoAbrir }: { c: ClienteMarcos; hoje: Date; aoAbrir: (c: ClienteMarcos) => void }) {
  const risco = possivelRisco(c, hoje);
  const atrasado = atrasadoNoMarco(c, hoje);
  const motivo = atrasado ? motivoAtrasoAtual(c) : null;
  const parado = clienteParado(c, hoje);
  const diasParado = diasSemAtividade(c, hoje);
  const entrada = dataBr(c.data_entrada);
  const diasCasa = diasDesde(c.data_entrada, hoje);
  const qtdPlacas = placas(c);
  const nome = c.cliente || c.idcentral || "(sem nome)";
  const teclar = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); aoAbrir(c); }
  };
  return (
    <div className={`kmarcos-card${risco ? " kmarcos-card-risco" : ""}`} role="button" tabIndex={0}
      title={risco ? "Possível risco: mais de 60 dias de casa e menos de 30 placas" : undefined}
      aria-label={`Abrir ${nome}`} onClick={() => aoAbrir(c)} onKeyDown={teclar}>
      <div className="kmarcos-card-nome">{nome}</div>
      <div className="kmarcos-card-status">
        {c.flag && (FLAGS as readonly string[]).includes(c.flag) && (
          <span className={`kmarcos-card-flag kmarcos-flag-${classeFlag(c.flag)}`}><IconeFlag tamanho={9} />{c.flag}</span>
        )}
        <span className={`kmarcos-selo ${atrasado ? "kmarcos-selo-atrasado" : "kmarcos-selo-ok"}`}
          title={atrasado ? (motivo ? `Motivo: ${motivo.rotulo}` : "Motivo do atraso não registrado") : undefined}>
          {atrasado ? "Atrasado" : "No prazo"}
        </span>
        {parado && (
          <span className="kmarcos-selo kmarcos-selo-parado"
            title={`Sem atividade há ${diasParado} dias (acontecimentos ou checklist de marcos)`}>
            Parado {diasParado}d
          </span>
        )}
      </div>
      {(entrada || qtdPlacas !== null) && (
        <div className="kmarcos-card-linha-dupla">
          {entrada && (
            <Linha icone="calendario">
              <strong>{entrada}</strong>
              {diasCasa !== null && <span className="kmarcos-card-apagado"> ({diasCasa}d)</span>}
            </Linha>
          )}
          {qtdPlacas !== null && <Linha icone="caminhao"><strong>{qtdPlacas}</strong></Linha>}
        </div>
      )}
      {/* Responsável = quem responde pelo cliente (na implantação, o implantador);
          CS = quem acompanha os marcos. */}
      <Linha icone="pessoa">Responsável: {responsavelExibido(c) || "Sem responsável"}</Linha>
      <Linha icone="pessoa">CS: {c.csm || "Sem CS"}</Linha>
    </div>
  );
}

export function BarraNumeros({ clientes, estado, mudar, hoje }: {
  clientes: readonly ClienteMarcos[];
  estado: EstadoControle;
  mudar: (parcial: Partial<EstadoControle>) => void;
  hoje: Date;
}) {
  const n = contagens(clientes, hoje);
  const bloco = (rotulo: ReactNode, valor: number, classe: string, ativo: boolean, aoClicar: () => void, nomeAcessivel: string) => (
    <button key={classe} type="button" className={`kmarcos-stat ${classe}${ativo ? " ativo" : ""}`} aria-pressed={ativo}
      aria-label={`${nomeAcessivel}: ${valor}`} onClick={aoClicar}>
      <span className="kmarcos-stat-rotulo">{rotulo}</span>
      <span className="kmarcos-stat-valor">{valor}</span>
    </button>
  );
  return (
    <div className="kmarcos-stats" role="group" aria-label="Filtrar o quadro">
      <div className="kmarcos-stat kmarcos-stat-total">
        <span className="kmarcos-stat-rotulo">Total</span>
        <span className="kmarcos-stat-valor">{n.total}</span>
      </div>
      {bloco("No prazo", n.noPrazo, "kmarcos-stat-ok", estado.status === "ok",
        () => mudar({ status: estado.status === "ok" ? "" : "ok" }), "No prazo")}
      {bloco("Atrasados", n.atrasados, "kmarcos-stat-atrasado", estado.status === "atrasado",
        () => mudar({ status: estado.status === "atrasado" ? "" : "atrasado" }), "Atrasados")}
      {bloco("Parados", n.parados, "kmarcos-stat-parado", estado.parado, () => mudar({ parado: !estado.parado }), "Parados")}
      {FLAGS.map((f) => bloco(
        <><IconeFlag tamanho={9} />{f.replace(" Flag", "")}</>,
        n.flags[f], `kmarcos-stat-flag kmarcos-flag-${classeFlag(f)}`, estado.flag === f,
        () => mudar({ flag: estado.flag === f ? "" : f }), f,
      ))}
    </div>
  );
}

export function QuadroMarcos({ clientes, hoje, aoAbrir }: {
  clientes: readonly ClienteMarcos[]; hoje: Date; aoAbrir: (c: ClienteMarcos) => void;
}) {
  const { marcos, info } = regrasMarcos();
  const etapas: Etapa[] = [...marcos, "concluido"];
  return (
    <div className="kmarcos-board">
      {etapas.map((etapa) => {
        const doMarco = clientesDaEtapa(clientes, etapa);
        const dados = etapa === "concluido" ? undefined : info[etapa];
        const sub = `${dados ? `${dados.nome} · ` : ""}${somaPlacas(doMarco)} placas`;
        return (
          <section key={etapa} className="kmarcos-coluna" aria-label={etapa === "concluido" ? "Concluídos" : ETAPA_ROTULO[etapa]}>
            <div className="kmarcos-coluna-cabecalho">
              <div className="kmarcos-coluna-linha">
                <h2 className="kmarcos-coluna-titulo">{etapa === "concluido" ? "Concluídos" : ETAPA_ROTULO[etapa]}</h2>
                <span className="kmarcos-coluna-contagem" title={`${doMarco.length} ${doMarco.length === 1 ? "cliente" : "clientes"}`}>
                  {doMarco.length}
                </span>
              </div>
              <div className="kmarcos-coluna-sub" title={sub}>{sub}</div>
            </div>
            <div className="kmarcos-coluna-cards">
              {!doMarco.length && (
                <div className="kmarcos-vazio">
                  {etapa === "concluido" ? "Nenhum cliente com os marcos concluídos" : "Nenhum cliente neste marco"}
                </div>
              )}
              {doMarco.map((c) => <CardMarcos key={c.id} c={c} hoje={hoje} aoAbrir={aoAbrir} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}
