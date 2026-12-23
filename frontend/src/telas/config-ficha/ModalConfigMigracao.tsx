import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { abrirAvulso } from "../../ilhas";
import { Modal } from "../../componentes/Modal";
import { SelectUsuario, type BuscarUsuarios } from "../ficha/informacoes/Campos";
import { BarraConfigFicha, CLASSE_COM_BARRA, type AbaConfigFicha, type LateralConfigFicha } from "./BarraConfigFicha";

// "Configurações de Migração" em React (antes templates/modais/migracao.html
// + liberar-planilha.html + migracao.js). Edita a migração ativa do cliente
// (PUT /api/clientes/<id>/migracoes/<id>) e os modelos de rastreador dela.
// Aberto pela engrenagem do Controle de Migração (abrirModalMigracaoControle),
// pela engrenagem da Ficha (com a barra lateral) e pela aba Migração da
// Ficha ("Informações da migração").
//
// A etapa só aparece (muda arrastando o card no Kanban). O link da planilha
// trava depois de salvo; só admin libera, com confirmação, e aí "Criar
// planilha" substitui a atual (campo "substituir" do criar-planilha).

export type MigracaoConfig = {
  responsavel_operacional?: string | null;
  etapa?: string | null;
  plataforma_origem?: string | null;
  link_acesso_origem?: string | null;
  login_acesso_origem?: string | null;
  senha_acesso_origem?: string | null;
  link_planilha?: string | null;
  qtd_clientes?: number | string | null;
  qtd_placas?: number | string | null;
  percentual_migracao?: number | string | null;
};

export type ModeloRastreador = { id: number; modelo: string; porta?: string | null; comando_template?: string | null };

export type PropsConfigMigracao = {
  titulo: string;
  // /api/clientes/<id>/migracoes/<id>
  baseUrl: string;
  migracao: MigracaoConfig;
  perfilAdm: boolean;
  lateral: LateralConfigFicha | null;
  acoes: {
    buscarUsuarios: BuscarUsuarios;
    // Depois de salvar: recarrega a Ficha (na aba Migração) ou o Controle.
    salvo: () => Promise<void> | void;
    // A planilha nova já foi gravada pelo backend: atualiza o que está atrás.
    planilhaCriada: () => Promise<void> | void;
    trocarAba: (aba: AbaConfigFicha) => void;
    fechado: () => void;
  };
};

// Mesmas opções do <select> antigo (as "antigas" só aparecem em migração
// que parou numa etapa de antes de 2026-12-14).
export const ETAPAS_MIGRACAO: [string, string][] = [
  ["analise", "Análise / Coleta de Dados"],
  ["aguardando_comandos", "Aguardando envio de Comandos"],
  ["comando_enviado", "Comando enviado"],
  ["conferencia", "Conferência e Reenvio"],
  ["paralisada", "Paralisada"],
  ["importacao", "Importação (antiga)"],
  ["comandos", "Envio de Comandos (antiga)"],
  ["concluido", "Validação / Concluído (antiga)"],
];

type Valores = Record<"responsavel_operacional" | "plataforma_origem" | "link_acesso_origem" | "login_acesso_origem"
  | "senha_acesso_origem" | "link_planilha" | "qtd_clientes" | "qtd_placas" | "percentual_migracao", string>;

function valoresIniciais(m: MigracaoConfig): Valores {
  const t = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  const n = (v: unknown) => String(v || 0);
  return {
    responsavel_operacional: t(m.responsavel_operacional), plataforma_origem: t(m.plataforma_origem),
    link_acesso_origem: t(m.link_acesso_origem), login_acesso_origem: t(m.login_acesso_origem),
    senha_acesso_origem: t(m.senha_acesso_origem), link_planilha: t(m.link_planilha),
    qtd_clientes: n(m.qtd_clientes), qtd_placas: n(m.qtd_placas), percentual_migracao: n(m.percentual_migracao),
  };
}

// Mesmo payload de antes, sem idcentral/cs (a rota os ignora; são do
// cadastro do cliente). A senha vai como digitada.
export function corpoMigracao(v: Valores) {
  return {
    responsavel_operacional: v.responsavel_operacional.trim(),
    plataforma_origem: v.plataforma_origem.trim(),
    link_acesso_origem: v.link_acesso_origem.trim(),
    login_acesso_origem: v.login_acesso_origem.trim(),
    senha_acesso_origem: v.senha_acesso_origem,
    link_planilha: v.link_planilha.trim(),
    qtd_clientes: v.qtd_clientes,
    qtd_placas: v.qtd_placas,
    percentual_migracao: v.percentual_migracao,
  };
}

async function requisicao<T>(url: string, init?: RequestInit): Promise<T & { ok: boolean; error?: string }> {
  const resp = await fetch(url, { credentials: "same-origin", ...init });
  return resp.json().catch(() => ({ ok: false, error: `HTTP ${resp.status}` }));
}
const json = (metodo: string, corpo: unknown): RequestInit => ({
  method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
});

export function ModalConfigMigracao({ props, aoFechar }: { props: PropsConfigMigracao; aoFechar: () => void }) {
  const { baseUrl, perfilAdm, lateral, acoes } = props;
  const [v, setV] = useState<Valores>(() => valoresIniciais(props.migracao));
  // Link já salvo no servidor: trava o campo até um admin liberar.
  const [linkSalvo, setLinkSalvo] = useState(() => String(props.migracao.link_planilha || ""));
  const [liberado, setLiberado] = useState(false);
  const [confirmarLiberar, setConfirmarLiberar] = useState(false);
  const [criando, setCriando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const campoPlanilha = useRef<HTMLInputElement>(null);
  const mudar = (m: Partial<Valores>) => setV((atual) => ({ ...atual, ...m }));
  const travado = !!linkSalvo && !liberado;

  useEffect(() => { if (liberado) campoPlanilha.current?.focus(); }, [liberado]);

  async function criarPlanilha() {
    setCriando(true);
    try {
      const data = await requisicao<{ link?: string }>(`${baseUrl}/criar-planilha`, json("POST", { substituir: liberado }));
      if (!data.ok) { alert(`Erro ao criar planilha: ${data.error || "falha desconhecida"}`); return; }
      mudar({ link_planilha: data.link || "" });
      setLinkSalvo(data.link || "");
      setLiberado(false);
      // O backend já gravou o link: sem isso, fechar sem "Salvar" e abrir de
      // novo mostrava o campo vazio.
      await acoes.planilhaCriada();
    } catch (err) {
      alert(`Erro ao criar planilha: ${String(err)}`);
    } finally {
      setCriando(false);
    }
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    setSalvando(true);
    try {
      const data = await requisicao(baseUrl, json("PUT", corpoMigracao(v)));
      if (!data.ok) { alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`); return; }
      aoFechar();
      await acoes.salvo();
    } catch (err) {
      alert(`Erro ao salvar: ${String(err)}`);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal titulo={props.titulo} aoFechar={aoFechar}
      className={["modal-grande", lateral && CLASSE_COM_BARRA].filter(Boolean).join(" ")}
      lateral={lateral ? <BarraConfigFicha ativa="migracao" lateral={lateral} trocar={acoes.trocarAba} /> : null}>
      <form className="form-migracao" onSubmit={salvar}>
        <label className="campo-migracao">
          <span>Responsável pela migração</span>
          <SelectUsuario id="config-migracao-responsavel" className="" valor={v.responsavel_operacional} query=""
            buscar={acoes.buscarUsuarios} aoMudar={(x) => mudar({ responsavel_operacional: x })} />
          <small className="campo-ajuda">Quem opera a migração (não é o CSM do cliente).</small>
        </label>
        <label className="campo-migracao">
          <span>Etapa</span>
          <select value={props.migracao.etapa || "analise"} disabled title="A etapa muda arrastando o card no Controle de Migração">
            {ETAPAS_MIGRACAO.map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
          </select>
          <small className="campo-ajuda">Para mudar a etapa, arraste o card no Controle de Migração.</small>
        </label>
        <label className="campo-migracao">
          <span>Plataforma de origem</span>
          <input type="text" placeholder="Ex: iTrack, Fleety..." value={v.plataforma_origem} data-autofoco
            onChange={(e) => mudar({ plataforma_origem: e.target.value })} />
        </label>
        <div className="migracao-grupo-acesso">
          <span className="migracao-grupo-titulo">Acesso à plataforma de origem</span>
          <label className="campo-migracao">
            <span>Link de acesso</span>
            <input type="text" placeholder="Link de login da plataforma que o cliente usava" value={v.link_acesso_origem}
              onChange={(e) => mudar({ link_acesso_origem: e.target.value })} />
          </label>
          <div className="migracao-grupo-linha-dupla">
            <label className="campo-migracao">
              <span>Login</span>
              <input type="text" placeholder="Login de acesso" value={v.login_acesso_origem}
                onChange={(e) => mudar({ login_acesso_origem: e.target.value })} />
            </label>
            <label className="campo-migracao">
              <span>Senha</span>
              <input type="password" placeholder="Senha de acesso" autoComplete="new-password" value={v.senha_acesso_origem}
                onChange={(e) => mudar({ senha_acesso_origem: e.target.value })} />
            </label>
          </div>
        </div>
        <div className="campo-migracao">
          <label htmlFor="config-migracao-planilha"><span>Link da planilha de migração</span></label>
          <div className="linha-input-botao">
            <input ref={campoPlanilha} id="config-migracao-planilha" type="text" placeholder="Cole aqui o link da planilha Google"
              value={v.link_planilha} readOnly={travado} className={travado ? "input-travado" : undefined}
              onChange={(e) => mudar({ link_planilha: e.target.value })} />
            {!travado && (
              <button type="button" className="btn-secondary" disabled={criando} onClick={criarPlanilha}>
                {criando ? "Criando..." : "Criar planilha"}
              </button>
            )}
            {travado && perfilAdm && (
              <button type="button" className="btn-secondary" onClick={() => setConfirmarLiberar(true)}>Liberar edição</button>
            )}
          </div>
        </div>
        <label className="campo-migracao">
          <span>Quantidade de Clientes</span>
          <input type="number" min="0" step="1" value={v.qtd_clientes} onChange={(e) => mudar({ qtd_clientes: e.target.value })} />
        </label>
        <label className="campo-migracao">
          <span>Quantidade de Placas</span>
          <input type="number" min="0" step="1" value={v.qtd_placas} onChange={(e) => mudar({ qtd_placas: e.target.value })} />
        </label>
        <label className="campo-migracao">
          <span>Porcentagem da migração</span>
          <input type="number" min="0" max="100" step="1" value={v.percentual_migracao}
            onChange={(e) => mudar({ percentual_migracao: e.target.value })} />
        </label>
        <button type="submit" className="btn-primary" disabled={salvando}>Salvar</button>
      </form>

      <ModelosRastreador baseUrl={baseUrl} />

      {confirmarLiberar && (
        <Modal titulo="Liberar edição da planilha" aoFechar={() => setConfirmarLiberar(false)}>
          <p className="placeholder">Essa migração já tem uma planilha salva. Liberar a edição permite trocar o link ou criar uma nova planilha, substituindo a atual. Tem certeza?</p>
          <div className="form-credencial-botoes">
            <button type="button" className="btn-primary" onClick={() => { setConfirmarLiberar(false); setLiberado(true); }}>Liberar edição</button>
            <button type="button" className="btn-secondary" onClick={() => setConfirmarLiberar(false)}>Cancelar</button>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

// Modelos de rastreador da migração: padronizam o Comando pelo Equipamento
// ({porta} no comando vira a porta cadastrada). Salvar um modelo atualiza o
// comando dos veículos já cadastrados com ele.
function ModelosRastreador({ baseUrl }: { baseUrl: string }) {
  const [modelos, setModelos] = useState<ModeloRastreador[] | null>(null);
  const [erro, setErro] = useState("");
  const [form, setForm] = useState({ modelo: "", porta: "", comando_template: "" });
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const campoModelo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    try {
      const data = await requisicao<{ modelos?: ModeloRastreador[] }>(`${baseUrl}/modelos`);
      if (!data.ok) { setErro(data.error || "Falha ao carregar modelos."); return; }
      setErro("");
      setModelos(data.modelos || []);
    } catch (err) {
      setErro(String(err));
    }
  }, [baseUrl]);
  useEffect(() => { carregar(); }, [carregar]);

  const limpar = () => { setForm({ modelo: "", porta: "", comando_template: "" }); setEditandoId(null); setStatus(""); };

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const corpo = { modelo: form.modelo.trim(), porta: form.porta.trim(), comando_template: form.comando_template.trim() };
    if (!corpo.modelo) return;
    try {
      const data = await requisicao<{ veiculos_atualizados?: number }>(
        editandoId ? `${baseUrl}/modelos/${editandoId}` : `${baseUrl}/modelos`, json(editandoId ? "PUT" : "POST", corpo));
      if (!data.ok) { alert(`Erro ao salvar modelo: ${data.error || "falha desconhecida"}`); return; }
      limpar();
      await carregar();
      const n = data.veiculos_atualizados || 0;
      setStatus(n > 0 ? `Comando atualizado em ${n} veículo(s) já cadastrado(s) com esse modelo.` : "");
    } catch (err) {
      alert(`Erro ao salvar modelo: ${String(err)}`);
    }
  }

  async function excluir(id: number) {
    if (!confirm("Excluir este modelo?")) return;
    try {
      const data = await requisicao(`${baseUrl}/modelos/${id}`, { method: "DELETE" });
      if (!data.ok) { alert(`Erro ao excluir: ${data.error || "falha desconhecida"}`); return; }
      await carregar();
    } catch (err) {
      alert(`Erro ao excluir: ${String(err)}`);
    }
  }

  function editar(m: ModeloRastreador) {
    setForm({ modelo: m.modelo, porta: m.porta || "", comando_template: m.comando_template || "" });
    setEditandoId(m.id);
    campoModelo.current?.focus();
  }

  return (
    <div className="migracao-modelos-bloco">
      <h4 className="form-credencial-titulo">Modelos de rastreador</h4>
      <p className="placeholder migracao-modelos-dica">No comando, use <code>{"{porta}"}</code> onde a porta cadastrada deve entrar. Ex.: rastreador <strong>j16</strong>, porta <strong>123456</strong>, comando <code>ip,200.152.62.20,{"{porta}"}</code> → gera <code>ip,200.152.62.20,123456</code> automaticamente sempre que o Equipamento de um veículo for "j16".</p>

      <div className="lista-credenciais">
        {erro ? <p className="placeholder" style={{ color: "var(--crm-perigo-text)" }}>{`Erro: ${erro}`}</p>
          : modelos === null ? null
          : modelos.length === 0 ? <p className="placeholder">Nenhum modelo cadastrado ainda.</p>
          : (
            <table className="tabela-credenciais">
              <thead><tr><th>Modelo</th><th>Porta</th><th>Comando</th><th></th></tr></thead>
              <tbody>
                {modelos.map((m) => (
                  <tr key={m.id}>
                    <td>{m.modelo}</td>
                    <td>{m.porta || "-"}</td>
                    <td className="comando-item-valor">{m.comando_template || "-"}</td>
                    <td className="acoes-credencial">
                      <button type="button" className="btn-secondary" onClick={() => editar(m)}>Editar</button>
                      <button type="button" className="btn-secondary" onClick={() => excluir(m.id)}>Excluir</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>

      <form className="form-credencial" onSubmit={salvar}>
        <input ref={campoModelo} type="text" placeholder="Modelo (ex: J16)" required aria-label="Modelo" value={form.modelo}
          onChange={(e) => setForm({ ...form, modelo: e.target.value })} />
        <input type="text" placeholder="Porta (ex: 123456)" aria-label="Porta" value={form.porta}
          onChange={(e) => setForm({ ...form, porta: e.target.value })} />
        <input type="text" placeholder="Comando (use {porta})" aria-label="Comando" value={form.comando_template}
          onChange={(e) => setForm({ ...form, comando_template: e.target.value })} />
        <div className="form-credencial-botoes">
          <button type="submit" className="btn-primary">{editandoId ? "Salvar edição" : "Adicionar"}</button>
          {editandoId && <button type="button" className="btn-secondary" onClick={limpar}>Cancelar edição</button>}
        </div>
      </form>
      <p className="placeholder migracao-modelo-status">{status}</p>
    </div>
  );
}

let fecharAberto: (() => void) | null = null;

export function abrirModalConfigMigracao(props: PropsConfigMigracao) {
  fecharAberto?.();
  const fechar = abrirAvulso((fecharRaiz) => (
    <ModalConfigMigracao props={props} aoFechar={() => {
      if (fecharAberto === fechar) fecharAberto = null;
      fecharRaiz();
      props.acoes.fechado();
    }} />
  ));
  fecharAberto = fechar;
}

// Fecha sem avisar (troca de painel pela barra lateral).
export function fecharModalConfigMigracao() {
  const f = fecharAberto;
  fecharAberto = null;
  f?.();
}
