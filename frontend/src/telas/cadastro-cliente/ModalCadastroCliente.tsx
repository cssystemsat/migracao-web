import { useEffect, useState, type FormEvent } from "react";
import { abrirAvulso } from "../../ilhas";
import { Modal } from "../../componentes/Modal";
import { Combobox } from "../../componentes/Combobox";
import { SelectUsuario, type BuscarUsuarios, type CarregarEstados, type CarregarMunicipios, type Opcao } from "../ficha/informacoes/Campos";
import { FASES_CLIENTE, MOMENTOS_CLIENTE, PERSONAS_CLIENTE } from "./opcoes";

// Modal "Adicionar cliente" / "Editar cliente" em React (antes
// templates/modais/implantacao-cliente.html + implantacao.js). Criar mostra
// só o essencial; editar mostra também os campos complementares. Aberto
// pelo "+ Adicionar cliente" das listas, pelo "Editar" do Controle de Marcos
// e pela engrenagem da Ficha (aí com a barra lateral Implantação/Migração/
// Credenciais SSX, cujos outros dois painéis ainda são do JS antigo).
//
// O JS antigo (abrirModalImplantacaoCliente, implantacao.js) monta os props:
// perfil, contexto da Ficha e as ações que recarregam a Ficha ou a lista.

export type ClienteCadastro = {
  id: number;
  idcentral?: string | null;
  codigo_idcentral?: string | null;
  cliente?: string | null;
  data_entrada?: string | null;
  estagio?: string | null;
  csm?: string | null;
  implantador?: string | null;
  objetivo?: string | null;
  valor_contrato?: number | string | null;
  momento?: string | null;
  vendedor?: string | null;
  persona?: string | null;
  decisor_nome?: string | null;
  decisor_whatsapp?: string | null;
  estado?: string | null;
  cidade?: string | null;
  implantado?: boolean | null;
  implantado_em?: string | null;
  implantado_por?: string | null;
};

export type EstadoImplantado = Pick<ClienteCadastro, "implantado" | "implantado_em" | "implantado_por">;

export type PropsCadastroCliente = {
  cliente: ClienteCadastro | null;
  // Fase já normalizada (onboarding/ongoing): a do cliente ou a da lista de
  // onde veio o "+ Adicionar cliente".
  estagio: string;
  perfilAdm: boolean;
  // Onboarding/Ongoing já implantado pela regra do backend: o campo trava.
  implantadoTravado: boolean;
  // Barra lateral da engrenagem da Ficha (null = sem barra).
  lateral: { temMigracao: boolean } | null;
  queries: { implantador: string; comercial: string; csDaFase: (fase: string) => string };
  acoes: {
    buscarUsuarios: BuscarUsuarios;
    carregarEstados: CarregarEstados;
    carregarMunicipios: CarregarMunicipios;
    // PUT /api/clientes/<id>/implantado (salva na hora, com data/quem) e
    // recarrega o que está atrás do modal. Devolve o estado gravado.
    salvarImplantado: (implantado: boolean) => Promise<EstadoImplantado>;
    // Depois de salvar: recarrega a Ficha ou a lista da tela atual.
    salvo: (cliente: { id: number; idcentral: string }, editandoId: number | null) => Promise<void> | void;
    // Barra lateral: troca para o painel de Migração ou de Credenciais.
    trocarAba: (aba: "migracao" | "credenciais") => void;
    fechado: () => void;
  };
};

type Valores = Record<string, string>;

function valoresIniciais(c: ClienteCadastro | null, estagio: string): Valores {
  const t = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  return {
    idcentral: t(c?.idcentral), codigo_idcentral: t(c?.codigo_idcentral), cliente: t(c?.cliente),
    data_entrada: t(c?.data_entrada), estagio, csm: t(c?.csm), implantador: t(c?.implantador),
    objetivo: t(c?.objetivo), valor_contrato: c?.valor_contrato ? String(c.valor_contrato) : "",
    momento: t(c?.momento), vendedor: t(c?.vendedor), persona: t(c?.persona),
    decisor_nome: t(c?.decisor_nome), decisor_whatsapp: t(c?.decisor_whatsapp),
    estado: t(c?.estado), cidade: t(c?.cidade),
  };
}

// Mesmo payload do formulário antigo (textos aparados; estado/cidade como estão).
export function corpoCadastro(v: Valores) {
  const a = (k: string) => (v[k] || "").trim();
  return {
    idcentral: a("idcentral"), cliente: a("cliente"), data_entrada: v.data_entrada, objetivo: a("objetivo"),
    valor_contrato: v.valor_contrato, csm: a("csm"), implantador: a("implantador"), estagio: v.estagio,
    momento: v.momento, vendedor: a("vendedor"), persona: v.persona, decisor_nome: a("decisor_nome"),
    decisor_whatsapp: a("decisor_whatsapp"), estado: v.estado, cidade: a("cidade"),
    codigo_idcentral: a("codigo_idcentral"),
  };
}

// "desde dd/mm/aaaa · quem" (só com a data gravada).
export function textoImplantado(e: EstadoImplantado) {
  if (!e.implantado || !e.implantado_em) return "";
  const partes = String(e.implantado_em).split("-");
  const data = partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : e.implantado_em;
  return `desde ${data}${e.implantado_por ? ` · ${e.implantado_por}` : ""}`;
}

export function ModalCadastroCliente({ props, aoFechar }: { props: PropsCadastroCliente; aoFechar: () => void }) {
  const { cliente, perfilAdm, lateral, queries, acoes } = props;
  const editando = !!cliente;
  const [v, setV] = useState<Valores>(() => valoresIniciais(cliente, props.estagio));
  const [implantado, setImplantado] = useState<EstadoImplantado>(() => ({
    implantado: cliente?.implantado ?? false, implantado_em: cliente?.implantado_em ?? null, implantado_por: cliente?.implantado_por ?? null,
  }));
  const [salvandoImplantado, setSalvandoImplantado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const mudar = (mudancas: Valores) => setV((atual) => ({ ...atual, ...mudancas }));

  const idcentralTravado = editando && !perfilAdm;
  const valorImplantado = implantado.implantado || props.implantadoTravado ? "sim" : "nao";

  async function trocarImplantado(novo: string) {
    setSalvandoImplantado(true);
    try {
      setImplantado(await acoes.salvarImplantado(novo === "sim"));
    } finally {
      setSalvandoImplantado(false);
    }
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const corpo = corpoCadastro(v);
    if (!corpo.idcentral) { alert("Informe o IdCentral do cliente."); return; }
    // Trava o botão enquanto salva: duplo clique mandava dois POSTs (o
    // backend também barra, com lock).
    if (salvando) return;
    setSalvando(true);
    try {
      const resp = await fetch(editando ? `/api/clientes/${cliente!.id}` : "/api/clientes", {
        method: editando ? "PUT" : "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const data = await resp.json().catch(() => ({ ok: false, error: `HTTP ${resp.status}` }));
      if (!data.ok) { alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`); return; }
      aoFechar();
      await acoes.salvo(data.cliente, editando ? cliente!.id : null);
    } catch (err) {
      alert(`Erro ao salvar: ${String(err)}`);
    } finally {
      setSalvando(false);
    }
  }

  const barra = lateral ? (
    <div className="modal-sidebar-config">
      <button type="button" className="modal-sidebar-config-item ativo">Implantação</button>
      {lateral.temMigracao && (
        <button type="button" className="modal-sidebar-config-item" onClick={() => acoes.trocarAba("migracao")}>Migração</button>
      )}
      <button type="button" className="modal-sidebar-config-item" onClick={() => acoes.trocarAba("credenciais")}>Credenciais SSX</button>
    </div>
  ) : null;

  return (
    <Modal titulo={editando ? "Editar cliente" : "Adicionar cliente"}
      subtitulo={editando ? "Dados completos do cadastro — alguns campos só o administrador altera." : "Só o IdCentral é obrigatório — complete o resto quando quiser."}
      lateral={barra} aoFechar={aoFechar}
      className={["modal-implantacao-cliente", lateral && "tem-sidebar-config"].filter(Boolean).join(" ")}>
      <form className="form-migracao form-implantacao-cliente-grid" onSubmit={salvar}>
        <label className="campo-migracao campo-migracao-full">
          <span>Cliente</span>
          <input type="text" placeholder="Nome da central" value={v.cliente} data-autofoco onChange={(e) => mudar({ cliente: e.target.value })} />
        </label>
        <label className="campo-migracao">
          <span>IdCentral <span className="campo-obrigatorio" title="Campo obrigatório">*</span></span>
          <input type="text" placeholder="Ex.: 1234" required value={v.idcentral} disabled={idcentralTravado}
            title={idcentralTravado ? "Só administradores podem alterar o IdCentral." : undefined}
            onChange={(e) => mudar({ idcentral: e.target.value })} />
          <small className="campo-ajuda">Identificador único do cliente na SSX</small>
        </label>
        {editando && (
          <label className="campo-migracao">
            <span>Código IdCentral</span>
            <input type="text" value={v.codigo_idcentral} disabled={!perfilAdm}
              title={!perfilAdm ? "Só administradores podem alterar o código do IdCentral." : undefined}
              onChange={(e) => mudar({ codigo_idcentral: e.target.value })} />
          </label>
        )}
        <label className="campo-migracao">
          <span>Data de entrada</span>
          <input type="date" value={v.data_entrada} onChange={(e) => mudar({ data_entrada: e.target.value })} />
        </label>
        <label className="campo-migracao">
          <span>Implantador</span>
          <SelectUsuario id="cadastro-cliente-implantador" className="" valor={v.implantador} query={queries.implantador}
            buscar={acoes.buscarUsuarios} aoMudar={(x) => mudar({ implantador: x })} />
        </label>
        <label className="campo-migracao">
          <span>CS de onboarding</span>
          {/* Trocar a fase refaz a lista de CS da fase nova (o atual fica, com aviso). */}
          <SelectUsuario id="cadastro-cliente-csm" className="" valor={v.csm} query={queries.csDaFase(v.estagio)}
            buscar={acoes.buscarUsuarios} aoMudar={(x) => mudar({ csm: x })} />
        </label>
        <label className="campo-migracao">
          <span>Fase de vida</span>
          <select value={v.estagio} onChange={(e) => mudar({ estagio: e.target.value })}>
            {FASES_CLIENTE.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>

        {editando && (
          <div className="implantacao-cliente-complementares">
            <label className="campo-migracao">
              <span>Cliente implantado?</span>
              <select value={valorImplantado} disabled={props.implantadoTravado || salvandoImplantado}
                title={props.implantadoTravado ? "Cliente em Onboarding/Ongoing já é implantado automaticamente." : undefined}
                onChange={(e) => trocarImplantado(e.target.value)}>
                <option value="nao">Não</option>
                <option value="sim">Sim</option>
              </select>
              <span className="campo-implantado-info">{textoImplantado(implantado)}</span>
            </label>
            <label className="campo-migracao">
              <span>Objetivo</span>
              <input type="text" value={v.objetivo} onChange={(e) => mudar({ objetivo: e.target.value })} />
            </label>
            <label className="campo-migracao">
              <span>Valor de contrato</span>
              <input type="number" min="0" step="0.01" value={v.valor_contrato} onChange={(e) => mudar({ valor_contrato: e.target.value })} />
            </label>
            <label className="campo-migracao">
              <span>Momento do Cliente</span>
              <SelectFixo valor={v.momento} opcoes={MOMENTOS_CLIENTE} aoMudar={(x) => mudar({ momento: x })} />
            </label>
            <label className="campo-migracao">
              <span>Consultor Comercial</span>
              <SelectUsuario id="cadastro-cliente-vendedor" className="" valor={v.vendedor} query={queries.comercial}
                buscar={acoes.buscarUsuarios} aoMudar={(x) => mudar({ vendedor: x })} />
            </label>
            <label className="campo-migracao">
              <span>Persona</span>
              <SelectFixo valor={v.persona} opcoes={PERSONAS_CLIENTE} aoMudar={(x) => mudar({ persona: x })} />
            </label>
            <label className="campo-migracao">
              <span>Nome do Decisor</span>
              <input type="text" value={v.decisor_nome} onChange={(e) => mudar({ decisor_nome: e.target.value })} />
            </label>
            <label className="campo-migracao">
              <span>WhatsApp do Decisor</span>
              <input type="tel" placeholder="(00) 00000-0000" value={v.decisor_whatsapp} onChange={(e) => mudar({ decisor_whatsapp: e.target.value })} />
            </label>
            <EstadoCidade estado={v.estado} cidade={v.cidade} aoMudar={mudar}
              carregarEstados={acoes.carregarEstados} carregarMunicipios={acoes.carregarMunicipios} />
          </div>
        )}

        <div className="form-implantacao-cliente-rodape">
          <button type="button" className="btn-secondary" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="btn-primary" disabled={salvando}>{editando ? "Salvar edição" : "Adicionar"}</button>
        </div>
      </form>
    </Modal>
  );
}

// Select de lista fixa; valor gravado fora da lista continua aparecendo.
function SelectFixo({ valor, opcoes, aoMudar }: { valor: string; opcoes: Opcao[]; aoMudar: (v: string) => void }) {
  return (
    <select value={valor} onChange={(e) => aoMudar(e.target.value)}>
      <option value="">Selecione...</option>
      {opcoes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      {valor && !opcoes.some((o) => o.value === valor) && <option value={valor}>{valor}</option>}
    </select>
  );
}

// Estado/Cidade do cliente: comboboxes pesquisáveis (estados fixos;
// cidades do IBGE pelo backend, por UF). Sem a lista de cidades (serviço
// fora do ar) a cidade vira texto livre para não travar o cadastro.
function EstadoCidade({ estado, cidade, aoMudar, carregarEstados, carregarMunicipios }: {
  estado: string; cidade: string; aoMudar: (m: Valores) => void;
  carregarEstados: CarregarEstados; carregarMunicipios: CarregarMunicipios;
}) {
  const [estados, setEstados] = useState<Opcao[]>([]);
  const [cidades, setCidades] = useState<{ estado: "carregando" | "ok" | "livre"; lista: Opcao[] }>({ estado: "ok", lista: [] });

  useEffect(() => {
    let vivo = true;
    carregarEstados().then((l) => { if (vivo) setEstados(l); }).catch(() => {});
    return () => { vivo = false; };
  }, [carregarEstados]);

  useEffect(() => {
    if (!estado) { setCidades({ estado: "ok", lista: [] }); return; }
    let vivo = true;
    setCidades({ estado: "carregando", lista: [] });
    carregarMunicipios(estado)
      .then((lista) => { if (vivo) setCidades({ estado: "ok", lista }); })
      .catch(() => { if (vivo) setCidades({ estado: "livre", lista: [] }); });
    return () => { vivo = false; };
  }, [estado, carregarMunicipios]);

  const opcoes = (l: Opcao[]) => l.map((o) => ({ valor: o.value, rotulo: o.label }));
  const placeholderCidade = !estado ? "Escolha o estado primeiro"
    : cidades.estado === "carregando" ? "Carregando cidades..." : "Digite a cidade...";
  return (
    <>
      <label className="campo-migracao">
        <span>Estado</span>
        <Combobox opcoes={opcoes(estados)} valor={estado} placeholder="Digite o estado..."
          // Trocar o estado limpa a cidade.
          aoMudar={(x) => { if (x !== estado) aoMudar({ estado: x, cidade: "" }); }} />
      </label>
      <label className="campo-migracao">
        <span>Cidade</span>
        {cidades.estado === "livre" ? (
          <div className="combobox-pesquisavel">
            <input type="text" value={cidade} placeholder="Digite a cidade (busca indisponível agora)"
              onChange={(e) => aoMudar({ cidade: e.target.value })} />
          </div>
        ) : (
          <Combobox key={estado} opcoes={opcoes(cidades.lista)} valor={cidade} placeholder={placeholderCidade}
            desabilitado={!estado || cidades.estado === "carregando"}
            // Texto fora da lista não vale como cidade (só com a busca fora
            // do ar), como na ficha cadastral.
            aoMudar={(x) => aoMudar({ cidade: x })} />
        )}
      </label>
    </>
  );
}

// --- Abertura (ponte do JS antigo) ---

let fecharAberto: (() => void) | null = null;

export function abrirModalCadastroCliente(props: PropsCadastroCliente) {
  fecharAberto?.();
  const fechar = abrirAvulso((fecharRaiz) => (
    <ModalCadastroCliente props={props} aoFechar={() => {
      if (fecharAberto === fechar) fecharAberto = null;
      fecharRaiz();
      props.acoes.fechado();
    }} />
  ));
  fecharAberto = fechar;
}

// Fecha sem avisar (troca de painel pela barra lateral da Ficha).
export function fecharModalCadastroCliente() {
  const f = fecharAberto;
  fecharAberto = null;
  f?.();
}
