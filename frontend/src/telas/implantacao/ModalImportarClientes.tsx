import { useState } from "react";
import { abrirAvulso } from "../../ilhas";
import { Modal } from "../../componentes/Modal";
import { ETAPA_ROTULO, type Etapa } from "./marcos";

// "Importar clientes por planilha" em React (antes templates/modais/
// importar-clientes.html + implantacao.js). Dois passos: sobe o arquivo e
// vê a prévia linha a linha (erros destacados, nada gravado ainda); depois
// confirma e grava. Aberto pelo "Importar planilha" do Controle de Marcos.

type LinhaPrevia = { linha: number; dados?: { idcentral?: string; cliente?: string; etapa?: string } | null; erro?: string | null };
export type Previa = { ok: boolean; error?: string; file_id: string; total: number; prontos: number; linhas: LinhaPrevia[] };
type Resultado = { ok: boolean; error?: string; sucessos: number; erros: unknown[] };

async function lerJson<T>(resp: Response): Promise<T> {
  return resp.json().catch(() => ({ ok: false, error: `HTTP ${resp.status}` }) as T);
}

export function ModalImportarClientes({ aoImportar, aoFechar }: { aoImportar: () => void; aoFechar: () => void }) {
  const [lendo, setLendo] = useState(false);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [importando, setImportando] = useState(false);
  const [concluido, setConcluido] = useState("");

  async function escolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    setPrevia(null);
    setConcluido("");
    setLendo(true);
    const corpo = new FormData();
    corpo.append("arquivo", arquivo);
    try {
      const data = await lerJson<Previa>(await fetch("/api/clientes/importar/preview", { method: "POST", body: corpo, credentials: "same-origin" }));
      if (!data.ok) { alert(data.error || "Falha ao ler planilha."); return; }
      setPrevia(data);
    } catch (err) {
      alert(String(err));
    } finally {
      setLendo(false);
    }
  }

  async function confirmar() {
    if (!previa || importando) return;
    setImportando(true);
    try {
      const data = await lerJson<Resultado>(await fetch("/api/clientes/importar/confirmar", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_id: previa.file_id }),
      }));
      if (!data.ok) throw new Error(data.error || "Falha ao importar.");
      setConcluido(`Concluído! ${data.sucessos} cliente(s) importado(s)${data.erros.length ? `, ${data.erros.length} com erro.` : "."}`);
      aoImportar();
    } catch (err) {
      alert(String(err));
    } finally {
      setImportando(false);
    }
  }

  const rotuloEtapa = (etapa?: string) => (etapa ? ETAPA_ROTULO[etapa as Etapa] || etapa : "-");
  const podeImportar = !!previa && previa.prontos > 0 && !concluido;

  return (
    <Modal titulo="Importar clientes por planilha" aoFechar={aoFechar} className="modal-grande">
      <p className="placeholder">
        Só o IdCentral é obrigatório — os outros campos podem ficar em
        branco. <a href="/api/clientes/importar/modelo">Baixar planilha modelo</a>.
      </p>
      <input type="file" accept=".xlsx,.xls" aria-label="Planilha de clientes" onChange={(e) => escolherArquivo(e.target.files?.[0])} />
      <div>
        {lendo && <p className="placeholder">Lendo planilha...</p>}
        {previa && (
          <>
            <p className="placeholder">{`${previa.prontos} de ${previa.total} linha(s) prontas para importar.`}</p>
            <table className="tabela-saida">
              <thead><tr><th>Linha</th><th>IdCentral</th><th>Cliente</th><th>Etapa</th><th>Status</th></tr></thead>
              <tbody>
                {previa.linhas.map((l) => (
                  <tr key={l.linha}>
                    <td>{l.linha}</td>
                    <td>{l.dados?.idcentral || "-"}</td>
                    <td>{l.dados?.cliente || "-"}</td>
                    <td>{rotuloEtapa(l.dados?.etapa)}</td>
                    <td style={l.erro ? { color: "var(--crm-perigo-text)" } : undefined}>{l.erro ? `Erro: ${l.erro}` : "Pronto"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {concluido && <div className="resumo-final">{concluido}</div>}
      </div>
      {podeImportar && (
        <button type="button" className="btn-primary" disabled={importando} onClick={confirmar}>
          {importando ? "Importando..." : `Importar ${previa.prontos} cliente(s)`}
        </button>
      )}
    </Modal>
  );
}

export function abrirModalImportarClientes(aoImportar: () => void) {
  abrirAvulso((fechar) => <ModalImportarClientes aoImportar={aoImportar} aoFechar={fechar} />);
}
