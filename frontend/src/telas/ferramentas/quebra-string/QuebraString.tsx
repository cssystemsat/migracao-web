import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "../../../componentes/Modal";
import { Tabela, type Coluna } from "../../../componentes/Tabela";
import type { OrdemTabela } from "../../../componentes/tabela/ordenacao";
import {
  GT06_NIVEL_BATERIA, QUEBRA_STRING_CAMPOS, QUEBRA_STRING_PERFIS, quebrarString,
  type CampoDecodificado, type ResultadoQuebraString,
} from "./motor";

// Ferramentas → Quebra-String: decodifica o pacote bruto de um rastreador
// (motor.js) e mostra os campos numa tabela ligada à faixa de bytes: clicar num
// byte destaca as linhas que o usam; passar o mouse no dado bruto acende os
// bytes. React desde 2026-12-21; antes static/js/quebra-string*.js.

export const PROTOCOLOS: readonly [string, string][] = [
  ["auto", "Automático (detectar pelo conteúdo)"],
  ["rst", "RST"],
  ["e3", "E3"],
  ["mt2000", "MT2000"],
  ["st310u-texto", "ST310U (texto)"],
  ["st340ur-texto", "ST340UR (texto)"],
  ["suntech-texto", "Suntech Universal"],
  ["jr12-texto", "J-R12 (texto)"],
  ["jr12-json", "J-R12 (JSON)"],
  ["gt06", "GT06"],
  ["x3tech", "X3Tech"],
  ["teltonika", "Teltonika"],
  ["teltonika-login", "Teltonika (login)"],
  ["jr12-zip", "J-R12 (ZIP)"],
  ["suntech-zip", "Suntech (ZIP)"],
  ["st310u-zip", "ST310U (ZIP)"],
  ["st340ur-zip", "ST340UR (ZIP)"],
];

// Nome exibido no "Auto: X" quando o protocolo é detectado (chave = perfil do parser).
const PERFIL_NOME: Record<string, string> = {
  GT06: "Padrão GT06",
  X3TECH: "X3Tech (NT20)",
  E3: "E3 (BWS IoT)",
  JR12: "J-R12",
  SUNTECH: "Suntech Universal",
  ST310U: "Suntech ST300 (ST310U)",
  ST340UR: "Suntech ST300 (ST340UR)",
  MT2000: "Mobilogix MT2000",
  TELTONIKA: "Teltonika",
  RST: "Absolut (RST)",
};

// A cada protocolo novo, atualizar esta lista (regra da DOCUMENTACAO_FUNCIONAL).
const EQUIPAMENTOS: readonly [string, string | null][] = [
  ["Padrão GT06", "Concox, J16 e compatíveis (inclui variantes CRX1, CRX3 e a localização estendida 0x32 dos Nonus N2/N4)"],
  ["BWS IoT", "E3"],
  ["Jmak", "J-R12 (String, JSON e Zip)"],
  ["Suntech ST3xx", "ST310U e ST340UR (texto e Zip)"],
  ["Suntech 4G", null],
  ["Mobilogix", "MT2000 (T Message)"],
  ["Teltonika", "AVL Codec 8/Codec 8 Extended, login com IMEI e comandos/respostas Codec 12 (GPRS)"],
  ["Absolut", "RST (ASCII)"],
  ["X3Tech", "XT40-TM e NT40-6F (protocolo NT20; mesmo formato de pacote do GT06 — escolha \"X3Tech\" em Protocolo pra forçar essa variante)"],
];

type Faixa = { inicio: number; fim: number };
type LinhaCampo = { id: string; label: string; campo: CampoDecodificado; chave?: string };

const temFaixa = (c: CampoDecodificado): c is CampoDecodificado & { inicioByte: number; fimByte: number } =>
  c.inicioByte !== undefined && c.fimByte !== undefined;
const cruza = (c: CampoDecodificado, f: Faixa | null) => !!f && temFaixa(c) && c.inicioByte < f.fim && f.inicio < c.fimByte;

// Cor do valor final: ok (verde), neutro (cinza), alerta (amarelo), perigo (vermelho).
export function tomDoValor(chave: string | undefined, final: string): string | null {
  switch (chave) {
    case "ignicao": return /^Ligada/.test(final) ? "ok" : "neutro";
    case "gpsFixo": return /^(Inválida|Não|Sem fix|GPS não)/.test(final) ? "alerta" : "ok";
    case "corteOleo": return /^Cortado/.test(final) ? "perigo" : "ok";
    case "alarme": return /^(Normal|Nenhum)/.test(final) ? "neutro" : "perigo";
    case "backup": return /^Sim/.test(final) ? "alerta" : "neutro";
    default: return null;
  }
}

// Nível de bateria em % (0-100) quando dá pra inferir do texto; null quando não.
export function nivelBateria(final: string): number | null {
  const pct = final.match(/^(\d+(?:[.,]\d+)?)\s*%/);
  if (pct) return Math.min(100, parseFloat(pct[1].replace(",", ".")));
  const nivel = GT06_NIVEL_BATERIA.indexOf(final);
  return nivel >= 0 ? Math.round((nivel / (GT06_NIVEL_BATERIA.length - 1)) * 100) : null;
}

function ValorFinal({ linha }: { linha: LinhaCampo }) {
  if (!linha.campo.final) return <>-</>;
  const valor = String(linha.campo.final);
  const tom = tomDoValor(linha.chave, valor);
  const nivel = linha.chave === "bateria" ? nivelBateria(valor) : null;
  return (
    <>
      <span className={tom ? `qs-badge qs-${tom}` : undefined}>{valor}</span>
      {nivel !== null && (
        <span className="qs-bateria" title={`${nivel}%`}>
          <span style={{ width: `${nivel}%` }} className={nivel <= 20 ? "qs-perigo" : nivel <= 50 ? "qs-alerta" : "qs-ok"} />
        </span>
      )}
    </>
  );
}

function coordenada(c: CampoDecodificado | undefined) {
  const n = c?.final ? parseFloat(String(c.final).replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function QuebraString() {
  const [texto, setTexto] = useState("");
  const [protocolo, setProtocolo] = useState("auto");
  const [resultado, setResultado] = useState<ResultadoQuebraString | null>(null);
  const [autoNome, setAutoNome] = useState("");
  const [selecao, setSelecao] = useState<Faixa | null>(null);
  const [acesos, setAcesos] = useState<Faixa | null>(null);
  const [rolar, setRolar] = useState(0);
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);
  const [disponiveis, setDisponiveis] = useState(false);
  const layoutRef = useRef<HTMLDivElement>(null);
  const bytesRef = useRef<HTMLDivElement>(null);
  const resultadoRef = useRef<HTMLDivElement>(null);

  const vazio = !texto.trim();
  const bytes = resultado?.bytes ?? [];

  const executar = (prot = protocolo) => {
    let r: ResultadoQuebraString;
    try {
      r = quebrarString(texto, prot);
    } catch (e) {
      r = { campos: {}, bytes: [], aviso: `Não consegui decodificar: ${e instanceof Error ? e.message : String(e)}` };
    }
    setResultado(r);
    setSelecao(null);
    setAcesos(null);
    setAutoNome(prot === "auto" && r.perfil ? PERFIL_NOME[r.perfil] ?? "" : "");
  };

  const limpar = () => {
    setTexto("");
    setResultado(null);
    setSelecao(null);
    setAcesos(null);
    setAutoNome("");
  };

  // Linhas da tabela: o esquema fixo do perfil (na ordem de QUEBRA_STRING_CAMPOS)
  // e depois as linhas dinâmicas (I/O do Teltonika etc.). Sem perfil, sem tabela.
  const linhas = useMemo<LinhaCampo[] | null>(() => {
    const chaves = resultado?.perfil ? QUEBRA_STRING_PERFIS[resultado.perfil] : undefined;
    if (!resultado || !chaves) return null;
    const fixas = QUEBRA_STRING_CAMPOS.filter(({ chave }) => chaves.includes(chave)).map(({ chave, label }) => ({
      id: chave, label, chave, campo: resultado.campos[chave] ?? {},
    }));
    const extras = (resultado.linhasExtras ?? []).map(({ label, chave, ...campo }, i) => ({ id: `extra-${i}`, label, chave, campo }));
    return [...fixas, ...extras];
  }, [resultado]);

  const selecionadas = useMemo(() => new Set((linhas ?? []).filter((l) => cruza(l.campo, selecao)).map((l) => l.id)), [linhas, selecao]);

  // A faixa de bytes trava no topo e o cabeçalho da tabela logo abaixo dela; a
  // altura da faixa varia com a string, então é medida e passada pro CSS.
  useEffect(() => {
    const faixa = bytesRef.current;
    const layout = layoutRef.current;
    if (!faixa || !layout || typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(() => layout.style.setProperty("--qs-topo", `${faixa.offsetHeight}px`));
    obs.observe(faixa);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!rolar) return;
    resultadoRef.current?.querySelector("tr.qs-linha-selecionada")?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [rolar]);

  // Clique num byte/token: destaca as linhas que usam essa posição e rola até a primeira.
  const clicarByte = (i: number) => {
    if (selecao && i >= selecao.inicio && i < selecao.fim && selecionadas.size) {
      setSelecao(null);
      return;
    }
    const linha = (linhas ?? []).find((l) => temFaixa(l.campo) && l.campo.inicioByte <= i && i < l.campo.fimByte);
    if (!linha || !temFaixa(linha.campo)) {
      setSelecao(null);
      return;
    }
    setSelecao({ inicio: linha.campo.inicioByte, fim: linha.campo.fimByte });
    setRolar((n) => n + 1);
  };

  const clicarLinha = (l: LinhaCampo) => {
    if (!temFaixa(l.campo)) return;
    setSelecao(selecionadas.has(l.id) ? null : { inicio: l.campo.inicioByte, fim: l.campo.fimByte });
  };

  const colunas: Coluna<LinhaCampo>[] = [
    { id: "label", rotulo: "#", valor: (l) => l.label },
    {
      id: "bruto", rotulo: "Dado Bruto", valor: (l) => l.campo.bruto ?? "",
      celula: (l) => {
        const c = l.campo;
        if (!temFaixa(c)) return c.bruto || "-";
        const faixa = { inicio: c.inicioByte, fim: c.fimByte };
        return (
          <span className="quebra-string-bruto-ativo" onMouseEnter={() => setAcesos(faixa)} onMouseLeave={() => setAcesos(null)}>
            {c.bruto || "-"}
          </span>
        );
      },
    },
    { id: "final", rotulo: "Informação Decodificada", valor: (l) => (l.campo.final ? String(l.campo.final) : ""), celula: (l) => <ValorFinal linha={l} /> },
  ];

  const lat = coordenada(resultado?.campos.latitude);
  const lon = coordenada(resultado?.campos.longitude);
  const mostrarMapa = !!linhas && lat !== null && lon !== null && !(lat === 0 && lon === 0);
  const algumSelecionado = selecionadas.size > 0;

  return (
    <>
      <div className="conteudo-header conteudo-header-com-acao">
        <div />
        <button type="button" className="btn-secondary quebra-string-disponiveis" aria-haspopup="dialog" onClick={() => setDisponiveis(true)}>
          Disponíveis
        </button>
      </div>
      <div className="quebra-string-layout" ref={layoutRef}>
        <label className="campo-migracao">
          <span>String Bruta (RAW)</span>
          <textarea rows={3} placeholder="Cole aqui o pacote enviado pelo rastreador." value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.ctrlKey && texto.trim()) {
                e.preventDefault();
                executar();
              }
            }} />
        </label>
        <div className="quebra-string-protocolo-cabecalho">
          <span>Protocolo</span>
          {autoNome && <span className="quebra-string-protocolo-auto">✨ Auto: {autoNome}</span>}
        </div>
        <div className="quebra-string-acoes"
          title="Por padrão o Quebra-String tenta identificar o protocolo pelo conteúdo. Force um protocolo quando dois fabricantes reaproveitam o mesmo formato de pacote (ex.: GT06 x X3Tech) e a detecção automática não dá pra confiar.">
          <select aria-label="Protocolo" value={protocolo}
            onChange={(e) => {
              setProtocolo(e.target.value);
              if (texto.trim()) executar(e.target.value);
            }}>
            {PROTOCOLOS.map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
          </select>
          <button type="button" className="btn-secondary" disabled={vazio && !bytes.length} onClick={limpar}>Limpar</button>
          <button type="button" className="btn-primary" disabled={vazio} onClick={() => executar()}>Quebrar string</button>
        </div>
        <div className="quebra-string-bytes" ref={bytesRef}>
          {bytes.length > 0 && (
            <>
              <div className="quebra-string-bytes-titulo">Tokens Extraídos</div>
              {bytes.map((b, i) => {
                const classes = ["quebra-string-byte"];
                if (acesos && i >= acesos.inicio && i < acesos.fim) classes.push("hl");
                if (algumSelecionado && selecao && i >= selecao.inicio && i < selecao.fim) classes.push("sel");
                return (
                  <span key={i}>
                    {resultado?.separador && i > 0 ? resultado.separador : null}
                    <span className={classes.join(" ")} data-byte-index={i} onClick={() => clicarByte(i)}>{b}</span>
                  </span>
                );
              })}
            </>
          )}
        </div>
        <div className="quebra-string-resultado" ref={resultadoRef}>
          {resultado?.aviso && <p className="quebra-string-aviso">{resultado.aviso}</p>}
          {mostrarMapa && (
            <div className="quebra-string-tabela-barra">
              <a className="quebra-string-mapa" href={`https://www.google.com/maps?q=${lat},${lon}`} target="_blank" rel="noopener noreferrer"
                title={`Abre no Google Maps a posição decodificada (${resultado?.campos.latitude?.final}; ${resultado?.campos.longitude?.final})`}>
                📍 Ver posição no mapa ↗
              </a>
            </div>
          )}
          {linhas && (
            <Tabela linhas={linhas} colunas={colunas} chave={(l) => l.id} ordem={ordem} aoOrdenar={setOrdem}
              className="quebra-string-tabela" aoClicarLinha={clicarLinha}
              classeLinha={(l) => [
                !l.campo.final && "qs-linha-vazia",
                !temFaixa(l.campo) && "qs-sem-faixa",
                selecionadas.has(l.id) && "qs-linha-selecionada",
              ].filter(Boolean).join(" ") || undefined} />
          )}
        </div>
      </div>
      {disponiveis && (
        <Modal titulo="Equipamentos disponíveis" aoFechar={() => setDisponiveis(false)} classeCorpo="quebra-string-disponiveis-conteudo" focarCampo={false}>
          <p>Protocolos com decodificador disponível nesta ferramenta. A compatibilidade pode variar conforme o modelo e a versão do firmware.</p>
          <ul>
            {EQUIPAMENTOS.map(([nome, detalhe]) => (
              <li key={nome}><strong>{nome}</strong>{detalhe ? ` — ${detalhe}` : null}</li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}
