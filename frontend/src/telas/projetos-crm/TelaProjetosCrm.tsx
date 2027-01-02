import { useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { CartaoKpi } from "../../componentes/Cartoes";
import { Dica } from "../../componentes/Dica";
import { EstadoVazio } from "../../componentes/EstadoVazio";
import { BarraFiltros, BuscaFiltro, SelectFiltro } from "../../componentes/Filtros";
import { buscarNomesResponsaveis, opcoesDistintas, podeOperar } from "../../responsaveis";
import { CardProjeto } from "./CardProjeto";
import {
  contarKpis, faseDoProjeto, filtrarProjetos, FILTROS_VAZIOS, OPCOES_ALERTA, OPCOES_STATUS, responsavelDoProjeto,
  type ClienteEscolha, type FiltrosProjetos, type Projeto, type RespostaProjetos,
} from "./dados";
import { ModalEscolherCliente } from "./ModalEscolherCliente";
import { abrirModalNovoProjeto } from "../ficha/projetos/ModalNovoProjeto";
import { abrirProjetoNaFicha } from "../ficha/tela/estadoFicha";
import { IconeMais } from "../../componentes/Botao";

// CRM → Projetos (React desde 2026-12-17; antes static/js/crm.js): todos os
// projetos de todos os clientes, com KPIs do que está filtrado. Clicar no
// cartão abre a Ficha na aba Projetos com o projeto aberto (sem modal de
// detalhe duplicado). "+ Novo projeto": escolher o cliente (React) e depois o
// modal "Novo projeto" (o mesmo da Ficha).

// Filtros guardados enquanto a página está aberta (como os selects antigos).
let filtrosGuardados: FiltrosProjetos = { ...FILTROS_VAZIOS };

export function TelaProjetosCrm() {
  const [projetos, setProjetos] = useState<Projeto[] | null>(null);
  const [diasSemMov, setDiasSemMov] = useState(15);
  const [erro, setErro] = useState("");
  const [filtros, setFiltros] = useState<FiltrosProjetos>(filtrosGuardados);
  const [nomesCs, setNomesCs] = useState<string[]>([]);
  const [nomesComercial, setNomesComercial] = useState<string[]>([]);
  const [escolhendo, setEscolhendo] = useState(false);

  useEffect(() => { filtrosGuardados = filtros; }, [filtros]);

  useEffect(() => {
    let vivo = true;
    api<RespostaProjetos>("/api/projetos")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Erro ao carregar projetos.");
        setProjetos(r.projetos || []);
        setDiasSemMov(r.dias_sem_movimentacao || 15);
      })
      .catch((e) => vivo && setErro(`Erro ao carregar projetos: ${e instanceof ErroApi || e instanceof Error ? e.message : String(e)}`));
    buscarNomesResponsaveis("cs").then((n) => vivo && setNomesCs(n));
    buscarNomesResponsaveis("comercial").then((n) => vivo && setNomesComercial(n));
    return () => { vivo = false; };
  }, []);

  const lista = useMemo(() => projetos || [], [projetos]);
  const filtrados = useMemo(() => filtrarProjetos(lista, filtros), [lista, filtros]);
  const kpis = contarKpis(filtrados);
  const mudar = (campo: keyof FiltrosProjetos) => (valor: string) => setFiltros((f) => ({ ...f, [campo]: valor }));
  const comAtual = (opcoes: string[], atual: string) => (atual && !opcoes.includes(atual) ? [...opcoes, atual] : opcoes);

  const abrir = (p: Projeto) => { if (p.cliente) abrirProjetoNaFicha(p); };
  const escolher = (c: ClienteEscolha) => {
    setEscolhendo(false);
    abrirModalNovoProjeto(c, (projeto, cliente) => abrir({ ...projeto, cliente: cliente as ClienteEscolha }));
  };

  return (
    <>
      <div className="churn-conteudo">
        <BarraFiltros acoes={podeOperar() && (
          <>
            <button type="button" className="btn-primary" onClick={() => setEscolhendo(true)}><IconeMais />Novo projeto</button>
          </>
        )}>
          <BuscaFiltro rotulo="Busca" placeholder="Projeto ou cliente..." valor={filtros.busca}
            aoMudar={mudar("busca")} />
          <SelectFiltro rotulo="Fase do cliente" valor={filtros.fase} aoMudar={mudar("fase")} placeholder="Todas"
            opcoes={comAtual(opcoesDistintas(lista.map(faseDoProjeto)), filtros.fase)} />
          <SelectFiltro rotulo="CSM" valor={filtros.csm} aoMudar={mudar("csm")} placeholder="Todos"
            opcoes={comAtual(opcoesDistintas(lista.map(responsavelDoProjeto), nomesCs), filtros.csm)} />
          <SelectFiltro rotulo="Comercial" valor={filtros.comercial} aoMudar={mudar("comercial")} placeholder="Todos"
            opcoes={comAtual(opcoesDistintas(lista.map((p) => p.cliente?.vendedor), nomesComercial), filtros.comercial)} />
          <SelectFiltro rotulo="Status" valor={filtros.status} aoMudar={mudar("status")} placeholder="Todos"
            opcoes={[...OPCOES_STATUS, { grupo: "Alertas", opcoes: OPCOES_ALERTA }]} />
        </BarraFiltros>
        {erro && <p className="feed-erro" role="status">{erro}</p>}
        <div className="churn-kpis proj-crm-kpis">
          <CartaoKpi rotulo="Projetos filtrados" valor={projetos ? kpis.total : "–"} cor="var(--crm-info-text)" />
          <CartaoKpi rotulo="Em andamento" valor={projetos ? kpis.andamento : "–"} cor="var(--crm-marca-text)" />
          <CartaoKpi rotulo="Paralisados" valor={projetos ? kpis.paralisados : "–"} cor="var(--crm-atencao-text)" corValor="var(--crm-atencao-numero)" />
          <CartaoKpi rotulo="Concluídos" valor={projetos ? kpis.concluidos : "–"} cor="var(--crm-sucesso-text)" />
          <CartaoKpi rotulo="Sem movimentação" valor={projetos ? kpis.semMovimentacao : "–"} cor="var(--crm-perigo-text)"
            info={<Dica rotulo="Sobre sem movimentação">Projetos ativos sem nenhuma mudança há mais de {diasSemMov} dias.</Dica>} />
          <CartaoKpi rotulo="Prazo vencido" valor={projetos ? kpis.vencidos : "–"} cor="var(--crm-perigo-text)" />
        </div>
        <div className="proj-grade">
          {!projetos ? (!erro && <p className="placeholder">Carregando...</p>)
            : !filtrados.length ? (
              <div className="ficha-painel proj-crm-vazio">
                {lista.length
                  ? <EstadoVazio titulo="Nenhum projeto com esses filtros" texto="Mude ou limpe os filtros." />
                  : <EstadoVazio titulo="Nenhum projeto cadastrado" texto="Use “Novo projeto” ou a aba Projetos da Ficha do cliente." />}
              </div>
            ) : filtrados.map((p) => <CardProjeto key={p.id} projeto={p} aoAbrir={abrir} />)}
        </div>
      </div>
      {escolhendo && <ModalEscolherCliente aoEscolher={escolher} aoFechar={() => setEscolhendo(false)} />}
    </>
  );
}
