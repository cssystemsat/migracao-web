import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { BarraFiltros, CampoFiltro, SelectFiltro } from "../../componentes/Filtros";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { buscarNomesResponsaveis, limparCacheResponsaveis, opcoesDistintas, podeOperar } from "../../responsaveis";
import { BotaoModoTransferir } from "../clientes-crm/BotaoModoTransferir";
import { emImplantacao, type ClienteCrm } from "../clientes-crm/dados";
import { abrirModalNovoCliente } from "../config-ficha/abrirConfig";
import { abrirTransferirCarteira, irParaFicha } from "../../acoesApp";
import { guardarClientesFaseCache } from "../../casca/listasClientes";
import { useRecarga } from "../../recargas";
import { IconeMais } from "../../componentes/Botao";

// Lista de clientes de uma fase de vida (hoje só Ongoing → Clientes em
// Ongoing). React desde 2026-12-21; antes static/js/implantacao.js
// (carregarClientesFase). Mesmo formato da CRM → Clientes: busca, CS e
// Comercial, a Tabela padrão e, só para admin, o modo "Transferir
// responsável" (checkbox por linha). O cliente entra aqui pelo campo "Fase de vida" do cadastro.

declare global {
  interface Window {
    // Cache da lista no JS antigo (abas da Ficha conhecidas antes da API).
  }
}

export type ClienteFase = ClienteCrm & { momento?: string | null };
export type Fase = "ongoing";

const ROTULO_FASE: Record<Fase, string> = { ongoing: "Ongoing" };

type Filtros = { busca: string; csm: string; vendedor: string };
const FILTROS_VAZIOS: Filtros = { busca: "", csm: "", vendedor: "" };

// Filtros e ordem ficam guardados por fase enquanto a página está aberta.
const guardados: Partial<Record<Fase, { filtros: Filtros; ordem: OrdemTabela | null }>> = {};
const ORDEM_PADRAO: OrdemTabela = { campo: "cliente", sentido: "asc" };

const ehAdmin = () => (document.body.dataset.usuarioPerfil || "adm") === "adm";
const normalizar = (t?: string | null) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function filtrarClientesFase(lista: readonly ClienteFase[], fase: Fase, f: Filtros) {
  const busca = normalizar(f.busca);
  return lista.filter((c) => {
    if (c.estagio !== fase) return false;
    if (f.csm && (c.csm || "") !== f.csm) return false;
    if (f.vendedor && (c.vendedor || "") !== f.vendedor) return false;
    if (busca && !normalizar(`${c.cliente || ""} ${c.idcentral || ""} ${c.estado || ""}`).includes(busca)) return false;
    return true;
  });
}

// IdCentral numérico ordena como número ("9" antes de "10").
const valorIdcentral = (c: ClienteFase) => {
  const t = (c.idcentral || "").trim();
  return /^\d+$/.test(t) ? Number(t) : t;
};

const COLUNAS: Coluna<ClienteFase>[] = [
  { id: "cliente", rotulo: "Cliente", valor: (c) => c.cliente, celula: (c) => c.cliente || "—" },
  { id: "idcentral", rotulo: "IdCentral", valor: valorIdcentral, celula: (c) => c.idcentral || "—" },
  { id: "csm", rotulo: "CS responsável", valor: (c) => c.csm, celula: (c) => c.csm || "—" },
  { id: "vendedor", rotulo: "Comercial responsável", valor: (c) => c.vendedor, celula: (c) => c.vendedor || "—" },
  { id: "momento", rotulo: "Momento", valor: (c) => c.momento, celula: (c) => c.momento || "—" },
];

export function TelaClientesFase({ fase }: { fase: Fase }) {
  const [clientes, setClientes] = useState<ClienteFase[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [filtros, setFiltros] = useState<Filtros>(() => guardados[fase]?.filtros ?? FILTROS_VAZIOS);
  const [ordem, setOrdem] = useState<OrdemTabela | null>(() => guardados[fase]?.ordem ?? ORDEM_PADRAO);
  const [nomesCs, setNomesCs] = useState<string[]>([]);
  const [nomesComercial, setNomesComercial] = useState<string[]>([]);
  const [modoTransferir, setModoTransferir] = useState(false);
  const [marcados, setMarcados] = useState<Map<string, ClienteFase>>(new Map());
  const admin = ehAdmin();
  const rotulo = ROTULO_FASE[fase];

  useEffect(() => { guardados[fase] = { filtros, ordem }; }, [fase, filtros, ordem]);

  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);
  useRecarga("clientes-fase", recarregar);

  useEffect(() => {
    let vivo = true;
    api<{ ok: boolean; error?: string; clientes?: ClienteFase[] }>("/api/clientes")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar clientes.");
        const ativos = (r.clientes || []).filter((c) => !c.em_churn);
        setClientes(ativos);
        setErro("");
        guardarClientesFaseCache(ativos);
      })
      .catch((e) => vivo && setErro(e instanceof ErroApi || e instanceof Error ? e.message : String(e)))
      .finally(() => vivo && setCarregando(false));
    buscarNomesResponsaveis("cs").then((n) => vivo && setNomesCs(n));
    buscarNomesResponsaveis("comercial").then((n) => vivo && setNomesComercial(n));
    return () => { vivo = false; };
  }, [tentativa]);

  const daFase = useMemo(() => clientes.filter((c) => c.estagio === fase), [clientes, fase]);
  const filtrados = useMemo(() => filtrarClientesFase(clientes, fase, filtros), [clientes, fase, filtros]);
  const mudar = (campo: keyof Filtros) => (valor: string) => setFiltros((f) => ({ ...f, [campo]: valor }));

  const alternarModo = () => {
    setModoTransferir((m) => !m);
    setMarcados(new Map()); // ligar ou desligar começa sem seleção
  };

  const alternarMarcado = (c: ClienteFase, marcado: boolean) => setMarcados((atual) => {
    const novo = new Map(atual);
    if (marcado) novo.set(String(c.id), c); else novo.delete(String(c.id));
    return novo;
  });

  const transferir = () => {
    const lista = [...marcados.values()];
    abrirTransferirCarteira({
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
          <input type="search" className="crm-clientes-busca" placeholder="Nome ou IdCentral..." value={filtros.busca}
            onChange={(e) => mudar("busca")(e.target.value)} />
        </CampoFiltro>
        <CampoFiltro rotulo="CS">
          <SelectFiltro valor={filtros.csm} aoMudar={mudar("csm")} placeholder="Todos os CS"
            opcoes={opcoesDistintas([...daFase.map((c) => c.csm), filtros.csm], nomesCs)} />
        </CampoFiltro>
        <CampoFiltro rotulo="Comercial">
          <SelectFiltro valor={filtros.vendedor} aoMudar={mudar("vendedor")} placeholder="Todos os comerciais"
            opcoes={opcoesDistintas([...daFase.map((c) => c.vendedor), filtros.vendedor], nomesComercial)} />
        </CampoFiltro>
        <div className="filtros-acoes">
          {admin && <BotaoModoTransferir ativo={modoTransferir} aoAlternar={alternarModo} />}
          {admin && marcados.size > 0 && (
            <button type="button" className="btn-secondary" onClick={transferir}>
              Transferir responsável ({marcados.size})
            </button>
          )}
          {podeOperar() && (
            <button type="button" className="btn-primary crm-clientes-adicionar" onClick={() => abrirModalNovoCliente(fase)}>
              <IconeMais />Adicionar cliente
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
        aoClicarLinha={(c) => c.idcentral && irParaFicha(c.idcentral)}
        tituloLinha="Abrir a ficha do cliente"
        selecao={admin && modoTransferir ? {
          marcados: new Set(marcados.keys()),
          aoAlternar: alternarMarcado,
          rotulo: (c) => `Selecionar ${c.cliente || c.idcentral || "cliente"} para transferir responsável`,
        } : undefined}
        contagem={`${filtrados.length} de ${daFase.length} clientes`}
        className="crm-clientes-lista"
        vazio={`Nenhum cliente em ${rotulo} com esses filtros. Para mover um cliente pra cá, mude a Fase de vida no cadastro dele.`}
      />
    </div>
  );
}
