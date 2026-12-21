import { useEffect, useMemo, useState } from "react";
import { Modal } from "../../../componentes/Modal";
import { Tabela, type Coluna } from "../../../componentes/Tabela";
import { Paginacao, recortarPagina, totalPaginas } from "../../../componentes/tabela/Paginacao";
import { ordenarLinhas, type OrdemTabela } from "../../../componentes/tabela/ordenacao";
import { CORES_SSX } from "../conversores/dados";
import {
  KML_TIPO_LABEL, KML_TIPO_OPCOES, kmlMensagens, kmlMontarResultado, kmlParaLinhaEdicao, kmlParaRegistroFinal, kmlRevalidarLinha,
  type LinhaEdicaoKml, type RegistroKml, type ResultadoKml, type TipoGeo,
} from "./motor";

// Edição manual do Conversor KML: uma linha por registro, revalidada a cada
// mudança. "Aplicar" troca o resultado da tela; "Reverter" volta ao resultado
// original da conversão. Coordenadas só aparecem, não são editáveis.

type CampoTexto = "nome" | "descricao" | "tolerancia" | "geoCode" | "categoria" | "grupo";
type Feedback = { texto: string; tipo: "sucesso" | "erro" | "info" };

const TAMANHOS = [10, 25, 50, 100, 250, 500] as const;
const ICONE_FEEDBACK = { erro: "⚠️", info: "↺", sucesso: "✔️" };

function CelulaTexto({ valor, rotulo, estreito, aoMudar }: { valor: string; rotulo: string; estreito?: boolean; aoMudar: (v: string) => void }) {
  const [texto, setTexto] = useState(valor);
  // Valor novo (Reverter, revalidação) entra no mesmo render, não num efeito depois.
  const [anterior, setAnterior] = useState(valor);
  if (valor !== anterior) {
    setAnterior(valor);
    setTexto(valor);
  }
  return (
    <input type="text" value={texto} aria-label={rotulo} className={estreito ? "conversor-edicao-estreito" : undefined}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => { if (texto !== valor) aoMudar(texto); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
  );
}

export function EdicaoManualKml({ resultado, originais, aoAplicar, aoFechar }: {
  resultado: ResultadoKml;
  originais: RegistroKml[];
  aoAplicar: (novo: ResultadoKml) => void;
  aoFechar: () => void;
}) {
  const [linhas, setLinhas] = useState<LinhaEdicaoKml[]>(() => resultado.registros.map(kmlParaLinhaEdicao));
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(10);
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5000);
    return () => clearTimeout(t);
  }, [feedback]);

  const mudar = (indice: number, alteracao: Partial<LinhaEdicaoKml>) =>
    setLinhas((atual) => atual.map((l) => (l.indice === indice ? kmlRevalidarLinha({ ...l, ...alteracao }) : l)));

  const texto = (campo: CampoTexto, rotulo: string, estreito?: boolean): Coluna<LinhaEdicaoKml> => ({
    id: campo, rotulo, valor: (l) => l[campo],
    celula: (l) => <CelulaTexto valor={l[campo]} rotulo={`${rotulo}, registro ${l.indice}`} estreito={estreito} aoMudar={(v) => mudar(l.indice, { [campo]: v })} />,
  });

  const colunas = useMemo<Coluna<LinhaEdicaoKml>[]>(() => [
    texto("nome", "Nome"),
    texto("descricao", "Descrição"),
    {
      id: "tipo", rotulo: "Tipo", className: "conversor-edicao-col-tipo", valor: (l) => KML_TIPO_LABEL[l.tipo],
      celula: (l) => (
        <select value={l.tipo} aria-label={`Tipo, registro ${l.indice}`} onChange={(e) => mudar(l.indice, { tipo: e.target.value as TipoGeo })}>
          {KML_TIPO_OPCOES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ),
    },
    {
      id: "coords", rotulo: "Coordenadas", className: "conversor-edicao-col-coords", valor: (l) => l.pontos.length,
      celula: (l) => <span title={l.pontos.join(" ")}>{l.pontos.length} {l.pontos.length === 1 ? "ponto" : "pontos"}</span>,
    },
    texto("tolerancia", "Tolerância", true),
    texto("geoCode", "Cod.integração"),
    texto("categoria", "Cod.categoria"),
    texto("grupo", "Cod.grupo"),
    {
      id: "cor", rotulo: "Cod.cor", valor: (l) => l.cor ?? 1,
      celula: (l) => (
        <div className="conversor-cor-mini-grupo" role="group" aria-label={`Cor, registro ${l.indice}`}>
          {[{ codigo: null, hex: null }, ...CORES_SSX].map(({ codigo, hex }) => (
            <button key={codigo ?? "padrao"} type="button" aria-pressed={l.cor === codigo}
              className={`conversor-cor-mini${codigo === null ? " conversor-cor-mini-nenhuma" : ""}${l.cor === codigo ? " selecionada" : ""}`}
              style={hex ? { background: hex } : undefined} title={codigo === null ? "Padrão (1)" : `Código ${codigo} (${hex})`}
              onClick={() => mudar(l.indice, { cor: codigo })}>{codigo === null ? "1" : codigo}</button>
          ))}
        </div>
      ),
    },
    {
      id: "status", rotulo: "Status", valor: (l) => (l.erros.length ? 0 : l.avisos.length ? 1 : 2),
      celula: (l) => (
        <span className={`conversor-edicao-col-status${l.erros.length ? " status-erro" : l.avisos.length ? " status-aviso" : ""}`}>
          {kmlMensagens(l) || "OK"}
        </span>
      ),
    },
  // `mudar` só usa o setter: não precisa refazer as colunas por ela.
  ], []);

  const ordenadas = useMemo(() => ordenarLinhas(linhas, colunas, ordem), [linhas, colunas, ordem]);
  const paginaAtual = Math.min(pagina, totalPaginas(linhas.length, porPagina));

  const aplicar = () => {
    const r = kmlMontarResultado(linhas.map(kmlParaRegistroFinal));
    aoAplicar(r);
    setFeedback(r.nErro > 0
      ? { tipo: "erro", texto: `Alterações aplicadas — ${r.nOk} pronto(s), ${r.nErro} ainda com erro.` }
      : { tipo: "sucesso", texto: `Alterações aplicadas — ${r.nOk} registro(s) pronto(s) para importar.` });
  };

  const reverter = () => {
    const r = kmlMontarResultado(originais);
    aoAplicar(r);
    setLinhas(r.registros.map(kmlParaLinhaEdicao));
    setPagina(1);
    setFeedback({ tipo: "info", texto: `Revertido — voltou para o resultado original da conversão (${r.nOk} pronto(s), ${r.nErro} com erro).` });
  };

  return (
    <Modal titulo={`Edição manual — ${linhas.length} registro(s)`} aoFechar={aoFechar} className="conversor-edicao-modal"
      classeCorpo="conversor-edicao-corpo" focarCampo={false}>
      <div className="conversor-edicao-tabela-wrap">
        <Tabela linhas={recortarPagina(ordenadas, paginaAtual, porPagina)} colunas={colunas} chave={(l) => String(l.indice)}
          className="conversor-edicao-tabela" densa ordem={ordem} aoOrdenar={(o) => { setOrdem(o); setPagina(1); }}
          classeLinha={(l) => (l.erros.length ? "conversor-edicao-linha-erro" : undefined)} />
      </div>
      <Paginacao pagina={paginaAtual} porPagina={porPagina} total={linhas.length} tamanhos={TAMANHOS} rotuloItens="registros"
        aoMudarPagina={setPagina} aoMudarPorPagina={(n) => { setPorPagina(n); setPagina(1); }} />
      {feedback && (
        <p className={`conversor-edicao-feedback conversor-edicao-feedback-${feedback.tipo}`} role="status">
          {ICONE_FEEDBACK[feedback.tipo]} {feedback.texto}
        </p>
      )}
      <div className="conversor-edicao-acoes">
        <button type="button" className="btn-primary" onClick={aplicar}>Aplicar alterações</button>
        <button type="button" className="btn-secondary" onClick={reverter}>Reverter para original</button>
        <button type="button" className="btn-secondary conversor-edicao-btn-fechar" onClick={aoFechar}>Fechar</button>
      </div>
    </Modal>
  );
}
