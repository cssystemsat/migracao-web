import { Fragment, useEffect, useState } from "react";
import { Botao } from "../../../componentes/Botao";
import { api } from "../../../api";
import { dataBr, json, mensagem, numeroBr, pedir, semAcento } from "../dados";

// Integrações → Bases SSX sem cliente: vincula a base a um cliente EXISTENTE
// (nunca cria cliente). Uma busca aberta por vez, logo abaixo da base.
type Base = { base_ssx: string; linhas: number; ultima_data: string };
type ClienteVinculo = { id: number; idcentral: string; cliente: string; base_ssx?: string | null };

// Cache de /api/clientes enquanto a tela está aberta.
let clientesCache: ClienteVinculo[] | null = null;

export function filtrarClientesVinculo(clientes: ClienteVinculo[], busca: string) {
  const termo = semAcento(busca.trim());
  if (termo.length < 2) return null;
  return clientes.filter((c) => semAcento(c.cliente).includes(termo) || semAcento(c.idcentral).includes(termo)).slice(0, 8);
}

function BuscaVinculo({ base, aoVincular }: { base: string; aoVincular: () => void }) {
  const [clientes, setClientes] = useState<ClienteVinculo[] | null>(clientesCache);
  const [busca, setBusca] = useState("");
  const [msg, setMsg] = useState(clientesCache ? "" : "Carregando clientes...");

  useEffect(() => {
    if (clientesCache) return;
    api<{ ok: boolean; clientes?: ClienteVinculo[] }>("/api/clientes")
      .then((d) => { clientesCache = d.ok ? d.clientes || [] : []; })
      .catch(() => { clientesCache = []; })
      .finally(() => { setClientes(clientesCache); setMsg(""); });
  }, []);

  const vincular = async (c: ClienteVinculo) => {
    setMsg("Vinculando...");
    try {
      await pedir("/api/admin/urs/vincular", json("POST", { base_ssx: base, cliente_id: c.id }), "Falha ao vincular.");
      c.base_ssx = base;
      aoVincular();
    } catch (e) {
      setMsg(`Erro: ${mensagem(e)}`);
    }
  };

  const achados = clientes ? filtrarClientesVinculo(clientes, busca) : null;
  return (
    <tr className="urs-vinculo-linha">
      <td colSpan={4}>
        <input type="search" className="urs-vinculo-busca" autoFocus placeholder={`Buscar cliente para ${base} (nome ou IdCentral)`}
          value={busca} onChange={(e) => setBusca(e.target.value)} />
        <div className="urs-vinculo-resultados">
          {achados && !achados.length ? "Nenhum cliente encontrado." : null}
          {(achados ?? []).map((c) => (
            <button key={c.id} type="button" className="urs-vinculo-opcao" disabled={!!c.base_ssx} onClick={() => vincular(c)}>
              {c.cliente} · {c.idcentral}{c.base_ssx ? ` (já vinculado a ${c.base_ssx})` : ""}
            </button>
          ))}
        </div>
        <p className="placeholder">{msg}</p>
      </td>
    </tr>
  );
}

export function BasesSemCliente() {
  const [bases, setBases] = useState<Base[] | null>(null);
  const [erro, setErro] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let vivo = true;
    pedir<{ bases: Base[] }>("/api/admin/urs/sem-cliente")
      .then((d) => { if (vivo) { setBases(d.bases); setErro(""); } })
      .catch((e) => { if (vivo) setErro(`Não foi possível carregar: ${mensagem(e)}`); });
    return () => { vivo = false; };
  }, [recarga]);

  useEffect(() => () => { clientesCache = null; }, []);

  return (
    <div className="ficha-painel urs-config" id="urs-sem-cliente">
      <h3>Bases SSX sem cliente vinculado</h3>
      <p className="placeholder">As medições dessas bases já estão guardadas. Ao vincular, elas passam a aparecer na Ficha do cliente. Daqui só se vincula a cliente existente.</p>
      {erro ? <p className="placeholder">{erro}</p> : null}
      {!bases && !erro ? <p className="placeholder">Carregando...</p> : null}
      {bases && !bases.length ? <p className="placeholder">Todas as bases importadas estão vinculadas a um cliente.</p> : null}
      {bases && bases.length ? (
        <table className="tabela-saida urs-sem-cliente-tabela">
          <thead><tr><th>Base SSX</th><th>Linhas</th><th>Última aparição</th><th /></tr></thead>
          <tbody>
            {bases.map((b) => (
              <Fragment key={b.base_ssx}>
                <tr>
                  <td>{b.base_ssx}</td>
                  <td>{numeroBr(b.linhas)}</td>
                  <td>{dataBr(b.ultima_data)}</td>
                  <td><Botao onClick={() => setAberta(b.base_ssx)}>Vincular</Botao></td>
                </tr>
                {aberta === b.base_ssx ? (
                  <BuscaVinculo base={b.base_ssx} aoVincular={() => { setAberta(null); setRecarga((n) => n + 1); }} />
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}
