import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, ErroApi } from "../../api";
import { Modal } from "../../componentes/Modal";
import { rotuloEtapa as faseDoCliente, type ClienteCrm } from "../clientes-crm/dados";
import type { MigracaoControle } from "./dados";

// Modais do Controle de Migração (antes no static/js/migracao.js, com os
// templates modais/paralisar-migracao.html e modais/adicionar-migracao.html).

const mensagem = (e: unknown) => (e instanceof ErroApi || e instanceof Error ? e.message : String(e));

// Motivo da paralisação (2026-12-14): abre ao arrastar o card para a coluna
// "Paralisada". Obrigatório; vai para a Timeline do cliente.
export function ModalParalisar({ c, aoFechar, aoConfirmar }: {
  c: MigracaoControle; aoFechar: () => void; aoConfirmar: (motivo: string) => Promise<boolean>;
}) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const texto = motivo.trim();
    if (!texto) { setErro("Informe por que a migração está paralisada."); return; }
    setEnviando(true);
    const ok = await aoConfirmar(texto);
    setEnviando(false);
    if (ok) aoFechar();
  };

  return (
    <Modal titulo="Paralisar migração" aoFechar={aoFechar}>
      <form className="form-migracao" onSubmit={enviar}>
        <p className="placeholder">Cliente: <strong>{c.nome || ""}</strong></p>
        <label className="campo-migracao">
          <span>Por que a migração está paralisada? *</span>
          <textarea rows={4} maxLength={2000} value={motivo} onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ex.: cliente pediu para pausar até o fim do mês; aguardando acesso à plataforma antiga..." />
        </label>
        {erro && <p className="acesso-erro" role="alert">{erro}</p>}
        <div className="form-credencial-botoes">
          <button type="submit" className="btn-primary" disabled={enviando}>Paralisar</button>
          <button type="button" className="btn-secondary" onClick={aoFechar}>Cancelar</button>
        </div>
      </form>
    </Modal>
  );
}

// "+ Adicionar migração": escolhe um cliente JÁ cadastrado (não cria cliente).
// Quem já tem migração ativa aparece desabilitado (só uma ativa por vez).
export function ModalAdicionarMigracao({ ativos, aoFechar, aoCriar }: {
  ativos: ReadonlySet<number>; aoFechar: () => void; aoCriar: () => void;
}) {
  const [clientes, setClientes] = useState<ClienteCrm[] | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [enviando, setEnviando] = useState<number | null>(null);

  useEffect(() => {
    let vivo = true;
    api<{ ok: boolean; error?: string; clientes?: ClienteCrm[] }>("/api/clientes")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar clientes.");
        setClientes(r.clientes || []);
      })
      .catch((e) => vivo && setErro(mensagem(e)));
    return () => { vivo = false; };
  }, []);

  const termo = busca.trim().toLowerCase();
  const filtrados = useMemo(() => (clientes || [])
    .filter((c) => !termo || `${c.cliente || ""} ${c.idcentral || ""}`.toLowerCase().includes(termo))
    .sort((a, b) => String(a.cliente || "").localeCompare(String(b.cliente || ""), "pt-BR"))
    .slice(0, 100), [clientes, termo]);

  const iniciar = async (c: ClienteCrm) => {
    if (!window.confirm(`Iniciar uma migração para "${c.cliente}"?`)) return;
    setEnviando(c.id);
    try {
      const r = await api<{ ok: boolean; error?: string }>(`/api/clientes/${c.id}/migracoes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!r.ok) throw new Error(r.error || "falha desconhecida");
      aoFechar();
      aoCriar();
    } catch (e) {
      setEnviando(null);
      window.alert(`Erro ao iniciar migração: ${mensagem(e)}`);
    }
  };

  let lista;
  if (erro) lista = <p className="placeholder erro">{erro}</p>;
  else if (clientes === null) lista = <p className="placeholder">Carregando clientes...</p>;
  else if (!filtrados.length) {
    lista = (
      <p className="placeholder">
        {termo ? "Nenhum cliente encontrado. O cliente precisa estar cadastrado antes de receber uma migração." : "Nenhum cliente cadastrado."}
      </p>
    );
  } else {
    lista = filtrados.map((c) => {
      const ativo = ativos.has(c.id);
      return (
        <button key={c.id} type="button" className="adicionar-migracao-item" disabled={ativo || enviando !== null}
          onClick={() => iniciar(c)}>
          <span className="adicionar-migracao-item-textos">
            <strong>{c.cliente || "(sem nome)"}</strong>
            <span>IdCentral {c.idcentral} · {faseDoCliente(c)}</span>
          </span>
          {ativo && <span className="adicionar-migracao-item-aviso">Migração em andamento</span>}
        </button>
      );
    });
  }

  return (
    <Modal titulo="Adicionar migração" aoFechar={aoFechar} estreito>
      <p className="adicionar-migracao-ajuda">
        Escolha um cliente já cadastrado. A migração começa na etapa Análise — plataforma, planilha e acesso você
        preenche depois, na aba Migração da Ficha do cliente.
      </p>
      <input type="search" className="adicionar-migracao-busca" placeholder="Buscar por nome ou IdCentral..."
        autoComplete="off" aria-label="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <div className="adicionar-migracao-lista">{lista}</div>
    </Modal>
  );
}
