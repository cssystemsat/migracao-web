import { CORES_SSX } from "../conversores/dados";

// Motor do Conversor KML → SSX (Áreas/Rotas). Roda 100% no navegador: leitura
// do KML/KMZ, validação, edição manual e geração do KML/CSV, sem enviar o
// arquivo ao servidor. Mesmas regras do conversor da Universidade Systemsat
// (src/app/components/conversor-kml-ssx) e do conversorkml.py (linha de
// comando): mudar uma regra aqui é mudar lá também. Trazido do
// static/js/conversores/kml.js em 2026-12-21, sem mudar regra.

// Limites do manual de importação SSX.
export const KML_MAX_NAME = 150;
export const KML_MAX_DESCRIPTION = 500;
export const KML_MAX_GEO_CODE = 40;
export const KML_MAX_CATEGORY_CODE = 8000;
export const KML_MAX_GROUP_CODE = 40;
export const KML_MAX_COORDINATES = 8000;
export const KML_MAX_LINHAS_IMPORTACAO = 3000; // manual SSX v1.4, 13/11/2025
export const KML_TAMANHO_PARTE = 1000; // abaixo do limite de importação, pra manter os arquivos leves
export const KML_LIMITE_PROBLEMATICOS = 500;
const KML_NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)$/;

// Avisos que aparecem em quase todo registro (ex.: forçar áreas): viram só uma contagem.
const KML_AVISOS_COMPACTAVEIS = ["GeoIntegrationCode truncado", "polígono fechado automaticamente", "Coordenadas excedem"];

export type TipoGeo = "Polygon" | "LineString" | "Point";
export const KML_TIPO_LABEL: Record<TipoGeo, string> = { Polygon: "Área", LineString: "Rota", Point: "Ponto" };
export const KML_TIPO_OPCOES: { value: TipoGeo; label: string }[] = [
  { value: "Point", label: "Ponto" },
  { value: "LineString", label: "Rota" },
  { value: "Polygon", label: "Área" },
];

const KML_CORES_VALIDAS = new Set(CORES_SSX.map((c) => String(c.codigo)));

export type ConfigKml = { categoria?: string; grupo?: string; tolerancia?: number; cor?: number; forcarAreas: boolean };

export type RegistroKml = {
  indice: number;
  nome: string;
  descricao: string;
  tipoOriginal: TipoGeo | null;
  tipoFinal: TipoGeo | null;
  convertido: boolean;
  pontos: string[];
  dados: Record<string, string>;
  avisos: string[];
  erros: string[];
};

export function kmlSemAcento(texto: string) {
  return (texto || "").normalize("NFKD").replace(/[̀-ͯ]/g, "");
}

function kmlSlug(texto: string, maxLen = 20) {
  const limpo = kmlSemAcento(texto).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase();
  return limpo.slice(0, maxLen) || "SEM_NOME";
}

function kmlEscapeXml(s: string) {
  return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function kmlTexto(elem: Element | null) {
  return elem ? (elem.textContent || "").trim() : "";
}

// Google Earth/My Maps salvam a <description> como HTML ("<div>texto<br></div>"); dentro de CDATA
// o parser trata como texto, então as tags iriam literalmente pro SSX sem essa limpeza.
function kmlLimparDescricaoHtml(bruta: string) {
  const texto = (bruta || "").trim();
  if (!texto || !/<[a-z][\s\S]*>/i.test(texto)) return texto;
  const comQuebras = texto.replace(/<\s*br\s*\/?\s*>/gi, "\n").replace(/<\/\s*(p|div|li|tr)\s*>/gi, "\n");
  const doc = new DOMParser().parseFromString(comQuebras, "text/html");
  return (doc.body.textContent || "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .trim();
}

function kmlFilho(elem: Element, nome: string): Element | null {
  return Array.from(elem.children).find((c) => c.localName === nome) || null;
}

function kmlDescendente(elem: Element, nome: string): Element | null {
  for (const child of Array.from(elem.children)) {
    if (child.localName === nome) return child;
    const achado = kmlDescendente(child, nome);
    if (achado) return achado;
  }
  return null;
}

// Bloco {{Nome|Cat|Grupo|Tolerância|CódÁrea|Cor}} na descrição (padrão do manual).
function kmlExtrairBlocoDescricao(descricao: string): [Record<string, string>, string] {
  const m = /\{\{([\s\S]*?)\}\}/.exec(descricao || "");
  if (!m) return [{}, (descricao || "").trim()];
  const partes = m[1].split("|").map((p) => p.trim());
  const campos = ["Name", "CategoryIntegrationCode", "GroupIntegrationCode", "Tolerance", "GeoIntegrationCode", "ColorCode"];
  const dados: Record<string, string> = {};
  campos.forEach((campo, i) => {
    if (partes[i]) dados[campo] = partes[i];
  });
  return [dados, (descricao || "").replace(/\{\{[\s\S]*?\}\}/g, "").replace(/ +/g, " ").trim()];
}

function kmlExtrairExtendedData(placemark: Element) {
  const dados: Record<string, string> = {};
  const ext = kmlFilho(placemark, "ExtendedData");
  if (!ext) return dados;
  Array.from(ext.children)
    .filter((c) => c.localName === "Data")
    .forEach((data) => {
      const nome = (data.getAttribute("name") || "").trim();
      if (nome) dados[nome] = kmlTexto(kmlFilho(data, "value"));
    });
  return dados;
}

function kmlExtrairGeometria(placemark: Element): [TipoGeo | null, string] {
  for (const tipo of ["Polygon", "LineString", "Point"] as const) {
    const geom = kmlDescendente(placemark, tipo);
    if (geom) return [tipo, kmlTexto(kmlDescendente(geom, "coordinates"))];
  }
  return [null, ""];
}

function kmlNormalizarCoordenadas(coordsTexto: string) {
  return coordsTexto
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const partes = token.split(",");
      if (partes.length < 2) throw new Error(`Coordenada inválida: '${token}'`);
      const lon = partes[0].trim();
      const lat = partes[1].trim();
      if (!KML_NUM_RE.test(lon) || !KML_NUM_RE.test(lat)) throw new Error(`Coordenada não numérica: '${token}'`);
      const lonF = parseFloat(lon);
      const latF = parseFloat(lat);
      if (lonF < -180 || lonF > 180 || latF < -90 || latF > 90) {
        throw new Error(`Coordenada fora do intervalo esperado (lon lat): '${token}'`);
      }
      return `${lon},${lat},0`;
    });
}

// GeoIntegrationCode gerado: Grupo_Nome_número (o número garante unicidade).
function kmlGerarGeoCode(grupo: string | undefined, nome: string, indice: number) {
  const idx = String(indice).padStart(3, "0");
  return `${(grupo || "").trim()}_${kmlSlug(nome)}_${idx}`.replace(/_+/g, "_").replace(/^_+|_+$/g, "").slice(0, KML_MAX_GEO_CODE);
}

function kmlMontarPlacemark(placemark: Element, config: ConfigKml, indice: number): RegistroKml {
  const erros: string[] = [];
  const avisos: string[] = [];

  let nome = kmlTexto(kmlFilho(placemark, "name"));
  const descricaoBruta = kmlLimparDescricaoHtml(kmlTexto(kmlFilho(placemark, "description")));

  // A tag do KML só serve pra achar as coordenadas: o tipo (Ponto/Rota/Área) vem das próprias
  // coordenadas, porque clientes exportam áreas como LineString quando o anel não fica fechado.
  const [geometria, coordsTexto] = kmlExtrairGeometria(placemark);
  if (geometria === null) erros.push("Placemark sem geometria (Polygon, LineString ou Point)");

  let pontos: string[] = [];
  let coordenadasInvalidas = false;
  if (geometria !== null) {
    try {
      pontos = kmlNormalizarCoordenadas(coordsTexto);
    } catch (e) {
      erros.push((e as Error).message);
      coordenadasInvalidas = true;
    }
  }

  // Ponto: 1 coordenada. Área: 2+ com anel fechado (1ª = última). Rota: 2+ sem fechamento.
  let tipoOriginal: TipoGeo | null = null;
  if (pontos.length === 1) tipoOriginal = "Point";
  else if (pontos.length >= 2) tipoOriginal = pontos[0] === pontos[pontos.length - 1] ? "Polygon" : "LineString";
  else if (geometria !== null && !coordenadasInvalidas) erros.push("Nenhuma coordenada encontrada na geometria");

  const dados = kmlExtrairExtendedData(placemark);
  const [bloco, descricaoBase] = kmlExtrairBlocoDescricao(descricaoBruta);
  let descricao = descricaoBase;
  Object.assign(dados, bloco);
  if (bloco.Name) nome = bloco.Name;

  if (!dados.CategoryIntegrationCode) {
    if (config.categoria) dados.CategoryIntegrationCode = config.categoria;
    else erros.push("Campo obrigatório 'CategoryIntegrationCode' não informado (defina um valor padrão)");
  }
  if (!dados.GroupIntegrationCode) {
    if (config.grupo) dados.GroupIntegrationCode = config.grupo;
    else erros.push("Campo obrigatório 'GroupIntegrationCode' não informado (defina um valor padrão)");
  }

  // GeoIntegrationCode informado no KML (ExtendedData ou {{...}}) é mantido; só gera quando falta.
  const codigoInformado = (dados.GeoIntegrationCode || "").trim();
  if (codigoInformado) {
    if (codigoInformado.length > KML_MAX_GEO_CODE) erros.push(`'GeoIntegrationCode' excede ${KML_MAX_GEO_CODE} caracteres`);
    dados.GeoIntegrationCode = codigoInformado;
  } else {
    const codigoGerado = kmlGerarGeoCode(dados.GroupIntegrationCode, nome, indice);
    if (`${dados.GroupIntegrationCode || ""}_${kmlSlug(nome)}_${String(indice).padStart(3, "0")}`.length > KML_MAX_GEO_CODE) {
      avisos.push(`GeoIntegrationCode truncado para ${KML_MAX_GEO_CODE} caracteres: ${codigoGerado}`);
    }
    dados.GeoIntegrationCode = codigoGerado;
  }

  // Sem Name no Placemark: usa o código de integração como nome.
  if (!nome) nome = dados.GeoIntegrationCode;

  let tipoFinal = tipoOriginal;
  let convertido = false;
  if (config.forcarAreas && tipoOriginal === "LineString") {
    tipoFinal = "Polygon";
    convertido = true;
    if (pontos.length > 0 && pontos[0] !== pontos[pontos.length - 1]) {
      pontos.push(pontos[0]);
      avisos.push("Rota convertida em área: polígono fechado automaticamente (ponto inicial repetido no final)");
    }
  }

  if (tipoFinal === "Point" && !dados.Tolerance) {
    if (config.tolerancia !== undefined && config.tolerancia !== null) dados.Tolerance = String(config.tolerancia);
    else erros.push("Tolerance é obrigatório para o tipo Ponto (defina uma tolerância padrão)");
  }

  if (!dados.ColorCode && config.cor) dados.ColorCode = String(config.cor);

  if (nome.length > KML_MAX_NAME) erros.push(`'Name' excede ${KML_MAX_NAME} caracteres (${nome.length})`);
  if (descricao.length > KML_MAX_DESCRIPTION) {
    avisos.push(`Descrição excedia ${KML_MAX_DESCRIPTION} caracteres (provável HTML bruto); substituída pelo nome da área`);
    descricao = nome;
  }
  if ((dados.CategoryIntegrationCode || "").length > KML_MAX_CATEGORY_CODE) {
    erros.push(`'CategoryIntegrationCode' excede ${KML_MAX_CATEGORY_CODE} caracteres`);
  }
  if ((dados.GroupIntegrationCode || "").length > KML_MAX_GROUP_CODE) {
    erros.push(`'GroupIntegrationCode' excede ${KML_MAX_GROUP_CODE} caracteres`);
  }
  if (dados.Tolerance && !/^-?\d+$/.test(dados.Tolerance.trim())) {
    erros.push(`'Tolerance' deve ser um número inteiro (metros): '${dados.Tolerance}'`);
  }
  if (dados.ColorCode) {
    let col = dados.ColorCode.trim();
    if (/^\d+$/.test(col)) col = String(parseInt(col, 10));
    dados.ColorCode = col;
    if (!KML_CORES_VALIDAS.has(col)) {
      avisos.push(`ColorCode '${dados.ColorCode}' fora da tabela (1 a 13); campo removido`);
      delete dados.ColorCode;
    }
  }

  if (tipoFinal === "Polygon" && pontos.length > 0) {
    const distintos = new Set(pontos).size;
    if (distintos < 3) erros.push(`Área deve ter no mínimo 3 pontos (encontrados ${distintos})`);
  }

  const coordsFinal = pontos.join("\n          ");
  if (coordsFinal.length > KML_MAX_COORDINATES) {
    avisos.push(`Coordenadas excedem ${KML_MAX_COORDINATES} caracteres (${coordsFinal.length}); o sistema pode rejeitar este registro`);
  }

  return { indice, nome, descricao, tipoOriginal, tipoFinal, convertido, pontos, dados, avisos, erros };
}

// KMZ é só um .kml compactado em .zip (geralmente como "doc.kml") junto com ícones/imagens.
// Lê o índice central do ZIP (sem lib externa) pra achar e descomprimir esse .kml.
export async function kmlExtrairTextoDeKmz(arrayBuffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  // Localiza o End Of Central Directory varrendo de trás pra frente: o .zip pode
  // ter um comentário final de tamanho variável (até 65535 bytes) antes do fim do arquivo.
  let eocdOffset = -1;
  const limiteBusca = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= limiteBusca; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("Arquivo .kmz inválido: não foi possível localizar o índice do pacote ZIP.");
  }

  const totalEntradas = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  const entradasKml: { nome: string; metodoCompressao: number; tamanhoComprimido: number; offsetLocal: number }[] = [];
  for (let i = 0; i < totalEntradas; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) {
      throw new Error("Arquivo .kmz inválido: índice do pacote ZIP corrompido.");
    }
    const metodoCompressao = view.getUint16(cdOffset + 10, true);
    const tamanhoComprimido = view.getUint32(cdOffset + 20, true);
    const tamanhoNome = view.getUint16(cdOffset + 28, true);
    const tamanhoExtra = view.getUint16(cdOffset + 30, true);
    const tamanhoComentario = view.getUint16(cdOffset + 32, true);
    const offsetLocal = view.getUint32(cdOffset + 42, true);
    const nome = new TextDecoder("utf-8").decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + tamanhoNome));

    if (nome.toLowerCase().endsWith(".kml")) {
      entradasKml.push({ nome, metodoCompressao, tamanhoComprimido, offsetLocal });
    }
    cdOffset += 46 + tamanhoNome + tamanhoExtra + tamanhoComentario;
  }

  if (entradasKml.length === 0) {
    throw new Error("O arquivo .kmz não contém nenhum .kml dentro do pacote.");
  }
  // Prioriza "doc.kml" (padrão do Google Earth/My Maps); senão usa o primeiro .kml encontrado.
  const entrada = entradasKml.find((e) => e.nome.toLowerCase().split("/").pop() === "doc.kml") || entradasKml[0];

  // O cabeçalho local pode ter nome/campo extra de tamanho diferente do índice central,
  // então é preciso reler esses tamanhos ali pra saber onde os dados comprimidos começam.
  const tamanhoNomeLocal = view.getUint16(entrada.offsetLocal + 26, true);
  const tamanhoExtraLocal = view.getUint16(entrada.offsetLocal + 28, true);
  const inicioDados = entrada.offsetLocal + 30 + tamanhoNomeLocal + tamanhoExtraLocal;
  const dadosComprimidos = bytes.subarray(inicioDados, inicioDados + entrada.tamanhoComprimido);

  let dadosFinais: Uint8Array;
  if (entrada.metodoCompressao === 0) {
    dadosFinais = dadosComprimidos;
  } else if (entrada.metodoCompressao === 8) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("Este navegador não sabe descompactar arquivos .kmz. Extraia o .kml de dentro do .kmz e envie-o diretamente.");
    }
    const stream = new Blob([dadosComprimidos]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    dadosFinais = new Uint8Array(await new Response(stream).arrayBuffer());
  } else {
    throw new Error(`O .kml dentro do .kmz usa um método de compressão não suportado (código ${entrada.metodoCompressao}).`);
  }

  return new TextDecoder("utf-8").decode(dadosFinais);
}

export async function kmlLerArquivo(file: File): Promise<string> {
  if (!/\.kmz$/i.test(file.name)) return file.text();
  return kmlExtrairTextoDeKmz(await file.arrayBuffer());
}

export function kmlProcessar(kmlText: string, config: ConfigKml): RegistroKml[] {
  const doc = new DOMParser().parseFromString(kmlText, "application/xml");
  if (doc.querySelector("parsererror")) {
    throw new Error(
      "O arquivo de entrada não é um XML/KML válido. Dica: verifique se caracteres especiais na " +
        "<description> estão dentro de <![CDATA[ ]]> (ver manual, pág. 8).",
    );
  }
  const placemarks = Array.from(doc.getElementsByTagNameNS("*", "Placemark"));
  if (placemarks.length === 0) throw new Error("Nenhum <Placemark> encontrado no arquivo.");
  return placemarks.map((pm, i) => kmlMontarPlacemark(pm, config, i + 1));
}

function kmlMontarXmlPlacemark(registro: RegistroKml) {
  const { dados, nome, descricao, tipoFinal, pontos } = registro;
  const coordsFinal = pontos.join("\n          ");
  const linhasExt = ["GeoIntegrationCode", "CategoryIntegrationCode", "GroupIntegrationCode", "Tolerance", "ColorCode"]
    .filter((campo) => dados[campo])
    .map((campo) => `      <Data name="${campo}">\n        <value>${kmlEscapeXml(dados[campo])}</value>\n      </Data>`);
  const extXml = `    <ExtendedData>\n${linhasExt.join("\n")}\n    </ExtendedData>`;
  const descXml = descricao ? `    <description><![CDATA[${descricao}]]></description>\n` : "";

  // Polygon precisa do wrapper OGC (outerBoundaryIs/LinearRing): sem ele o SSX aceita o arquivo
  // mas diz "Não tem registros nesse arquivo" (confirmado em teste real, 2026-09-29).
  let geomXml: string;
  if (tipoFinal === "Polygon") {
    geomXml =
      `    <Polygon>\n      <outerBoundaryIs>\n        <LinearRing>\n          <coordinates>\n` +
      `          ${coordsFinal}\n          </coordinates>\n        </LinearRing>\n      </outerBoundaryIs>\n    </Polygon>`;
  } else if (tipoFinal === "LineString") {
    geomXml = `    <LineString>\n      <coordinates>\n          ${coordsFinal}\n      </coordinates>\n    </LineString>`;
  } else {
    geomXml = `    <Point>\n      <coordinates>\n          ${coordsFinal}\n      </coordinates>\n    </Point>`;
  }
  return `  <Placemark>\n    <name>${kmlEscapeXml(nome)}</name>\n${descXml}${extXml}\n${geomXml}\n  </Placemark>`;
}

// Gera a partir exatamente dos registros recebidos (quem chama decide se já
// filtrou os com erro ou não).
export function kmlGerarKml(registros: RegistroKml[]) {
  const blocos = registros.map(kmlMontarXmlPlacemark);
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n' +
    blocos.join("\n") +
    "\n</Document>\n</kml>\n"
  );
}

const KML_TIPO_CSV: Record<string, string> = { Polygon: "1", LineString: "2", Point: "3" };
const KML_CSV_CABECALHO = "Nome;Descricao;Tipo;Coordenadas;Tolerancia;Cod.integracao;Cod.categoria;Cod.grupo;Cod.cor;";

// CSV do manual (pág. 2): sem acentos, ';' como separador, \r\n, coordenadas "lon lat" separadas por ','.
export function kmlGerarCsv(registros: RegistroKml[]) {
  const linhas = [KML_CSV_CABECALHO];
  registros.forEach((r) => {
    const coords = r.pontos
      .map((p) => {
        const [lon, lat] = p.split(",");
        return `${lon} ${lat}`;
      })
      .join(",");
    const campos = [
      r.nome,
      r.descricao,
      KML_TIPO_CSV[r.tipoFinal || ""] || "",
      coords,
      r.dados.Tolerance || "",
      r.dados.GeoIntegrationCode || "",
      r.dados.CategoryIntegrationCode || "",
      r.dados.GroupIntegrationCode || "",
      r.dados.ColorCode || "",
    ];
    linhas.push(campos.map((c) => kmlSemAcento(c).replace(/\r/g, " ").replace(/\n/g, " ").replace(/;/g, ",")).join(";") + ";");
  });
  return linhas.join("\r\n") + "\r\n";
}

export type ResultadoKml = {
  registros: RegistroKml[];
  nOk: number;
  nErro: number;
  nPartes: number;
  avisosCompactados: { geoTruncado: number; anelFechado: number; coordenadasLongas: number };
  problematicos: RegistroKml[];
  problematicosOcultos: number;
};

// Resumo mostrado na tela: contagens, partes de até 1000 registros e lista de problemáticos.
export function kmlMontarResultado(registros: RegistroKml[]): ResultadoKml {
  const nErro = registros.filter((r) => r.erros.length > 0).length;
  const nOk = registros.length - nErro;
  // Baseado no total (não só nos válidos): registros com erro também precisam de uma
  // "parte" pra morar, já que é possível baixá-los.
  const nPartes = registros.length > KML_TAMANHO_PARTE ? Math.ceil(registros.length / KML_TAMANHO_PARTE) : 1;
  const avisosCompactados = { geoTruncado: 0, anelFechado: 0, coordenadasLongas: 0 };
  const problematicos: RegistroKml[] = [];

  registros.forEach((r) => {
    if (r.erros.length === 0 && r.avisos.length === 0) return;
    const soCompactaveis =
      r.erros.length === 0 && r.avisos.every((av) => KML_AVISOS_COMPACTAVEIS.some((chave) => av.includes(chave)));
    if (soCompactaveis) {
      r.avisos.forEach((av) => {
        if (av.includes("GeoIntegrationCode truncado")) avisosCompactados.geoTruncado++;
        else if (av.includes("polígono fechado automaticamente")) avisosCompactados.anelFechado++;
        else if (av.includes("Coordenadas excedem")) avisosCompactados.coordenadasLongas++;
      });
      return;
    }
    problematicos.push(r);
  });

  return {
    registros,
    nOk,
    nErro,
    nPartes,
    avisosCompactados,
    problematicos: problematicos.slice(0, KML_LIMITE_PROBLEMATICOS),
    problematicosOcultos: Math.max(0, problematicos.length - KML_LIMITE_PROBLEMATICOS),
  };
}

export function kmlMensagens(r: { erros: string[]; avisos: string[] }) {
  return [...r.erros.map((m) => `⛔ ${m}`), ...r.avisos.map((m) => `⚠️ ${m}`)].join("\n");
}

// --- Edição manual ---
// Uma linha por registro. Coordenadas só aparecem (não são editáveis): trocar o Tipo reaproveita as
// que já existem (fechando o anel quando vira Área) — nunca inventa nem descarta coordenada.
export type LinhaEdicaoKml = {
  indice: number;
  nome: string;
  descricao: string;
  tipoOriginal: TipoGeo | null;
  tipo: TipoGeo;
  pontos: string[];
  tolerancia: string;
  geoCode: string;
  categoria: string;
  grupo: string;
  cor: number | null;
  erros: string[];
  avisos: string[];
};

export function kmlParaLinhaEdicao(r: RegistroKml): LinhaEdicaoKml {
  return {
    indice: r.indice,
    nome: r.nome,
    descricao: r.descricao,
    tipoOriginal: r.tipoOriginal,
    tipo: r.tipoFinal || r.tipoOriginal || "LineString",
    pontos: [...r.pontos],
    tolerancia: r.dados.Tolerance || "",
    geoCode: r.dados.GeoIntegrationCode || "",
    categoria: r.dados.CategoryIntegrationCode || "",
    grupo: r.dados.GroupIntegrationCode || "",
    cor: r.dados.ColorCode ? parseInt(r.dados.ColorCode, 10) : null,
    erros: [...r.erros],
    avisos: [...r.avisos],
  };
}

export function kmlParaRegistroFinal(l: LinhaEdicaoKml): RegistroKml {
  const dados: Record<string, string> = {
    GeoIntegrationCode: l.geoCode.trim(),
    CategoryIntegrationCode: l.categoria.trim(),
    GroupIntegrationCode: l.grupo.trim(),
  };
  if (l.tolerancia.trim()) dados.Tolerance = l.tolerancia.trim();
  if (l.cor) dados.ColorCode = String(l.cor);
  return {
    indice: l.indice,
    nome: l.nome.trim(),
    descricao: l.descricao.trim(),
    tipoOriginal: l.tipoOriginal,
    tipoFinal: l.tipo,
    convertido: l.tipoOriginal !== null && l.tipo !== l.tipoOriginal,
    pontos: l.pontos,
    dados,
    avisos: l.avisos,
    erros: l.erros,
  };
}

// Revalida só a linha alterada (devolve uma linha nova). Tipo incompatível com o nº de coordenadas
// vira erro (não trunca nem gera coordenada); a única exceção é fechar o anel da Área com a 1ª
// coordenada existente.
export function kmlRevalidarLinha(linha: LinhaEdicaoKml): LinhaEdicaoKml {
  const l = { ...linha, pontos: [...linha.pontos] };
  const erros: string[] = [];
  const avisos: string[] = [];
  if (l.tipo === "Point") {
    if (l.pontos.length !== 1) {
      erros.push(
        `'Ponto' aceita só 1 coordenada — este registro tem ${l.pontos.length}. Coordenadas não são ` +
          "editáveis aqui: escolha outro tipo ou ajuste o KML original.",
      );
    }
  } else if (l.tipo === "Polygon") {
    if (l.pontos.length > 0 && l.pontos[0] !== l.pontos[l.pontos.length - 1]) {
      l.pontos = [...l.pontos, l.pontos[0]];
      avisos.push("Polígono fechado automaticamente (ponto inicial repetido no final).");
    }
    const distintos = new Set(l.pontos).size;
    if (distintos < 3) {
      erros.push(`'Área' exige no mínimo 3 coordenadas distintas — este registro tem ${distintos}. Escolha outro tipo ou ajuste o KML original.`);
    }
  } else if (l.tipo === "LineString" && l.pontos.length < 2) {
    erros.push(`'Rota' exige no mínimo 2 coordenadas — este registro tem ${l.pontos.length}. Escolha outro tipo ou ajuste o KML original.`);
  }

  if (l.tipoOriginal && l.tipo !== l.tipoOriginal) {
    avisos.push(`Tipo alterado manualmente: ${KML_TIPO_LABEL[l.tipoOriginal]} → ${KML_TIPO_LABEL[l.tipo]}.`);
  }
  if (!l.nome.trim()) erros.push("'Nome' não pode ficar vazio.");
  else if (l.nome.length > KML_MAX_NAME) erros.push(`'Nome' excede ${KML_MAX_NAME} caracteres.`);
  if (l.descricao.length > KML_MAX_DESCRIPTION) erros.push(`'Descrição' excede ${KML_MAX_DESCRIPTION} caracteres.`);
  if (!l.categoria.trim()) erros.push("'Cod.categoria' é obrigatório.");
  else if (l.categoria.length > KML_MAX_CATEGORY_CODE) erros.push(`'Cod.categoria' excede ${KML_MAX_CATEGORY_CODE} caracteres.`);
  if (!l.grupo.trim()) erros.push("'Cod.grupo' é obrigatório.");
  else if (l.grupo.length > KML_MAX_GROUP_CODE) erros.push(`'Cod.grupo' excede ${KML_MAX_GROUP_CODE} caracteres.`);
  if (l.tipo === "Point" && !l.tolerancia.trim()) erros.push("'Tolerância' é obrigatória para o tipo Ponto.");
  else if (l.tolerancia.trim() && !/^-?\d+$/.test(l.tolerancia.trim())) erros.push("'Tolerância' deve ser um número inteiro (metros).");
  if (!l.geoCode.trim()) erros.push("'Cod.integração' é obrigatório.");
  else if (l.geoCode.length > KML_MAX_GEO_CODE) erros.push(`'Cod.integração' excede ${KML_MAX_GEO_CODE} caracteres.`);

  l.erros = erros;
  l.avisos = avisos;
  return l;
}

export function kmlBaixarArquivo(nomeArquivo: string, conteudo: string, mimetype: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: mimetype }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
