// --- CONVERSOR KML -> SSX (Áreas/Rotas) ---
// Sub-tela "/ferramentas/conversor-kml". Mesma engine e mesmo fluxo do conversor da Universidade
// Systemsat (src/app/components/conversor-kml-ssx): roda 100% no navegador — parse, validação,
// edição manual e geração do KML/CSV, sem enviar o arquivo pro servidor. conversorkml.py segue as
// mesmas regras (uso por linha de comando).
const conversorInputArquivo = el("conversor-input-arquivo");
const conversorArquivoNome = el("conversor-arquivo-nome");
const conversorCategoria = el("conversor-categoria");
const conversorGrupo = el("conversor-grupo");
const conversorTolerancia = el("conversor-tolerancia");
const conversorForcarAreas = el("conversor-forcar-areas");
const btnConversorConverter = el("btn-conversor-converter");
const conversorResultado = el("conversor-resultado");
const conversorCores = el("conversor-cores");

// Limites do manual de importação SSX.
const KML_MAX_NAME = 150;
const KML_MAX_DESCRIPTION = 500;
const KML_MAX_GEO_CODE = 40;
const KML_MAX_CATEGORY_CODE = 8000;
const KML_MAX_GROUP_CODE = 40;
const KML_MAX_COORDINATES = 8000;
const KML_MAX_LINHAS_IMPORTACAO = 3000; // manual SSX v1.4, 13/11/2025
const KML_TAMANHO_PARTE = 1000; // abaixo do limite de importação, pra manter os arquivos leves
const KML_LIMITE_PROBLEMATICOS = 500;
const KML_NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)$/;

// Avisos que aparecem em quase todo registro (ex.: forçar áreas): viram só uma contagem.
const KML_AVISOS_COMPACTAVEIS = ["GeoIntegrationCode truncado", "polígono fechado automaticamente", "Coordenadas excedem"];

const KML_TIPO_LABEL = { Polygon: "Área", LineString: "Rota", Point: "Ponto" };
const KML_TIPO_OPCOES = [
  { value: "Point", label: "Ponto" },
  { value: "LineString", label: "Rota" },
  { value: "Polygon", label: "Área" },
];

const KML_CORES_VALIDAS = new Set(CORES_SSX.map((c) => String(c.codigo)));

function kmlSemAcento(texto) {
  return (texto || "").normalize("NFKD").replace(/[̀-ͯ]/g, "");
}

function kmlSlug(texto, maxLen = 20) {
  const limpo = kmlSemAcento(texto).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase();
  return limpo.slice(0, maxLen) || "SEM_NOME";
}

function kmlEscapeXml(s) {
  return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function kmlTexto(elem) {
  return elem ? (elem.textContent || "").trim() : "";
}

// Google Earth/My Maps salvam a <description> como HTML ("<div>texto<br></div>"); dentro de CDATA
// o parser trata como texto, então as tags iriam literalmente pro SSX sem essa limpeza.
function kmlLimparDescricaoHtml(bruta) {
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

function kmlFilho(elem, nome) {
  return Array.from(elem.children).find((c) => c.localName === nome) || null;
}

function kmlDescendente(elem, nome) {
  for (const child of Array.from(elem.children)) {
    if (child.localName === nome) return child;
    const achado = kmlDescendente(child, nome);
    if (achado) return achado;
  }
  return null;
}

// Bloco {{Nome|Cat|Grupo|Tolerância|CódÁrea|Cor}} na descrição (padrão do manual).
function kmlExtrairBlocoDescricao(descricao) {
  const m = /\{\{([\s\S]*?)\}\}/.exec(descricao || "");
  if (!m) return [{}, (descricao || "").trim()];
  const partes = m[1].split("|").map((p) => p.trim());
  const campos = ["Name", "CategoryIntegrationCode", "GroupIntegrationCode", "Tolerance", "GeoIntegrationCode", "ColorCode"];
  const dados = {};
  campos.forEach((campo, i) => {
    if (partes[i]) dados[campo] = partes[i];
  });
  return [dados, (descricao || "").replace(/\{\{[\s\S]*?\}\}/g, "").replace(/ +/g, " ").trim()];
}

function kmlExtrairExtendedData(placemark) {
  const dados = {};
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

function kmlExtrairGeometria(placemark) {
  for (const tipo of ["Polygon", "LineString", "Point"]) {
    const geom = kmlDescendente(placemark, tipo);
    if (geom) return [tipo, kmlTexto(kmlDescendente(geom, "coordinates"))];
  }
  return [null, ""];
}

function kmlNormalizarCoordenadas(coordsTexto) {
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
function kmlGerarGeoCode(grupo, nome, indice) {
  const idx = String(indice).padStart(3, "0");
  return `${(grupo || "").trim()}_${kmlSlug(nome)}_${idx}`.replace(/_+/g, "_").replace(/^_+|_+$/g, "").slice(0, KML_MAX_GEO_CODE);
}

function kmlMontarPlacemark(placemark, config, indice) {
  const erros = [];
  const avisos = [];

  let nome = kmlTexto(kmlFilho(placemark, "name"));
  const descricaoBruta = kmlLimparDescricaoHtml(kmlTexto(kmlFilho(placemark, "description")));

  // A tag do KML só serve pra achar as coordenadas: o tipo (Ponto/Rota/Área) vem das próprias
  // coordenadas, porque clientes exportam áreas como LineString quando o anel não fica fechado.
  const [geometria, coordsTexto] = kmlExtrairGeometria(placemark);
  if (geometria === null) erros.push("Placemark sem geometria (Polygon, LineString ou Point)");

  let pontos = [];
  let coordenadasInvalidas = false;
  if (geometria !== null) {
    try {
      pontos = kmlNormalizarCoordenadas(coordsTexto);
    } catch (e) {
      erros.push(e.message);
      coordenadasInvalidas = true;
    }
  }

  // Ponto: 1 coordenada. Área: 2+ com anel fechado (1ª = última). Rota: 2+ sem fechamento.
  let tipoOriginal = null;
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
async function kmlExtrairTextoDeKmz(arrayBuffer) {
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

  const entradasKml = [];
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

  let dadosFinais;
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

async function kmlLerArquivoConversor(file) {
  if (!/\.kmz$/i.test(file.name)) {
    return file.text();
  }
  const buffer = await file.arrayBuffer();
  return kmlExtrairTextoDeKmz(buffer);
}

function kmlProcessar(kmlText, config) {
  const doc = new DOMParser().parseFromString(kmlText, "application/xml");
  if (doc.querySelector("parsererror")) {
    throw new Error(
      "O arquivo de entrada não é um XML/KML válido. Dica: verifique se caracteres especiais na " +
        "<description> estão dentro de <![CDATA[ ]]> (ver manual, pág. 8)."
    );
  }
  const placemarks = Array.from(doc.getElementsByTagNameNS("*", "Placemark"));
  if (placemarks.length === 0) throw new Error("Nenhum <Placemark> encontrado no arquivo.");
  return placemarks.map((pm, i) => kmlMontarPlacemark(pm, config, i + 1));
}

function kmlMontarXmlPlacemark(registro) {
  const { dados, nome, descricao, tipoFinal, pontos } = registro;
  const coordsFinal = pontos.join("\n          ");
  const linhasExt = ["GeoIntegrationCode", "CategoryIntegrationCode", "GroupIntegrationCode", "Tolerance", "ColorCode"]
    .filter((campo) => dados[campo])
    .map((campo) => `      <Data name="${campo}">\n        <value>${kmlEscapeXml(dados[campo])}</value>\n      </Data>`);
  const extXml = `    <ExtendedData>\n${linhasExt.join("\n")}\n    </ExtendedData>`;
  const descXml = descricao ? `    <description><![CDATA[${descricao}]]></description>\n` : "";

  // Polygon precisa do wrapper OGC (outerBoundaryIs/LinearRing): sem ele o SSX aceita o arquivo
  // mas diz "Não tem registros nesse arquivo" (confirmado em teste real, 2026-09-29).
  let geomXml;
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
// filtrou os com erro ou não — ver baixarConversao, que oferece as duas opções).
function kmlGerarKml(registros) {
  const blocos = registros.map(kmlMontarXmlPlacemark);
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n' +
    blocos.join("\n") +
    "\n</Document>\n</kml>\n"
  );
}

const KML_TIPO_CSV = { Polygon: "1", LineString: "2", Point: "3" };
const KML_CSV_CABECALHO = "Nome;Descricao;Tipo;Coordenadas;Tolerancia;Cod.integracao;Cod.categoria;Cod.grupo;Cod.cor;";

// CSV do manual (pág. 2): sem acentos, ';' como separador, \r\n, coordenadas "lon lat" separadas por ','.
function kmlGerarCsv(registros) {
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

function kmlBaixarArquivo(nomeArquivo, conteudo, mimetype) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: mimetype }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Resumo mostrado na tela: contagens, partes de até 1000 registros e lista de problemáticos.
function kmlMontarResultado(registros) {
  const nErro = registros.filter((r) => r.erros.length > 0).length;
  const nOk = registros.length - nErro;
  // Baseado no total (não só nos válidos): registros com erro também precisam de uma
  // "parte" pra morar, já que agora é possível baixá-los (ver baixarConversao).
  const nPartes = registros.length > KML_TAMANHO_PARTE ? Math.ceil(registros.length / KML_TAMANHO_PARTE) : 1;
  const avisosCompactados = { geoTruncado: 0, anelFechado: 0, coordenadasLongas: 0 };
  const problematicos = [];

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

// --- Estado da tela ---
let conversorNomeBase = "conversao";
let conversorRegistrosOriginais = null;
let conversorResultadoAtual = null;

function renderConversorCores() {
  conversorCores.innerHTML = "";

  const btnNenhuma = document.createElement("button");
  btnNenhuma.type = "button";
  btnNenhuma.className = "conversor-cor-swatch-nenhuma";
  btnNenhuma.textContent = "Padrão (1)";
  btnNenhuma.title = "Não escolher cor: o SSX grava com a cor padrão (código 1)";
  if (estado.conversorCor === null) btnNenhuma.classList.add("selecionada");
  btnNenhuma.addEventListener("click", () => {
    estado.conversorCor = null;
    renderConversorCores();
  });
  conversorCores.appendChild(btnNenhuma);

  CORES_SSX.forEach(({ codigo, hex }) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "conversor-cor-swatch";
    btn.style.background = hex;
    btn.title = `Código ${codigo} (${hex})`;
    btn.textContent = String(codigo);
    if (estado.conversorCor === codigo) btn.classList.add("selecionada");
    btn.addEventListener("click", () => {
      estado.conversorCor = codigo;
      renderConversorCores();
    });
    conversorCores.appendChild(btn);
  });
}

function limparConversor() {
  estado.conversorArquivo = null;
  estado.conversorCor = null;
  conversorNomeBase = "conversao";
  conversorRegistrosOriginais = null;
  conversorResultadoAtual = null;
  conversorInputArquivo.value = "";
  conversorArquivoNome.textContent = "Nenhum arquivo selecionado";
  conversorCategoria.value = "";
  conversorGrupo.value = "";
  conversorTolerancia.value = "";
  conversorForcarAreas.checked = false;
  conversorResultado.innerHTML = "";
  renderConversorCores();
  btnConversorConverter.disabled = true;
  btnConversorConverter.textContent = "Converter arquivo";
}

// Estado inicial (inclusive quando a página abre direto em /ferramentas/conversor-kml).
limparConversor();

conversorInputArquivo.addEventListener("change", () => {
  const file = conversorInputArquivo.files[0];
  estado.conversorArquivo = file || null;
  conversorArquivoNome.textContent = file ? file.name : "Nenhum arquivo selecionado";
  conversorNomeBase = file ? file.name.replace(/\.(kml|kmz)$/i, "") : "conversao";
  conversorRegistrosOriginais = null;
  conversorResultadoAtual = null;
  conversorResultado.innerHTML = "";
  btnConversorConverter.disabled = !file;
});

function mostrarErroConversor(msg) {
  conversorResultado.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  conversorResultado.appendChild(p);
}

function kmlMensagens(r) {
  return [...r.erros.map((m) => `⛔ ${m}`), ...r.avisos.map((m) => `⚠️ ${m}`)].join("\n");
}

function baixarConversaoComoArquivo(fatia, formato, parte) {
  const sufixoParte = conversorResultadoAtual.nPartes > 1 ? `_parte${parte}` : "";
  if (formato === "kml") {
    kmlBaixarArquivo(`${conversorNomeBase}_SSX${sufixoParte}.kml`, kmlGerarKml(fatia), "application/vnd.google-earth.kml+xml");
  } else {
    kmlBaixarArquivo(`${conversorNomeBase}_SSX${sufixoParte}.csv`, kmlGerarCsv(fatia), "text/csv");
  }
}

// Confirmação antes de baixar quando a parte selecionada tem registro(s) com erro —
// modal próprio em vez de confirm() nativo, pra não quebrar a identidade visual do app
// (mesmo padrão de confirmarLiberarPlanilha).
const overlayConversorBaixarErro = el("overlay-conversor-baixar-erro");
const textoConversorBaixarErro = el("conversor-baixar-erro-texto");
let resolverConversorBaixarErro = null;
function fecharConversorBaixarErro(escolha) {
  overlayConversorBaixarErro.classList.add("hidden");
  const resolve = resolverConversorBaixarErro;
  resolverConversorBaixarErro = null;
  if (resolve) resolve(escolha);
}
function confirmarConversorBaixarErro(nComErro) {
  const plural = nComErro === 1 ? "registro não passou" : "registros não passaram";
  textoConversorBaixarErro.textContent =
    `${nComErro} ${plural} na validação e podem ser rejeitados pelo SSX na importação. Baixe só os válidos, ou inclua os com erro pra corrigir depois.`;
  overlayConversorBaixarErro.classList.remove("hidden");
  return new Promise((resolve) => { resolverConversorBaixarErro = resolve; });
}
el("conversor-baixar-erro-fechar").addEventListener("click", () => fecharConversorBaixarErro("cancelar"));
el("btn-conversor-baixar-erro-cancelar").addEventListener("click", () => fecharConversorBaixarErro("cancelar"));
el("btn-conversor-baixar-com-erros").addEventListener("click", () => fecharConversorBaixarErro("com-erros"));
el("btn-conversor-baixar-sem-erros").addEventListener("click", () => fecharConversorBaixarErro("sem-erros"));

async function baixarConversao(parte, formato) {
  if (!conversorResultadoAtual) return;
  const fatiaCompleta = conversorResultadoAtual.registros.slice((parte - 1) * KML_TAMANHO_PARTE, parte * KML_TAMANHO_PARTE);
  if (fatiaCompleta.length === 0) return;
  const nComErro = fatiaCompleta.filter((r) => r.erros.length > 0).length;

  let fatiaFinal = fatiaCompleta;
  if (nComErro > 0) {
    const escolha = await confirmarConversorBaixarErro(nComErro);
    if (escolha === "cancelar") return;
    if (escolha === "sem-erros") {
      fatiaFinal = fatiaCompleta.filter((r) => r.erros.length === 0);
      if (fatiaFinal.length === 0) return; // essa parte era só registro(s) com erro
    }
  }
  baixarConversaoComoArquivo(fatiaFinal, formato, parte);
}

function renderConversorResultado() {
  const r = conversorResultadoAtual;
  conversorResultado.innerHTML = "";
  if (!r) return;

  const tiles = document.createElement("div");
  tiles.className = "dashboard-tiles";
  [
    { valor: r.nOk, label: "Válidos" },
    { valor: r.nErro, label: "Com erro" },
  ].forEach(({ valor, label }) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const l = document.createElement("div");
    l.className = "stat-tile-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "stat-tile-valor";
    v.textContent = valor;
    tile.appendChild(l);
    tile.appendChild(v);
    tiles.appendChild(tile);
  });
  conversorResultado.appendChild(tiles);

  const legenda = document.createElement("p");
  legenda.className = "placeholder";
  legenda.textContent = `${r.nOk} de ${r.registros.length} registro(s) válidos para importar.`;
  conversorResultado.appendChild(legenda);

  if (r.nPartes > 1) {
    const aviso = document.createElement("p");
    aviso.className = "placeholder";
    aviso.style.color = "#a16207";
    aviso.textContent = `O SSX importa no máximo ${KML_MAX_LINHAS_IMPORTACAO} linhas por arquivo. Os ${r.registros.length} registro(s) foram divididos em ${r.nPartes} arquivo(s) de até ${KML_TAMANHO_PARTE} cada — importe um de cada vez.`;
    conversorResultado.appendChild(aviso);
  }

  const edicao = document.createElement("div");
  edicao.className = "conversor-edicao-toggle";
  const btnEditar = document.createElement("button");
  btnEditar.type = "button";
  btnEditar.className = "conversor-btn-editar";
  btnEditar.textContent = "✎ Edição manual";
  btnEditar.addEventListener("click", abrirEdicaoConversor);
  edicao.appendChild(btnEditar);
  conversorResultado.appendChild(edicao);

  // Botão aparece mesmo com nOk === 0 (todos com erro): ao clicar, baixarConversao()
  // mostra o pop-up perguntando se quer baixar com ou sem os registros com erro.
  const downloads = document.createElement("div");
  downloads.className = "conversor-downloads";
  for (let parte = 1; parte <= r.nPartes; parte++) {
    const sufixoParte = r.nPartes > 1 ? ` (parte ${parte}/${r.nPartes})` : "";
    ["kml", "csv"].forEach((formato) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-secondary";
      btn.textContent = `Baixar ${formato.toUpperCase()}${sufixoParte}`;
      btn.addEventListener("click", () => baixarConversao(parte, formato));
      downloads.appendChild(btn);
    });
  }
  conversorResultado.appendChild(downloads);

  const ac = r.avisosCompactados;
  const compactados = [
    ac.anelFechado ? `${ac.anelFechado} ${ac.anelFechado === 1 ? "polígono fechado" : "polígonos fechados"} automaticamente` : null,
    ac.geoTruncado ? `${ac.geoTruncado} GeoIntegrationCode(s) truncados` : null,
    ac.coordenadasLongas ? `${ac.coordenadasLongas} registro(s) com coordenadas longas` : null,
  ].filter(Boolean);
  if (compactados.length > 0) {
    const info = document.createElement("p");
    info.className = "placeholder";
    info.textContent = `Informativos: ${compactados.join(" · ")}.`;
    conversorResultado.appendChild(info);
  }

  if (r.problematicos.length > 0) {
    const titulo = document.createElement("h4");
    titulo.className = "conversor-problemas-titulo";
    titulo.textContent = `Registros com erro/aviso (${r.problematicos.length})`;
    conversorResultado.appendChild(titulo);

    const table = document.createElement("table");
    table.className = "tabela-saida";
    const thead = document.createElement("thead");
    thead.innerHTML = "<tr><th></th><th>Registro</th><th>Código</th><th>Mensagens</th></tr>";
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    r.problematicos.forEach((p) => {
      const tr = document.createElement("tr");
      const tdStatus = document.createElement("td");
      tdStatus.textContent = p.erros.length ? "🔴" : "🟢";
      const tdInfo = document.createElement("td");
      const nomeLinha = document.createElement("div");
      nomeLinha.textContent = `#${p.indice} · ${p.nome}`;
      const tipoLinha = document.createElement("div");
      tipoLinha.className = "conversor-tipo-registro";
      tipoLinha.textContent = (p.tipoOriginal || "sem geometria") + (p.convertido ? " → Área" : "");
      tdInfo.appendChild(nomeLinha);
      tdInfo.appendChild(tipoLinha);
      const tdCodigo = document.createElement("td");
      tdCodigo.className = "conversor-codigo";
      tdCodigo.textContent = p.dados.GeoIntegrationCode || "";
      const tdMsg = document.createElement("td");
      tdMsg.className = "conversor-mensagens";
      tdMsg.textContent = kmlMensagens(p);
      [tdStatus, tdInfo, tdCodigo, tdMsg].forEach((td) => tr.appendChild(td));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    conversorResultado.appendChild(table);

    if (r.problematicosOcultos > 0) {
      const oculto = document.createElement("p");
      oculto.className = "placeholder";
      oculto.textContent = `... e mais ${r.problematicosOcultos} registro(s) com erro/aviso não exibido(s) aqui (os arquivos gerados já refletem todos).`;
      conversorResultado.appendChild(oculto);
    }
  }
}

btnConversorConverter.addEventListener("click", async () => {
  if (!estado.conversorArquivo) return;
  btnConversorConverter.disabled = true;
  btnConversorConverter.textContent = "Convertendo...";
  conversorResultado.innerHTML = "";
  try {
    const kmlText = await kmlLerArquivoConversor(estado.conversorArquivo);
    const tolTexto = conversorTolerancia.value.trim();
    const config = {
      categoria: conversorCategoria.value.trim() || undefined,
      grupo: conversorGrupo.value.trim() || undefined,
      tolerancia: tolTexto === "" ? undefined : Number(tolTexto),
      cor: estado.conversorCor === null ? undefined : estado.conversorCor,
      forcarAreas: conversorForcarAreas.checked,
    };
    conversorRegistrosOriginais = kmlProcessar(kmlText, config);
    conversorResultadoAtual = kmlMontarResultado(conversorRegistrosOriginais);
    renderConversorResultado();
  } catch (err) {
    mostrarErroConversor(err.message || String(err));
  } finally {
    btnConversorConverter.disabled = false;
    btnConversorConverter.textContent = "Converter arquivo";
  }
});

// --- Edição manual ---
// Uma linha por registro. Coordenadas só aparecem (não são editáveis): trocar o Tipo reaproveita as
// que já existem (fechando o anel quando vira Área) — nunca inventa nem descarta coordenada.
const overlayConversorEdicao = el("overlay-conversor-edicao");
const conversorEdicaoTitulo = el("conversor-edicao-titulo");
const conversorEdicaoTbody = el("conversor-edicao-tbody");
const conversorEdicaoTamanho = el("conversor-edicao-tamanho");
const conversorEdicaoPaginacao = el("conversor-edicao-paginacao");
const conversorEdicaoFeedback = el("conversor-edicao-feedback");
let conversorLinhasEdicao = [];
let conversorEdicaoPagina = 1;
let conversorEdicaoTimeout = null;

function kmlParaLinhaEdicao(r) {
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

function kmlParaRegistroFinal(l) {
  const dados = {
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

// Revalida só a linha alterada. Tipo incompatível com o nº de coordenadas vira erro (não trunca
// nem gera coordenada); a única exceção é fechar o anel da Área com a 1ª coordenada existente.
function kmlRevalidarLinha(l) {
  const erros = [];
  const avisos = [];
  if (l.tipo === "Point") {
    if (l.pontos.length !== 1) {
      erros.push(
        `'Ponto' aceita só 1 coordenada — este registro tem ${l.pontos.length}. Coordenadas não são ` +
          "editáveis aqui: escolha outro tipo ou ajuste o KML original."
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
}

function conversorEdicaoTotalPaginas() {
  return Math.max(1, Math.ceil(conversorLinhasEdicao.length / Number(conversorEdicaoTamanho.value)));
}

// Monta (ou remonta) uma linha da tabela de edição; mudanças revalidam e redesenham só ela.
function montarLinhaEdicao(l) {
  const tr = document.createElement("tr");
  if (l.erros.length > 0) tr.classList.add("conversor-edicao-linha-erro");

  const atualizar = () => {
    kmlRevalidarLinha(l);
    tr.replaceWith(montarLinhaEdicao(l));
  };
  const tdInput = (campo, classe) => {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.value = l[campo];
    if (classe) input.className = classe;
    input.addEventListener("input", () => {
      l[campo] = input.value;
    });
    input.addEventListener("change", atualizar);
    td.appendChild(input);
    return td;
  };

  tr.appendChild(tdInput("nome"));
  tr.appendChild(tdInput("descricao"));

  const tdTipo = document.createElement("td");
  tdTipo.className = "conversor-edicao-col-tipo";
  const select = document.createElement("select");
  KML_TIPO_OPCOES.forEach(({ value, label }) => {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    select.appendChild(opt);
  });
  select.value = l.tipo;
  select.addEventListener("change", () => {
    l.tipo = select.value;
    atualizar();
  });
  tdTipo.appendChild(select);
  tr.appendChild(tdTipo);

  const tdCoords = document.createElement("td");
  tdCoords.className = "conversor-edicao-col-coords";
  tdCoords.textContent = `${l.pontos.length} ${l.pontos.length === 1 ? "ponto" : "pontos"}`;
  tdCoords.title = l.pontos.join(" ");
  tr.appendChild(tdCoords);

  tr.appendChild(tdInput("tolerancia", "conversor-edicao-estreito"));
  tr.appendChild(tdInput("geoCode"));
  tr.appendChild(tdInput("categoria"));
  tr.appendChild(tdInput("grupo"));

  const tdCor = document.createElement("td");
  const grupoCores = document.createElement("div");
  grupoCores.className = "conversor-cor-mini-grupo";
  [{ codigo: null, hex: null }, ...CORES_SSX].forEach(({ codigo, hex }) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "conversor-cor-mini" + (codigo === null ? " conversor-cor-mini-nenhuma" : "");
    if (hex) b.style.background = hex;
    b.textContent = codigo === null ? "1" : String(codigo);
    b.title = codigo === null ? "Padrão (1)" : `Código ${codigo} (${hex})`;
    if (l.cor === codigo) b.classList.add("selecionada");
    b.addEventListener("click", () => {
      l.cor = codigo;
      atualizar();
    });
    grupoCores.appendChild(b);
  });
  tdCor.appendChild(grupoCores);
  tr.appendChild(tdCor);

  const tdStatus = document.createElement("td");
  tdStatus.className = "conversor-edicao-col-status";
  if (l.erros.length > 0) tdStatus.classList.add("status-erro");
  else if (l.avisos.length > 0) tdStatus.classList.add("status-aviso");
  tdStatus.textContent = kmlMensagens(l) || "OK";
  tr.appendChild(tdStatus);
  return tr;
}

function renderEdicaoConversor() {
  conversorEdicaoTitulo.textContent = `Edição manual — ${conversorLinhasEdicao.length} registro(s)`;
  const tamanho = Number(conversorEdicaoTamanho.value);
  conversorEdicaoPagina = Math.min(Math.max(1, conversorEdicaoPagina), conversorEdicaoTotalPaginas());
  const inicio = (conversorEdicaoPagina - 1) * tamanho;
  conversorEdicaoTbody.innerHTML = "";
  conversorLinhasEdicao.slice(inicio, inicio + tamanho).forEach((l) => conversorEdicaoTbody.appendChild(montarLinhaEdicao(l)));

  conversorEdicaoPaginacao.innerHTML = "";
  const total = conversorEdicaoTotalPaginas();
  if (total > 1) {
    const anterior = document.createElement("button");
    anterior.type = "button";
    anterior.className = "btn-secondary";
    anterior.textContent = "‹ Anterior";
    anterior.disabled = conversorEdicaoPagina === 1;
    anterior.addEventListener("click", () => {
      conversorEdicaoPagina--;
      renderEdicaoConversor();
    });
    const info = document.createElement("span");
    info.textContent = `Página ${conversorEdicaoPagina} de ${total}`;
    const proxima = document.createElement("button");
    proxima.type = "button";
    proxima.className = "btn-secondary";
    proxima.textContent = "Próxima ›";
    proxima.disabled = conversorEdicaoPagina === total;
    proxima.addEventListener("click", () => {
      conversorEdicaoPagina++;
      renderEdicaoConversor();
    });
    [anterior, info, proxima].forEach((n) => conversorEdicaoPaginacao.appendChild(n));
  }
}

function feedbackEdicaoConversor(mensagem, tipo) {
  conversorEdicaoFeedback.textContent = `${tipo === "erro" ? "⚠️" : tipo === "info" ? "↺" : "✔️"} ${mensagem}`;
  conversorEdicaoFeedback.className = `conversor-edicao-feedback conversor-edicao-feedback-${tipo}`;
  clearTimeout(conversorEdicaoTimeout);
  conversorEdicaoTimeout = setTimeout(() => conversorEdicaoFeedback.classList.add("hidden"), 5000);
}

function abrirEdicaoConversor() {
  if (!conversorResultadoAtual) return;
  conversorLinhasEdicao = conversorResultadoAtual.registros.map(kmlParaLinhaEdicao);
  conversorEdicaoPagina = 1;
  conversorEdicaoFeedback.classList.add("hidden");
  renderEdicaoConversor();
  overlayConversorEdicao.classList.remove("hidden");
}

function fecharEdicaoConversor() {
  overlayConversorEdicao.classList.add("hidden");
}

conversorEdicaoTamanho.addEventListener("change", () => {
  conversorEdicaoPagina = 1;
  renderEdicaoConversor();
});
el("conversor-edicao-fechar-x").addEventListener("click", fecharEdicaoConversor);
el("btn-conversor-edicao-fechar").addEventListener("click", fecharEdicaoConversor);
overlayConversorEdicao.addEventListener("click", (e) => {
  if (e.target === overlayConversorEdicao) fecharEdicaoConversor();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !overlayConversorEdicao.classList.contains("hidden")) fecharEdicaoConversor();
});

el("btn-conversor-edicao-aplicar").addEventListener("click", () => {
  conversorResultadoAtual = kmlMontarResultado(conversorLinhasEdicao.map(kmlParaRegistroFinal));
  renderConversorResultado();
  const r = conversorResultadoAtual;
  feedbackEdicaoConversor(
    r.nErro > 0
      ? `Alterações aplicadas — ${r.nOk} pronto(s), ${r.nErro} ainda com erro.`
      : `Alterações aplicadas — ${r.nOk} registro(s) pronto(s) para importar.`,
    r.nErro > 0 ? "erro" : "sucesso"
  );
});

el("btn-conversor-edicao-reverter").addEventListener("click", () => {
  if (!conversorRegistrosOriginais) return;
  conversorResultadoAtual = kmlMontarResultado(conversorRegistrosOriginais);
  renderConversorResultado();
  conversorLinhasEdicao = conversorResultadoAtual.registros.map(kmlParaLinhaEdicao);
  conversorEdicaoPagina = 1;
  renderEdicaoConversor();
  const r = conversorResultadoAtual;
  feedbackEdicaoConversor(
    `Revertido — voltou para o resultado original da conversão (${r.nOk} pronto(s), ${r.nErro} com erro).`,
    "info"
  );
});

