import { CampoCalendario } from "../../../componentes/CampoCalendario";
import { useId, useState, type FormEvent } from "react";
import { api, ErroApi } from "../../../api";
import { Modal } from "../../../componentes/Modal";
import { abrirAvulso } from "../../../ilhas";
import type { Projeto } from "../../projetos-crm/dados";

// "Novo projeto" do cliente (antes templates/modais/novo-projeto.html +
// static/js/crm.js). Abre pela aba Projetos e pelo menu Adicionar da Ficha
// (tela/estadoFicha.ts, novoProjeto) e pelo
// CRM → Projetos depois de escolher o cliente. O projeto nasce com 3 etapas
// padrão; o resto se preenche no detalhe.

export type ClienteNovoProjeto = { id: number; idcentral?: string | null; cliente?: string | null };
export type AoCriarProjeto = (projeto: Projeto, cliente: ClienteNovoProjeto) => void;

export function ModalNovoProjeto({ cliente, aoCriar, aoFechar }: {
  cliente: ClienteNovoProjeto; aoCriar?: AoCriarProjeto; aoFechar: () => void;
}) {
  const idForm = useId();
  const [titulo, setTitulo] = useState("");
  const [status, setStatus] = useState("planejado");
  const [prazo, setPrazo] = useState("");
  const [placas, setPlacas] = useState("");
  const [hardware, setHardware] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setErro("");
    try {
      const data = await api<{ ok: boolean; error?: string; projeto: Projeto }>(`/api/clientes/${cliente.id}/projetos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ titulo, status, qtd_placas: placas, hardware, prazo }),
      });
      if (!data.ok) throw new Error(data.error || "Erro ao salvar.");
      aoFechar();
      aoCriar?.(data.projeto, cliente);
    } catch (err) {
      setErro(err instanceof ErroApi || err instanceof Error ? err.message : String(err));
      setSalvando(false);
    }
  };

  return (
    <Modal titulo="Novo projeto" subtitulo={`${cliente.cliente || cliente.idcentral} (#${cliente.idcentral})`} estreito aoFechar={aoFechar}
      rodape={(
        <div className="proj-novo-acoes">
          <button type="button" className="btn-secondary" onClick={aoFechar}>Cancelar</button>
          <button type="submit" form={idForm} className="btn-primary" disabled={salvando}>Criar projeto</button>
        </div>
      )}>
      <form id={idForm} className="proj-novo-corpo" onSubmit={enviar}>
        <label className="proj-campo largo">
          <span className="proj-campo-rotulo">Título *</span>
          <input type="text" required maxLength={200} placeholder="Ex.: Espelhamento pra gerenciadora de risco"
            value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </label>
        <label className="proj-campo">
          <span className="proj-campo-rotulo">Estado atual</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="planejado">Planejado</option>
            <option value="em_andamento">Em andamento</option>
          </select>
        </label>
        <label className="proj-campo">
          <span className="proj-campo-rotulo">Prazo</span>
          <CampoCalendario valor={prazo} aoMudar={setPrazo} />
        </label>
        <label className="proj-campo">
          <span className="proj-campo-rotulo">Quantidade de placas</span>
          <input type="number" min={0} value={placas} onChange={(e) => setPlacas(e.target.value)} />
        </label>
        <label className="proj-campo">
          <span className="proj-campo-rotulo">Hardware</span>
          <input type="text" maxLength={200} value={hardware} onChange={(e) => setHardware(e.target.value)} />
        </label>
        <p className="proj-novo-ajuda largo">Começa com as etapas Levantamento inicial, Configuração do projeto e Validação com o cliente — dá pra mudar depois.</p>
        {erro && <p className="proj-novo-erro largo" role="alert">{erro}</p>}
      </form>
    </Modal>
  );
}

export function abrirModalNovoProjeto(cliente: ClienteNovoProjeto, aoCriar?: AoCriarProjeto) {
  abrirAvulso((fechar) => <ModalNovoProjeto cliente={cliente} aoCriar={aoCriar} aoFechar={fechar} />);
}
