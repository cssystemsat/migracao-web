import { useEffect, useRef, useState } from "react";
import { api } from "../../../api";
import { Botao } from "../../../componentes/Botao";
import { Modal } from "../../../componentes/Modal";
import { abrirAvulso } from "../../../ilhas";
import { limparCacheResponsaveis } from "../../../responsaveis";
import { json, mensagem } from "../dados";
import { areaComFases, areaSemFases, ROTULO_VINCULO, type Vinculo } from "./regras";

// Transferir carteira (2026-12-05, só admin). Componente único: painel
// "Transferir carteira" do modal de usuário, "Transferir agora" do bloqueio
// 409 e seleção de clientes nas listas (CRM → Clientes, clientes da fase),
// que abrem pela ponte window.abrirTransferirCarteira.
// POST /api/clientes/transferir-responsavel: com simular, só devolve quem
// seria transferido (transferiveis) e quem não tem destino (inelegiveis).

export type OpcoesTransferir = {
  tipo?: Vinculo;
  origemId?: string | null;
  origemNome?: string;
  clienteIds?: number[] | null;
  area?: string; // da origem: CS só transfere CSM/Implantador; Comercial só Consultor Comercial
  aoConcluir?: () => void;
};

declare global {
  interface Window {
    abrirTransferirCarteira?: (opcoes: OpcoesTransferir) => void;
    limparCacheResponsaveisFiltro?: () => void; // filtros por responsável do JS antigo (crm.js)
  }
}

const QUERY_DESTINO: Record<Vinculo, string> = { csm: "carteira=CS", implantador: "carteira=CS&fase=implantacao", comercial: "carteira=Comercial" };

type Simulacao = {
  transferiveis: { cliente_id: number; cliente: string; atual_nome?: string }[];
  inelegiveis: { cliente_id: number; cliente: string; motivo: string }[];
};
type Resposta<T> = T & { ok: boolean; error?: string };

export function FormTransferir({ tipo: tipoInicial = "csm", origemId = null, origemNome = "", clienteIds = null, area = "", aoConcluir, aoTerminar }: OpcoesTransferir & {
  aoTerminar?: () => void; // depois de transferir (o modal avulso fecha aqui)
}) {
  const [tipo, setTipo] = useState<Vinculo>(tipoInicial);
  const [destinos, setDestinos] = useState<{ id: string; nome: string }[]>([]);
  const [destino, setDestino] = useState("");
  const [motivo, setMotivo] = useState("");
  const [sim, setSim] = useState<Simulacao | null>(null);
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [rodada, setRodada] = useState(0); // refaz a simulação depois de transferir
  const vivo = useRef(true);
  useEffect(() => () => { vivo.current = false; }, []);

  const tipos = (["csm", "implantador", "comercial"] as Vinculo[]).filter((t) =>
    !((area === areaSemFases() && t !== "comercial") || (area === areaComFases() && t === "comercial")));

  useEffect(() => {
    let ativo = true;
    setDestino("");
    setDestinos([]);
    api<Resposta<{ usuarios?: { id: string; nome: string }[] }>>(`/api/app-usuarios/opcoes?${QUERY_DESTINO[tipo]}`)
      .then((d) => { if (ativo) setDestinos((d.ok ? d.usuarios || [] : []).filter((u) => u.id !== origemId)); })
      .catch(() => { if (ativo) setDestinos([]); });
    return () => { ativo = false; };
  }, [tipo, origemId]);

  const corpo = (extra: object) => ({ tipo, destino_id: destino, origem_id: origemId, cliente_ids: clienteIds, ...extra });

  useEffect(() => {
    setSim(null);
    setErro("");
    if (!destino) return;
    let ativo = true;
    api<Resposta<Simulacao>>("/api/clientes/transferir-responsavel", json("POST", corpo({ simular: true })))
      .then((d) => {
        if (!ativo) return;
        if (!d.ok) { setErro(d.error || "Falha ao simular."); return; }
        setSim(d);
        setMarcados(new Set(d.transferiveis.map((c) => c.cliente_id)));
      })
      .catch((e) => { if (ativo) setErro(mensagem(e)); });
    return () => { ativo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destino, rodada]);

  const confirmar = async () => {
    const ids = [...marcados];
    if (!ids.length) return;
    setEnviando(true);
    try {
      const d = await api<Resposta<{ transferidos: unknown[]; destino: { nome: string } }>>(
        "/api/clientes/transferir-responsavel", json("POST", corpo({ cliente_ids: ids, motivo })));
      if (!d.ok) { setErro(d.error || "Falha ao transferir."); return; }
      window.alert(`${d.transferidos.length} cliente(s) transferido(s) para ${d.destino.nome}.`);
      limparCacheResponsaveis();
      window.limparCacheResponsaveisFiltro?.();
      aoConcluir?.();
      aoTerminar?.();
      if (vivo.current) { setMotivo(""); setRodada((r) => r + 1); }
    } catch (e) {
      setErro(mensagem(e));
    } finally {
      if (vivo.current) setEnviando(false);
    }
  };

  return (
    <div className="form-usuario transferir-form">
      <p className="usuario-secao-ajuda">
        {origemId
          ? `De: ${origemNome}${clienteIds ? ` · ${clienteIds.length} cliente(s)` : " · todos os clientes"}`
          : `${clienteIds?.length ?? 0} cliente(s) selecionado(s) — sai de cada responsável atual`}
      </p>
      <select value={tipo} onChange={(e) => setTipo(e.target.value as Vinculo)} aria-label="Vínculo a transferir" title="Que vínculo transferir">
        {tipos.map((t) => <option key={t} value={t}>{ROTULO_VINCULO[t]}</option>)}
      </select>
      <select value={destino} onChange={(e) => setDestino(e.target.value)} aria-label="Destino" title="Quem recebe os clientes (só ativos elegíveis)">
        <option value="">Destino…</option>
        {destinos.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
      </select>
      <textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo"
        placeholder="Motivo (opcional) — aparece no histórico do cliente" />
      {sim ? (
        <div className="usuario-fases transferir-clientes">
          {!sim.transferiveis.length ? "Nenhum cliente pode ir para esse destino." : sim.transferiveis.map((c) => (
            <label key={c.cliente_id} className="usuario-check">
              <input type="checkbox" checked={marcados.has(c.cliente_id)} onChange={(e) => setMarcados((m) => {
                const novo = new Set(m);
                if (e.target.checked) novo.add(c.cliente_id); else novo.delete(c.cliente_id);
                return novo;
              })} />
              {" "}{c.cliente}{c.atual_nome ? ` (hoje: ${c.atual_nome})` : ""}
            </label>
          ))}
        </div>
      ) : null}
      {sim?.inelegiveis.length ? (
        <div className="usuario-pendentes">
          <p>Sem destino elegível (não serão transferidos):</p>
          <ul>{sim.inelegiveis.map((c) => <li key={c.cliente_id}>{c.cliente} — {c.motivo}</li>)}</ul>
        </div>
      ) : null}
      {erro ? <p className="placeholder erro" role="alert">{erro}</p> : null}
      <div className="form-credencial-botoes">
        <Botao papel="primary" carregando={enviando} disabled={!sim || !marcados.size} onClick={confirmar}>Transferir</Botao>
      </div>
    </div>
  );
}

// Ponte do JS antigo e das telas React: abre o formulário num modal próprio.
export function abrirTransferirCarteira(opcoes: OpcoesTransferir) {
  abrirAvulso((fechar) => (
    <Modal titulo="Transferir carteira" className="modal-usuario" aoFechar={fechar}>
      <FormTransferir {...opcoes} aoTerminar={fechar} />
    </Modal>
  ));
}
