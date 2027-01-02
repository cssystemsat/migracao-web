import { useEffect, useId, useState } from "react";
import { Botao } from "../componentes/Botao";
import { Combobox } from "../componentes/Combobox";
import { Modal } from "../componentes/Modal";
import { Segmentado } from "../componentes/Segmentado";
import { Switch } from "../componentes/Switch";
import { depoisDeMudar } from "./acoes";
import { criarTarefa, editarTarefa, listarClientes, listarResponsaveis, type OpcaoCliente, type OpcaoUsuario } from "./api";
import { CampoPrazo } from "./CampoPrazo";
import type { OpcoesModalTarefa } from "./modais";
import { hojeSP } from "./status";
import type { DadosTarefa } from "./tipos";
import { OPCOES_URGENCIA, type Urgencia } from "./urgencia";
import { usuarioAtualId } from "./usuario";

// Nova / Editar tarefa. Switch "Vincular a um cliente": desligado, sem
// cliente; ligado, combobox pesquisável. Com cliente fixo (aberto da Ficha,
// ou tarefa que já tem cliente) o switch nasce ligado e o cliente vira tag;
// desligar avisa que a tarefa sai da Ficha e, ao salvar, desvincula
// (cliente_id vazio). Nova tarefa nasce privada (Pública desligado, 2026-12-10).
// Próxima ação (Dashboard de Implantação): é sempre daquele cliente, então a
// nova não mostra o switch.

// As duas listas mudam pouco: uma carga por página aberta.
let cacheResponsaveis: Promise<OpcaoUsuario[]> | null = null;
let cacheClientes: Promise<OpcaoCliente[]> | null = null;
const responsaveis = () => (cacheResponsaveis ??= listarResponsaveis().catch((e) => { cacheResponsaveis = null; throw e; }));
const clientes = () => (cacheClientes ??= listarClientes().catch((e) => { cacheClientes = null; throw e; }));

type Erros = Partial<Record<"titulo" | "data_limite" | "cliente" | "responsavel" | "geral", string>>;

export function TarefaFormModal({ opcoes, aoFechar }: { opcoes: OpcoesModalTarefa; aoFechar: () => void }) {
  const id = useId();
  const t = opcoes.tarefa ?? null;
  const proxima = t ? null : opcoes.proximaAcao ?? null;
  const clienteFixoId = Number(opcoes.clienteId || t?.cliente_id || 0) || null;

  const [titulo, setTitulo] = useState(t?.titulo ?? opcoes.rascunho?.titulo ?? "");
  const [descricao, setDescricao] = useState(t?.descricao ?? opcoes.rascunho?.descricao ?? "");
  // Tarefa nova já nasce com prazo hoje (como o adicionar rápido).
  const hoje = hojeSP();
  const [prazo, setPrazo] = useState(t?.data_limite ?? opcoes.rascunho?.data_limite ?? hoje);
  const [responsavel, setResponsavel] = useState(t?.responsavel_id ?? opcoes.responsavelId ?? usuarioAtualId());
  const [urgencia, setUrgencia] = useState<Urgencia>(t?.urgencia ?? opcoes.rascunho?.urgencia ?? "normal");
  const [publica, setPublica] = useState(t ? t.publica : false);
  const [vincular, setVincular] = useState(!!clienteFixoId);
  const [clienteId, setClienteId] = useState("");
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
    if (vincular && !clienteFixoId && !clienteId) novos.cliente = "Escolha o cliente ou desligue o vínculo";
    setErros(novos);
    if (Object.keys(novos).length) return;

    const dados: DadosTarefa = {
      titulo: titulo.trim(), descricao: descricao.trim(), data_limite: prazo, responsavel_id: responsavel,
      cliente_id: !vincular ? "" : clienteFixoId ?? Number(clienteId), publica, urgencia,
      ...(proxima && { proxima_acao: true as const, impedimento_id: proxima.impedimentoId ?? null, objetivo_id: proxima.objetivoId ?? null }),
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
    <Modal titulo={t ? "Editar tarefa" : proxima ? `Próxima ação de ${clienteNome || "…"}` : "Nova tarefa"}
      subtitulo={proxima?.ligadaA ? `Ligada a: ${proxima.ligadaA}` : undefined} aoFechar={aoFechar} className="tarefa-modal"
      rodape={<>
        <Botao onClick={aoFechar}>Cancelar</Botao>
        <Botao papel="primary" type="submit" form={`${id}-form`} carregando={salvando}>{proxima ? "Criar tarefa" : "Salvar"}</Botao>
      </>}>
      <form id={`${id}-form`} className="tarefa-form" noValidate onSubmit={(e) => { e.preventDefault(); salvar(); }}>
        {(proxima || t?.proxima_acao) && (
          <span className="tarefa-form-ajuda">
            Quem acessa o Dashboard de Implantação vê o título, o responsável e o prazo. Os detalhes seguem a visibilidade da tarefa.
          </span>
        )}
        {!proxima && <div className="tarefa-form-vinculo">
          <Switch ligado={vincular} aoMudar={(v) => { setVincular(v); limpar("cliente"); }} rotulo="Vincular a um cliente" />
          {vincular ? (
            <div className="campo-migracao">
              <label htmlFor={`${id}-cliente`}>Cliente</label>
              {clienteFixoId
                ? <span className="tarefa-form-tag" id={`${id}-cliente`}>{clienteNome || "Carregando…"}</span>
                : <Combobox id={`${id}-cliente`} placeholder="Digite o nome do cliente" invalido={!!erros.cliente}
                    opcoes={listaClientes.map((c) => ({ valor: String(c.id), rotulo: c.cliente }))}
                    valor={clienteId} aoMudar={(v) => { setClienteId(v); limpar("cliente"); }} />}
              {erro("cliente")}
              <span className="tarefa-form-ajuda">Aparece na Ficha do cliente para quem tem acesso a ela.</span>
            </div>
          ) : clienteFixoId ? (
            <p className="tarefa-form-aviso" role="status">A tarefa não vai mais aparecer na Ficha deste cliente.</p>
          ) : null}
        </div>}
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
        <div className="campo-migracao">
          <span id={`${id}-urgencia`}>Urgência</span>
          <Segmentado opcoes={OPCOES_URGENCIA} valor={urgencia} aoMudar={setUrgencia} rotulo="Urgência" />
        </div>
        <div className="campo-migracao">
          <span>Prazo</span>
          <CampoPrazo id={`${id}-data_limite`} valor={prazo} hoje={hoje} invalido={!!erros.data_limite}
            descritoPor={erros.data_limite ? `${id}-data_limite-erro` : undefined}
            aoMudar={(v) => { setPrazo(v); limpar("data_limite"); }} />
          {erro("data_limite")}
        </div>
        <div className="tarefa-form-linha">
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
        <Switch ligado={publica} aoMudar={setPublica} rotulo="Pública" dica="Aparece no Quadro da Equipe." />
        {erros.geral ? <p className="tarefa-form-erro" role="alert">{erros.geral}</p> : null}
      </form>
    </Modal>
  );
}
