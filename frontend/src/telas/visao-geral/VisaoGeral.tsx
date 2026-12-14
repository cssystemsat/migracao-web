import { SecaoEvolucao } from "../evolucao-ficha/SecaoEvolucao";
import { CardChamados, CardDadosCadastrais, CardHealth, CardNps, CardOperacional, CardUrs } from "./CardsDados";
import { PainelTarefas } from "../../tarefas/PainelTarefas";
import { CardRadar } from "../radar/CardRadar";
import { CardContatos, CardFlag, CardProgresso } from "./CardsTopo";
import type { PropsVisaoGeral } from "./tipos";

// Visão Geral da Ficha (2026-12-08): todos os cards no componente Card
// (componentes/Card.tsx). Ordem: flag · contatos · progresso · duas colunas
// (Tarefas, Chamados, NPS, Radar | Health, URs, Dados cadastrais, Operacional) ·
// Evolução. O card Tarefas usa o módulo de tarefas React (frontend/src/tarefas/).
export function VisaoGeral(p: PropsVisaoGeral) {
  return (
    <div className="vg">
      {p.flag ? <CardFlag flag={p.flag} acoes={p.acoes} /> : null}
      <CardContatos contatos={p.contatos} iconeWhatsapp={p.iconeWhatsapp} icones={p.iconesContato} />
      <CardProgresso marcos={p.marcos} migracao={p.migracao} acoes={p.acoes} />
      <div className="vg-colunas">
        <div className="vg-coluna">
          <PainelTarefas modo="ficha" clienteId={p.clienteId} clienteNome={p.clienteNome} />
          <CardChamados estado={p.chamados} />
          <CardNps estado={p.wootric} />
          <CardRadar clienteId={p.clienteId} />
        </div>
        <div className="vg-coluna">
          {p.health !== undefined ? <CardHealth estado={p.health} /> : null}
          {p.urs !== undefined ? (
            <CardUrs estado={p.urs} crescimento={p.ursCrescimento} periodo={p.periodoUrs}
              aoTrocarPeriodo={p.acoes.trocarPeriodoUrs} />
          ) : null}
          <CardDadosCadastrais grupos={p.dadosCadastrais} />
          <CardOperacional indicadores={p.indicadores} />
        </div>
      </div>
      <SecaoEvolucao clienteId={p.clienteId} periodoUrs={p.periodoUrs} recargaHealth={p.recargaHealth} />
    </div>
  );
}
