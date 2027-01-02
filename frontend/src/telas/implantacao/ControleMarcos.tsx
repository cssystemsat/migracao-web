import { useCallback, useEffect, useMemo, useState } from "react";
import { abrirModalImportarClientes } from "./ModalImportarClientes";
import { api, ErroApi } from "../../api";
import { BarraFiltros, BuscaFiltro, CampoFiltro, SelectFiltro } from "../../componentes/Filtros";
import { IconeEngrenagem } from "../../componentes/IconeEngrenagem";
import { Segmentado } from "../../componentes/Segmentado";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { buscarNomesResponsaveis, opcoesDistintas, podeOperar } from "../../responsaveis";
import {
  clientesDoControle, ESTADO_INICIAL, filtrarBoard, moeda, ordemEtapa, rotuloEtapaLista, situacaoImplantacao,
  valorIdcentral, type EstadoControle, type Visao,
} from "./controle";
import { abrirCliente } from "./comum";
import { abrirModalImplantacaoCliente, abrirModalNovoCliente } from "../config-ficha/abrirConfig";
import { BarraNumeros, QuadroMarcos } from "./KanbanMarcos";
import { dataBr, responsavelExibido, type ClienteMarcos } from "./marcos";
import { guardarImplantacaoClientesCache } from "../../casca/listasClientes";
import { useRecarga } from "../../recargas";
import { IconeMais } from "../../componentes/Botao";

// Onboarding → Controle de Marcos (React desde 2026-12-21; antes
// static/js/implantacao.js, mostrarTabelaImplantacaoClientes). Kanban dos 5
// marcos com a barra de números, ou Lista. Seguem no JS antigo, chamados pelo
// window: modal de cliente (novo/editar), importar planilha, a Ficha e a
// linha do tempo (cliente sem IdCentral).

type Resposta = { ok: boolean; error?: string; clientes?: ClienteMarcos[] };

// Filtros, visão e ordem ficam guardados enquanto a página está aberta (como
// as variáveis do implantacao.js antigo).
let estadoGuardado: EstadoControle = { ...ESTADO_INICIAL };
let ordemGuardada: OrdemTabela | null = null;

const mensagemDeErro = (e: unknown) => (e instanceof ErroApi || e instanceof Error ? e.message : String(e));

const traco = (v?: string | null) => (v ? v : "-");

// Coluna "Implantador" (2026-12-09): sempre o implantador, mesmo depois de
// implantado (não cai para o CS atual).
const COLUNAS: Coluna<ClienteMarcos>[] = [
  { id: "idcentral", rotulo: "IdCentral", valor: valorIdcentral, celula: (c) => traco(c.idcentral) },
  { id: "cliente", rotulo: "Cliente", valor: (c) => c.cliente, celula: (c) => traco(c.cliente) },
  { id: "implantacao", rotulo: "Implantação", valor: situacaoImplantacao },
  { id: "data_entrada", rotulo: "Data de entrada", valor: (c) => c.data_entrada, celula: (c) => traco(dataBr(c.data_entrada)) },
  { id: "objetivo", rotulo: "Objetivo", valor: (c) => c.objetivo, celula: (c) => traco(c.objetivo), className: "td-objetivo-implantacao" },
  { id: "valor_contrato", rotulo: "Valor de contrato", valor: (c) => (c.valor_contrato == null ? null : Number(c.valor_contrato)), celula: (c) => moeda(c.valor_contrato) },
  { id: "ultima_acao", rotulo: "Última ação", valor: (c) => c.ultima_acao_data, celula: (c) => traco(c.ultima_acao) },
  { id: "etapa", rotulo: "Etapa", valor: ordemEtapa, celula: rotuloEtapaLista },
  { id: "implantador", rotulo: "Implantador", valor: (c) => c.implantador, celula: (c) => traco(c.implantador) },
];

export function ControleMarcos() {
  const [clientes, setClientes] = useState<ClienteMarcos[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [estado, setEstado] = useState<EstadoControle>(estadoGuardado);
  const [ordem, setOrdem] = useState<OrdemTabela | null>(ordemGuardada);
  const [nomesCs, setNomesCs] = useState<string[]>([]);
  const hoje = useMemo(() => new Date(), [clientes]);
  const operar = podeOperar();

  useEffect(() => { estadoGuardado = estado; }, [estado]);
  useEffect(() => { ordemGuardada = ordem; }, [ordem]);

  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);
  useRecarga("controle-marcos", recarregar);

  useEffect(() => {
    let vivo = true;
    api<Resposta>("/api/clientes")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar.");
        const lista = r.clientes || [];
        setClientes(lista);
        setErro("");
        // Lista completa (inclusive só-Migração e churn): a busca da topbar acha todos.
        guardarImplantacaoClientesCache(lista);
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e)))
      .finally(() => vivo && setCarregando(false));
    buscarNomesResponsaveis("cs").then((n) => vivo && setNomesCs(n));
    return () => { vivo = false; };
  }, [tentativa]);

  const mudar = (parcial: Partial<EstadoControle>) => setEstado((e) => ({ ...e, ...parcial }));
  const doControle = useMemo(() => clientesDoControle(clientes, estado), [clientes, estado]);
  const noBoard = useMemo(() => filtrarBoard(doControle, estado, hoje), [doControle, estado, hoje]);
  // Quem está na lista + quem tem ou já teve carteira; valor escolhido que sumiu continua.
  const noControle = useMemo(() => clientesDoControle(clientes, ESTADO_INICIAL), [clientes]);
  const opcoesResponsavel = opcoesDistintas([...noControle.map(responsavelExibido), estado.responsavel], nomesCs);
  const opcoesCs = opcoesDistintas([...noControle.map((c) => c.csm), estado.cs], nomesCs);

  // 1º clique: crescente; 2º: decrescente; 3º: volta à ordem da API (Última ação).
  const ordenar = (nova: OrdemTabela) => setOrdem((atual) =>
    (atual && atual.campo === nova.campo && atual.sentido === "desc" ? null : nova));

  const excluir = async (c: ClienteMarcos) => {
    if (!window.confirm(`Excluir o cliente "${c.cliente}" da implantação?`)) return;
    try {
      const r = await api<{ ok: boolean; error?: string }>(`/api/clientes/${c.id}`, { method: "DELETE" });
      if (!r.ok) throw new Error(r.error || "Falha ao excluir.");
      recarregar();
    } catch (e) {
      window.alert(`Erro: ${mensagemDeErro(e)}`);
    }
  };

  let corpo;
  if (carregando && !clientes.length) corpo = <p className="placeholder">Carregando clientes em implantação...</p>;
  else if (erro && !clientes.length) corpo = <p className="placeholder erro">Erro: {erro}</p>;
  else if (estado.visao === "kanban") {
    corpo = (
      <div className="kmarcos-wrap">
        <BarraNumeros clientes={doControle} estado={estado} mudar={mudar} hoje={hoje} />
        <QuadroMarcos clientes={noBoard} hoje={hoje} aoAbrir={abrirCliente} />
      </div>
    );
  } else {
    corpo = (
      <Tabela
        linhas={doControle}
        colunas={COLUNAS}
        chave={(c) => String(c.id)}
        ordem={ordem}
        aoOrdenar={ordenar}
        aoClicarLinha={abrirCliente}
        tituloLinha="Abrir a ficha do cliente"
        className="tabela-implantacao-clientes"
        vazio={clientes.some((c) => c.tem_implantacao !== false && !c.em_churn)
          ? "Nenhum cliente encontrado com esse filtro." : "Nenhum cliente em implantação ainda."}
        acao={operar ? (c) => (
          <span className="acoes-credencial">
            <button type="button" className="btn-engrenagem btn-engrenagem-icone" title="Editar cliente"
              aria-label={`Editar ${c.cliente || c.idcentral || "cliente"}`}
              onClick={() => abrirModalImplantacaoCliente(c)}>
              <IconeEngrenagem />
            </button>
            <button type="button" className="btn-engrenagem btn-excluir" title="Excluir cliente"
              aria-label={`Excluir ${c.cliente || c.idcentral || "cliente"}`} onClick={() => excluir(c)}>
              <span aria-hidden="true">🗑</span>
            </button>
          </span>
        ) : undefined}
      />
    );
  }

  return (
    <div className="saida-view">
      <BarraFiltros className="saida-view-toolbar" acoes={operar && (
        <>
          <button type="button" className="btn-primary" onClick={() => abrirModalNovoCliente("onboarding")}>
            <IconeMais />Adicionar cliente
          </button>
          <button type="button" className="btn-secondary" onClick={() => abrirModalImportarClientes(recarregar)}>
            Importar planilha
          </button>
        </>
      )}>
        {/* Só filtra esta tela; a busca da topbar é "ir para o cliente". */}
        <BuscaFiltro rotulo="Filtrar" placeholder="Nome ou IdCentral…" valor={estado.busca}
          aoMudar={(v) => mudar({ busca: v })} />
        <SelectFiltro rotulo="Responsável" valor={estado.responsavel} aoMudar={(v) => mudar({ responsavel: v })} placeholder="Todos"
          opcoes={opcoesResponsavel} />
        {/* Os marcos são do CS, inclusive na implantação. */}
        <SelectFiltro rotulo="CS" valor={estado.cs} aoMudar={(v) => mudar({ cs: v })} placeholder="Todos"
          opcoes={opcoesCs} />
        <CampoFiltro rotulo="Visualização">
          <Segmentado<Visao> rotulo="Visualização" valor={estado.visao} aoMudar={(v) => mudar({ visao: v })}
            opcoes={[{ valor: "kanban", rotulo: "Kanban", icone: "view_kanban" }, { valor: "lista", rotulo: "Lista", icone: "list" }]} />
        </CampoFiltro>
      </BarraFiltros>
      {erro && clientes.length > 0 && <p className="placeholder erro">Erro: {erro}</p>}
      <div className="saida-view-corpo">{corpo}</div>
    </div>
  );
}
