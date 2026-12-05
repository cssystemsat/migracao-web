// --- QUEBRA STRING (rastreadores) ---
// Sub-tela "/ferramentas/quebra-string": entrada + bytes à esquerda, tabela à direita.
const quebraStringInput = el("quebra-string-input");
const quebraStringBytesView = el("quebra-string-bytes");
const quebraStringProtocoloSelect = el("quebra-string-protocolo");
const quebraStringProtocoloAuto = el("quebra-string-protocolo-auto");
const btnQuebraString = el("btn-quebra-string");
const btnQuebraStringDisponiveis = el("btn-quebra-string-disponiveis");
const overlayQuebraStringDisponiveis = el("overlay-quebra-string-disponiveis");
const btnFecharQuebraStringDisponiveis = el("quebra-string-disponiveis-fechar");
const quebraStringResultado = el("quebra-string-resultado");

// Conjunto padronizado de informações exibidas para qualquer rastreador.
// chave = o que cada parser de protocolo (parseGT06Pacote22 etc.) deve preencher.
const QUEBRA_STRING_CAMPOS = [
  { chave: "possivelRastreador", label: "Possível rastreador" },
  { chave: "tipoPacote", label: "Tipo de pacote" },
  { chave: "numeroSerial", label: "Número serial" },
  { chave: "idImei", label: "IMEI/ID do Equipamento" },
  { chave: "apelido", label: "Apelido" },
  { chave: "contador", label: "Contador de mensagens" },
  { chave: "firmware", label: "Firmware / Versão" },
  { chave: "iccid", label: "ICCID do chip" },
  { chave: "imsi", label: "IMSI do chip" },
  { chave: "telefone", label: "Telefone (consulta)" },
  { chave: "comando", label: "Comando / resposta" },
  { chave: "tipoInfo94", label: "Tipo de informação (0x94)" },
  { chave: "dadosInfo94", label: "Dados (0x94)" },
  { chave: "data", label: "Data" },
  { chave: "hora", label: "Hora" },
  { chave: "dataInterna", label: "Data (relógio interno)" },
  { chave: "horaInterna", label: "Hora (relógio interno)" },
  { chave: "envio", label: "Data/hora de envio" },
  { chave: "motivoEnvio", label: "Motivo do envio" },
  { chave: "origemLocalizacao", label: "Origem da localização" },
  { chave: "backup", label: "Dado de backup" },
  { chave: "gpsFixo", label: "Posição GPS" },
  { chave: "gpsStatus", label: "Status do GPS" },
  { chave: "satelites", label: "Satélites" },
  { chave: "hdop", label: "HDOP" },
  { chave: "latitude", label: "Latitude" },
  { chave: "longitude", label: "Longitude" },
  { chave: "altitude", label: "Altitude" },
  { chave: "velocidade", label: "Velocidade" },
  { chave: "curso", label: "Curso" },
  { chave: "lbs", label: "Torre de celular (LBS)" },
  { chave: "ignicao", label: "Ignição" },
  { chave: "rastreamento", label: "Rastreamento GPS (status)" },
  { chave: "modo", label: "Modo do veículo" },
  { chave: "corteOleo", label: "Óleo/eletricidade" },
  { chave: "alarme", label: "Alarme" },
  { chave: "alarmeStatus", label: "Alarme (byte de status)" },
  { chave: "evento", label: "Evento" },
  { chave: "statusExtra", label: "Outros status" },
  { chave: "rpm", label: "RPM" },
  { chave: "limiteVelocidade", label: "Limite de velocidade configurado" },
  { chave: "velocidadeMaxima", label: "Velocidade máxima registrada" },
  { chave: "cercaId", label: "ID da cerca" },
  { chave: "forcaDpa", label: "Força DPA" },
  { chave: "tensao", label: "Bateria Principal (Veículo)" },
  { chave: "tensaoPrincipal", label: "Tensão principal" },
  { chave: "tensaoBateria", label: "Tensão da bateria interna" },
  { chave: "tensaoExterna", label: "Tensão externa" },
  { chave: "bateria", label: "Bateria Interna (Backup)" },
  { chave: "sinalGsm", label: "Sinal GSM" },
  { chave: "rede", label: "Rede (2G/4G)" },
  { chave: "operadora", label: "Operadora" },
  { chave: "tecnologia", label: "Tecnologia celular" },
  { chave: "temperatura", label: "Temperatura" },
  { chave: "odometro", label: "Odômetro" },
  { chave: "horimetro", label: "Horímetro" },
  { chave: "tipoUpload", label: "Tipo de upload" },
  { chave: "motorista", label: "Motorista" },
  { chave: "motoristaTipo", label: "Tipo de identificação do motorista" },
  { chave: "motoristaInfo", label: "Identificação do motorista (dados)" },
  { chave: "entrada1", label: "Entrada Digital 1 (Input 1)" },
  { chave: "entrada2", label: "Entrada Digital 2 (Input 2)" },
  { chave: "entrada3", label: "Entrada Digital 3 (Input 3)" },
  { chave: "saida1", label: "Saída 1 (Output 1)" },
  { chave: "saida2", label: "Saída 2 (Output 2)" },
  { chave: "entradas", label: "Entradas Digitais (Inputs)" },
  { chave: "saidas", label: "Saídas (Outputs)" },
  { chave: "assigns", label: "Campos configuráveis (ASSIGN)" },
  { chave: "entradaAnalogica", label: "Entrada analógica (4–20 mA)" },
  { chave: "mensagemTransparente", label: "Mensagem transparente (RS232)" },
  { chave: "canOdometro", label: "CAN odômetro" },
  { chave: "canHorimetro", label: "CAN horímetro" },
  { chave: "canVelocidade", label: "CAN velocidade" },
  { chave: "canRpm", label: "CAN RPM" },
  { chave: "canOnOff", label: "CAN liga/desliga" },
  { chave: "canPedal", label: "CAN pedal do acelerador" },
  { chave: "canCombustivel", label: "CAN nível de combustível" },
  { chave: "canAutonomia", label: "CAN autonomia" },
  { chave: "canConsumo", label: "CAN consumo" },
  { chave: "canCombustivelUsado", label: "CAN combustível utilizado" },
  { chave: "canTempOleo", label: "CAN temperatura do óleo" },
];

// Campos que cada equipamento consegue enviar (em qualquer tipo de pacote). A tabela mostra só
// esses, na ordem de QUEBRA_STRING_CAMPOS; o que o pacote atual não trouxe aparece como "-".
// Protocolo novo: criar o perfil aqui e devolver `perfil` no parser.
const QUEBRA_STRING_PERFIS = {
  GT06: [
    "possivelRastreador", "tipoPacote", "idImei", "telefone", "comando",
    "data", "hora", "gpsFixo", "satelites", "latitude", "longitude", "velocidade", "curso", "lbs",
    "ignicao", "corteOleo", "alarme", "statusExtra", "bateria", "sinalGsm", "odometro", "tipoUpload",
    "tensaoPrincipal", "tensaoBateria", "horimetro",
  ],
  E3: [
    "possivelRastreador", "tipoPacote", "idImei", "telefone", "comando",
    "data", "hora", "gpsFixo", "satelites", "latitude", "longitude", "altitude", "velocidade", "curso", "lbs",
    "ignicao", "corteOleo", "alarme", "statusExtra", "bateria", "tensao", "sinalGsm", "temperatura", "odometro",
    "motorista", "entrada1", "entrada2", "saida1", "saida2",
  ],
  JR12: [
    "possivelRastreador", "tipoPacote", "numeroSerial", "idImei", "apelido", "contador",
    "data", "hora", "envio", "backup", "gpsFixo", "satelites", "hdop", "latitude", "longitude", "altitude",
    "velocidade", "curso", "ignicao", "corteOleo", "evento", "bateria", "tensao", "sinalGsm", "operadora",
    "tecnologia", "odometro", "horimetro", "motorista", "entrada1", "entrada2", "saida1", "saida2",
    "entradaAnalogica", "mensagemTransparente",
    "canOdometro", "canHorimetro", "canVelocidade", "canRpm", "canOnOff", "canPedal", "canCombustivel",
    "canAutonomia", "canConsumo", "canCombustivelUsado", "canTempOleo",
  ],
  SUNTECH: [
    "possivelRastreador", "tipoPacote", "idImei", "firmware", "contador", "iccid", "telefone",
    "data", "hora", "backup", "motivoEnvio", "gpsFixo", "satelites", "latitude", "longitude",
    "velocidade", "curso", "lbs", "ignicao", "modo", "alarme", "statusExtra", "sinalGsm",
    "entradas", "saidas", "mensagemTransparente", "assigns",
  ],
  ST310U: [
    "possivelRastreador", "tipoPacote", "idImei", "firmware", "contador", "data", "hora",
    "backup", "motivoEnvio", "gpsFixo", "satelites", "latitude", "longitude", "velocidade", "curso", "lbs",
    "ignicao", "modo", "alarme", "evento", "statusExtra", "rpm", "limiteVelocidade", "velocidadeMaxima",
    "cercaId", "forcaDpa", "gpsStatus", "tensao", "bateria", "sinalGsm", "odometro", "horimetro",
    "entrada1", "entrada2", "entrada3", "saida1", "saida2", "entradas", "saidas",
  ],
  ST340UR: [
    "possivelRastreador", "tipoPacote", "idImei", "firmware", "contador", "data", "hora",
    "backup", "motivoEnvio", "gpsFixo", "satelites", "latitude", "longitude", "velocidade", "curso", "lbs",
    "ignicao", "modo", "alarme", "evento", "statusExtra", "rpm", "limiteVelocidade", "velocidadeMaxima",
    "cercaId", "forcaDpa", "gpsStatus", "tensao", "bateria", "sinalGsm", "odometro", "horimetro",
    "motorista", "entrada1", "entrada2", "saida1", "entradas", "saidas", "mensagemTransparente",
  ],
  MT2000: [
    "possivelRastreador", "tipoPacote", "numeroSerial", "idImei", "iccid", "telefone", "firmware", "contador",
    "comando", "data", "hora", "backup", "motivoEnvio", "gpsFixo", "satelites", "hdop", "latitude", "longitude",
    "velocidade", "curso", "lbs", "ignicao", "alarme", "statusExtra", "tensao", "bateria", "sinalGsm",
    "odometro", "horimetro", "entrada1", "saida1",
  ],
  RST: ["possivelRastreador", "tipoPacote"],
  // Os valores de I/O (ignição, entradas, CAN, etc.) não entram aqui: cada um vira a sua
  // própria linha dinâmica na tabela (ver "linhasExtras" em parseTeltonikaAvl), porque o
  // conjunto de IOs enviado muda de equipamento pra equipamento e de configuração pra configuração.
  TELTONIKA: [
    "possivelRastreador", "tipoPacote", "idImei", "contador", "motivoEnvio",
    "data", "hora", "gpsFixo", "satelites", "latitude", "longitude", "altitude", "velocidade", "curso",
  ],
  X3TECH: [
    "possivelRastreador", "tipoPacote", "idImei", "telefone", "comando",
    "origemLocalizacao", "dataInterna", "horaInterna",
    "data", "hora", "gpsFixo", "satelites", "latitude", "longitude", "velocidade", "curso", "lbs", "rede",
    "corteOleo", "rastreamento", "statusExtra", "alarmeStatus", "alarme", "bateria", "sinalGsm",
    "tensaoPrincipal", "tensaoBateria", "tensaoExterna", "odometro", "horimetro",
    "motoristaTipo", "motoristaInfo", "motorista",
    "imsi", "iccid", "tipoInfo94", "dadosInfo94",
  ],
};

function hexParaBytes(hexLimpo) {
  const bytes = [];
  for (let i = 0; i < hexLimpo.length; i += 2) {
    bytes.push(hexLimpo.slice(i, i + 2));
  }
  return bytes;
}

function hexParaInt(hex) {
  return parseInt(hex, 16);
}

// Protocolo GT06 (Concox e compatíveis), conforme o GPS Tracker Communication Protocol v1.8.1.
// Estrutura geral: 78 78 | tamanho (1) | protocolo (1) | conteúdo | serial (2) | CRC-ITU (2) | 0D 0A
// tamanho = bytes entre o campo tamanho e o CRC, inclusive (total do pacote = tamanho + 5).
const GT06_TIPO_PACOTE = {
  "01": "Login",
  "12": "Localização (GPS + LBS)",
  "13": "Status (heartbeat)",
  "15": "Resposta a comando",
  "16": "Alarme (GPS + LBS + status)",
  "17": "Consulta de endereço por LBS",
  "18": "LBS múltiplas estações (estendido)",
  "1A": "Consulta de endereço por telefone",
  "21": "Resposta de comando online (CRX3)",
  "22": "Localização UTC (CRX3)",
  "26": "Alarme UTC (CRX3)",
  "28": "LBS múltiplas bases (estendido, CRX3)",
  "32": "Localização UTC + tensão/horímetro (N2/N4 Nonus, estendido)",
  "80": "Comando do servidor",
  "8A": "Checagem de horário",
  "94": "Transmissão de informação",
};

// GPS data upload mode (não vale para a série 06).
const GT06_TIPO_UPLOAD = {
  "00": "Envio por intervalo de tempo",
  "01": "Envio por intervalo de distância",
  "02": "Envio por ponto de inflexão",
  "03": "Envio por status do ACC",
  "04": "Reenvio do último ponto GPS ao voltar a ficar parado",
  "05": "Envio do último ponto válido ao recuperar a rede",
};

// Alarme (primeiro byte de alarme/idioma). Base (0-5) do protocolo GT06 padrão; 0x06 em diante
// são extensões dos protocolos CRX1 (até 0x14, 0xFE/0xFF) e CRX3 (até 0x15) da Concox.
const GT06_ALARME = {
  0x00: "Normal",
  0x01: "SOS",
  0x02: "Corte de energia",
  0x03: "Vibração/choque",
  0x04: "Entrada em cerca",
  0x05: "Saída de cerca",
  0x06: "Excesso de velocidade",
  0x09: "Deslocamento/movimento",
  0x0a: "Entrada em zona sem GPS",
  0x0b: "Saída de zona sem GPS",
  0x0c: "Ligado (power on)",
  0x0d: "Primeira fixação de GPS",
  0x0e: "Bateria baixa",
  0x0f: "Proteção por bateria baixa",
  0x10: "Troca de SIM",
  0x11: "Desligado (power off)",
  0x12: "Modo avião",
  0x13: "Violação (disassemble)",
  0x14: "Porta (door alarm)",
  0x15: "Desligamento (shutdown)",
  0xfe: "ACC ligado",
  0xff: "ACC desligado",
};
// Alarme embutido nos bits 3-5 do byte de informação do terminal, tabela 5.3.1.14/5.4.1.4
// (000/001/010/011/100 em binário = 0/1/2/3/4 decimal). É o único lugar que mostra bateria baixa.
const GT06_ALARME_TERMINAL = ["Normal", "Vibração/choque", "Corte de energia", "Bateria baixa", "SOS"];
// Nível de tensão, tabela 5.3.1.15.
const GT06_NIVEL_BATERIA = [
  "Sem energia (desligado)",
  "Extremamente baixa",
  "Muito baixa (alarme)",
  "Baixa (uso normal)",
  "Média",
  "Alta",
  "Muito alta",
];
// Sinal GSM, tabela 5.3.1.16.
const GT06_SINAL_GSM = ["Sem sinal", "Extremamente fraco", "Muito fraco", "Bom", "Forte"];

// Formato brasileiro: vírgula decimal, sinal negativo quando aplicável (sul/oeste).
function formatarCoordenada(valor) {
  return valor.toFixed(6).replace(".", ",");
}

function hexParaTexto(hex) {
  return (hex.match(/../g) || []).map((h) => String.fromCharCode(parseInt(h, 16))).join("");
}

// CRC-ITU (CRC-16/X-25), mesmo cálculo do Apêndice A do protocolo, em forma bit a bit.
function crc16Itu(bytesHex) {
  let crc = 0xffff;
  for (const h of bytesHex) {
    crc ^= parseInt(h, 16);
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0x8408 : crc >> 1;
  }
  return ~crc & 0xffff;
}

// Registra um campo: bytes [inicio, inicio+qtd) em hex + valor convertido.
// Se o pacote não tem esses bytes, o campo fica de fora (aparece como "-").
function gt06Campo(campos, bytes, chave, inicio, qtd, calcularFinal) {
  if (!(qtd > 0) || bytes.length < inicio + qtd) return;
  const bruto = bytes.slice(inicio, inicio + qtd).join("");
  campos[chave] = { bruto, final: calcularFinal(bruto), inicioByte: inicio, fimByte: inicio + qtd };
}

// Bloco GPS comum a 0x12, 0x16, 0x1A, 0x22 e 0x26: data/hora (base..+5), satélites (base+6),
// latitude (base+7..+10), longitude (base+11..+14), velocidade (base+15), curso/status (base+16..+17).
// "base" é o índice de início do bloco (4 nos pacotes com cabeçalho 78 78 de 1 byte de tamanho).
function gt06PreencherGps(campos, bytes, base = 4) {
  if (bytes.length >= base + 6) {
    // Ano, Mês, Dia, Hora, Min, Seg — valor hex direto (não BCD), em UTC.
    const [ano, mes, dia, hora, min, seg] = bytes.slice(base, base + 6).map(hexParaInt);
    const dataUtc = new Date(Date.UTC(2000 + ano, mes - 1, dia, hora, min, seg));
    // Exibição em horário de Brasília (UTC-3).
    const dataBrasilia = new Date(dataUtc.getTime() - 3 * 60 * 60 * 1000);
    gt06Campo(campos, bytes, "data", base, 3, () => formatarDataBR(dataBrasilia));
    gt06Campo(campos, bytes, "hora", base + 3, 3, () => formatarHoraBR(dataBrasilia));
  }

  // Byte seguinte: nibble alto = tamanho da info GPS, nibble baixo = satélites usados no posicionamento.
  gt06Campo(campos, bytes, "satelites", base + 6, 1, (b) => String(hexParaInt(b) & 0x0f));
  gt06Campo(campos, bytes, "velocidade", base + 15, 1, (bruto) => `${hexParaInt(bruto)} km/h`);

  // Sem os 2 bytes de curso/status não dá para saber o hemisfério: as coordenadas ficam de fora.
  if (bytes.length < base + 18) return;

  // bit13 = GPS diferencial (0 = tempo real), bit12 = GPS posicionado,
  // bit11 = hemisfério da longitude (1=Oeste), bit10 = hemisfério da latitude (1=Norte), bits 0-9 = curso.
  const cursoStatus = hexParaInt(bytes[base + 16] + bytes[base + 17]);
  const sinalLat = cursoStatus & 0x0400 ? 1 : -1;
  const sinalLon = cursoStatus & 0x0800 ? -1 : 1;

  // Coordenadas: valor = minutos × 30000, então graus = valor / 1800000.
  gt06Campo(campos, bytes, "latitude", base + 7, 4, (bruto) => formatarCoordenada(sinalLat * (hexParaInt(bruto) / 1800000)));
  gt06Campo(campos, bytes, "longitude", base + 11, 4, (bruto) => formatarCoordenada(sinalLon * (hexParaInt(bruto) / 1800000)));
  gt06Campo(campos, bytes, "curso", base + 16, 2, () => `${cursoStatus & 0x03ff}°`);
  gt06Campo(campos, bytes, "gpsFixo", base + 16, 2, () =>
    `${cursoStatus & 0x1000 ? "Posicionado" : "Não posicionado"} (${cursoStatus & 0x2000 ? "diferencial" : "tempo real"})`
  );
}

// LBS: MCC (2), MNC (1), LAC (2), Cell ID (3), a partir de "base" (22 no 0x12/0x22, 23 no 0x16).
function gt06PreencherLbs(campos, bytes, base) {
  gt06Campo(campos, bytes, "lbs", base, 8, () => {
    const mcc = hexParaInt(bytes[base] + bytes[base + 1]);
    const mnc = hexParaInt(bytes[base + 2]);
    const lac = hexParaInt(bytes[base + 3] + bytes[base + 4]);
    const cell = hexParaInt(bytes.slice(base + 5, base + 8).join(""));
    return `MCC ${mcc}, MNC ${mnc}, LAC ${lac}, Cell ID ${cell}`;
  });
}

// Bloco de status: terminal (1 byte), tensão (1), sinal GSM (1), alarme/idioma (2).
// Começa no byte 4 no status 0x13 e no byte 31 no alarme 0x16.
function gt06PreencherStatus(campos, bytes, base) {
  // Bit7 do byte de terminal: 1 = óleo e eletricidade cortados. Bit1: 1 = ACC alto (ignição ligada).
  gt06Campo(campos, bytes, "corteOleo", base, 1, (b) => (hexParaInt(b) & 0x80 ? "Cortado" : "Conectado"));
  gt06Campo(campos, bytes, "ignicao", base, 1, (b) => (hexParaInt(b) & 0x02 ? "Ligada" : "Desligada"));
  // Bit0: antifurto (setado/desarmado), bit2: carregando, bit6: GPS já definiu posição.
  gt06Campo(campos, bytes, "statusExtra", base, 1, (b) => {
    const v = hexParaInt(b);
    return [
      v & 0x01 ? "Antifurto ativado" : "Antifurto desativado",
      v & 0x04 ? "Carregando" : "Sem carga",
      v & 0x40 ? "GPS já definiu posição" : "GPS ainda sem posição",
    ].join("; ");
  });
  // Bits 3-5: tipo de alarme embutido no byte de status (único lugar que mostra bateria baixa —
  // o campo "alarme" abaixo, vindo do byte separado alarme/idioma, não cobre esse caso).
  gt06Campo(campos, bytes, "alarmeStatus", base, 1, (b) => {
    const tipo = (hexParaInt(b) >> 3) & 0x07;
    return GT06_ALARME_TERMINAL[tipo] || `Desconhecido (${tipo})`;
  });
  gt06Campo(campos, bytes, "bateria", base + 1, 1, (b) => GT06_NIVEL_BATERIA[hexParaInt(b)] || `Desconhecido (0x${b})`);
  gt06Campo(campos, bytes, "sinalGsm", base + 2, 1, (b) => GT06_SINAL_GSM[hexParaInt(b)] || `Desconhecido (0x${b})`);
  // Primeiro byte do alarme/idioma (o segundo é o idioma, que não exibimos).
  gt06Campo(campos, bytes, "alarme", base + 3, 1, (b) => GT06_ALARME[hexParaInt(b)] || `Desconhecido (0x${b})`);
}

// Login (0x01): IMEI em BCD (8 bytes) a partir de "base". Nos pacotes CRX3 (conteúdo com 12 bytes em
// vez de 8) há ainda o código do modelo (2) e o fuso/idioma (2) logo depois do IMEI.
function gt06PreencherLogin(campos, bytes, base = 4, conteudoLen = 8) {
  // Os 16 dígitos vêm com um 0 à esquerda quando o IMEI tem 15 dígitos.
  gt06Campo(campos, bytes, "idImei", base, 8, (bruto) => bruto.replace(/^0/, ""));
  if (conteudoLen >= 12) {
    gt06Campo(campos, bytes, "modeloId", base + 8, 2, (bruto) => `Código do modelo (hex): ${bruto}`);
    gt06Campo(campos, bytes, "fusoIdioma", base + 10, 2, (bruto) => `Fuso/idioma (bruto, hex): ${bruto}`);
  }
}

// Comando de texto (0x15 e 0x80): byte "base" = tamanho (4 bytes de Server Flag + conteúdo ASCII).
function gt06PreencherComando(campos, bytes, base = 4) {
  const tamanhoComando = hexParaInt(bytes[base]);
  gt06Campo(campos, bytes, "comando", base + 5, tamanhoComando - 4, (bruto) => hexParaTexto(bruto));
}

// Resposta de comando do terminal no protocolo CRX3 (0x21): Server Flag(4) + código de conteúdo(1) +
// conteúdo (ASCII ou UTF16-BE), sem o campo de idioma separado que o 0x15 clássico tem.
function gt06PreencherRespostaCRX3(campos, bytes, base) {
  const codigo = hexParaInt(bytes[base + 4]);
  gt06Campo(campos, bytes, "codigoConteudo", base + 4, 1, () =>
    codigo === 2 ? "UTF16-BE" : codigo === 1 ? "ASCII" : `Desconhecido (${codigo})`
  );
  const inicioConteudo = base + 5;
  const fimConteudo = bytes.length - 4; // reserva 2 bytes de serial + 2 de CRC antes do stop
  if (fimConteudo > inicioConteudo) {
    gt06Campo(campos, bytes, "comando", inicioConteudo, fimConteudo - inicioConteudo, (bruto) =>
      codigo === 2 ? hexParaTextoUtf16Be(bruto) : hexParaTexto(bruto)
    );
  }
}

function hexParaTextoUtf16Be(hex) {
  const bytesArr = hex.match(/../g) || [];
  let texto = "";
  for (let i = 0; i + 1 < bytesArr.length; i += 2) {
    texto += String.fromCharCode(parseInt(bytesArr[i] + bytesArr[i + 1], 16));
  }
  return texto;
}

// Campos extras da localização CRX3 (0x22), depois do bloco LBS: ACC, modo de envio, reenvio em
// tempo real e, quando o dispositivo suporta, a quilometragem (hodômetro). Mileage é opcional —
// só aparece se sobrarem bytes além de ACC+Modo+Reenvio antes de serial/CRC/stop.
function gt06PreencherLocalizacaoExtra22(campos, bytes, base) {
  gt06Campo(campos, bytes, "accStatus", base, 1, (b) => (hexParaInt(b) ? "ACC alto" : "ACC baixo"));
  gt06Campo(campos, bytes, "tipoUpload", base + 1, 1, (b) => GT06_TIPO_UPLOAD[b] || `Desconhecido (0x${b})`);
  gt06Campo(campos, bytes, "reenvioTempoReal", base + 2, 1, (b) => (hexParaInt(b) ? "Reenvio" : "Tempo real"));
  const restante = bytes.length - (base + 3) - 4; // reserva serial(2)+crc(2) antes do stop
  if (restante >= 4) {
    gt06Campo(campos, bytes, "odometro", base + 3, 4, (bruto) => `${(hexParaInt(bruto) / 100).toFixed(2)} km`);
  }
}

// Campos extras da localização estendida N2/N4 (0x32, Nonus), depois do bloco LBS: ACC, modo de
// envio, reenvio em tempo real, quilometragem (sempre presente, ao contrário do 0x22) e, só nesse
// protocolo, tensão de alimentação principal, tensão da bateria interna e soma de minutos com ACC
// ligado (horímetro).
function gt06PreencherLocalizacaoExtra32(campos, bytes, base) {
  gt06Campo(campos, bytes, "accStatus", base, 1, (b) => (hexParaInt(b) ? "ACC alto" : "ACC baixo"));
  gt06Campo(campos, bytes, "tipoUpload", base + 1, 1, (b) => GT06_TIPO_UPLOAD[b] || `Desconhecido (0x${b})`);
  gt06Campo(campos, bytes, "reenvioTempoReal", base + 2, 1, (b) => (hexParaInt(b) ? "Reenvio" : "Tempo real"));
  gt06Campo(campos, bytes, "odometro", base + 3, 4, (bruto) => `${(hexParaInt(bruto) / 100).toFixed(2)} km`);
  // Tensão principal: valor hex / 100 (duas casas). Tensão da bateria: valor hex / 10 (uma casa).
  gt06Campo(campos, bytes, "tensaoPrincipal", base + 7, 2, (bruto) => `${(hexParaInt(bruto) / 100).toFixed(2)} V`);
  gt06Campo(campos, bytes, "tensaoBateria", base + 9, 1, (bruto) => `${(hexParaInt(bruto) / 10).toFixed(1)} V`);
  gt06Campo(campos, bytes, "horimetro", base + 10, 3, (bruto) => `${(hexParaInt(bruto) / 60).toFixed(2)} h (${hexParaInt(bruto)} min)`);
}

// LBS múltiplas bases (0x28, CRX3): célula principal + até 6 vizinhas + timing advance.
function gt06PreencherLbsMultiBase(campos, bytes, base) {
  gt06Campo(campos, bytes, "mcc", base, 2, (b) => `MCC ${hexParaInt(b)}`);
  gt06Campo(campos, bytes, "mnc", base + 2, 1, (b) => `MNC ${hexParaInt(b)}`);
  gt06Campo(campos, bytes, "lac", base + 3, 2, (b) => `LAC ${hexParaInt(b)}`);
  gt06Campo(campos, bytes, "ci", base + 5, 3, (b) => `Cell ID ${hexParaInt(b)}`);
  gt06Campo(campos, bytes, "rssi", base + 8, 1, (b) => `RSSI ${hexParaInt(b)} (0=mais fraco, 255=mais forte)`);
  let pos = base + 9;
  for (let i = 1; i <= 6 && pos + 6 <= bytes.length; i++) {
    const lac = bytes.slice(pos, pos + 2).join("");
    const ci = bytes.slice(pos + 2, pos + 5).join("");
    const rssi = bytes[pos + 5];
    gt06Campo(campos, bytes, `vizinha${i}`, pos, 6, () =>
      `Vizinha ${i}: LAC ${hexParaInt(lac)}, Cell ID ${hexParaInt(ci)}, RSSI ${hexParaInt(rssi)}`
    );
    pos += 6;
  }
  if (pos < bytes.length - 4) {
    gt06Campo(campos, bytes, "timingAdvance", pos, 1, (b) => `Timing advance: ${hexParaInt(b)}`);
  }
}

// Transmissão de informação (0x94): sub-protocolo (byte "base") define o conteúdo que segue.
function gt06PreencherTransmissaoInfo(campos, bytes, base) {
  const tipo = hexParaInt(bytes[base]);
  gt06Campo(campos, bytes, "tipoInfo", base, 1, () => `Tipo de informação: ${tipo}`);
  const inicioDados = base + 1;
  const fimDados = bytes.length - 4; // reserva serial(2)+crc(2) antes do stop
  if (fimDados <= inicioDados) return;
  if (tipo === 0x00) {
    gt06Campo(campos, bytes, "tensaoExterna", inicioDados, fimDados - inicioDados, (bruto) =>
      `Tensão externa: ${(hexParaInt(bruto) / 100).toFixed(2)} V`
    );
  } else if (tipo === 0x05) {
    gt06Campo(campos, bytes, "ioExterno", inicioDados, 1, (b) => {
      const v = hexParaInt(b);
      return [
        v & 0x04 ? "IO alto" : "IO baixo",
        v & 0x02 ? "Disparo por nível alto" : "Disparo por nível baixo",
        v & 0x01 ? "Porta ligada (ON)" : "Porta desligada (OFF)",
      ].join("; ");
    });
  } else {
    gt06Campo(campos, bytes, "dadosInfo", inicioDados, fimDados - inicioDados, (bruto) =>
      `Dados (ASCII, chave=valor): ${hexParaTexto(bruto)}`
    );
  }
}

// Checagem de horário (0x8A): sem conteúdo = solicitação do terminal; com 6 bytes = resposta do servidor.
function gt06PreencherHorario(campos, bytes, base) {
  const fim = bytes.length - 4;
  if (fim - base < 6) {
    campos.horarioTipo = { bruto: "", final: "Solicitação de horário (sem conteúdo)", inicioByte: base, fimByte: base };
    return;
  }
  const [ano, mes, dia, hora, min, seg] = bytes.slice(base, base + 6).map(hexParaInt);
  gt06Campo(campos, bytes, "horarioServidor", base, 6, () =>
    `Horário do servidor (UTC): ${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${2000 + ano} ${String(hora).padStart(2, "0")}:${String(min).padStart(2, "0")}:${String(seg).padStart(2, "0")}`
  );
}

// Identifica o pacote pelo Protocol Number e extrai os campos que ele traz.
// Suporta cabeçalho padrão (78 78 + tamanho de 1 byte) e o cabeçalho longo do CRX3
// (79 79 + tamanho de 2 bytes, usado nos protocolos 0x21 e 0x94).
function parseGT06(bytes) {
  const cabecalhoLongo = bytes[0] === "79" && bytes[1] === "79";
  const protocoloIdx = cabecalhoLongo ? 4 : 3;
  const base = protocoloIdx + 1;
  const protocolo = bytes[protocoloIdx];
  const campos = {
    possivelRastreador: {
      bruto: bytes.slice(0, 2).join(""),
      final: protocolo === "32" ? "GT06 (Nonus N2/N4 e compatíveis)" : "GT06 (Concox, J16 e compatíveis)",
      inicioByte: 0,
      fimByte: 2,
    },
  };
  if (bytes.length > protocoloIdx) {
    campos.tipoPacote = {
      bruto: protocolo,
      final: GT06_TIPO_PACOTE[protocolo] || `Desconhecido (0x${protocolo})`,
      inicioByte: protocoloIdx,
      fimByte: protocoloIdx + 1,
    };
  }

  const tamanhoDeclarado = gt06TamanhoDeclarado(bytes, cabecalhoLongo);
  const conteudoLen = tamanhoDeclarado != null ? tamanhoDeclarado - 1 - 2 - 2 : null;

  switch (protocolo) {
    case "01":
      gt06PreencherLogin(campos, bytes, base, conteudoLen ?? 8);
      break;
    case "12":
      gt06PreencherGps(campos, bytes, base);
      gt06PreencherLbs(campos, bytes, base + 18);
      // Variante com quilometragem: 4 bytes extras após o LBS, convertidos /100.
      if (conteudoLen != null && conteudoLen > 26) {
        gt06Campo(campos, bytes, "odometro", base + 26, 4, (bruto) => `${(hexParaInt(bruto) / 100).toFixed(2)} km`);
      }
      break;
    case "13":
      gt06PreencherStatus(campos, bytes, base);
      break;
    case "15":
    case "80":
      gt06PreencherComando(campos, bytes, base);
      break;
    case "16":
    case "26":
      gt06PreencherGps(campos, bytes, base);
      // Byte base+18 = tamanho do bloco LBS; o LBS começa em base+19.
      gt06PreencherLbs(campos, bytes, base + 19);
      gt06PreencherStatus(campos, bytes, base + 27);
      break;
    case "1A":
      gt06PreencherGps(campos, bytes, base);
      // Telefone ASCII com preenchimento de 0x00 à direita, logo após o bloco GPS.
      gt06Campo(campos, bytes, "telefone", base + 18, 21, (bruto) => hexParaTexto(bruto).replace(/\0[\s\S]*$/, ""));
      break;
    case "22":
      gt06PreencherGps(campos, bytes, base);
      gt06PreencherLbs(campos, bytes, base + 18);
      gt06PreencherLocalizacaoExtra22(campos, bytes, base + 26);
      break;
    case "32":
      gt06PreencherGps(campos, bytes, base);
      gt06PreencherLbs(campos, bytes, base + 18);
      gt06PreencherLocalizacaoExtra32(campos, bytes, base + 26);
      break;
    case "21":
      gt06PreencherRespostaCRX3(campos, bytes, base);
      break;
    case "28":
      gt06PreencherLbsMultiBase(campos, bytes, base + 6);
      break;
    case "8A":
      gt06PreencherHorario(campos, bytes, base);
      break;
    case "94":
      gt06PreencherTransmissaoInfo(campos, bytes, base);
      break;
  }

  return campos;
}

// Lê o tamanho declarado do pacote (campo "Packet Length"), em 1 byte (cabeçalho 78 78) ou 2 bytes
// (cabeçalho 79 79, usado pelos protocolos 0x21/0x94 do CRX3). Devolve null se faltam bytes.
function gt06TamanhoDeclarado(bytes, cabecalhoLongo) {
  if (cabecalhoLongo) return bytes.length > 3 ? hexParaInt(bytes[2] + bytes[3]) : null;
  return bytes.length > 2 ? hexParaInt(bytes[2]) : null;
}

// Confere tamanho, stop bit e CRC-ITU. Não bloqueia a leitura: só devolve o aviso.
// Suporta cabeçalho padrão (78 78, tamanho 1 byte) e o cabeçalho longo do CRX3 (79 79, tamanho 2 bytes).
function gt06Validar(bytes) {
  if (bytes.length < 3) return "Pacote incompleto.";
  const cabecalhoLongo = bytes[0] === "79" && bytes[1] === "79";
  const lenBytes = cabecalhoLongo ? 2 : 1;
  const tamanho = gt06TamanhoDeclarado(bytes, cabecalhoLongo);
  const problemas = [];
  if (tamanho == null) return "Pacote incompleto.";
  const fimEsperado = 2 + lenBytes + tamanho + 2; // start + tamanho + (protocolo+conteudo+serial+crc) + stop
  if (bytes.length !== fimEsperado) {
    problemas.push(`tamanho declarado ${fimEsperado} bytes, recebidos ${bytes.length}`);
  }
  if (bytes.slice(-2).join("") !== "0D0A") problemas.push("stop bit 0D 0A ausente");
  // CRC cobre do campo "tamanho" (lenBytes) até o fim do número de série (protocolo+conteúdo+serial,
  // ou seja lenBytes + tamanho - 2, já que "tamanho" inclui os 2 bytes do próprio CRC).
  const crcFim = lenBytes + tamanho; // índice (exclusivo) logo após o trecho coberto pelo CRC
  if (bytes.length >= crcFim + 2) {
    const crcRecebido = hexParaInt(bytes[crcFim] + bytes[crcFim + 1]);
    if (crcRecebido !== crc16Itu(bytes.slice(2, crcFim))) problemas.push("CRC-ITU não confere");
  }
  return problemas.length ? `Aviso: ${problemas.join("; ")}.` : "";
}

// ===== X3Tech XT40-TM / NT40-6F (protocolo "NT20") =====
// Mesmo formato de pacote do GT06 (78 78/79 79 + CRC-ITU, Apêndice A idêntico), mas com tabela de
// alarmes e pacotes 0x22/0x25/0x90/0x94 próprios da X3Tech — não dá pra distinguir do GT06/Concox só
// pelo conteúdo (mesmos protocolos 0x01/0x12/0x13/0x16/0x94 reaproveitados com layout diferente), por
// isso é selecionado à mão pelo usuário no Quebra-String (dropdown "Variante").
const X3TECH_TIPO_PACOTE = {
  "01": "Login (identificação)",
  "12": "Localização (GPS+LBS)",
  "13": "Status (heartbeat)",
  "15": "Resposta de comando (string)",
  "16": "Alarme (GPS+LBS+status)",
  "1A": "GPS + consulta de endereço por telefone",
  "22": "Localização X3Tech (frame novo)",
  "25": "Localização X3Tech + identificação de motorista",
  "80": "Comando do servidor para o terminal",
  "90": "IMSI",
  "94": "ICCID / transmissão geral de informação",
};

// Byte 1 do campo Alarme/Idioma (former bit), tabelas 5.3.1.17/5.5.1.22/5.6.1.23 do protocolo XT40-TM.
const X3TECH_ALARME = {
  0x00: "Normal",
  0x01: "SOS",
  0x02: "Corte de energia",
  0x03: "Choque/vibração",
  0x04: "ACC ligado",
  0x05: "ACC desligado",
  0x08: "Excesso de velocidade",
  0x0e: "Aceleração brusca",
  0x0f: "Frenagem brusca/desaceleração rápida",
  0x10: "Curva brusca/perigosa",
  0x11: "Colisão",
  0x13: "Sensor de reboque (moveu sem ignição ligada)",
  0x14: "Energia principal baixa",
  0x15: "Energia principal reconectada",
  0x18: "Bateria de backup baixa",
  0x23: "Queda (fall alarm)",
  0x27: "Temperatura alta",
  0x28: "Temperatura baixa",
};

// Bloco de status X3Tech: terminal (1) + nível de tensão (1) + sinal GSM (1) + alarme/idioma (2) —
// mesmas posições do GT06 (0x13/0x16), mas bit6 do byte de terminal aqui É rastreamento GPS
// ligado/desligado (diferente do GT06/Concox, onde esse bit é status de fix) e a tabela de alarme é a
// X3TECH_ALARME, conforme o próprio protocolo documenta.
function x3techPreencherStatus(campos, bytes, base) {
  gt06Campo(campos, bytes, "corteOleo", base, 1, (b) => (hexParaInt(b) & 0x80 ? "Óleo/eletricidade cortados" : "Óleo/eletricidade conectados"));
  gt06Campo(campos, bytes, "rastreamento", base, 1, (b) => (hexParaInt(b) & 0x40 ? "Rastreamento GPS ligado" : "Rastreamento GPS desligado"));
  gt06Campo(campos, bytes, "statusExtra", base, 1, (b) => {
    const v = hexParaInt(b);
    return [
      v & 0x01 ? "Antifurto ativado" : "Antifurto desativado",
      v & 0x04 ? "Carregando" : "Sem carga",
      v & 0x02 ? "ACC alto (ignição ligada)" : "ACC baixo (ignição desligada)",
    ].join("; ");
  });
  gt06Campo(campos, bytes, "alarmeStatus", base, 1, (b) => {
    const tipo = (hexParaInt(b) >> 3) & 0x07;
    return GT06_ALARME_TERMINAL[tipo] || `Desconhecido (${tipo})`;
  });
  gt06Campo(campos, bytes, "bateria", base + 1, 1, (b) => GT06_NIVEL_BATERIA[hexParaInt(b)] || `Desconhecido (0x${b})`);
  gt06Campo(campos, bytes, "sinalGsm", base + 2, 1, (b) => `${hexParaInt(b)}%`);
  gt06Campo(campos, bytes, "alarme", base + 3, 1, (b) => X3TECH_ALARME[hexParaInt(b)] || `Desconhecido (0x${b})`);
}

// LBS com Cell ID de 4 bytes (frame 0x25 — os demais pacotes usam Cell ID de 3 bytes, ver gt06PreencherLbs).
function x3techPreencherLbs4(campos, bytes, base) {
  gt06Campo(campos, bytes, "lbs", base, 9, () => {
    const mcc = hexParaInt(bytes[base] + bytes[base + 1]);
    const mnc = hexParaInt(bytes[base + 2]);
    const lac = hexParaInt(bytes[base + 3] + bytes[base + 4]);
    const cell = hexParaInt(bytes.slice(base + 5, base + 9).join(""));
    return `MCC ${mcc}, MNC ${mnc}, LAC ${lac}, Cell ID ${cell}`;
  });
}

const X3TECH_IDENTIFICADOR_TIPO = {
  "00": "iButton (porta 1-wire)",
  "01": "RFID (serial, valor bruto)",
  "02": "RFID (serial, valor decimal)",
};

// Identificador de motorista (só no frame 0x25): tamanho(1) + tipo(1) + informação(tamanho-1).
// Decodificação simplificada — mostra o valor bruto em hex; a reconstrução completa do número de
// RFID (converter pra texto e os últimos 6 caracteres de hex pra decimal) fica fora do escopo aqui.
function x3techPreencherIdentificadorMotorista(campos, bytes, base) {
  if (bytes.length <= base) return;
  const tamanho = hexParaInt(bytes[base]);
  if (tamanho === 0) {
    gt06Campo(campos, bytes, "motorista", base, 1, () => "Nenhum motorista identificado");
    return;
  }
  gt06Campo(campos, bytes, "motoristaTipo", base + 1, 1, (b) => X3TECH_IDENTIFICADOR_TIPO[b] || `Desconhecido (0x${b})`);
  gt06Campo(campos, bytes, "motoristaInfo", base + 2, tamanho - 1, (bruto) => bruto.toUpperCase());
}

// Frame novo 0x22 (seção 5.5.1): tipo de origem + IMEI + data/hora interna + bloco GPS + LBS + status
// estendido (tensão principal, tensão de bateria, hodômetro, horímetro).
function x3techPreencherFrame22(campos, bytes, base) {
  gt06Campo(campos, bytes, "origemLocalizacao", base, 1, (b) => ({ "01": "Rastreamento (TIMER)", "02": "Estático (STATIC)", "03": "Alarme" }[b.toUpperCase()] || `Desconhecido (0x${b})`));
  gt06Campo(campos, bytes, "idImei", base + 1, 8, (bruto) => bruto.replace(/^0/, ""));

  if (bytes.length >= base + 15) {
    const [ano, mes, dia, hora, min, seg] = bytes.slice(base + 9, base + 15).map(hexParaInt);
    const dataUtc = new Date(Date.UTC(2000 + ano, mes - 1, dia, hora, min, seg));
    const dataBrasilia = new Date(dataUtc.getTime() - 3 * 60 * 60 * 1000);
    gt06Campo(campos, bytes, "dataInterna", base + 9, 6, () => formatarDataBR(dataBrasilia));
    gt06Campo(campos, bytes, "horaInterna", base + 9, 6, () => formatarHoraBR(dataBrasilia));
  }

  gt06PreencherGps(campos, bytes, base + 15); // data/hora GPS, satélites, lat/lon, velocidade, curso
  gt06PreencherLbs(campos, bytes, base + 34); // base+33 = tamanho do bloco LBS (ignorado)

  const st = base + 42;
  gt06Campo(campos, bytes, "corteOleo", st, 1, (b) => (hexParaInt(b) & 0x80 ? "Óleo/eletricidade cortados" : "Óleo/eletricidade conectados"));
  gt06Campo(campos, bytes, "rastreamento", st, 1, (b) => (hexParaInt(b) & 0x40 ? "Rastreamento GPS ligado" : "Rastreamento GPS desligado"));
  gt06Campo(campos, bytes, "statusExtra", st, 1, (b) => {
    const v = hexParaInt(b);
    return [
      v & 0x01 ? "Antifurto ativado" : "Antifurto desativado",
      v & 0x04 ? "Carregando" : "Sem carga",
      v & 0x02 ? "ACC alto (ignição ligada)" : "ACC baixo (ignição desligada)",
    ].join("; ");
  });
  gt06Campo(campos, bytes, "alarmeStatus", st, 1, (b) => {
    const tipo = (hexParaInt(b) >> 3) & 0x07;
    return (tipo === 4 ? "SOS / porta aberta" : GT06_ALARME_TERMINAL[tipo]) || `Desconhecido (${tipo})`;
  });
  gt06Campo(campos, bytes, "tensaoPrincipal", st + 1, 2, (bruto) => `${(hexParaInt(bruto) / 100).toFixed(2)} V`);
  gt06Campo(campos, bytes, "tensaoBateria", st + 3, 1, (bruto) => `${(hexParaInt(bruto) / 10).toFixed(1)} V`);
  gt06Campo(campos, bytes, "sinalGsm", st + 4, 1, (b) => `${hexParaInt(b)}%`);
  gt06Campo(campos, bytes, "alarme", st + 5, 1, (b) => X3TECH_ALARME[hexParaInt(b)] || `Desconhecido (0x${b})`);

  const hod = st + 7;
  gt06Campo(campos, bytes, "odometro", hod, 3, (bruto) => `${hexParaInt(bruto)} km`);
  gt06Campo(campos, bytes, "horimetro", hod + 3, 3, (bruto) => `${(hexParaInt(bruto) / 60).toFixed(2)} h (${hexParaInt(bruto)} min)`);
}

// Frame novo 0x25 (seção 5.6.1): igual ao 0x22, mas com Cell ID de 4 bytes, byte extra de rede
// (2G/4G) e identificação de motorista (iButton/RFID) no final.
function x3techPreencherFrame25(campos, bytes, base) {
  gt06Campo(campos, bytes, "origemLocalizacao", base, 1, (b) => ({ "01": "Rastreamento (TIMER)", "02": "Estático (STATIC)", "03": "Alarme" }[b.toUpperCase()] || `Desconhecido (0x${b})`));
  gt06Campo(campos, bytes, "idImei", base + 1, 8, (bruto) => bruto.replace(/^0/, ""));

  if (bytes.length >= base + 15) {
    const [ano, mes, dia, hora, min, seg] = bytes.slice(base + 9, base + 15).map(hexParaInt);
    const dataUtc = new Date(Date.UTC(2000 + ano, mes - 1, dia, hora, min, seg));
    const dataBrasilia = new Date(dataUtc.getTime() - 3 * 60 * 60 * 1000);
    gt06Campo(campos, bytes, "dataInterna", base + 9, 6, () => formatarDataBR(dataBrasilia));
    gt06Campo(campos, bytes, "horaInterna", base + 9, 6, () => formatarHoraBR(dataBrasilia));
  }

  gt06PreencherGps(campos, bytes, base + 15); // 18 bytes: base+15..base+32
  x3techPreencherLbs4(campos, bytes, base + 34); // base+33 = tamanho do bloco LBS (ignorado)
  gt06Campo(campos, bytes, "rede", base + 43, 1, (b) => ({ "04": "4G", "02": "2G" }[b.toUpperCase()] || `Desconhecido (0x${b})`));

  const st = base + 44;
  gt06Campo(campos, bytes, "corteOleo", st, 1, (b) => (hexParaInt(b) & 0x80 ? "Óleo/eletricidade cortados" : "Óleo/eletricidade conectados"));
  gt06Campo(campos, bytes, "rastreamento", st, 1, (b) => (hexParaInt(b) & 0x40 ? "Rastreamento GPS ligado" : "Rastreamento GPS desligado"));
  gt06Campo(campos, bytes, "statusExtra", st, 1, (b) => {
    const v = hexParaInt(b);
    return [
      v & 0x01 ? "Antifurto ativado" : "Antifurto desativado",
      v & 0x04 ? "Carregando" : "Sem carga",
      v & 0x02 ? "ACC alto (ignição ligada)" : "ACC baixo (ignição desligada)",
    ].join("; ");
  });
  gt06Campo(campos, bytes, "alarmeStatus", st, 1, (b) => {
    const tipo = (hexParaInt(b) >> 3) & 0x07;
    return (tipo === 4 ? "SOS / porta aberta" : GT06_ALARME_TERMINAL[tipo]) || `Desconhecido (${tipo})`;
  });
  gt06Campo(campos, bytes, "tensaoPrincipal", st + 1, 2, (bruto) => `${(hexParaInt(bruto) / 100).toFixed(2)} V`);
  gt06Campo(campos, bytes, "tensaoBateria", st + 3, 1, (bruto) => `${(hexParaInt(bruto) / 10).toFixed(1)} V`);
  gt06Campo(campos, bytes, "sinalGsm", st + 4, 1, (b) => `${hexParaInt(b)}%`);
  gt06Campo(campos, bytes, "alarme", st + 5, 1, (b) => X3TECH_ALARME[hexParaInt(b)] || `Desconhecido (0x${b})`);

  const hod = st + 7;
  gt06Campo(campos, bytes, "odometro", hod, 3, (bruto) => `${hexParaInt(bruto)} km`);
  gt06Campo(campos, bytes, "horimetro", hod + 3, 3, (bruto) => `${(hexParaInt(bruto) / 60).toFixed(2)} h (${hexParaInt(bruto)} min)`);
  x3techPreencherIdentificadorMotorista(campos, bytes, hod + 6);
}

// Pacote de IMSI (0x90, cabeçalho 78 78): "IMSI:" (5) + IMSI ASCII (15) + reservado (2) + fixo (1)=0x9F.
function x3techPreencherImsi(campos, bytes, base) {
  gt06Campo(campos, bytes, "imsi", base + 5, 15, (bruto) => hexParaTexto(bruto));
}

const X3TECH_TIPO_INFO_94 = {
  "00": "Tensão externa",
  "04": "Sincronização de status do terminal",
  "05": "Status da porta",
  "08": "Parâmetros de autoteste",
  "09": "Informação de satélites de posicionamento",
  "0A": "ICCID/IMEI/IMSI",
  "0D": "Sensor de óleo",
  "1E": "Sensor de temperatura",
  "1F": "Sensor de nível de óleo",
};

// Pacote 0x94 "antigo" (cabeçalho 79 79): subtipo + conteúdo. Só o subtipo 0x0A (ICCID) tem layout
// fixo documentado (IMEI 8 + IMSI 8 + ICCID 10, todos como dígitos decimais em hex).
function x3techPreencherInfoAntiga94(campos, bytes, base) {
  const tipo = (bytes[base] || "").toUpperCase();
  gt06Campo(campos, bytes, "tipoInfo94", base, 1, () => X3TECH_TIPO_INFO_94[tipo] || `Desconhecido (0x${tipo})`);
  if (tipo === "0A") {
    gt06Campo(campos, bytes, "idImei", base + 1, 8, (bruto) => bruto.replace(/^0/, ""));
    gt06Campo(campos, bytes, "imsi", base + 9, 8, (bruto) => bruto);
    gt06Campo(campos, bytes, "iccid", base + 17, 10, (bruto) => bruto);
  }
}

// Pacote geral de transmissão de informação 0x94 (seção 5.9, cabeçalho 79 79): subtipo + dado(s).
// Só o subtipo 0x00 (tensão externa) tem conversão numérica aqui; os demais (texto ASCII tipo
// "ALM1=C4;...") são mostrados em texto bruto.
function x3techPreencherTransmissaoGeral94(campos, bytes, base, tamanhoConteudo) {
  const tipo = (bytes[base] || "").toUpperCase();
  gt06Campo(campos, bytes, "tipoInfo94", base, 1, () => X3TECH_TIPO_INFO_94[tipo] || `Desconhecido (0x${tipo})`);
  const dadosLen = tamanhoConteudo != null ? tamanhoConteudo - 1 : null;
  if (dadosLen == null || dadosLen <= 0) return;
  if (tipo === "00") {
    gt06Campo(campos, bytes, "tensaoExterna", base + 1, 2, (bruto) => `${(hexParaInt(bruto) / 100).toFixed(2)} V`);
    return;
  }
  gt06Campo(campos, bytes, "dadosInfo94", base + 1, dadosLen, (bruto) => hexParaTexto(bruto));
}

// Roteador principal da variante X3Tech (XT40-TM/NT40-6F), espelhando parseGT06 mas com os pacotes e
// tabela de alarme próprios dessa fabricante.
function parseX3Tech(bytes) {
  const cabecalhoLongo = bytes[0] === "79" && bytes[1] === "79";
  const protocoloIdx = cabecalhoLongo ? 4 : 3;
  const base = protocoloIdx + 1;
  const campos = {
    possivelRastreador: {
      bruto: bytes.slice(0, 2).join(""),
      final: "X3Tech (XT40-TM, NT40-6F em modo NT20)",
      inicioByte: 0,
      fimByte: 2,
    },
  };
  const protocolo = (bytes[protocoloIdx] || "").toUpperCase();
  if (bytes.length > protocoloIdx) {
    campos.tipoPacote = { bruto: protocolo, final: X3TECH_TIPO_PACOTE[protocolo] || `Desconhecido (0x${protocolo})`, inicioByte: protocoloIdx, fimByte: protocoloIdx + 1 };
  }
  const tamanhoDeclarado = gt06TamanhoDeclarado(bytes, cabecalhoLongo);
  const conteudoLen = tamanhoDeclarado != null ? tamanhoDeclarado - 1 - 2 - 2 : null;

  switch (protocolo) {
    case "01":
      gt06PreencherLogin(campos, bytes, base, 8);
      break;
    case "12":
      gt06PreencherGps(campos, bytes, base);
      gt06PreencherLbs(campos, bytes, base + 18);
      break;
    case "13":
      x3techPreencherStatus(campos, bytes, base);
      break;
    case "15":
    case "80":
      gt06PreencherComando(campos, bytes, base);
      break;
    case "16":
      gt06PreencherGps(campos, bytes, base);
      gt06PreencherLbs(campos, bytes, base + 19); // base+18 = tamanho do bloco LBS (ignorado)
      x3techPreencherStatus(campos, bytes, base + 27);
      break;
    case "1A":
      gt06PreencherGps(campos, bytes, base);
      gt06Campo(campos, bytes, "telefone", base + 18, 21, (bruto) => hexParaTexto(bruto).replace(/\0[\s\S]*$/, ""));
      break;
    case "22":
      x3techPreencherFrame22(campos, bytes, base);
      break;
    case "25":
      x3techPreencherFrame25(campos, bytes, base);
      break;
    case "90":
      x3techPreencherImsi(campos, bytes, base);
      break;
    case "94":
      if (cabecalhoLongo) {
        if ((bytes[base] || "").toUpperCase() === "0A") x3techPreencherInfoAntiga94(campos, bytes, base);
        else x3techPreencherTransmissaoGeral94(campos, bytes, base, conteudoLen);
      }
      break;
  }
  return campos;
}

// Protocolo E3 (BWS IoT) v3.7.2: texto ASCII *ET,SN,CMD,DADO1,DADO2,...#
// Cada campo separado por vírgula ocupa uma posição em "bytes" (inicioByte/fimByte = índice do campo).
const E3_TIPO_PACOTE = {
  RG: "Registro",
  HB: "Posição (heartbeat)",
  GZ: "Rastreamento em tempo real",
  FD: "Modo alarme / controle de saídas",
  AM: "Alarme",
  FE: "Cerca quadrada",
  UP: "Manter conexão UDP",
  PW: "Consulta de senha de serviço",
  MM: "Consulta de senha do equipamento",
  DW: "Posição (consulta de endereço)",
  OD: "Limite de velocidade",
  TX: "Manter conexão (online)",
  DX: "Envio de SMS pelo servidor",
  IP: "Alteração de IP e porta",
  LC: "Correção de odômetro",
  SP: "Período de sono",
  AC: "Tempo até dormir após desligar a ignição",
  ZD: "Sensibilidade do sensor de movimento",
  HT: "Intervalo de transmissão",
  PM: "Modo de economia de energia",
  ZH: "Número de monitoramento principal",
  FH: "Números de monitoramento secundários",
  SQ: "Fuso horário",
  LG: "Idioma do SMS",
  WL: "Cerca circular",
  MG: "Resposta por SMS ligada/desligada",
  CQ: "Reiniciar equipamento",
  KS: "Comando SMS enviado pelo servidor",
  CX: "Consulta de status",
  JZ: "Localização por torre de celular",
  CC: "Registro de ignição (ACC)",
  MQ: "Envio de dados armazenados sem GSM",
};

// Comandos cuja mensagem pode vir em Uni_Str (UTF-16 em hex), quando têm um único campo de dados.
const E3_COMANDOS_UNICODE = new Set(["RG", "PW", "DW", "DX", "JZ", "CX"]);

// Código de status (4 bytes, hex). Saída 1/2, entrada 2 e ACC têm linhas próprias na tabela.
const E3_STATUS = [
  [0x01000000, "Modo alarme ativado", "status"],
  [0x02000000, "Entrada em cerca da plataforma (quadrada)", "alarme"],
  [0x04000000, "Saída de cerca da plataforma (quadrada)", "alarme"],
  [0x08000000, "Bateria de backup baixa", "alarme"],
  [0x10000000, "Falha no GPS", "alarme"],
  [0x20000000, "Vibração", "alarme"],
  [0x40000000, "Veículo em movimento", "status"],
  [0x80000000, "Excesso de velocidade", "alarme"],
  [0x00010000, "SOS", "alarme"],
  [0x00020000, "Movimento", "alarme"],
  [0x00040000, "Corte de alimentação externa", "alarme"],
  [0x00400000, "Modo de economia de energia", "status"],
  [0x00000100, "Entrada na cerca circular 1", "alarme"],
  [0x00000200, "Saída da cerca circular 1", "alarme"],
  [0x00000400, "Entrada na cerca circular 2", "alarme"],
  [0x00000800, "Saída da cerca circular 2", "alarme"],
  [0x00001000, "Entrada na cerca circular 3", "alarme"],
  [0x00002000, "Saída da cerca circular 3", "alarme"],
  [0x00004000, "Alarme ADC", "alarme"],
  [0x00008000, "Temperatura", "alarme"],
  [0x00000001, "Aceleração brusca", "alarme"],
  [0x00000002, "Frenagem brusca", "alarme"],
  [0x00000004, "Frenagem de emergência", "alarme"],
];

function formatarNumeroBR(valor, casas) {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

// Registra um campo do E3: tokens [inicio, inicio+qtd), unidos por vírgula.
function e3Campo(campos, tokens, chave, inicio, qtd, calcularFinal) {
  if (tokens.length < inicio + qtd || tokens.slice(inicio, inicio + qtd).some((t) => t === "")) return;
  const bruto = tokens.slice(inicio, inicio + qtd).join(",");
  campos[chave] = { bruto, final: calcularFinal(bruto), inicioByte: inicio, fimByte: inicio + qtd };
}

// Latitude/longitude: hex ÷ 600000; primeiro dígito 8 (bit mais alto) = sul/oeste.
function e3Coordenada(hex) {
  const valor = parseInt(hex, 16);
  const negativo = valor >= 0x80000000;
  return formatarCoordenada((negativo ? -1 : 1) * ((valor % 0x80000000) / 600000));
}

// YYMMDD e HHMMSS: cada par de dígitos é um byte em hex (ex.: 050915 = 21/09/2005).
function e3Data(hex) {
  const [aa, mm, dd] = (hex.match(/../g) || []).map(hexParaInt);
  return `${String(dd).padStart(2, "0")}/${String(mm).padStart(2, "0")}/${2000 + aa}`;
}

function e3Hora(hex) {
  return (hex.match(/../g) || []).map((h) => String(hexParaInt(h)).padStart(2, "0")).join(":");
}

// Uni_Str: texto em UTF-16 (4 dígitos hex por caractere).
function e3TextoUnicode(hex) {
  return (hex.match(/.{4}/g) || []).map((h) => String.fromCharCode(parseInt(h, 16))).join("");
}

// Bloco de posição de HB/AM/DW/CC, a partir do campo A/V em "base":
// A/V, YYMMDD, HHMMSS, Lat, Lon, Velocidade, Curso, Status, Sinal, Bateria, Combustível, Odômetro, Altitude.
function e3PreencherPosicao(campos, tokens, base, sufixoHora) {
  e3Campo(campos, tokens, "gpsFixo", base, 1, (b) => (b.toUpperCase() === "A" ? "Válida (A)" : "Inválida (V)"));
  e3Campo(campos, tokens, "data", base + 1, 1, e3Data);
  e3Campo(campos, tokens, "hora", base + 2, 1, (b) => `${e3Hora(b)} ${sufixoHora}`);
  e3Campo(campos, tokens, "latitude", base + 3, 1, e3Coordenada);
  e3Campo(campos, tokens, "longitude", base + 4, 1, e3Coordenada);
  e3Campo(campos, tokens, "velocidade", base + 5, 1, (b) => `${formatarNumeroBR(hexParaInt(b) / 100, 2)} km/h`);
  e3Campo(campos, tokens, "curso", base + 6, 1, (b) => `${formatarNumeroBR(hexParaInt(b) / 100, 2)}°`);
  e3PreencherStatus(campos, tokens, base + 7);
  e3Campo(campos, tokens, "sinalGsm", base + 8, 1, (b) => `${b}/32`);
  e3Campo(campos, tokens, "bateria", base + 9, 1, (b) => `${b}%`);
  e3Campo(campos, tokens, "odometro", base + 11, 1, (b) => `${formatarNumeroBR(hexParaInt(b) / 10, 1)} km`);
  e3Campo(campos, tokens, "altitude", base + 12, 1, (b) => `${b} m`);
}

function e3PreencherStatus(campos, tokens, idx) {
  const bit = (mascara) => (b) => (parseInt(b, 16) & mascara ? "Ligada" : "Desligada");
  e3Campo(campos, tokens, "ignicao", idx, 1, (b) => (parseInt(b, 16) & 0x00800000 ? "Ligada" : "Desligada"));
  e3Campo(campos, tokens, "entrada1", idx, 1, (b) => (parseInt(b, 16) & 0x00800000 ? "Ligada (ACC)" : "Desligada (ACC)"));
  e3Campo(campos, tokens, "entrada2", idx, 1, (b) => (parseInt(b, 16) & 0x00200000 ? "Ligada (antifurto externo)" : "Desligada"));
  e3Campo(campos, tokens, "corteOleo", idx, 1, (b) => (parseInt(b, 16) & 0x00080000 ? "Cortado" : "Conectado"));
  e3Campo(campos, tokens, "saida1", idx, 1, bit(0x00080000));
  e3Campo(campos, tokens, "saida2", idx, 1, bit(0x00100000));
  const ativos = (b, tipo) =>
    E3_STATUS.filter(([mascara, , t]) => t === tipo && parseInt(b, 16) & mascara).map(([, nome]) => nome);
  e3Campo(campos, tokens, "alarme", idx, 1, (b) => ativos(b, "alarme").join("; ") || "Nenhum");
  e3Campo(campos, tokens, "statusExtra", idx, 1, (b) => ativos(b, "status").join("; ") || "Nenhum");
}

// Campos opcionais no fim de HB/AM/DW/CC. Tensão e satélites são sempre os dois últimos;
// no HB, quando sobram 4 campos após o GPSdata, os dois primeiros são RFID e temperatura.
function e3PreencherFinais(campos, tokens, inicio, comRfid) {
  const sobra = tokens.length - inicio;
  if (sobra >= 2) {
    e3Campo(campos, tokens, "tensao", tokens.length - 2, 1, (b) => `${b.replace(".", ",")} V`);
    e3Campo(campos, tokens, "satelites", tokens.length - 1, 1, (b) => b);
  }
  if (comRfid && sobra === 4) {
    e3Campo(campos, tokens, "motorista", inicio, 1, (b) => `RFID ${b}`);
    e3Campo(campos, tokens, "temperatura", inicio + 1, 1, (b) => `${formatarNumeroBR(hexParaInt(b) / 100, 2)} °C`);
  }
}

function parseE3(texto) {
  const corpo = texto.replace(/^\*/, "").replace(/#\s*$/, "");
  const tokens = corpo.split(",").map((t) => t.trim());
  const cmd = (tokens[2] || "").toUpperCase();
  const campos = {
    possivelRastreador: { bruto: tokens[0], final: "E3 (BWS IoT)", inicioByte: 0, fimByte: 1 },
  };
  e3Campo(campos, tokens, "idImei", 1, 1, (b) => b);
  e3Campo(campos, tokens, "tipoPacote", 2, 1, (b) => E3_TIPO_PACOTE[cmd] || `Desconhecido (${b})`);

  const problemas = [];
  if (!/#\s*$/.test(texto)) problemas.push("fim # ausente");
  if (tokens[1] && !/^\d{15}$/.test(tokens[1])) problemas.push("IMEI não tem 15 dígitos");

  const semFuso = "(horário do rastreador, sem conversão)";
  // Quantidade mínima de campos para o bloco de posição: ET, SN, CMD + 13.
  const exigirPosicao = (base) => {
    if (tokens.length < base + 13) problemas.push(`faltam campos: esperado ao menos ${base + 13}, recebidos ${tokens.length}`);
  };

  switch (cmd) {
    case "HB":
      exigirPosicao(3);
      e3PreencherPosicao(campos, tokens, 3, semFuso);
      // Campo 16 = GPSdata (sinal de 5 satélites); os opcionais começam no 17.
      e3PreencherFinais(campos, tokens, 17, true);
      break;
    case "AM":
    case "DW":
      // DW enviado pelo servidor traz só a mensagem de endereço.
      if (tokens.length === 4) {
        e3Campo(campos, tokens, "comando", 3, 1, (b) => (/^([0-9A-F]{4})+$/i.test(b) ? e3TextoUnicode(b) : b));
        break;
      }
      exigirPosicao(3);
      e3PreencherPosicao(campos, tokens, 3, semFuso);
      e3PreencherFinais(campos, tokens, 16, false);
      break;
    case "CC":
      // Campo 3 = fuso horário configurado no rastreador.
      exigirPosicao(4);
      e3PreencherPosicao(campos, tokens, 4, `(fuso do rastreador: ${tokens[3] || "?"})`);
      e3PreencherFinais(campos, tokens, 17, false);
      break;
    case "TX":
      e3Campo(campos, tokens, "gpsFixo", 3, 1, (b) => (b.toUpperCase() === "A" ? "Válida (A)" : "Inválida (V)"));
      e3Campo(campos, tokens, "data", 4, 1, e3Data);
      e3Campo(campos, tokens, "hora", 5, 1, (b) => `${e3Hora(b)} ${semFuso}`);
      break;
    case "JZ":
      if (tokens.length >= 8) {
        e3Campo(campos, tokens, "lbs", 4, 4, () =>
          `MCC ${tokens[6]}, MNC ${tokens[7]}, LAC ${tokens[5]}, Cell ID ${tokens[4]}`
        );
        break;
      }
    // eslint-disable-next-line no-fallthrough
    default:
      if (cmd === "RG" && /^\d+$/.test(tokens[3] || "")) {
        e3Campo(campos, tokens, "telefone", 3, 1, (b) => b);
      } else if (tokens.length > 3) {
        const unicode =
          E3_COMANDOS_UNICODE.has(cmd) && tokens.length === 4 && /^([0-9A-F]{4})+$/i.test(tokens[3]) && /[A-F]/i.test(tokens[3]);
        e3Campo(campos, tokens, "comando", 3, tokens.length - 3, (b) => (unicode ? e3TextoUnicode(b) : b));
      }
  }

  return {
    campos,
    bytes: tokens,
    aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "",
    separador: ",",
    perfil: "E3",
  };
}

// Protocolo J-R12 (Jmak) v1.1.0: três formatos de envio com os mesmos IDs de parâmetro.
//   String: ~MÁSCARA;campo;campo...|MÁSCARA_CAN;campo...$   (valores legíveis, separados por ";")
//   Zip:    5E + máscara (8 bytes) + campos binários de tamanho fixo + [máscara CAN + campos CAN] + 24
//   JSON:   objeto com chaves curtas (imei, ts, gps...), sem máscara.
// Cada decodificador monta { ID: { v, i, f } } com o valor já convertido (v) e a posição na faixa de
// cima (i..f); jr12Preencher transforma isso nas linhas da tabela, igual para os três formatos.

// Máscara: inteiro de 64 bits; o bit (ID - 1) ligado indica que o parâmetro ID foi enviado.
function jr12IdsDaMascara(hex) {
  const mascara = BigInt("0x" + hex);
  const ids = [];
  for (let id = 1; id <= 64; id++) if ((mascara >> BigInt(id - 1)) & 1n) ids.push(id);
  return ids;
}

const JR12_EVENTOS = {
  111: ["Limite de velocidade", { 1: "limite atingido", 0: "normal" }],
  112: ["Limite de RPM", { 2: "limite intermediário", 3: "limite alto", 0: "normal" }],
  113: ["Ignição (entrada digital 1)", { 1: "ativada", 0: "desativada" }],
  114: ["Envio por ângulo (azimute)", { 1: "ocorrência" }],
  115: ["Frenagem brusca", { 1: "ocorrência" }],
  116: ["Aceleração brusca", { 1: "ocorrência" }],
  117: ["Curva acentuada", { 1: "ocorrência" }],
  118: ["Entrada digital 2", { 1: "ativada", 0: "desativada" }],
  119: ["Limite da entrada analógica", { 1: "limite atingido", 0: "normalizado" }],
  120: ["Cerca", { 1: "entrada", 0: "saída" }],
  121: ["Envio por distância", { 1: "ocorrência" }],
  124: ["Modo bateria interna", { 1: "ativação", 0: "desativação" }],
  125: ["Bateria interna baixa", { 1: "ocorrência" }],
  126: ["Identificador RS232", { 1: "motorista", 4: "passageiro", 2: "desligar veículo" }],
  127: ["Detecção de movimento", { 1: "ocorrência" }],
  131: ["Mensagem transparente", { 1: "ocorrência" }],
};

// ON/OFF CAN: bit0 = freio de estacionamento ... bit5 = limpador de para-brisa.
const JR12_CAN_ONOFF = ["Freio de estacionamento", "Freio", "Embreagem", "Ar condicionado", "Cinto de segurança", "Limpador de para-brisa"];

function jr12DescreverEvento(id, st, nome) {
  const [descricao, estados] = JR12_EVENTOS[Number(id)] || [`Evento desconhecido (${id})`, {}];
  const partes = [descricao];
  if (st !== undefined) partes.push(estados[Number(st)] || `status ${st}`);
  if (nome !== undefined && nome !== "") {
    partes.push(Number(id) === 120 ? `cerca ${nome}` : Number(id) === 126 ? `identificador ${nome}` : String(nome));
  }
  return partes.join(" — ");
}

// Timestamp GMT em ms (o Zip pode mandar o de envio em segundos) → data/hora de Brasília.
function jr12DataHora(valor) {
  const n = Number(valor);
  const brasilia = new Date((n < 1e11 ? n * 1000 : n) - 3 * 60 * 60 * 1000);
  return { data: formatarDataBR(brasilia), hora: formatarHoraBR(brasilia) };
}

// Helper campo(chave, [entradas], calcular) dos protocolos com máscara (J-R12, Suntech): cada entrada
// é { v, i, f } (valor já convertido + posição na faixa de cima). A primeira entrada é obrigatória;
// o destaque vai da menor à maior posição entre as presentes. bruto(i, f) devolve o trecho original.
function criarCampoPorEntradas(campos, bruto) {
  return (chave, entradas, calcular) => {
    if (!entradas[0]) return;
    const presentes = entradas.filter(Boolean);
    const i = Math.min(...presentes.map((e) => e.i));
    const f = Math.max(...presentes.map((e) => e.f));
    campos[chave] = { bruto: bruto(i, f), final: calcular(...entradas.map((e) => e && e.v)), inicioByte: i, fimByte: f };
  };
}

function jr12Preencher(c, d, extras, bruto) {
  const campos = {};
  const campo = criarCampoPorEntradas(campos, bruto);
  const num = (v, casas) => formatarNumeroBR(Number(v), casas);
  const bit = (mascara, sim, nao) => (v) => (Number(v) & mascara ? sim : nao);
  // ID 9, bit3: 1 = timestamp real, 0 = último valor salvo na memória.
  const horaMemoria = c[9] && !(Number(c[9].v) & 8) ? " — hora da memória, não sincronizada" : "";

  campo("numeroSerial", [c[1]], String);
  campo("idImei", [c[2]], String);
  campo("apelido", [c[4]], (v) => (!v || v === "NULL" ? "Sem apelido" : v));
  campo("contador", [c[3]], String);
  campo("data", [c[5]], (v) => jr12DataHora(v).data);
  campo("hora", [c[5]], (v) => `${jr12DataHora(v).hora} (Brasília)${horaMemoria}`);
  campo("envio", [c[26]], (v) => `${jr12DataHora(v).data} ${jr12DataHora(v).hora} (Brasília)`);
  campo("backup", [c[16]], (v) => (Number(v) ? "Sim (reenvio da memória)" : "Não (enviado na hora)"));
  campo("gpsFixo", [c[27]], (v) => ({ 0: "Sem fix", 1: "GPS fixado", 2: "GPS diferencial" }[Number(v)] || `Desconhecido (${v})`));
  campo("satelites", [c[11]], String);
  campo("hdop", [c[13]], (v) => num(v, 2));
  campo("latitude", [c[6]], (v) => formatarCoordenada(Number(v)));
  campo("longitude", [c[7]], (v) => formatarCoordenada(Number(v)));
  campo("altitude", [c[8]], (v) => `${num(v, 2)} m`);
  campo("velocidade", [c[10]], (v) => `${num(v, 2)} km/h`);
  campo("curso", [c[14]], (v) => `${num(v, 2)}°`);
  campo("ignicao", [c[15]], (v) => (Number(v) ? "Ligada" : "Desligada"));
  // Estado I/O: bit0 pós-chave, bit1 entrada 2, bit2 saída corta corrente, bit3 saída 2.
  campo("entrada1", [c[28]], bit(1, "Ativa (pós-chave)", "Inativa (pós-chave)"));
  campo("entrada2", [c[28]], bit(2, "Ativa", "Inativa"));
  campo("saida1", [c[28]], bit(4, "Ativa (corta corrente)", "Inativa (corta corrente)"));
  campo("saida2", [c[28]], bit(8, "Ativa", "Inativa"));
  campo("corteOleo", [c[28]], bit(4, "Cortado", "Conectado"));
  campo("evento", [c[19], c[20], c[21]], jr12DescreverEvento);
  campo("bateria", [c[23]], (v) => `${num(v / 1000, 2)} V (bateria interna)`);
  campo("tensao", [c[22]], (v) => `${num(v / 1000, 2)} V (alimentação)`);
  campo("sinalGsm", [c[12]], (v) => (Number(v) === 99 ? "Sem sinal (99)" : `${v}/31`));
  campo("operadora", [c[24]], (v) => v || "Não informada");
  campo("tecnologia", [c[25]], (v) => ({ 0: "Sem conexão", 2: "2G", 4: "4G" }[Number(v)] || `Desconhecida (${v})`));
  campo("odometro", [c[18]], (v) => `${num(v, 2)} km`);
  campo("horimetro", [c[17]], (v) => `${num(v, 2)} h`);
  campo("motorista", [c[29]], (v) => (Number(v) ? `Tag RFID ${v}` : "Nenhuma tag"));
  campo("entradaAnalogica", [extras.anin], (v) => `${num(v, 2)} mA`);
  campo("mensagemTransparente", [c[31], c[30]], (hex) => {
    const texto = hexParaTexto(String(hex));
    return /^[\x20-\x7E]+$/.test(texto) ? `${hex} (texto: "${texto}")` : String(hex);
  });

  campo("canOdometro", [d[1]], (v) => `${num(v, 2)} km`);
  campo("canHorimetro", [d[2]], (v) => `${num(v, 2)} h`);
  campo("canVelocidade", [d[3]], (v) => `${num(v, 2)} km/h`);
  campo("canRpm", [d[4]], (v) => `${num(v, 2)} rpm`);
  campo("canOnOff", [d[5]], (v) => JR12_CAN_ONOFF.filter((_, n) => Number(v) & (1 << n)).join("; ") || "Nenhum acionado");
  campo("canPedal", [d[7]], (v) => `${v}%`);
  campo("canCombustivel", [d[9], d[8]], (nivel, unidade) => `${nivel} ${unidade === "%" ? "%" : unidade || ""}`.trim());
  campo("canAutonomia", [d[11]], (v) => `${num(v, 2)} km`);
  campo("canConsumo", [d[13], d[12]], (v, unidade) =>
    `${num(v, 2)}${unidade === "H" ? " L/h" : unidade === "K" ? " km/L" : ""}`
  );
  campo("canCombustivelUsado", [d[14]], (v) => `${num(v, 2)} L`);
  campo("canTempOleo", [d[15]], (v) => `${v} °C`);
  return campos;
}

function jr12Resultado(formato, marcador, c, d, extras, tokens, separador, problemas) {
  const juntar = separador === undefined ? "" : separador;
  const campos = jr12Preencher(c, d, extras, (i, f) => tokens.slice(i, f).join(juntar));
  campos.possivelRastreador = { bruto: marcador.bruto, final: "J-R12 (Jmak)", inicioByte: marcador.i, fimByte: marcador.f };
  const temCan = Object.keys(d).length > 0;
  campos.tipoPacote = {
    bruto: c[0] ? String(c[0].v) : "",
    final: `Posição — formato ${formato}${temCan ? ", com dados CAN" : ""}`,
    inicioByte: c[0] && c[0].i,
    fimByte: c[0] && c[0].f,
  };
  return {
    campos,
    bytes: tokens,
    aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "",
    separador,
    perfil: "JR12",
  };
}

// --- J-R12 String ---
// Lê "MÁSCARA;v1;v2..." de uma das partes (comum ou CAN) e registra cada valor no ID da máscara.
function jr12LerString(parte, tokens, destino, problemas, rotulo) {
  const valores = parte.split(";").map((t) => t.trim());
  if (valores.length > 1 && valores[valores.length - 1] === "") valores.pop();
  const mascara = valores.shift();
  if (!/^[0-9A-F]+$/i.test(mascara || "")) {
    problemas.push(`${rotulo}: máscara inválida`);
    return;
  }
  const ids = jr12IdsDaMascara(mascara);
  destino[0] = { v: mascara, i: tokens.length, f: tokens.length + 1 };
  tokens.push(mascara);
  if (ids.length !== valores.length) {
    problemas.push(`${rotulo}: a máscara indica ${ids.length} campos, mas vieram ${valores.length}`);
  }
  ids.forEach((id, n) => {
    if (n >= valores.length) return;
    destino[id] = { v: valores[n], i: tokens.length, f: tokens.length + 1 };
    tokens.push(valores[n]);
  });
}

function parseJR12String(texto) {
  const problemas = [];
  if (!/\$\s*$/.test(texto)) problemas.push("fim $ ausente");
  const [parteComum, parteCan] = texto.replace(/^~/, "").replace(/\$\s*$/, "").split("|");
  const tokens = [];
  const c = {};
  const d = {};
  jr12LerString(parteComum, tokens, c, problemas, "Dados comuns");
  if (parteCan !== undefined) jr12LerString(parteCan, tokens, d, problemas, "CAN");
  // Na String latitude, longitude e altitude já vêm com sinal.
  return jr12Resultado("String", { bruto: "~" }, c, d, {}, tokens, ";", problemas);
}

// --- J-R12 Zip ---
// [tamanho em bytes, conversão]: número = dividir por ele; "big" = inteiro de 64 bits exato.
const JR12_ZIP_COMUM = {
  1: [11, "serial"], 2: [8, "big"], 3: [4, "int"], 4: [10, "ascii"], 5: [8, "int"],
  6: [4, 1e5], 7: [4, 1e5], 8: [3, 100], 9: [1, "int"], 10: [3, 100], 11: [1, "int"], 12: [1, "int"],
  13: [2, 100], 14: [3, 100], 15: [1, "int"], 16: [1, "int"], 17: [5, 100], 18: [5, 100],
  19: [1, "int"], 20: [1, "int"], 21: [8, "big"], 22: [2, "int"], 23: [2, "int"], 24: [4, "ascii"],
  25: [1, "int"], 26: [8, "int"], 27: [1, "int"], 28: [1, "int"], 29: [8, "big"], 30: [1, "int"],
  31: [null, "hex"], // tamanho variável: valor do ID 30
};
const JR12_ZIP_CAN = {
  1: [5, 100], 2: [5, 100], 3: [3, 100], 4: [3, 100], 5: [2, "int"], 7: [1, "int"], 8: [1, "ascii"],
  9: [1, "int"], 11: [3, 100], 12: [1, "ascii"], 13: [2, 100], 14: [5, 100], 15: [1, "temp"],
};

function jr12ZipConverter(hex, tipo) {
  if (tipo === "hex") return hex;
  if (tipo === "ascii") return hexParaTexto(hex).replace(/\0/g, "");
  if (tipo === "serial") {
    // 3 bytes + "-" + 3 bytes + "-" + 3 bytes → XXXXXX-XXXXX-XXXXXXX
    const seg = (h, digitos) => String(parseInt(h, 16)).padStart(digitos, "0");
    return `${seg(hex.slice(0, 6), 6)}-${seg(hex.slice(8, 14), 5)}-${seg(hex.slice(16, 22), 7)}`;
  }
  if (tipo === "big") return BigInt("0x" + hex).toString();
  const inteiro = Number(BigInt("0x" + hex));
  if (tipo === "temp") return inteiro - 40;
  return typeof tipo === "number" ? inteiro / tipo : inteiro;
}

// Lê os IDs da máscara a partir de "pos"; devolve a posição seguinte, ou -1 se não deu para continuar.
function jr12LerZip(bytes, pos, ids, tabela, destino, problemas, rotulo) {
  for (const id of ids) {
    const def = tabela[id];
    if (!def) {
      problemas.push(`${rotulo}: ID ${id} não tem tamanho definido no protocolo, leitura interrompida`);
      return -1;
    }
    const tamanho = def[0] === null ? Number(destino[30] ? destino[30].v : 0) : def[0];
    if (pos + tamanho > bytes.length) {
      problemas.push(`${rotulo}: o pacote termina antes do ID ${id}`);
      return -1;
    }
    destino[id] = { v: jr12ZipConverter(bytes.slice(pos, pos + tamanho).join(""), def[1]), i: pos, f: pos + tamanho };
    pos += tamanho;
  }
  return pos;
}

function parseJR12Zip(bytes) {
  const problemas = [];
  const c = {};
  const d = {};
  const fimDados = bytes[bytes.length - 1] === "24" ? bytes.length - 1 : bytes.length;
  if (fimDados === bytes.length) problemas.push("fim 24 ($) ausente");
  const dados = bytes.slice(0, fimDados);

  if (dados.length < 9) {
    problemas.push("pacote menor que a máscara (8 bytes)");
  } else {
    const mascara = dados.slice(1, 9).join("");
    c[0] = { v: mascara, i: 1, f: 9 };
    let pos = jr12LerZip(dados, 9, jr12IdsDaMascara(mascara), JR12_ZIP_COMUM, c, problemas, "Dados comuns");
    // Não há separador: se sobraram 8+ bytes depois dos dados comuns, é a máscara CAN.
    if (pos >= 0 && dados.length - pos >= 8) {
      const mascaraCan = dados.slice(pos, pos + 8).join("");
      d[0] = { v: mascaraCan, i: pos, f: pos + 8 };
      pos = jr12LerZip(dados, pos + 8, jr12IdsDaMascara(mascaraCan), JR12_ZIP_CAN, d, problemas, "CAN");
    }
    if (pos >= 0 && pos < dados.length) problemas.push(`${dados.length - pos} byte(s) sobrando no fim`);
  }

  // No Zip latitude/longitude/altitude vêm sem sinal; ID 9: bit0 lat, bit1 lon, bit2 alt negativas.
  const gnss = c[9] ? Number(c[9].v) : 0;
  [[6, 1], [7, 2], [8, 4]].forEach(([id, mascara]) => {
    if (c[id] && gnss & mascara) c[id].v = -c[id].v;
  });
  return jr12Resultado("Zip", { bruto: "5E", i: 0, f: 1 }, c, d, {}, bytes, "", problemas);
}

// --- J-R12 JSON ---
const JR12_JSON_COMUNS = {
  s_num: 1, imei: 2, cnt: 3, name: 4, ts: 5, alt: 8, speed: 10, nsat: 11, rssi: 12, hdop: 13, azi: 14,
  ive: 15, bckup: 16, hourmt: 17, odomt: 18, vin: 22, bat: 23, ope: 24, tec: 25, ts_n: 26, fix: 27,
  ios: 28, tag: 29, trp: 31,
};
// Chaves CAN do JSON → IDs CAN do String/Zip ("4" e "10" trazem valor + unidade juntos).
const JR12_JSON_CAN = { 1: 3, 2: 4, 3: 1, 5: 15, 6: 7, 7: 5, 9: 11, 11: 2, 14: 14 };

function parseJR12Json(texto) {
  let obj;
  try {
    // Os exemplos do manual trazem comentários "//"; o rastreador não manda, mas aceitamos colados.
    obj = JSON.parse(texto.replace(/\/\/[^\n]*/g, ""));
  } catch (e) {
    return { campos: {}, bytes: [], aviso: `JSON inválido: ${e.message}` };
  }
  const tokens = [];
  const c = {};
  const d = {};
  const extras = {};
  const registrar = (rotulo, valor) => {
    tokens.push(`${rotulo}: ${JSON.stringify(valor)}`);
    const i = tokens.length - 1;
    return (v) => ({ v, i, f: i + 1 });
  };

  Object.entries(obj).forEach(([chave, valor]) => {
    if (chave === "evt" || chave === "can") return;
    const entrada = registrar(chave, valor);
    if (chave === "gps" && Array.isArray(valor)) {
      c[6] = entrada(valor[0]);
      c[7] = entrada(valor[1]);
    } else if (chave === "tup") {
      c[9] = entrada(valor ? 8 : 0); // mesmo bit3 do byte de informações GNSS
    } else if (chave === "anin") {
      extras.anin = entrada(valor);
    } else if (JR12_JSON_COMUNS[chave]) {
      c[JR12_JSON_COMUNS[chave]] = entrada(valor);
    }
  });
  [["id", 19], ["st", 20], ["name", 21]].forEach(([chave, id]) => {
    if (obj.evt && obj.evt[chave] !== undefined) c[id] = registrar(`evt.${chave}`, obj.evt[chave])(obj.evt[chave]);
  });
  Object.entries(obj.can || {}).forEach(([chave, valor]) => {
    const entrada = registrar(`can.${chave}`, valor);
    const unidade = String(valor).replace(/[\d.,\s-]/g, "");
    const numero = parseFloat(String(valor).replace(/[^\d.-]/g, ""));
    if (chave === "4") {
      d[9] = entrada(numero);
      d[8] = entrada(unidade);
    } else if (chave === "10") {
      d[13] = entrada(numero);
      d[12] = entrada(unidade);
    } else if (JR12_JSON_CAN[chave]) {
      d[JR12_JSON_CAN[chave]] = entrada(valor);
    }
  });

  return jr12Resultado("JSON", { bruto: "{ }" }, c, d, extras, tokens, " · ", []);
}

// Protocolo Suntech Universal (ST4300/ST4340/ST4500...), Device Communication Guide rev 1.96.
//   Normal: HDR;DEV_ID;REPORT_MAP;campo;campo...   (texto separado por ";")
//   Zip:    HDR (1) + PKT_LEN (2) + DEV_ID (5, BCD) + REPORT_MAP (3) + campos binários de tamanho fixo
// O REPORT_MAP diz quais campos vieram (bit N = campo N); os campos 19-23 mudam por tipo de relatório.
// Os dois formatos viram { CHAVE: { v, i, f } } com o mesmo valor normalizado; stPreencher monta a tabela.

const ST_RELATORIOS = {
  STT: "Status (posição periódica)",
  ALT: "Alerta",
  ALV: "Keep-alive",
  UEX: "Dados de dispositivo serial (RS232)",
  TRV: "Resumo de viagem",
  CAM: "Câmera",
  FTR: "Rastreamento fino",
  CID: "ICCID do chip",
  MNT: "Manutenção",
  RFA: "Evento RF",
  GED: "Dados do motor (GED)",
  PRM: "Parâmetros (IP)",
  ACK: "Confirmação (ACK)",
  CRR: "Reconstrução de colisão",
};
// Byte de cabeçalho do Zip → relatório. 9x / EA = mesmo relatório pedindo ACK do servidor.
const ST_ZIP_HDR = {
  "81": "STT", "91": "STT", "82": "ALT", "92": "ALT", "83": "ALV", "84": "UEX", "94": "UEX",
  "85": "TRV", "95": "TRV", "86": "CAM", "87": "CAM", "97": "CAM", "89": "FTR", "8C": "CID", "9C": "CID",
  "90": "ACK", FA: "RFA", EA: "RFA",
};
const ST_MODELOS = { 36: "ST4300", 46: "ST4500", 47: "ST4340", 49: "ST4340R", 52: "ST4340LC" };

// [bit do REPORT_MAP, campo, bytes no Zip]. "alertData"/"len" = tamanho vem de um campo anterior.
const ST_CAMPOS_BASE = [
  [1, "MODEL", 1], [2, "SW_VER", 3], [3, "MSG_TYPE", 1], [4, "DATE", 3], [5, "TIME", 3], [6, "CELL_ID", 4],
  [7, "MCC", 2], [8, "MNC", 2], [9, "LAC", 2], [10, "RX_LVL", 1], [11, "LAT", 4], [12, "LON", 4],
  [13, "SPD", 2], [14, "CRS", 2], [15, "SATT", 1], [16, "FIX", 1], [17, "IN_STATE", 1], [18, "OUT_STATE", 1],
];
const ST_CAMPOS_POR_TIPO = {
  STT: [[19, "MODE", 1], [20, "STT_RPT_TYPE", 1], [21, "MSG_NUM", 2], [22, "RESERVED", 1], [23, "ASSIGN_MAP", 4]],
  ALT: [[19, "ALERT_ID", 1], [20, "ALERT_MOD", 2], [21, "ALERT_DATA", "alertData"], [22, "RESERVED", 1], [23, "ASSIGN_MAP", 4]],
  UEX: [[19, "LEN", 2], [20, "DATA", "len"], [21, "CHK_SUM", 1], [22, "ST25T_PORT", 1]],
};

const ST_MODOS = ["Estacionado", "Dirigindo", "Ocioso (parado ligado)", "Excesso de velocidade", "Reboque", "Zona de desativação", "Emergência"];
const ST_TIPO_ENVIO = ["Resposta a comando", "Por tempo", "Por distância", "Por ângulo/curva"];
const ST_ALERTAS = {
  1: "Excesso de velocidade", 2: "Velocidade normalizada", 3: "Antena GPS desconectada", 4: "Antena GPS conectada",
  5: "Saída de cerca", 6: "Entrada em cerca", 8: "Antena GPS em curto", 9: "Entrou em modo sleep", 10: "Saiu do modo sleep",
  11: "Entrada em nível alto", 12: "Entrada aterrada (nível baixo)", 13: "Erro na bateria de backup",
  14: "Bateria do veículo baixa", 15: "Impacto (choque)", 16: "Colisão detectada", 17: "Movimento detectado",
  29: "Entrou em modo direção", 31: "Entrou em modo estacionado", 33: "Ignição ligada", 34: "Ignição desligada",
  35: "Ociosidade excessiva", 36: "Entrou em modo excesso de velocidade", 40: "Alimentação principal conectada",
  41: "Alimentação principal desconectada", 42: "Botão de pânico", 43: "Bateria de backup baixa",
  44: "Bateria de backup conectada", 45: "Bateria de backup desconectada", 46: "Aceleração brusca",
  47: "Frenagem brusca", 48: "Curva brusca à esquerda", 49: "Curva brusca à direita", 50: "Jammer detectado",
  55: "Botão liga/desliga pressionado", 56: "Ímã detectado", 57: "Ímã removido", 58: "Reboque detectado",
  59: "Leitura de iButton", 61: "Motor: excesso de rotação", 62: "Motor: violação de velocidade",
  63: "Motor: temperatura do arrefecimento", 64: "Motor: pressão do óleo", 65: "Motor: violação de RPM",
  66: "Motor: código de falha (DTC)", 67: "Chamada de voz", 68: "Entrou em modo ocioso", 69: "RS232 conectado/desconectado",
  70: "ST20U conectado", 71: "ST20U desconectado", 72: "Chip (SIM) removido", 73: "Antifurto",
  74: "Saída de cerca poligonal", 75: "Temperatura alta", 76: "Temperatura baixa", 77: "Temperatura normalizada",
  79: "Entrada em cerca poligonal", 82: "Parâmetros OBD configurados", 85: "ST25T conectado",
  86: "ST25T desconectado / calibração DPA concluída", 87: "Combustível RS232: falha na varredura",
  88: "Combustível RS232: nível máximo excedido", 89: "Sensor de combustível conectado",
  90: "Sensor de combustível desconectado", 91: "Nível de combustível baixo", 92: "Nível de combustível alto",
  93: "Leitura de RFID", 97: "Mudança no fix do GPS", 99: "Equipamento ligado",
  100: "Excesso de velocidade em cerca poligonal", 101: "Velocidade normalizada em cerca poligonal",
  103: "Evento MDSM-7 (fadiga do motorista)", 104: "Evento MDAS-9 (assistência ao motorista)",
  129: "Excesso de velocidade em cerca circular", 130: "Velocidade normalizada em cerca circular",
  131: "Carreta desengatada", 133: "Modo emergência", 141: "Perda de conexão de rede",
  142: "Bank truck ativado (cerca poligonal)", 143: "Bank truck ativado (cerca circular)",
};

// Zip: inteiro de 32 bits com sinal. O manual fala em "bit 31 = negativo" (sinal e magnitude), mas há
// firmware que manda em complemento de 2; as faixas não se sobrepõem, então dá para detectar.
function stCoordenadaZip(hex) {
  const n = parseInt(hex, 16);
  if (n < 0x80000000) return n / 1e6;
  if (n <= 0x8ABA9500) return -(n - 0x80000000) / 1e6;
  return (n - 0x100000000) / 1e6;
}

// Normaliza um campo para o mesmo valor nos dois formatos.
const ST_CONVERTER = {
  zip: {
    MODEL: (h) => hexParaInt(h),
    SW_VER: (h) => (h.match(/../g) || []).map(hexParaInt).join("."),
    // 10 0B 11 → "20161117" (mesmo formato do Normal)
    DATE: (h) => "20" + (h.match(/../g) || []).map((b) => String(hexParaInt(b)).padStart(2, "0")).join(""),
    TIME: (h) => (h.match(/../g) || []).map((b) => String(hexParaInt(b)).padStart(2, "0")).join(":"),
    CELL_ID: (h) => h,
    LAC: (h) => h,
    LAT: stCoordenadaZip,
    LON: stCoordenadaZip,
    SPD: (h) => hexParaInt(h) / 100,
    CRS: (h) => hexParaInt(h) / 100,
    ALERT_MOD: (h) => ({ mod: hexParaInt(h.slice(0, 2)), tamanho: hexParaInt(h.slice(2, 4)) }),
    ALERT_DATA: (h) => h,
    DATA: (h) => h,
    RESERVED: (h) => h,
    _padrao: (h) => hexParaInt(h),
  },
  normal: {
    SW_VER: (t) => t,
    DATE: (t) => t,
    TIME: (t) => t,
    CELL_ID: (t) => t,
    LAC: (t) => t,
    LAT: (t) => parseFloat(t),
    LON: (t) => parseFloat(t),
    SPD: (t) => parseFloat(t),
    CRS: (t) => parseFloat(t),
    IN_STATE: (t) => parseInt(t, 2),
    OUT_STATE: (t) => parseInt(t, 2),
    ALERT_MOD: (t) => ({ mod: t === "" ? undefined : parseInt(t, 10) }),
    ALERT_DATA: (t) => t,
    DATA: (t) => t,
    CHK_SUM: (t) => parseInt(t, 16),
    ASSIGN_MAP: (t) => parseInt(t, 16),
    RESERVED: (t) => t,
    _padrao: (t) => parseInt(t, 10),
  },
};

function stConverter(formato, chave, bruto) {
  const tabela = ST_CONVERTER[formato];
  return (tabela[chave] || tabela._padrao)(bruto);
}

function stBitsAtivos(valor, nomes) {
  return nomes.filter((_, n) => valor & (1 << n));
}

function stDescreverAlerta(id, mod, dados, formato) {
  const partes = [ST_ALERTAS[id] || `Alerta desconhecido (${id})`];
  const m = mod && mod.mod;
  if ([5, 6, 74, 79, 100, 101].includes(id) && m !== undefined) partes.push(`cerca ${m}`);
  if ([11, 12, 42].includes(id) && m !== undefined) partes.push(`entrada ${m}`);
  if ([75, 76, 77].includes(id)) {
    if (m !== undefined) partes.push(`sensor ${m}`);
    if (dados) {
      // Zip: 2 bytes, bit 15 = negativo, valor / 10. Normal: já vem "+22.3".
      let temp = formato === "zip" ? (hexParaInt(dados) & 0x7fff) / 10 : parseFloat(dados);
      if (formato === "zip" && hexParaInt(dados) & 0x8000) temp = -temp;
      partes.push(`${formatarNumeroBR(temp, 1)} °C`);
    }
  } else if (id === 93 && dados) {
    partes.push(`tag ${dados}`);
  } else if (id === 59 && dados) {
    partes.push(`iButton ${dados}${m === 1 ? " (cadastrado)" : m === 0 ? " (não cadastrado)" : ""}`);
  } else if (dados) {
    partes.push(`dados ${dados}`);
  }
  return partes.join(" — ");
}

// Data/hora GPS (UTC) → Brasília.
function stDataHora(data, hora) {
  const [a, m, d] = [data.slice(0, 4), data.slice(4, 6), data.slice(6, 8)].map(Number);
  const [hh, mi, ss] = hora.split(":").map(Number);
  const brasilia = new Date(Date.UTC(a, m - 1, d, hh, mi, ss) - 3 * 60 * 60 * 1000);
  return { data: formatarDataBR(brasilia), hora: formatarHoraBR(brasilia) };
}

function stPreencher(v, tipo, formato, bruto) {
  const campos = {};
  const campo = criarCampoPorEntradas(campos, bruto);
  const num = (x, casas) => formatarNumeroBR(Number(x), casas);

  campo("idImei", [v.DEV_ID], String);
  campo("firmware", [v.SW_VER], String);
  campo("backup", [v.MSG_TYPE], (x) => (Number(x) === 0 ? "Sim (armazenado na memória)" : "Não (tempo real)"));
  if (v.DATE && v.TIME) {
    campo("data", [v.DATE, v.TIME], (d, h) => stDataHora(d, h).data);
    campo("hora", [v.TIME, v.DATE], (h, d) => `${stDataHora(d, h).hora} (Brasília, convertido do UTC do GPS)`);
  } else {
    campo("data", [v.DATE], (d) => `${d.slice(6, 8)}/${d.slice(4, 6)}/${d.slice(0, 4)} (UTC)`);
    campo("hora", [v.TIME], (h) => `${h} (UTC)`);
  }
  campo("lbs", [v.CELL_ID, v.MCC, v.MNC, v.LAC], (cell, mcc, mnc, lac) =>
    [mcc !== undefined && `MCC ${mcc}`, mnc !== undefined && `MNC ${mnc}`, lac && `LAC ${lac}`, `Cell ID ${cell}`]
      .filter(Boolean)
      .join(", ")
  );
  campo("sinalGsm", [v.RX_LVL], (x) => `${x} (escala 0–63 no 2G, 0–65 no 4G)`);
  campo("latitude", [v.LAT], (x) => formatarCoordenada(x));
  campo("longitude", [v.LON], (x) => formatarCoordenada(x));
  campo("velocidade", [v.SPD], (x) => `${num(x, 2)} km/h`);
  campo("curso", [v.CRS], (x) => `${num(x, 2)}°`);
  campo("satelites", [v.SATT], String);
  campo("gpsFixo", [v.FIX], (x) => (Number(x) ? "GPS fixado" : "GPS não fixado"));
  // IN_STATE: bit0 = ignição, bits 1-7 = entradas In1-In7 (1 = aterrada). OUT_STATE: bits 0-4 = Out1-Out5.
  campo("ignicao", [v.IN_STATE], (x) => (x & 1 ? "Ligada" : "Desligada"));
  campo("entradas", [v.IN_STATE], (x) => {
    const ativas = stBitsAtivos(x >> 1, ["In1", "In2", "In3", "In4", "In5", "In6", "In7"]);
    return ativas.length ? `Aterradas: ${ativas.join(", ")}` : "Todas abertas";
  });
  campo("saidas", [v.OUT_STATE], (x) => {
    const ativas = stBitsAtivos(x, ["Out1", "Out2", "Out3", "Out4", "Out5"]);
    return `${ativas.length ? `Bit 1: ${ativas.join(", ")}` : "Todas em 0"} (ativa/inativa depende da configuração da saída)`;
  });
  campo("modo", [v.MODE], (x) => ST_MODOS[x] || `Desconhecido (${x})`);
  campo("motivoEnvio", [v.STT_RPT_TYPE], (x) => ST_TIPO_ENVIO[x] || `Desconhecido (${x})`);
  campo("contador", [v.MSG_NUM], (x) => String(x).padStart(4, "0"));
  campo("alarme", [v.ALERT_ID, v.ALERT_MOD, v.ALERT_DATA], (id, mod, dados) => stDescreverAlerta(id, mod, dados, formato));
  campo("mensagemTransparente", [v.DATA, v.LEN], (dados) => {
    if (formato !== "zip") return dados;
    const texto = hexParaTexto(dados);
    return /^[\x20-\x7E]+$/.test(texto) ? `${dados} (texto: "${texto}")` : dados;
  });
  campo("iccid", [v.ICCID], String);
  campo("telefone", [v.PHONE], String);
  campo("statusExtra", [v.ANT, v.BAT], (ant, bat) => {
    const ANT = { C: "conectada", NC: "desconectada", SH: "em curto", NA: "não disponível" };
    const BAT = { C: "conectada", NC: "desconectada", ER: "com erro" };
    return [ant !== undefined && `Antena GPS ${ANT[ant] || ant}`, bat !== undefined && `bateria ${BAT[bat] || bat}`]
      .filter(Boolean)
      .join("; ");
  });
  if (v.ASSIGNS && v.ASSIGNS.length) {
    const i = Math.min(...v.ASSIGNS.map((a) => a.i));
    const f = Math.max(...v.ASSIGNS.map((a) => a.f));
    campos.assigns = {
      bruto: bruto(i, f),
      final: `${v.ASSIGNS.map((a) => `${a.nome} = ${a.v}`).join("; ")} (o que cada posição significa depende da configuração do rastreador)`,
      inicioByte: i,
      fimByte: f,
    };
  }
  return campos;
}

// Nome de cada posição do ASSIGN_MAP: bits 0-14 S_ASSIGN (2 bytes), 15-22 M_ASSIGN (4), 23-30 L_ASSIGN (8).
function stAssignSlot(bit) {
  if (bit < 15) return { nome: `S_ASSIGN${bit + 1}`, tamanho: 2 };
  if (bit < 23) return { nome: `M_ASSIGN${bit - 14}`, tamanho: 4 };
  return { nome: `L_ASSIGN${bit - 22}`, tamanho: 8 };
}

function stResultado(tipo, comAck, formato, v, bytes, separador, problemas, marcador) {
  const campos = stPreencher(v, tipo, formato, (i, f) => bytes.slice(i, f).join(separador));
  const modelo = v.MODEL ? Number(v.MODEL.v) : undefined;
  campos.possivelRastreador = {
    bruto: marcador.bruto,
    final: `Suntech${modelo !== undefined ? ` ${ST_MODELOS[modelo] || `(modelo ${modelo})`}` : ""} — protocolo Universal, formato ${formato === "zip" ? "Zip" : "Normal"}`,
    inicioByte: marcador.i,
    fimByte: marcador.f,
  };
  campos.tipoPacote = {
    bruto: marcador.bruto,
    final: `${ST_RELATORIOS[tipo] || `Desconhecido (${tipo})`}${comAck ? " — pede confirmação (ACK) do servidor" : ""}`,
    inicioByte: marcador.i,
    fimByte: marcador.f,
  };
  if (!ST_CAMPOS_POR_TIPO[tipo] && !["ALV", "CID", "MNT"].includes(tipo)) {
    problemas.push(`o relatório ${tipo} ainda não é decodificado campo a campo; só o cabeçalho foi lido`);
  }
  return {
    campos,
    bytes,
    aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "",
    separador,
    perfil: "SUNTECH",
  };
}

// --- Suntech Normal (texto) ---
function parseSuntechNormal(texto) {
  const tokens = texto.replace(/[\r\n]+$/, "").split(";").map((t) => t.trim());
  const cabecalho = tokens[0].toUpperCase();
  const comAck = /^A(STT|ALT|UEX|TRV|CAM|CID|RFA)$/.test(cabecalho);
  const tipo = comAck ? cabecalho.slice(1) : cabecalho === "GED" ? "GED" : cabecalho;
  const problemas = [];
  const v = {};
  const entrada = (pos, valor) => ({ v: valor, i: pos, f: pos + 1 });
  if (tokens[1] !== undefined) v.DEV_ID = entrada(1, tokens[1]);

  if (tipo === "CID") {
    // CID não tem máscara: DEV_ID;MODEL;SW_VER;DATE;TIME;LAT;LON;ICCID
    ["MODEL", "SW_VER", "DATE", "TIME", "LAT", "LON", "ICCID"].forEach((chave, n) => {
      if (tokens[n + 2] !== undefined) v[chave] = entrada(n + 2, chave === "ICCID" ? tokens[n + 2] : stConverter("normal", chave, tokens[n + 2]));
    });
  } else if (tipo === "MNT") {
    ["SW_VER", "DATE", "TIME", "PROF_VER", "PHONE", "ANT", "BAT"].forEach((chave, n) => {
      if (tokens[n + 2] !== undefined) v[chave] = entrada(n + 2, tokens[n + 2]);
    });
  } else if (ST_CAMPOS_POR_TIPO[tipo]) {
    let pos = 2;
    // REPORT_MAP pode ser omitido pela configuração: aí não dá para saber quais campos vieram.
    if (!/^[0-9A-F]{6}$/i.test(tokens[2] || "") || !(parseInt(tokens[2], 16) & 1)) {
      problemas.push("REPORT_MAP não veio na string (opção \"map removido\"); sem ele não dá para saber quais campos foram enviados");
    } else {
      const mapa = parseInt(tokens[2], 16);
      pos = 3;
      const defs = [...ST_CAMPOS_BASE, ...ST_CAMPOS_POR_TIPO[tipo]];
      defs.forEach(([bit, chave]) => {
        if (!(mapa & (1 << bit)) || pos >= tokens.length) return;
        v[chave] = entrada(pos, stConverter("normal", chave, tokens[pos]));
        pos++;
      });
      const bitsEsperados = defs.filter(([bit]) => mapa & (1 << bit)).length;
      if (pos - 3 < bitsEsperados) problemas.push(`faltam campos: o REPORT_MAP indica ${bitsEsperados}, vieram ${pos - 3}`);
      // ASSIGN_MAP (bit 23): cada bit ligado = mais um valor no fim.
      if (v.ASSIGN_MAP) {
        v.ASSIGNS = [];
        for (let bit = 0; bit < 31; bit++) {
          if (!(v.ASSIGN_MAP.v & (1 << bit)) || pos >= tokens.length) continue;
          v.ASSIGNS.push({ nome: stAssignSlot(bit).nome, v: tokens[pos], i: pos, f: pos + 1 });
          pos++;
        }
      }
      if (pos < tokens.length) {
        const sobra = tokens.slice(pos);
        v.ASSIGNS = (v.ASSIGNS || []).concat(sobra.map((t, n) => ({ nome: `extra ${n + 1}`, v: t, i: pos + n, f: pos + n + 1 })));
        if (!v.ASSIGN_MAP) problemas.push("há campos depois do fim do relatório (ASSIGNs com ASSIGN_MAP omitido?)");
      }
    }
  }
  return stResultado(tipo, comAck, "normal", v, tokens, ";", problemas, { bruto: tokens[0], i: 0, f: 1 });
}

