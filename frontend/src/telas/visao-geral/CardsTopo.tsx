import { Botao } from "../../componentes/Botao";
import { Card, LinkCard } from "../../componentes/Card";
import { Tag } from "../../componentes/Tag";
import { tagDaFlag } from "../../statusTag";
import type { AcoesVisaoGeral, ContatoVM, FlagVM, MarcosVM, MigracaoVM } from "./tipos";

// Cards do topo da Visão Geral: flag aberta, contatos essenciais e progresso.

export function CardFlag({ flag, acoes }: { flag: FlagVM; acoes: AcoesVisaoGeral }) {
  if (flag.tipo === "historico") {
    return (
      <p className="vg-flag-historico">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 22V4" /><path d="M4 4h12l-2 4 2 4H4" /></svg>
        <span>{flag.texto}</span>
        <LinkCard aoClicar={acoes.abrirListaFlags}>ver</LinkCard>
      </p>
    );
  }
  const tag = tagDaFlag(flag.nivel);
  return (
    <Card rotulo={`Flag aberta: ${tag.texto} · ${flag.titulo}`} className={`vg-flag vg-flag-${flag.nivel}`}
      titulo={<><Tag {...tag} />{flag.titulo}</>}
      direita={flag.status}
      rodape={
        <>
          <span className="vg-flag-responsavel">Responsável: {flag.responsavel || "—"}</span>
          <span className="vg-flag-acoes">
            {flag.qtdHistorico > 1 ? (
              <Botao papel="ghost" tamanho="sm" onClick={acoes.abrirListaFlags}>Histórico ({flag.qtdHistorico})</Botao>
            ) : null}
            <Botao papel="secondary" tamanho="sm" onClick={acoes.abrirTratativa}>Ver tratativa</Botao>
          </span>
        </>
      }>
      <p className="vg-flag-problema">{flag.problema}</p>
    </Card>
  );
}

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

export function CardContatos({ contatos, iconeWhatsapp, icones }: {
  contatos: ContatoVM[]; iconeWhatsapp: string; icones: Record<ContatoVM["icone"], string>;
}) {
  const preenchidos = contatos.filter((c) => c.valor).length;
  const canais = `${preenchidos} canal${preenchidos === 1 ? "" : "is"} vinculado${preenchidos === 1 ? "" : "s"}`;
  return (
    <Card titulo="Contatos essenciais da conta" direita={canais} className="vg-contatos">
      <div className="vg-contatos-grade">
        {contatos.map((c) => (
          <div key={c.chave} className="vg-contato">
            <span className={`vg-contato-avatar ficha-contato-avatar-${c.valor ? c.accent : "cinza"}`} aria-hidden="true">
              {c.valor ? iniciais(c.valor) : <span className="vg-contato-icone" dangerouslySetInnerHTML={{ __html: icones[c.icone] ?? "" }} />}
            </span>
            <span className="vg-contato-textos">
              <span className="vg-contato-rotulo">{c.rotulo}</span>
              <span className={`vg-contato-nome${c.valor ? "" : " vazio"}`} title={c.valor || undefined}>{c.valor || c.vazio}</span>
              {c.detalhe ? <span className="vg-contato-detalhe">{c.detalhe}</span> : null}
            </span>
            {c.whatsappUrl ? (
              <a className="vg-contato-wpp" href={c.whatsappUrl} target="_blank" rel="noopener"
                title="Abrir conversa no WhatsApp" aria-label={`WhatsApp: ${c.rotulo}`}
                dangerouslySetInnerHTML={{ __html: iconeWhatsapp }} />
            ) : null}
          </div>
        ))}
      </div>
    </Card>
  );
}

export function CardProgresso({ marcos, migracao, acoes }: {
  marcos: MarcosVM | null; migracao: MigracaoVM | null; acoes: AcoesVisaoGeral;
}) {
  if (!marcos && !migracao) return null;
  return (
    <Card titulo="Progresso" className="vg-progresso">
      {marcos ? <BlocoMarcos marcos={marcos} acoes={acoes} /> : null}
      {migracao ? <BlocoMigracao migracao={migracao} /> : null}
    </Card>
  );
}

function BlocoMarcos({ marcos, acoes }: { marcos: MarcosVM; acoes: AcoesVisaoGeral }) {
  const total = marcos.etapas.length;
  const contagem = `${marcos.concluido ? total : Math.max(marcos.idxAtual, 0) + 1} de ${total}`;
  return (
    <div className="cartao-secao">
      <div className="cartao-secao-topo">
        <span className="cartao-secao-titulo">Marcos</span>
        <span className="cartao-secao-direita">{contagem}</span>
      </div>
      <div className="vg-marcos-barra" role="img" aria-label={`Marcos: ${contagem}. ${marcos.texto}`}>
        {marcos.etapas.map((e, i) => {
          const classe = i < marcos.idxAtual ? " feito" : i === marcos.idxAtual ? (marcos.atrasado ? " atual atrasado" : " atual") : "";
          return <span key={e.chave} className={`vg-marcos-seg${classe}`} title={e.nome} />;
        })}
      </div>
      <div className="vg-marcos-linha">
        <span className={marcos.atrasado ? "atrasado" : undefined}>{marcos.texto}</span>
        <LinkCard aoClicar={acoes.abrirOnboarding}>Abrir →</LinkCard>
      </div>
    </div>
  );
}

function BlocoMigracao({ migracao }: { migracao: MigracaoVM }) {
  const idx = migracao.etapas.findIndex((e) => e.chave === migracao.atual);
  return (
    <div className="cartao-secao">
      <div className="cartao-secao-topo">
        <span className="cartao-secao-titulo">Migração</span>
        {migracao.pct ? <span className="cartao-secao-direita">{migracao.pct}%</span> : null}
      </div>
      <div className="stepper">
        {migracao.etapas.map((e, i) => (
          <div key={e.chave} className={`stepper-etapa${idx > -1 && i < idx ? " concluida" : ""}${i === idx ? " ativa" : ""}`}>
            <div className="stepper-bolha">{i + 1}</div>
            <div className="stepper-nome">{e.rotulo}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
