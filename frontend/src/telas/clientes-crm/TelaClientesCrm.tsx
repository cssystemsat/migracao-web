import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { BarraFiltros, CampoFiltro, SelectFiltro, type OpcaoSelect } from "../../componentes/Filtros";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { buscarNomesResponsaveis, limparCacheResponsaveis, opcoesDistintas, podeOperar } from "../../responsaveis";
import {
  boletoNumero, boletoTexto, dataBr, emImplantacao, ETAPAS, etapaExibida, FILTRO_SEM_CSM, FILTRO_SEM_VENDEDOR,
  filtrarClientes, FILTROS_VAZIOS, ordemEtapa, responsavelExibido, rotuloEtapa,
  type ClienteCrm, type FiltrosClientes,
} from "./dados";

// CRM → Clientes (React desde 2026-12-17; antes static/js/crm.js). Todos os
// clientes ativos (quem está em churn fica na página Churn), com os filtros na
// barra antiga, a Tabela padrão e, só para admin, o modo "Transferir
// responsável" (checkbox por linha). Peças que seguem no JS antigo, chamadas
// pelo window: modal de novo cliente, modal de transferência e a Ficha.

declare global {
  interface Window {
    irParaFicha?: (idcentral: string) => void;
    abrirModalNovoCliente?: (estagio: string) => void;
    abrirTransferirCarteira?: (opcoes: { tipo: string; clienteIds: number[]; aoConcluir?: () => void }) => void;
    // Recarrega a lista mantendo filtros (o JS antigo chama depois de salvar
    // o modal de cliente: recarregarListaClientesTelaAtual).
    recarregarClientesCrm?: () => void;
    // Abas da Ficha conhecidas sem esperar a API (ficha.js, abasFichaConhecidas).
    guardarClientesCrmCache?: (lista: ClienteCrm[]) => void;
  }
}

type Resposta = { ok: boolean; error?: string; clientes?: ClienteCrm[] };

// Filtros ficam guardados enquanto a página está aberta (como os selects
// antigos, que ficavam na tela escondida).
let filtrosGuardados: FiltrosClientes = { ...FILTROS_VAZIOS };

const ehAdmin = () => (document.body.dataset.usuarioPerfil || "adm") === "adm";

// IdCentral numérico ordena como número ("9" antes de "10").
const valorIdcentral = (c: ClienteCrm) => {
  const t = (c.idcentral || "").trim();
  return /^\d+$/.test(t) ? Number(t) : t;
};

const COLUNAS: Coluna<ClienteCrm>[] = [
  { id: "cliente", rotulo: "Cliente", valor: (c) => c.cliente, celula: (c) => c.cliente || "—" },
  { id: "idcentral", rotulo: "IdCentral", valor: valorIdcentral, celula: (c) => c.idcentral || "—" },
  { id: "data_entrada", rotulo: "Data de entrada", valor: (c) => c.data_entrada, celula: (c) => dataBr(c.data_entrada) || "—" },
  { id: "responsavel", rotulo: "Responsável", valor: responsavelExibido, celula: (c) => responsavelExibido(c) || "—" },
  { id: "vendedor", rotulo: "Comercial responsável", valor: (c) => c.vendedor, celula: (c) => c.vendedor || "—" },
  {
    id: "etapa", rotulo: "Etapa atual", valor: ordemEtapa,
    celula: (c) => <span className={`tag-resumo tag-estagio-${etapaExibida(c)}`}>{rotuloEtapa(c)}</span>,
  },
  { id: "estado", rotulo: "Estado", valor: (c) => c.estado, celula: (c) => c.estado || "—" },
  { id: "boleto", rotulo: "Boleto", valor: boletoNumero, celula: (c) => boletoTexto(c) || "—" },
];

function mensagemDeErro(e: unknown) {
  return e instanceof ErroApi || e instanceof Error ? e.message : String(e);
}

// Valor escolhido que não está nas opções (ex.: veio do Dashboard) entra como opção.
function comAtual(opcoes: OpcaoSelect[], atual: string, rotulo?: string): OpcaoSelect[] {
  if (!atual || opcoes.some((o) => (typeof o === "string" ? o : o.valor) === atual)) return opcoes;
  return [...opcoes, rotulo ? { valor: atual, rotulo } : atual];
}

type Props = { filtrosIniciais?: Partial<FiltrosClientes> | null };

export function TelaClientesCrm({ filtrosIniciais }: Props) {
  const [clientes, setClientes] = useState<ClienteCrm[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [filtros, setFiltros] = useState<FiltrosClientes>(() =>
    (filtrosIniciais ? { ...FILTROS_VAZIOS, ...filtrosIniciais } : filtrosGuardados));
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null); // sem coluna = ordem da API
  const [nomesCs, setNomesCs] = useState<string[]>([]);
  const [nomesComercial, setNomesComercial] = useState<string[]>([]);
  const [modoTransferir, setModoTransferir] = useState(false);
  const [marcados, setMarcados] = useState<Map<string, ClienteCrm>>(new Map());
  const admin = ehAdmin();

  useEffect(() => { filtrosGuardados = filtros; }, [filtros]);

  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);
  useEffect(() => {
    window.recarregarClientesCrm = recarregar;
    return () => { if (window.recarregarClientesCrm === recarregar) delete window.recarregarClientesCrm; };
  }, [recarregar]);

  useEffect(() => {
    let vivo = true;
    api<Resposta>("/api/clientes")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar clientes.");
        const ativos = (r.clientes || []).filter((c) => !c.em_churn);
        setClientes(ativos);
        setErro("");
        window.guardarClientesCrmCache?.(ativos);
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e)))
      .finally(() => vivo && setCarregando(false));
    // Quem tem carteira (ou já teve) entra no filtro mesmo sem cliente na lista.
    buscarNomesResponsaveis("cs").then((n) => vivo && setNomesCs(n));
    buscarNomesResponsaveis("comercial").then((n) => vivo && setNomesComercial(n));
    return () => { vivo = false; };
  }, [tentativa]);

  const filtrados = useMemo(() => filtrarClientes(clientes, filtros), [clientes, filtros]);
  const mudar = (campo: keyof FiltrosClientes) => (valor: string) => setFiltros((f) => ({ ...f, [campo]: valor }));

  const temSemCsm = clientes.some((c) => !c.csm);
  const temSemVendedor = clientes.some((c) => !c.vendedor);
  const opcoesEstado = comAtual(opcoesDistintas(clientes.map((c) => c.estado)), filtros.estado);
  const opcoesCsm = comAtual([
    ...(temSemCsm ? [{ valor: FILTRO_SEM_CSM, rotulo: "Sem CSM" }] : []),
    ...opcoesDistintas(clientes.map(responsavelExibido), nomesCs),
  ], filtros.csm, filtros.csm === FILTRO_SEM_CSM ? "Sem CSM" : undefined);
  const opcoesVendedor = comAtual([
    ...(temSemVendedor ? [{ valor: FILTRO_SEM_VENDEDOR, rotulo: "Sem comercial" }] : []),
    ...opcoesDistintas(clientes.map((c) => c.vendedor), nomesComercial),
  ], filtros.vendedor, filtros.vendedor === FILTRO_SEM_VENDEDOR ? "Sem comercial" : undefined);

  const alternarModo = () => {
    setModoTransferir((m) => !m);
    setMarcados(new Map()); // ligar ou desligar começa sem seleção
  };

  const alternarMarcado = (c: ClienteCrm, marcado: boolean) => setMarcados((atual) => {
    const novo = new Map(atual);
    if (marcado) novo.set(String(c.id), c); else novo.delete(String(c.id));
    return novo;
  });

  const transferir = () => {
    const lista = [...marcados.values()];
    window.abrirTransferirCarteira?.({
      // Pré-marca implantador se todos estão em implantação (a coluna mostra o implantador).
      tipo: lista.every(emImplantacao) ? "implantador" : "csm",
      clienteIds: lista.map((c) => c.id),
      aoConcluir: () => {
        setMarcados(new Map());
        limparCacheResponsaveis();
        recarregar();
      },
    });
  };

  if (carregando && !clientes.length) return <p className="placeholder">Carregando clientes…</p>;
  if (erro && !clientes.length) return <p className="placeholder erro">{erro}</p>;

  return (
    <div className="crm-clientes-tela">
      <BarraFiltros className="crm-clientes-filtros">
        <CampoFiltro rotulo="Buscar" className="filtro-busca">
          <input type="search" placeholder="Nome ou IdCentral..." value={filtros.busca}
            onChange={(e) => mudar("busca")(e.target.value)} />
        </CampoFiltro>
        <CampoFiltro rotulo="Etapa">
          <SelectFiltro valor={filtros.etapa} aoMudar={mudar("etapa")} placeholder="Todas as etapas"
            opcoes={ETAPAS.map((e) => ({ valor: e.valor, rotulo: e.rotulo }))} />
        </CampoFiltro>
        <CampoFiltro rotulo="Estado">
          <SelectFiltro valor={filtros.estado} aoMudar={mudar("estado")} placeholder="Todos os estados" opcoes={opcoesEstado} />
        </CampoFiltro>
        <CampoFiltro rotulo="CS">
          <SelectFiltro valor={filtros.csm} aoMudar={mudar("csm")} placeholder="Todos os responsáveis" opcoes={opcoesCsm} />
        </CampoFiltro>
        <CampoFiltro rotulo="Comercial">
          <SelectFiltro valor={filtros.vendedor} aoMudar={mudar("vendedor")} placeholder="Todos os comerciais" opcoes={opcoesVendedor} />
        </CampoFiltro>
        <div className="filtros-acoes">
          {admin && (
            <button type="button" className={`btn-icone crm-clientes-transferir-modo${modoTransferir ? " ativo" : ""}`}
              title="Transferir responsável" aria-label="Transferir responsável" aria-pressed={modoTransferir}
              onClick={alternarModo}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 4 3 8l4 4" /><path d="M3 8h14" /><path d="m17 20 4-4-4-4" /><path d="M21 16H7" />
              </svg>
            </button>
          )}
          {admin && marcados.size > 0 && (
            <button type="button" className="btn-secondary" onClick={transferir}>
              Transferir responsável ({marcados.size})
            </button>
          )}
          {podeOperar() && (
            <button type="button" className="btn-primary crm-clientes-adicionar"
              onClick={() => window.abrirModalNovoCliente?.(filtros.etapa || "onboarding")}>
              + Adicionar cliente
            </button>
          )}
        </div>
      </BarraFiltros>
      {erro && <p className="placeholder erro">{erro}</p>}
      <Tabela
        linhas={filtrados}
        colunas={COLUNAS}
        chave={(c) => String(c.id)}
        ordem={ordem}
        aoOrdenar={setOrdem}
        aoClicarLinha={(c) => c.idcentral && window.irParaFicha?.(c.idcentral)}
        tituloLinha="Abrir a ficha do cliente"
        selecao={admin && modoTransferir ? {
          marcados: new Set(marcados.keys()),
          aoAlternar: alternarMarcado,
          rotulo: (c) => `Selecionar ${c.cliente || c.idcentral || "cliente"} para transferir responsável`,
        } : undefined}
        contagem={`${filtrados.length} de ${clientes.length} clientes`}
        className="crm-clientes-lista"
        vazio="Nenhum cliente encontrado com esses filtros."
      />
    </div>
  );
}
