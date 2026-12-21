import { useState } from "react";
import { api } from "../../api";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { mensagemDeErro } from "./jobs";

// Ferramentas → Sincronizar Planilha (só admin; React desde 2026-12-21, antes
// static/js/ferramentas.js). Dois passos, mesmo racional do preview/confirmar
// da Importação de Clientes: 1) busca a planilha de CS e mostra o que mudaria
// (nada é gravado; o sync_id fica no servidor); 2) grava só ao confirmar.

type Mudanca = { campo: string; rotulo: string; de: unknown; para: unknown };
type Item = { idcentral?: string; cliente?: string; acao: "criar" | "atualizar"; mudancas: Mudanca[] };
type Preview = {
  ok: boolean; error?: string; sync_id: string; total_linhas: number;
  resumo: { criar: number; atualizar: number; sem_idcentral: number };
  sem_idcentral?: string[]; itens: Item[];
};
type Aplicado = { ok: boolean; error?: string; criados: number; atualizados: number; ignorados?: unknown[] };

const s = (n: number, sufixo = "s") => (n === 1 ? "" : sufixo);
const moeda = (v: unknown) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function valorMudanca(campo: string, valor: unknown) {
  if (campo === "valor_contrato") return moeda(valor);
  const texto = String(valor ?? "").trim();
  return texto || "(vazio)";
}

// Uma linha por campo que muda; cliente e ação em todas (a tabela ordena).
type LinhaMudanca = { chave: string; cliente: string; acao: string; rotulo: string; de: string; para: string };

export function linhasMudancas(itens: Item[]): LinhaMudanca[] {
  return itens.flatMap((item, i) => item.mudancas.map((m, j) => ({
    chave: `${i}-${j}`,
    cliente: item.cliente || item.idcentral || "",
    acao: item.acao === "criar" ? "Criar cliente" : "Atualizar",
    rotulo: m.rotulo,
    de: valorMudanca(m.campo, m.de),
    para: valorMudanca(m.campo, m.para),
  })));
}

const COLUNAS: Coluna<LinhaMudanca>[] = [
  { id: "cliente", rotulo: "Cliente", valor: (l) => l.cliente },
  { id: "acao", rotulo: "Ação", valor: (l) => l.acao },
  { id: "campo", rotulo: "Campo", valor: (l) => l.rotulo },
  { id: "de", rotulo: "De", valor: (l) => l.de },
  { id: "para", rotulo: "Para", valor: (l) => l.para },
];

export function SyncPlanilha() {
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);
  const [status, setStatus] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [aplicando, setAplicando] = useState(false);

  const buscar = async () => {
    setPreview(null);
    setStatus("Buscando planilha...");
    try {
      const r = await api<Preview>("/api/clientes/sync-planilha/preview");
      if (!r.ok) { setStatus(`Erro: ${r.error || "falha desconhecida"}`); return; }
      setStatus("");
      setPreview(r);
    } catch (e) {
      setStatus(`Erro: ${mensagemDeErro(e)}`);
    }
  };

  const aplicar = async () => {
    if (!preview) return;
    setAplicando(true);
    setStatus("Aplicando...");
    try {
      const r = await api<Aplicado>("/api/clientes/sync-planilha/aplicar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sync_id: preview.sync_id }),
      });
      if (!r.ok) { setStatus(`Erro: ${r.error || "falha desconhecida"}`); return; }
      let texto = `Aplicado: ${r.criados} criado${s(r.criados)}, ${r.atualizados} atualizado${s(r.atualizados)}.`;
      if (r.ignorados?.length) texto += ` ${r.ignorados.length} ignorado${s(r.ignorados.length)} (mudou nesse meio tempo).`;
      setStatus(texto);
      setPreview(null);
    } catch (e) {
      setStatus(`Erro: ${mensagemDeErro(e)}`);
    } finally {
      setAplicando(false);
    }
  };

  const p = preview;
  return (
    <>
      <div className="ferramentas-secao">
        <div className="botoes botoes-linha">
          <button type="button" onClick={buscar}>Buscar alterações</button>
          {p && p.itens.length > 0 && (
            <button type="button" className="btn-primary" disabled={aplicando} onClick={aplicar}>Aplicar sincronização</button>
          )}
        </div>
        <p className="placeholder" role="status">{status}</p>
      </div>
      {p && (
        <div>
          <p className="placeholder">
            {p.total_linhas} linhas na planilha — {p.resumo.criar} cliente{s(p.resumo.criar)} novo{s(p.resumo.criar)},{" "}
            {p.resumo.atualizar} pra atualizar, {p.resumo.sem_idcentral} sem Id central (ignorado{s(p.resumo.sem_idcentral)}).
          </p>
          {!!p.sem_idcentral?.length && <p className="placeholder">Sem Id central na planilha: {p.sem_idcentral.join(", ")}</p>}
          {!p.itens.length ? <p className="placeholder">Nada pra sincronizar — o app já está igual à planilha.</p> : (
            <Tabela linhas={linhasMudancas(p.itens)} colunas={COLUNAS} chave={(l) => l.chave} ordem={ordem} aoOrdenar={setOrdem} />
          )}
        </div>
      )}
    </>
  );
}
