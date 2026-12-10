import { useEffect, useId, useState } from "react";
import { Botao } from "../componentes/Botao";
import { Combobox } from "../componentes/Combobox";
import { Modal } from "../componentes/Modal";
import { Switch } from "../componentes/Switch";
import { depoisDeMudar } from "./acoes";
import { criarTarefa, editarTarefa, listarClientes, listarResponsaveis, type OpcaoCliente, type OpcaoUsuario } from "./api";
import type { OpcoesModalTarefa } from "./modais";
import type { DadosTarefa } from "./tipos";
import { usuarioAtualId } from "./usuario";

// Nova / Editar tarefa. Cliente: combobox pesquisável e opcional; com
// cliente fixo (aberto da Ficha, ou tarefa que já tem cliente) vira tag não
// editável, como no modal antigo. Nova tarefa nasce pública.

// As duas listas mudam pouco: uma carga por página aberta.
let cacheResponsaveis: Promise<OpcaoUsuario[]> | null = null;
let cacheClientes: Promise<OpcaoCliente[]> | null = null;
const responsaveis = () => (cacheResponsaveis ??= listarResponsaveis().catch((e) => { cacheResponsaveis = null; throw e; }));
const clientes = () => (cacheClientes ??= listarClientes().catch((e) => { cacheClientes = null; throw e; }));

type Erros = Partial<Record<"titulo" | "data_limite" | "cliente" | "responsavel" | "geral", string>>;

export function TarefaFormModal({ opcoes, aoFechar }: { opcoes: OpcoesModalTarefa; aoFechar: () => void }) {
  const id = useId();
  const t = opcoes.tarefa ?? null;
  const clienteFixoId = Number(opcoes.clienteId || t?.cliente_id || 0) || null;

  const [titulo, setTitulo] = useState(t?.titulo ?? "");
  const [descricao, setDescricao] = useState(t?.descricao ?? "");
  const [prazo, setPrazo] = useState(t?.data_limite ?? "");
  const [responsavel, setResponsavel] = useState(t?.responsavel_id ?? opcoes.responsavelId ?? usuarioAtualId());
  const [publica, setPublica] = useState(t ? t.publica : true);
  const [clienteId, setClienteId] = useState("");
  const [clienteTexto, setClienteTexto] = useState("");
  const [clienteNome, setClienteNome] = useState(opcoes.clienteNome || t?.cliente_nome || "");
  const [listaResp, setListaResp] = useState<OpcaoUsuario[]>([]);
  const [listaClientes, setListaClientes] = useState<OpcaoCliente[]>([]);
  const [erros, setErros] = useState<Erros>({});
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    responsaveis().then((l) => vivo && setListaResp(l)).catch(() => vivo && setErros((e) => ({ ...e, responsavel: "Não foi possível carregar os responsáveis." })));
    // Com cliente fixo só precisa da lista para achar o nome.
    if (!clienteFixoId || !clienteNome) {
      clientes().then((l) => {
        if (!vivo) return;
        setListaClientes(l);
        if (clienteFixoId && !clienteNome) setClienteNome(l.find((c) => c.id === clienteFixoId)?.cliente || `Cliente #${clienteFixoId}`);
      }).catch(() => vivo && !clienteFixoId && setErros((e) => ({ ...e, cliente: "Não foi possível carregar os clientes." })));
    }
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const salvar = async () => {
    const novos: Erros = {};
    if (!titulo.trim()) novos.titulo = "Informe o título.";
    if (!prazo) novos.data_limite = "Informe o prazo.";
    if (!responsavel) novos.responsavel = "Escolha o responsável.";
    if (!clienteFixoId && clienteTexto.trim() && !clienteId) novos.cliente = "Cliente não encontrado. Escolha um da lista ou deixe em branco.";
    setErros(novos);
    if (Object.keys(novos).length) return;

    const dados: DadosTarefa = {
      titulo: titulo.trim(), descricao: descricao.trim(), data_limite: prazo, responsavel_id: responsavel,
      cliente_id: clienteFixoId ?? (clienteId ? Number(clienteId) : ""), publica,
    };
    setSalvando(true);
    try {
      if (t) await editarTarefa(t.id, dados);
      else await criarTarefa(dados);
    } catch (e) {
      setErros({ geral: e instanceof Error ? e.message : String(e) });
      setSalvando(false);
      return;
    }
    aoFechar();
    depoisDeMudar(opcoes.aoSalvar);
  };

  const campo = (nome: keyof Erros) => ({ id: `${id}-${nome}`, "aria-invalid": erros[nome] ? true : undefined,
    "aria-describedby": erros[nome] ? `${id}-${nome}-erro` : undefined });
  const erro = (nome: keyof Erros) => erros[nome]
    ? <span className="tarefa-form-erro" id={`${id}-${nome}-erro`}>{erros[nome]}</span> : null;
  const limpar = (nome: keyof Erros) => erros[nome] && setErros((e) => ({ ...e, [nome]: undefined }));

  return (
    <Modal titulo={t ? "Editar tarefa" : "Nova tarefa"} aoFechar={aoFechar} className="tarefa-modal"
      rodape={<>
        <Botao onClick={aoFechar}>Cancelar</Botao>
        <Botao papel="primary" type="submit" form={`${id}-form`} carregando={salvando}>Salvar</Botao>
      </>}>
      <form id={`${id}-form`} className="tarefa-form" noValidate onSubmit={(e) => { e.preventDefault(); salvar(); }}>
        <div className="campo-migracao">
          <label htmlFor={`${id}-cliente`}>Cliente{clienteFixoId ? "" : " (opcional)"}</label>
          {clienteFixoId
            ? <span className="tarefa-form-tag" id={`${id}-cliente`}>{clienteNome || "Carregando…"}</span>
            : <Combobox id={`${id}-cliente`} placeholder="Deixe em branco para não vincular" invalido={!!erros.cliente}
                opcoes={listaClientes.map((c) => ({ valor: String(c.id), rotulo: c.cliente }))}
                valor={clienteId} aoMudar={(v, texto) => { setClienteId(v); setClienteTexto(texto); limpar("cliente"); }} />}
          {erro("cliente")}
        </div>
        <label className="campo-migracao">
          <span>Título</span>
          <input type="text" value={titulo} maxLength={200} {...campo("titulo")}
            onChange={(e) => { setTitulo(e.target.value); limpar("titulo"); }} />
          {erro("titulo")}
        </label>
        <label className="campo-migracao">
          <span>Descrição</span>
          <textarea rows={3} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </label>
        <div className="tarefa-form-linha">
          <label className="campo-migracao">
            <span>Prazo</span>
            <input type="date" value={prazo} {...campo("data_limite")}
              onChange={(e) => { setPrazo(e.target.value); limpar("data_limite"); }} />
            {erro("data_limite")}
          </label>
          <label className="campo-migracao">
            <span>Responsável</span>
            <select value={responsavel} {...campo("responsavel")} onChange={(e) => { setResponsavel(e.target.value); limpar("responsavel"); }}>
              {!listaResp.some((u) => u.id === responsavel)
                ? <option value={responsavel}>{t?.responsavel_nome || (listaResp.length ? "Escolha…" : "Carregando…")}</option> : null}
              {listaResp.map((u) => <option key={u.id} value={u.id}>{u.nome || "(sem nome)"}</option>)}
            </select>
            {erro("responsavel")}
          </label>
        </div>
        <Switch ligado={publica} aoMudar={setPublica} rotulo="Pública" dica="Aparece no Quadro da Equipe" />
        {erros.geral ? <p className="tarefa-form-erro" role="alert">{erros.geral}</p> : null}
      </form>
    </Modal>
  );
}
