import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../../../api";
import { Combobox } from "../../../componentes/Combobox";
import { Modal } from "../../../componentes/Modal";
import { abrirAvulso } from "../../../ilhas";
import { flagApi } from "../api";
import { NIVEL_ROTULO } from "../dados";
import type { FlagDetalhe, UsuarioOpcao } from "../detalhe/tipos";
import { NIVEIS } from "../detalhe/regras";
import { carregarPessoas, ListaPessoas } from "../pessoas";

// Nova flag em React (2026-12-16). abrirNovaFlag({ cliente?, aoCriar? }) (acoesApp.ts)
// tem a mesma assinatura da função antiga do crm.js. Sem `cliente`, escolhe
// na lista de clientes ativos (fora os em churn); com `cliente`
// ({id, cliente, idcentral}), o campo some e os acompanhantes sugeridos já
// vêm marcados (GET /api/clientes/<id>/flags/sugestao-acompanhantes).

export type ClienteNovaFlag = { id: number; cliente: string; idcentral: string };
export type OpcoesNovaFlag = { cliente?: ClienteNovaFlag | null; aoCriar?: ((flag: FlagDetalhe) => void) | null };

type ClienteLista = ClienteNovaFlag & { em_churn?: boolean };

export function ModalNovaFlag({ cliente: fixo, aoCriar, aoFechar }: {
  cliente?: ClienteNovaFlag | null;
  aoCriar?: ((flag: FlagDetalhe) => void) | null;
  aoFechar: () => void;
}) {
  const [clientes, setClientes] = useState<ClienteLista[]>([]);
  const [clienteId, setClienteId] = useState(fixo ? String(fixo.id) : "");
  const [nivel, setNivel] = useState("yellow");
  const [problema, setProblema] = useState("");
  const [usuarios, setUsuarios] = useState<UsuarioOpcao[]>([]);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    const pedidos: Promise<unknown>[] = [carregarPessoas().then(setUsuarios)];
    if (!fixo) {
      pedidos.push(api<{ ok: boolean; error?: string; clientes?: ClienteLista[] }>("/api/clientes").then((d) => {
        if (!d.ok) throw new Error(d.error || "Falha na operação.");
        setClientes((d.clientes || []).filter((c) => !c.em_churn));
      }));
    }
    Promise.all(pedidos).catch((e) => setErro((e as Error).message));
  }, [fixo]);

  // Escolheu o cliente: marca os acompanhantes sugeridos (sem sugestão, a
  // lista continua editável à mão).
  useEffect(() => {
    if (!clienteId) return;
    let vivo = true;
    flagApi(`/api/clientes/${clienteId}/flags/sugestao-acompanhantes`)
      .then((d) => { if (vivo) setMarcados(new Set(((d as { usuario_ids?: (number | string)[] }).usuario_ids || []).map(String))); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [clienteId]);

  const opcoes = useMemo(() => clientes.map((c) => ({ valor: String(c.id), rotulo: `${c.cliente} (${c.idcentral})` })), [clientes]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!clienteId) return setErro("Escolha o cliente na lista.");
    setSalvando(true);
    setErro("");
    try {
      const { flag } = await flagApi("/api/flags", "POST", {
        cliente_id: Number(clienteId), nivel, problema, acompanhantes: [...marcados],
      });
      aoFechar();
      aoCriar?.(flag!);
    } catch (err) {
      setErro((err as Error).message);
      setSalvando(false);
    }
  }

  return (
    <Modal titulo={fixo ? `Nova flag · ${fixo.cliente}` : "Nova flag"} aoFechar={aoFechar} className="modal-usuario">
      <form className="flag-form" onSubmit={salvar}>
        {!fixo && (
          <label className="flags-campo"><span>Cliente</span>
            <Combobox opcoes={opcoes} valor={clienteId} placeholder="Digite o nome ou IdCentral..."
              aoMudar={(valor) => setClienteId(valor)} /></label>
        )}
        <label className="flags-campo"><span>Nível</span>
          <select value={nivel} onChange={(e) => setNivel(e.target.value)}>
            {NIVEIS.map((n) => <option key={n} value={n}>{NIVEL_ROTULO[n]}</option>)}
          </select></label>
        <label className="flags-campo"><span>Problema</span>
          <textarea rows={4} maxLength={4000} placeholder="Descreva o problema do cliente..." value={problema}
            onChange={(e) => setProblema(e.target.value)} {...(fixo ? { "data-autofoco": "" } : {})} /></label>
        <div className="flags-campo"><span>Acompanhantes</span></div>
        <ListaPessoas usuarios={usuarios} marcados={marcados} aoMudar={setMarcados} />
        {erro && <p className="feed-erro" role="alert">{erro}</p>}
        <div className="form-credencial-botoes">
          <button type="submit" className="btn-primary" disabled={salvando}>Abrir flag</button>
        </div>
      </form>
    </Modal>
  );
}

export function abrirNovaFlag({ cliente = null, aoCriar = null }: OpcoesNovaFlag = {}) {
  abrirAvulso((fechar) => <ModalNovaFlag cliente={cliente} aoCriar={aoCriar} aoFechar={fechar} />);
}
