import { useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import { Modal } from "../../componentes/Modal";
import { StatTile } from "../../componentes/Painel";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { abrirAvulso } from "../../ilhas";
import { mensagemDeErro } from "./jobs";

// Ferramentas → Validador de Planilha de Importação (modal aberto pelo card).
// React desde 2026-12-21; antes static/js/ferramentas.js. A importação da SSX
// é posicional: a planilha tem que seguir a ORDEM oficial do layout, com todas
// as posições presentes mesmo quando o campo não é obrigatório. Por isso o
// mapeamento aqui é por ordem da coluna, não pelo nome do cabeçalho.

type Tipo = { chave: string; titulo: string };
type Campo = { chave: string; rotulo: string; obrigatorio?: boolean | "condicional" };
type Erro = { linha: number; campo: string; categoria: string; mensagem: string };
type Resultado = { total_linhas: number; linhas_com_erro: number; total_erros: number; erros: Erro[] };
type Resp<T> = T & { ok: boolean; error?: string };

export const CATEGORIA_ROTULO: Record<string, string> = {
  campo_nao_informado: "Campo não informado",
  tamanho_incorreto: "Tamanho incorreto",
  formato_incorreto: "Formato incorreto",
  inconsistencia: "Inconsistência",
  duplicidade: "Duplicidade",
  digito_verificador: "Dígito verificador inválido",
  atencao: "Atenção",
};

const COLUNAS: Coluna<Erro & { __i: number }>[] = [
  { id: "linha", rotulo: "Linha", valor: (e) => e.linha, num: true },
  { id: "campo", rotulo: "Campo", valor: (e) => e.campo },
  { id: "categoria", rotulo: "Tipo", valor: (e) => CATEGORIA_ROTULO[e.categoria] || e.categoria },
  { id: "mensagem", rotulo: "Mensagem", valor: (e) => e.mensagem },
];

// Tipos de importação: buscados uma vez por página.
let tiposCache: Tipo[] | null = null;

export function ModalValidador({ aoFechar }: { aoFechar: () => void }) {
  const [tipos, setTipos] = useState<Tipo[]>(tiposCache || []);
  const [tipo, setTipo] = useState(tiposCache?.[0]?.chave || "");
  const [campos, setCampos] = useState<Campo[]>([]);
  const [colunas, setColunas] = useState<string[]>([]);
  const [fileId, setFileId] = useState<string | null>(null);
  const [arquivoNome, setArquivoNome] = useState("Nenhum arquivo selecionado");
  const [validando, setValidando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erro, setErro] = useState("");
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);

  useEffect(() => {
    if (tiposCache) return;
    api<Resp<{ tipos?: Tipo[] }>>("/api/validador/tipos")
      .then((r) => {
        if (!r.ok) throw new Error(r.error || "Falha ao carregar tipos.");
        tiposCache = r.tipos || [];
        setTipos(tiposCache);
        setTipo(tiposCache[0]?.chave || "");
      })
      .catch((e) => setErro(mensagemDeErro(e)));
  }, []);

  useEffect(() => {
    if (!tipo) return;
    let vivo = true;
    api<Resp<{ campos?: Campo[] }>>(`/api/validador/campos/${tipo}`)
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Tipo desconhecido.");
        setCampos(r.campos || []);
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e)));
    return () => { vivo = false; };
  }, [tipo]);

  const enviarArquivo = async (file?: File) => {
    if (!file) return;
    setArquivoNome("Enviando...");
    setErro("");
    const dados = new FormData();
    dados.append("arquivo", file);
    try {
      const r = await api<Resp<{ file_id?: string; colunas?: string[]; total_linhas?: number }>>("/api/validador/upload", { method: "POST", body: dados });
      if (!r.ok) throw new Error(r.error || "Falha ao enviar arquivo.");
      setFileId(r.file_id || null);
      setColunas(r.colunas || []);
      setArquivoNome(`${file.name} (${r.total_linhas} linhas)`);
    } catch (e) {
      setArquivoNome("Nenhum arquivo selecionado");
      setErro(mensagemDeErro(e));
    }
  };

  const validar = async () => {
    setValidando(true);
    setResultado(null);
    setErro("");
    try {
      const r = await api<Resp<Resultado>>("/api/validador/rodar", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo, file_id: fileId }),
      });
      if (!r.ok) throw new Error(r.error || "Falha ao validar planilha.");
      setResultado(r);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setValidando(false);
    }
  };

  const tituloTipo = tipos.find((t) => t.chave === tipo)?.titulo || "importação";
  const errosComChave = useMemo(() => (resultado?.erros || []).map((e, i) => ({ ...e, __i: i })), [resultado]);

  return (
    <Modal titulo="Validador de Planilha de Importação" aoFechar={aoFechar} className="modal-grande" focarCampo={false}>
      <div className="passo">
        <span className="passo-num">1</span>
        <span id="validador-tipo-rotulo">Tipo de importação</span>
        <select aria-labelledby="validador-tipo-rotulo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {tipos.map((t) => <option key={t.chave} value={t.chave}>{t.titulo}</option>)}
        </select>
      </div>

      <div className="passo">
        <span className="passo-num">2</span>
        <label htmlFor="validador-input-arquivo" className="file-label">Carregar planilha (.xlsx, .xls ou .csv)</label>
        <input type="file" id="validador-input-arquivo" accept=".xlsx,.xls,.csv" onChange={(e) => enviarArquivo(e.target.files?.[0])} />
        <span className="arquivo-nome">{arquivoNome}</span>
      </div>

      <div className="passo">
        <span className="passo-num">3</span>
        <span>Confira se a ordem das colunas bate com o layout oficial da SSX (a validação usa a ORDEM das colunas, não o nome do cabeçalho)</span>
      </div>
      {colunas.length > 0 && campos.length > 0 && (
        <p className="placeholder" style={colunas.length === campos.length ? undefined : { color: "var(--crm-perigo-text)" }}>
          Sua planilha tem {colunas.length} coluna(s); o layout de {tituloTipo} tem {campos.length}.
        </p>
      )}
      <div className="mapa-campos">
        {campos.map((c, i) => {
          const marcador = c.obrigatorio === true ? " *" : c.obrigatorio === "condicional" ? " (condicional)" : "";
          const semColuna = colunas[i] === undefined;
          return (
            <div key={c.chave} className="mapa-linha">
              <span className="campo-nome" style={{ flex: "0 0 34px" }}>{i + 1}</span>
              <span className="campo-nome" title={c.chave}>{c.rotulo}{marcador}</span>
              <span className="campo-nome" style={semColuna ? { color: "var(--crm-perigo-text)" } : undefined}>
                {semColuna ? "→ (sem coluna nessa posição)" : `→ ${colunas[i]}`}
              </span>
            </div>
          );
        })}
      </div>

      <button type="button" className="btn-primary" disabled={!fileId || validando} onClick={validar}>
        {validando ? "Validando..." : "Validar planilha"}
      </button>

      <div className="conversor-resultado">
        {erro && <p className="placeholder" style={{ color: "var(--crm-perigo-text)" }} role="alert">Erro: {erro}</p>}
        {resultado && (
          <>
            <div className="dashboard-tiles">
              <StatTile rotulo="Linhas na planilha" valor={resultado.total_linhas} />
              <StatTile rotulo="Linhas com problema" valor={resultado.linhas_com_erro} />
              <StatTile rotulo="Problemas encontrados" valor={resultado.total_erros} />
            </div>
            {!resultado.erros.length ? <p className="resumo-final">Nenhum problema encontrado.</p> : (
              <>
                <h4>Problemas encontrados ({resultado.erros.length})</h4>
                <Tabela linhas={errosComChave} colunas={COLUNAS} chave={(e) => String(e.__i)} ordem={ordem} aoOrdenar={setOrdem} />
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

// Aberto pelo card de Ferramentas (roteador/TelaFerramentas.tsx).
export function abrirValidadorPlanilha() {
  abrirAvulso((fechar) => <ModalValidador aoFechar={fechar} />);
}
