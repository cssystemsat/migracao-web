import { useMemo, useState } from "react";
import { StatTile } from "../../../componentes/Painel";
import { Tabela, type Coluna } from "../../../componentes/Tabela";
import type { OrdemTabela } from "../../../componentes/tabela/ordenacao";
import { CORES_SSX } from "../conversores/dados";
import { AvisoBaixarComErro, type EscolhaBaixar } from "../conversores/Modais";
import { mensagemDeErro } from "../jobs";
import { EdicaoManualKml } from "./EdicaoManual";
import {
  KML_MAX_LINHAS_IMPORTACAO, KML_TAMANHO_PARTE, kmlBaixarArquivo, kmlGerarCsv, kmlGerarKml, kmlLerArquivo, kmlMensagens,
  kmlMontarResultado, kmlProcessar, type RegistroKml, type ResultadoKml,
} from "./motor";

// Central de Importação → Áreas (KML). Converte um KML/KMZ (Google Earth, My
// Maps) no KML/CSV de importação de Áreas/Rotas da SSX, tudo no navegador
// (motor.ts). React desde 2026-12-21; antes static/js/conversores/kml.js.

type Formato = "kml" | "csv";
type PedidoBaixar = { parte: number; formato: Formato; fatia: RegistroKml[]; nComErro: number };

const COLUNAS_PROBLEMAS: Coluna<RegistroKml>[] = [
  { id: "status", rotulo: "Status", valor: (r) => (r.erros.length ? 0 : 1), celula: (r) => (r.erros.length ? "🔴" : "🟢") },
  {
    id: "registro", rotulo: "Registro", valor: (r) => r.indice,
    celula: (r) => (
      <>
        <div>#{r.indice} · {r.nome}</div>
        <div className="conversor-tipo-registro">{(r.tipoOriginal || "sem geometria") + (r.convertido ? " → Área" : "")}</div>
      </>
    ),
  },
  { id: "codigo", rotulo: "Código", className: "conversor-codigo", valor: (r) => r.dados.GeoIntegrationCode || "" },
  { id: "mensagens", rotulo: "Mensagens", className: "conversor-mensagens", valor: (r) => kmlMensagens(r) },
];

export function ConversorKml() {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [categoria, setCategoria] = useState("");
  const [grupo, setGrupo] = useState("");
  const [tolerancia, setTolerancia] = useState("");
  const [forcarAreas, setForcarAreas] = useState(false);
  const [cor, setCor] = useState<number | null>(null);
  const [convertendo, setConvertendo] = useState(false);
  const [erro, setErro] = useState("");
  const [originais, setOriginais] = useState<RegistroKml[] | null>(null);
  const [resultado, setResultado] = useState<ResultadoKml | null>(null);
  const [editando, setEditando] = useState(false);
  const [pedido, setPedido] = useState<PedidoBaixar | null>(null);
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);

  const nomeBase = arquivo ? arquivo.name.replace(/\.(kml|kmz)$/i, "") : "conversao";

  const escolherArquivo = (file: File | null) => {
    setArquivo(file);
    setOriginais(null);
    setResultado(null);
    setErro("");
  };

  const converter = async () => {
    if (!arquivo) return;
    setConvertendo(true);
    setResultado(null);
    setErro("");
    try {
      const texto = await kmlLerArquivo(arquivo);
      const tol = tolerancia.trim();
      const registros = kmlProcessar(texto, {
        categoria: categoria.trim() || undefined,
        grupo: grupo.trim() || undefined,
        tolerancia: tol === "" ? undefined : Number(tol),
        cor: cor ?? undefined,
        forcarAreas,
      });
      setOriginais(registros);
      setResultado(kmlMontarResultado(registros));
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setConvertendo(false);
    }
  };

  const gerar = (fatia: RegistroKml[], formato: Formato, parte: number) => {
    const sufixo = resultado && resultado.nPartes > 1 ? `_parte${parte}` : "";
    if (formato === "kml") kmlBaixarArquivo(`${nomeBase}_SSX${sufixo}.kml`, kmlGerarKml(fatia), "application/vnd.google-earth.kml+xml");
    else kmlBaixarArquivo(`${nomeBase}_SSX${sufixo}.csv`, kmlGerarCsv(fatia), "text/csv");
  };

  // A parte com registro com erro pergunta antes: só os válidos ou tudo.
  const baixar = (parte: number, formato: Formato) => {
    if (!resultado) return;
    const fatia = resultado.registros.slice((parte - 1) * KML_TAMANHO_PARTE, parte * KML_TAMANHO_PARTE);
    if (!fatia.length) return;
    const nComErro = fatia.filter((r) => r.erros.length > 0).length;
    if (nComErro > 0) setPedido({ parte, formato, fatia, nComErro });
    else gerar(fatia, formato, parte);
  };

  const escolherBaixar = (escolha: EscolhaBaixar) => {
    const p = pedido;
    setPedido(null);
    if (!p || escolha === "cancelar") return;
    const fatia = escolha === "sem-erros" ? p.fatia.filter((r) => r.erros.length === 0) : p.fatia;
    if (fatia.length) gerar(fatia, p.formato, p.parte); // a parte podia ser só de registros com erro
  };

  const informativos = useMemo(() => {
    if (!resultado) return [];
    const ac = resultado.avisosCompactados;
    return [
      ac.anelFechado ? `${ac.anelFechado} ${ac.anelFechado === 1 ? "polígono fechado" : "polígonos fechados"} automaticamente` : null,
      ac.geoTruncado ? `${ac.geoTruncado} GeoIntegrationCode(s) truncados` : null,
      ac.coordenadasLongas ? `${ac.coordenadasLongas} registro(s) com coordenadas longas` : null,
    ].filter(Boolean) as string[];
  }, [resultado]);

  const partes = resultado ? Array.from({ length: resultado.nPartes }, (_, i) => i + 1) : [];

  return (
    <div className="conversor-kml-layout">
      <div className="passo">
        <span className="passo-num">1</span>
        <label htmlFor="conversor-kml-arquivo" className="file-label">Carregar arquivo KML ou KMZ</label>
        <input type="file" id="conversor-kml-arquivo" accept=".kml,.kmz" onChange={(e) => escolherArquivo(e.target.files?.[0] || null)} />
        <span className="arquivo-nome">{arquivo ? arquivo.name : "Nenhum arquivo selecionado"}</span>
      </div>

      <div className="passo">
        <span className="passo-num">2</span>
        <span>Configuração da importação</span>
      </div>
      <div className="comando-grid">
        <label className="campo-migracao">
          <span>Categoria</span>
          <input type="text" placeholder="Cód. de integração da categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} />
        </label>
        <label className="campo-migracao">
          <span>Grupo</span>
          <input type="text" placeholder="Cód. de integração do grupo" value={grupo} onChange={(e) => setGrupo(e.target.value)} />
        </label>
        <label className="campo-migracao">
          <span>Tolerância (em metros, só p/ Pontos)</span>
          <input type="number" min={0} placeholder="Ex.: 20" value={tolerancia} onChange={(e) => setTolerancia(e.target.value)} />
        </label>
      </div>

      <label className="conversor-toggle">
        <input type="checkbox" className="conversor-toggle-input" checked={forcarAreas} onChange={(e) => setForcarAreas(e.target.checked)} />
        <span className="conversor-toggle-trilho"><span className="conversor-toggle-bolinha" /></span>
        <span className="conversor-toggle-texto">
          Forçar áreas
          <small>Converte automaticamente as rotas em áreas, fechando o polígono com a primeira coordenada. Pontos permanecem como pontos.</small>
        </span>
      </label>

      <div className="campo-migracao conversor-cor-campo">
        <span id="conversor-kml-cor-rotulo">Cor da área/rota</span>
        <div className="conversor-cores" role="group" aria-labelledby="conversor-kml-cor-rotulo">
          <button type="button" className={`conversor-cor-swatch-nenhuma${cor === null ? " selecionada" : ""}`} aria-pressed={cor === null}
            title="Não escolher cor: o SSX grava com a cor padrão (código 1)" onClick={() => setCor(null)}>Padrão (1)</button>
          {CORES_SSX.map(({ codigo, hex }) => (
            <button key={codigo} type="button" className={`conversor-cor-swatch${cor === codigo ? " selecionada" : ""}`} aria-pressed={cor === codigo}
              style={{ background: hex }} title={`Código ${codigo} (${hex})`} onClick={() => setCor(codigo)}>{codigo}</button>
          ))}
        </div>
      </div>

      <button type="button" className="btn-primary" disabled={!arquivo || convertendo} onClick={converter}>
        {convertendo ? "Convertendo..." : "Converter arquivo"}
      </button>

      {(erro || resultado) && (
        <div className="conversor-resultado">
          {erro && <p className="placeholder" style={{ color: "var(--crm-perigo-text)" }} role="alert">Erro: {erro}</p>}
          {resultado && (
            <>
              <div className="dashboard-tiles">
                <StatTile rotulo="Válidos" valor={resultado.nOk} />
                <StatTile rotulo="Com erro" valor={resultado.nErro} />
              </div>
              <p className="placeholder">{resultado.nOk} de {resultado.registros.length} registro(s) válidos para importar.</p>
              {resultado.nPartes > 1 && (
                <p className="placeholder" style={{ color: "var(--crm-atencao-text)" }}>
                  O SSX importa no máximo {KML_MAX_LINHAS_IMPORTACAO} linhas por arquivo. Os {resultado.registros.length} registro(s) foram
                  divididos em {resultado.nPartes} arquivo(s) de até {KML_TAMANHO_PARTE} cada — importe um de cada vez.
                </p>
              )}
              <div className="conversor-edicao-toggle">
                <button type="button" className="conversor-btn-editar" onClick={() => setEditando(true)}>✎ Edição manual</button>
              </div>
              {/* Aparece mesmo com todos com erro: o aviso pergunta se baixa com ou sem eles. */}
              <div className="conversor-downloads">
                {partes.flatMap((parte) => (["kml", "csv"] as const).map((formato) => (
                  <button key={`${parte}-${formato}`} type="button" className="btn-secondary" onClick={() => baixar(parte, formato)}>
                    Baixar {formato.toUpperCase()}{resultado.nPartes > 1 ? ` (parte ${parte}/${resultado.nPartes})` : ""}
                  </button>
                )))}
              </div>
              {informativos.length > 0 && <p className="placeholder">Informativos: {informativos.join(" · ")}.</p>}
              {resultado.problematicos.length > 0 && (
                <>
                  <h4 className="conversor-problemas-titulo">Registros com erro/aviso ({resultado.problematicos.length})</h4>
                  <Tabela linhas={resultado.problematicos} colunas={COLUNAS_PROBLEMAS} chave={(r) => String(r.indice)}
                    ordem={ordem} aoOrdenar={setOrdem} className="conversor-problemas" />
                  {resultado.problematicosOcultos > 0 && (
                    <p className="placeholder">
                      ... e mais {resultado.problematicosOcultos} registro(s) com erro/aviso não exibido(s) aqui (os arquivos gerados já refletem todos).
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {editando && resultado && originais && (
        <EdicaoManualKml resultado={resultado} originais={originais} aoAplicar={setResultado} aoFechar={() => setEditando(false)} />
      )}
      {pedido && (
        <AvisoBaixarComErro titulo="Tem registro com erro nessa parte" rotuloValidos="Baixar só os registros válidos"
          texto={`${pedido.nComErro} ${pedido.nComErro === 1 ? "registro não passou" : "registros não passaram"} na validação e podem ser rejeitados pelo SSX na importação. Baixe só os válidos, ou inclua os com erro pra corrigir depois.`}
          aoEscolher={escolherBaixar} />
      )}
    </div>
  );
}
