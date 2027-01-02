import type { MouseEvent } from "react";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import type { OpcoesPaginacao } from "../../componentes/tabela/Paginacao";
import { BotaoContato } from "../contatos/BotaoContato";
import { abrirDetalhesTarefa, abrirModalTarefa, concluirRapido } from "../../tarefas/acoes";
import { MenuPrazo } from "../../tarefas/MenuPrazo";
import { TarefaCard } from "../../tarefas/TarefaCard";
import type { Tarefa } from "../../tarefas/tipos";
import {
  colunaContato, colunaUrs, compararTempo, faseEPapel, selos, textoUrgencia, valorContato, type LinhaCarteira,
} from "./dados";
import { abrirCaminhoApp, abrirOcorrenciaFlag } from "../../acoesApp";
import { IconeMais } from "../../componentes/Botao";
import { Tag } from "../../componentes/Tag";
import { tagDaFlag } from "../../statusTag";

// Tabela da Minha carteira (2026-12-14), na Tabela padrão do sistema:
// Urgência | Cliente | Último contato | Health | URs 30d | Atenção. Todas
// menos Atenção ordenam ao clicar no cabeçalho (2026-12-14: tabela única
// paginada; Urgência = posição fixa no ranking da carteira inteira, todos
// com posição, inclusive nota 0; empate pelo Tempo). Clicar na linha expande
// (minhas tarefas do cliente, flag, último contato, Ficha). As ações
// ("+ Tarefa" e contato) ficam à direita da coluna Atenção e aparecem no
// hover, no foco do teclado e no toque (CSS).

const parar = (e: MouseEvent) => e.stopPropagation();

export function TabelaCarteira({ linhas, ranking, tarefasPorCliente, hoje, ordem, aoOrdenar, aoMudar, aoVerNaSemana, paginacao, rodape }: {
  linhas: LinhaCarteira[];
  ranking: Map<number, number>; // cliente_id -> posição de urgência
  tarefasPorCliente: Map<number, Tarefa[]>;
  hoje: string;
  ordem: OrdemTabela | null;
  aoOrdenar: (o: OrdemTabela) => void;
  paginacao?: OpcoesPaginacao;
  aoMudar: () => void;
  // Selo "tarefa atrasada / tarefa hoje": abre a Semana com o cliente em destaque.
  aoVerNaSemana?: (clienteId: number) => void;
  rodape?: React.ReactNode;
}) {
  const colunas: Coluna<LinhaCarteira>[] = [
    {
      id: "urgencia", rotulo: "Urgência", className: "carteira-col-urgencia", valor: (l) => ranking.get(l.cliente_id) ?? null,
      celula: (l) => {
        const pos = ranking.get(l.cliente_id);
        return pos ? <span className="carteira-posicao" title={textoUrgencia(l)}>{pos}º</span> : <span className="tom-cinza">—</span>;
      },
    },
    {
      id: "cliente", rotulo: "Cliente", className: "carteira-col-cliente", valor: (l) => l.cliente,
      celula: (l) => (
        <>
          <button type="button" className="fazer-hoje-cliente carteira-nome" onClick={(e) => { parar(e); abrirCaminhoApp(`/cliente/${l.idcentral}`); }}>
            {l.cliente}
          </button>
          <span className="carteira-fase">{faseEPapel(l)}</span>
        </>
      ),
    },
    {
      id: "contato", rotulo: "Último contato", className: "carteira-col-contato", sentidoInicial: "desc", valor: valorContato,
      celula: (l) => { const c = colunaContato(l.contato); return <span className={`carteira-tom tom-${c.tom}`}>{c.texto}</span>; },
    },
    {
      id: "health", rotulo: "Health", num: true, className: "carteira-col-health", valor: (l) => l.health?.score ?? null,
      celula: (l) => (l.health ? <span className={`carteira-health-selo cor-${l.health.cor}`}>{l.health.score}</span> : <span className="tom-cinza">—</span>),
    },
    {
      id: "urs", rotulo: "URs 30d", num: true, className: "carteira-col-urs", valor: (l) => l.urs_pct,
      celula: (l) => { const u = colunaUrs(l.urs_pct); return <span className={`carteira-tom tom-${u.tom}`}>{u.texto}</span>; },
    },
    {
      id: "atencao", rotulo: "Atenção", ordenavel: false, className: "carteira-col-atencao",
      celula: (l) => <CelulaAtencao linha={l} aoMudar={aoMudar} aoVerNaSemana={aoVerNaSemana} />,
    },
  ];

  return (
    <>
      <Tabela linhas={linhas} colunas={colunas} chave={(l) => String(l.cliente_id)} ordem={ordem} aoOrdenar={aoOrdenar}
        desempate={compararTempo} paginacao={paginacao} detalhe={(l) => <Detalhe linha={l} tarefas={tarefasPorCliente.get(l.cliente_id) ?? []} hoje={hoje} aoMudar={aoMudar} />}
        rotuloDetalhe={(l) => l.cliente} expandirAoClicar idBase="carteira" className="carteira-tabela"
        classeLinha={(l) => (l.atencao ? undefined : "carteira-sem-excecao")} vazio="Nenhum cliente neste filtro." />
      {rodape}
    </>
  );
}

// Selos das exceções + ações (à direita) + formulário curto na própria célula.
const SELOS_DE_TAREFA = new Set(["atrasada", "hoje", "urgente"]);

function CelulaAtencao({ linha: l, aoMudar, aoVerNaSemana }: {
  linha: LinhaCarteira; aoMudar: () => void; aoVerNaSemana?: (clienteId: number) => void;
}) {
  const lista = selos(l);
  return (
    <div className="carteira-atencao">
      <div className="carteira-atencao-topo">
        <span className="carteira-selos">
          {lista.length
            ? lista.map((s) => (s.tag ? <Tag key={s.chave} {...s.tag} /> : SELOS_DE_TAREFA.has(s.chave) && aoVerNaSemana
              ? <button key={s.chave} type="button" className={`carteira-selo selo-${s.gravidade} carteira-selo-link`}
                  title="Ver na Semana" onClick={(e) => { parar(e); aoVerNaSemana(l.cliente_id); }}>{s.texto}</button>
              : <span key={s.chave} className={`carteira-selo selo-${s.gravidade}`}>{s.texto}</span>))
            : !l.atencao && <span className="carteira-em-dia">em dia</span>}
        </span>
        <span className="carteira-acoes" onClick={parar}>
          {/* Modal completo (Nova tarefa) com o cliente fixo, a pedido da
              usuária (2026-12-14) — não o formulário curto na linha. */}
          {!l.cancelado && (
            <button type="button" className="btn-secondary btn-sm" aria-haspopup="dialog"
              aria-label={`Nova tarefa para ${l.cliente}`}
              onClick={() => abrirModalTarefa({ clienteId: l.cliente_id, clienteNome: l.cliente, aoSalvar: aoMudar })}><IconeMais />Tarefa</button>
          )}
          {l.contato && <BotaoContato item={l.contato} aoMudar={aoMudar} />}
        </span>
      </div>
    </div>
  );
}

function Detalhe({ linha: l, tarefas, hoje, aoMudar }: { linha: LinhaCarteira; tarefas: Tarefa[]; hoje: string; aoMudar: () => void }) {
  const c = l.contato;
  return (
    <div className="carteira-detalhe">
      {tarefas.length ? (
        <ul className="carteira-tarefas">
          {tarefas.map((t) => (
            <li key={t.id} className="carteira-tarefa">
              <TarefaCard tarefa={t} compacto mostrarCheckbox hoje={hoje}
                onAlternar={(x) => { void concluirRapido(x); }}
                onAbrir={(x) => abrirDetalhesTarefa(x)} />
              <MenuPrazo tarefa={t} hoje={hoje} />
            </li>
          ))}
        </ul>
      ) : <p className="carteira-vazio">Nenhuma tarefa aberta sua neste cliente.</p>}
      <div className="carteira-detalhe-rodape">
        {l.flag && (
          <button type="button" className="btn-ghost btn-sm" onClick={() => abrirOcorrenciaFlag(l.flag!.id, { aoMudar })}>
            {tagDaFlag(l.flag.nivel).texto} aberta há {l.flag.dias}d · abrir
          </button>
        )}
        {c && (
          <span className="carteira-ultimo-contato">
            {c.ultimo_contato
              ? `Último contato: ${c.dias === 0 ? "hoje" : `há ${c.dias}d`}${c.ultimo_por ? ` por ${c.ultimo_por}` : ""}${c.ultima_nota ? ` — “${c.ultima_nota}”` : ""}`
              : "Nunca contatado"}
          </span>
        )}
        {l.churn_pendente && (
          <button type="button" className="btn-ghost btn-sm" onClick={() => abrirCaminhoApp(`/cliente/${l.idcentral}/churn`)}>Completar churn</button>
        )}
        <button type="button" className="btn-ghost btn-sm" onClick={() => abrirCaminhoApp(`/cliente/${l.idcentral}`)}>Abrir Ficha</button>
      </div>
    </div>
  );
}
