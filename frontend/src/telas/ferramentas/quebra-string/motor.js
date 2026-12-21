// Motor do Quebra-String: decodificadores de pacote de rastreador (GT06/CRX,
// X3Tech, E3, J-R12, Suntech, ST310U/ST340UR, RST, MT2000, Teltonika).
// Cópia literal do antigo static/js/quebra-string.js + quebra-string-suntech.js
// (2026-12-21), só com os exports no fim; os tipos estão em motor.d.ts.
// Fica em JS de propósito: são ~3.800 linhas de regra de protocolo já
// conferidas, e reescrever em TS arriscaria mudar a decodificação.
// Protocolo novo: parser aqui, perfil em QUEBRA_STRING_PERFIS, nome em
// QUEBRA_STRING_PERFIL_NOME (QuebraString.tsx), opção no select e a lista
// "Equipamentos disponíveis" (QuebraString.tsx).

// Cópia de formatarDataBR/formatarHoraBR do static/js/nucleo.js (globais que
// os parsers usavam).
function formatarDataBR(d) {
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

function formatarHoraBR(d) {
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mi = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mi}:${ss}`;
}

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


// --- Suntech Zip (hex) ---
function parseSuntechZip(bytes) {
  const tipo = ST_ZIP_HDR[bytes[0]];
  const comAck = /^9|^EA$/.test(bytes[0]) && tipo !== "ACK";
  const problemas = [];
  const v = {};
  const ler = (pos, qtd) => bytes.slice(pos, pos + qtd).join("");

  if (bytes.length >= 3) {
    const declarado = hexParaInt(ler(1, 2));
    if (bytes.length - 3 !== declarado) problemas.push(`PKT_LEN declara ${declarado} bytes após o cabeçalho, vieram ${bytes.length - 3}`);
  }
  if (bytes.length >= 8) v.DEV_ID = { v: ler(3, 5), i: 3, f: 8 };

  let pos = 8;
  const pegar = (chave, qtd) => {
    if (pos + qtd > bytes.length) {
      problemas.push(`o pacote termina antes do campo ${chave}`);
      return false;
    }
    v[chave] = { v: stConverter("zip", chave, ler(pos, qtd)), i: pos, f: pos + qtd };
    pos += qtd;
    return true;
  };

  if (tipo === "CID") {
    [["MODEL", 1], ["SW_VER", 3], ["DATE", 3], ["TIME", 3], ["LAT", 4], ["LON", 4]].every(([c, q]) => pegar(c, q));
    if (pos + 10 <= bytes.length) {
      v.ICCID = { v: ler(pos, 10), i: pos, f: pos + 10 };
      pos += 10;
    }
  } else if (ST_CAMPOS_POR_TIPO[tipo] && bytes.length >= 11) {
    const mapa = hexParaInt(ler(8, 3));
    v.REPORT_MAP = { v: ler(8, 3), i: 8, f: 11 };
    pos = 11;
    for (const [bit, chave, tamanho] of [...ST_CAMPOS_BASE, ...ST_CAMPOS_POR_TIPO[tipo]]) {
      if (!(mapa & (1 << bit))) continue;
      let qtd = tamanho;
      if (tamanho === "alertData") qtd = v.ALERT_MOD ? v.ALERT_MOD.v.tamanho : 0;
      if (tamanho === "len") qtd = v.LEN ? v.LEN.v : 0;
      if (qtd === 0) continue;
      if (!pegar(chave, qtd)) break;
    }
    if (v.ASSIGN_MAP) {
      v.ASSIGNS = [];
      for (let bit = 0; bit < 31; bit++) {
        if (!(v.ASSIGN_MAP.v & (1 << bit))) continue;
        const { nome, tamanho } = stAssignSlot(bit);
        if (pos + tamanho > bytes.length) {
          problemas.push(`o pacote termina antes de ${nome}`);
          break;
        }
        v.ASSIGNS.push({ nome, v: ler(pos, tamanho), i: pos, f: pos + tamanho });
        pos += tamanho;
      }
    }
    if (v.DATA && v.CHK_SUM) {
      const soma = (v.DATA.v.match(/../g) || []).reduce((s, h) => s + hexParaInt(h), 0) & 0xff;
      if (soma !== v.CHK_SUM.v) problemas.push(`checksum dos dados não confere (calculado ${soma.toString(16).toUpperCase()})`);
    }
    if (pos < bytes.length) {
      problemas.push(
        `${bytes.length - pos} byte(s) sobrando no fim (REPORT_MAP/ASSIGN_MAP omitidos pela configuração ou campo fora do manual)`
      );
    }
  } else {
    pos = bytes.length;
  }
  return stResultado(tipo || bytes[0], comAck, "zip", v, bytes, "", problemas, { bruto: bytes[0], i: 0, f: 1 });
}

// ST310U uses the older ST300 report framing, distinct from Suntech Universal.
const ST310U_RELATORIOS = {
  STT: ["Status (posição periódica)", "10"],
  EMG: ["Emergência", "11"],
  EVT: ["Evento de entrada", "12"],
  ALT: ["Alerta", "13"],
  ALV: ["Keep-alive", "14"],
  UEX: ["Dados RS232 externos", "16"],
  HTE: ["Relatório de viagem", "1B"],
};

const ST310U_EMERGENCIAS = {
  1: "Botão de pânico",
  2: "Trava de estacionamento",
  3: "Alimentação principal removida",
  5: "Antifurto",
  6: "Porta antifurto",
  7: "Movimento",
  8: "Choque antifurto",
};

const ST310U_EVENTOS = {
  1: "Entrada 1 aterrada",
  2: "Entrada 1 aberta",
  3: "Entrada 2 aterrada",
  4: "Entrada 2 aberta",
  5: "Entrada 3 aterrada",
  6: "Entrada 3 aberta",
};

const ST310U_ALERTAS = {
  1: "Início de excesso de velocidade",
  2: "Fim de excesso de velocidade",
  3: "Antena GPS desconectada",
  4: "Antena GPS reconectada",
  5: "Saída de cerca",
  6: "Entrada em cerca",
  8: "Antena GPS em curto",
  9: "Entrada em modo deep sleep",
  10: "Saída do modo deep sleep",
  13: "Erro na bateria interna",
  14: "Bateria do veículo muito baixa",
  15: "Choque",
  16: "Colisão",
  40: "Alimentação principal conectada",
  41: "Alimentação principal desconectada",
  44: "Bateria interna conectada",
  45: "Bateria interna desconectada",
  46: "Aceleração brusca (DPA)",
  47: "Frenagem brusca (DPA)",
  48: "Curva brusca (DPA)",
  50: "Jammer detectado",
  59: "iButton inserido",
  60: "iButton removido",
  61: "Ignição ligada sem movimento",
  62: "Parada acima do tempo configurado",
  63: "Ponto morto",
  64: "Excesso de RPM",
  65: "Calibração automática de RPM concluída",
  66: "Calibração automática de odômetro concluída",
  67: "Calibração de odômetro em segunda marcha concluída",
  68: "Calibração automática DPA concluída",
  70: "Excesso de velocidade durante chuva",
  71: "Velocidade abaixo do limite durante chuva",
  72: "Velocidade abaixo do limite após a chuva",
  73: "Excesso de velocidade dentro da cerca",
  74: "Velocidade abaixo do limite dentro da cerca",
};

function st310uNumero(valor) {
  const numero = Number(valor);
  return Number.isFinite(numero) ? formatarNumeroBR(numero, 3) : String(valor);
}

function st310uBcd(byteHex) {
  const alto = parseInt(byteHex[0], 16);
  const baixo = parseInt(byteHex[1], 16);
  return alto <= 9 && baixo <= 9 ? alto * 10 + baixo : null;
}

function st310uBcdTexto(bytes) {
  const digitos = bytes.map((byte) => byte.toUpperCase());
  if (digitos.some((byte) => !/^[0-9A-F]{2}$/.test(byte) || st310uBcd(byte) === null)) return null;
  return digitos.join("");
}

function st310uFirmwareZip(hex) {
  const versao = hexParaInt(hex);
  const letra = versao >> 12;
  const numero = versao & 0x0fff;
  return `${letra ? String.fromCharCode(64 + letra) : ""}${letra ? "." : ""}${numero}`;
}

function st310uSetCampo(campos, bytes, separador, chave, campo, final) {
  if (!campo) return;
  campos[chave] = {
    bruto: bytes.slice(campo.i, campo.f).join(separador),
    final,
    inicioByte: campo.i,
    fimByte: campo.f,
  };
}

function st310uMontarCampos(v, tipo, formato, bytes, separador, modeloRastreador = "ST310U") {
  const campos = {};
  const formatoZip = formato.toLowerCase() === "zip";
  const adicionar = (chave, campo, final) => st310uSetCampo(campos, bytes, separador, chave, campo, final);
  const numero = (chave) => (v[chave] ? Number(v[chave].v) : undefined);
  const texto = (chave) => (v[chave] ? String(v[chave].v) : undefined);
  const descricaoTipo = ST310U_RELATORIOS[tipo][0];
  const modelo = texto("MODEL");
  const modeloNumero = modelo === undefined ? undefined : Number(modelo);
  const nomeModelo = modeloRastreador === "ST340UR"
    ? "ST340UR"
    : modeloNumero === 7 ? "ST310U" : modelo === undefined ? "ST310U" : `ST300 (modelo ${modelo})`;
  const marcador = v.HDR;

  adicionar("possivelRastreador", marcador, `Suntech ${nomeModelo} — protocolo ST300, formato ${formato}`);
  adicionar("tipoPacote", marcador, descricaoTipo);
  adicionar("idImei", v.DEV_ID, texto("DEV_ID"));
  adicionar("firmware", v.SW_VER, texto("SW_VER"));
  adicionar("contador", v.MSG_NUM, texto("MSG_NUM"));

  if (v.DATE && v.TIME) {
    const dataHora = stDataHora(texto("DATE"), texto("TIME"));
    adicionar("data", v.DATE, dataHora.data);
    adicionar("hora", v.TIME, `${dataHora.hora} (Brasília, convertido do UTC do GPS)`);
  } else if (v.DATE) {
    adicionar("data", v.DATE, texto("DATE"));
  }

  if (v.LAT) adicionar("latitude", v.LAT, Number.isFinite(Number(v.LAT.v)) ? formatarCoordenada(Number(v.LAT.v)) : "Coordenada inválida");
  if (v.LON) adicionar("longitude", v.LON, Number.isFinite(Number(v.LON.v)) ? formatarCoordenada(Number(v.LON.v)) : "Coordenada inválida");
  if (v.SPD) adicionar("velocidade", v.SPD, `${st310uNumero(v.SPD.v)} km/h`);
  if (v.CRS) adicionar("curso", v.CRS, `${st310uNumero(v.CRS.v)}°`);
  adicionar("gpsFixo", v.FIX, Number(v.FIX && v.FIX.v) ? "GPS fixado" : "GPS não fixado");
  adicionar("satelites", v.SATT, texto("SATT"));
  adicionar("modo", v.MODE, ({ 1: "Estacionado", 2: "Dirigindo", 4: "Por distância", 5: "Por ângulo" })[numero("MODE")] || (v.MODE && `Desconhecido (${v.MODE.v})`));
  adicionar("motivoEnvio", v.MSG_TYPE, ({ 0: "Armazenado na memória", 1: "Tempo real" })[numero("MSG_TYPE")] || (v.MSG_TYPE && `Desconhecido (${v.MSG_TYPE.v})`));
  adicionar("backup", v.MSG_TYPE, ({ 0: "Sim (armazenado na memória)", 1: "Não (tempo real)" })[numero("MSG_TYPE")]);
  adicionar("motorista", v.DID, texto("DID") && `iButton ${texto("DID")}`);
  adicionar("statusExtra", v.DID_REG, ({ 0: "iButton não registrado", 1: "iButton registrado" })[numero("DID_REG")]);
  adicionar("rpm", v.RPM, `${texto("RPM")} RPM`);
  adicionar("limiteVelocidade", v.SET_SPD, `${texto("SET_SPD")} km/h`);
  adicionar("velocidadeMaxima", v.MAX_SPD, `${texto("MAX_SPD")} km/h`);
  adicionar("cercaId", v.GEO_ID, `Cerca ${texto("GEO_ID")}`);
  adicionar("forcaDpa", v.FORCE, `${texto("FORCE")} x/256 G`);
  adicionar("gpsStatus", v.GPS_ON_OFF, ({ 0: "GPS desligado", 1: "GPS ligado" })[numero("GPS_ON_OFF")]);
  adicionar("mensagemTransparente", v.DATA, texto("DATA"));
  adicionar("tensao", v.PWR_VOLT, `${texto("PWR_VOLT")} V (alimentação principal)`);
  adicionar("bateria", v.BCK_VOLT, `${texto("BCK_VOLT")} V (bateria interna)`);
  adicionar("odometro", v.DIST, `${texto("DIST")} m (${st310uNumero(Number(v.DIST && v.DIST.v) / 1000)} km)`);
  adicionar("horimetro", v.H_METER, `${texto("H_METER")} h`);

  if (v.RX_LVL) {
    const nivel = texto("RX_LVL");
    adicionar("sinalGsm", v.RX_LVL, `${nivel}${nivel.startsWith("-") ? " dBm" : ""}`);
  }

  const camposLbs = [v.CELL, v.CELL_ID, v.MCC, v.MNC, v.LAC, v.TM_ADV].filter(Boolean);
  if (camposLbs.length) {
    const i = Math.min(...camposLbs.map((campo) => campo.i));
    const f = Math.max(...camposLbs.map((campo) => campo.f));
    const partes = [
      v.CELL && `Cell ${v.CELL.v}`,
      v.CELL_ID && `Cell ID ${v.CELL_ID.v}`,
      v.MCC && `MCC ${v.MCC.v}`,
      v.MNC && `MNC ${v.MNC.v}`,
      v.LAC && `LAC ${v.LAC.v}`,
      v.TM_ADV && `Timing Advance ${v.TM_ADV.v}`,
    ].filter(Boolean);
    campos.lbs = { bruto: bytes.slice(i, f).join(separador), final: partes.join(", "), inicioByte: i, fimByte: f };
  }

  if (v.IO) {
    const io = formatoZip ? Number(v.IO.v) : null;
    const valorIo = (bit, posicao) => (formatoZip ? (io & (1 << bit) ? "1" : "0") : String(v.IO.v)[posicao]);
    const estadoEntrada = (n) => (n === "1" ? "Ativa (aterrada)" : "Inativa (aberta)");
    const estadoSaida = (n) => (n === "1" ? "Ativa" : "Inativa");
    const entrada = (n, bit) => valorIo(bit, n);
    adicionar("ignicao", v.IO, entrada(0, 0) === "1" ? "Ligada" : "Desligada");
    adicionar("entrada1", v.IO, estadoEntrada(entrada(1, 1)));
    adicionar("entrada2", v.IO, estadoEntrada(entrada(2, 2)));
    if (modeloRastreador !== "ST340UR") adicionar("entrada3", v.IO, estadoEntrada(entrada(3, 3)));
    adicionar("saida1", v.IO, estadoSaida(entrada(4, 4)));
    if (modeloRastreador !== "ST340UR") adicionar("saida2", v.IO, estadoSaida(entrada(5, 5)));
    const entradasAtivas = (modeloRastreador === "ST340UR" ? [1, 2] : [1, 2, 3])
      .filter((n) => entrada(n, n) === "1").map((n) => `Input ${n}`);
    const saidasAtivas = (modeloRastreador === "ST340UR" ? [4] : [4, 5])
      .filter((n) => entrada(n, n) === "1").map((n) => `Output ${n - 3}`);
    adicionar("entradas", v.IO, entradasAtivas.length ? `Aterradas: ${entradasAtivas.join(", ")}` : "Todas abertas");
    adicionar("saidas", v.IO, saidasAtivas.length ? `Ativas: ${saidasAtivas.join(", ")}` : "Todas inativas");
  }

  if (v.EMG_ID) adicionar("alarme", v.EMG_ID, ST310U_EMERGENCIAS[numero("EMG_ID")] || `Emergência desconhecida (${v.EMG_ID.v})`);
  if (v.ALERT_ID) adicionar("alarme", v.ALERT_ID, ST310U_ALERTAS[numero("ALERT_ID")] || `Alerta desconhecido (${v.ALERT_ID.v})`);
  if (v.EVT_ID) adicionar("evento", v.EVT_ID, ST310U_EVENTOS[numero("EVT_ID")] || `Evento desconhecido (${v.EVT_ID.v})`);
  return campos;
}

function st300TextoPareceIButton(valor) {
  return typeof valor === "string" && /^[0-9A-F]{14}$/i.test(valor);
}

function st300LerOpcionaisTexto(tokens, inicio, guardar, problemas, temForcaDpa = false) {
  let pos = inicio;
  const restantes = tokens.length - pos - (temForcaDpa ? 1 : 0);
  const pareceRede = (valor) => typeof valor === "string" && /^[0-9A-F]{10}$/i.test(valor);

  if (restantes >= 6 && pareceRede(tokens[pos])) {
    ["CELL_ID", "MCC", "MNC", "RX_LVL", "LAC", "TM_ADV", "GPS_ON_OFF"]
      .slice(0, Math.min(restantes, 7))
      .forEach((chave, n) => guardar(chave, pos + n, ["MCC", "MNC", "RX_LVL", "TM_ADV", "GPS_ON_OFF"].includes(chave) ? Number : undefined));
    if (restantes < 7) problemas.push("campos opcionais de localização celular incompletos");
    return pos + restantes;
  }

  if (restantes >= 3 && /^[01]$/.test(tokens[pos + 2]) &&
      Number.isFinite(Number(tokens[pos])) && Number.isFinite(Number(tokens[pos + 1]))) {
    guardar("H_METER", pos, Number);
    guardar("BCK_VOLT", pos + 1, Number);
    guardar("MSG_TYPE", pos + 2, Number);
    pos += 3;
  } else if (restantes > 0 && !st300TextoPareceIButton(tokens[pos])) {
    problemas.push("campos opcionais H_METER/BCK_VOLT/MSG_TYPE incompletos ou inválidos");
    return pos;
  }

  if (st300TextoPareceIButton(tokens[pos]) && /^[01]$/.test(tokens[pos + 1] || "")) {
    guardar("DID", pos);
    guardar("DID_REG", pos + 1, Number);
    pos += 2;
  } else if (/^\d{1,5}$/.test(tokens[pos] || "") &&
      st300TextoPareceIButton(tokens[pos + 1]) && /^[01]$/.test(tokens[pos + 2] || "")) {
    guardar("RPM", pos, Number);
    guardar("DID", pos + 1);
    guardar("DID_REG", pos + 2, Number);
    pos += 3;
  }

  const restantesRede = tokens.length - pos - (temForcaDpa ? 1 : 0);
  if (restantesRede >= 6 && pareceRede(tokens[pos])) {
    ["CELL_ID", "MCC", "MNC", "RX_LVL", "LAC", "TM_ADV", "GPS_ON_OFF"]
      .slice(0, Math.min(restantesRede, 7))
      .forEach((chave, n) => guardar(chave, pos + n, ["MCC", "MNC", "RX_LVL", "TM_ADV", "GPS_ON_OFF"].includes(chave) ? Number : undefined));
    if (restantesRede < 7) problemas.push("campos opcionais de localização celular incompletos");
  } else if (restantesRede > 0) {
    problemas.push("campos opcionais de localização celular incompletos");
  }
  return pos + restantesRede;
}

function st300LerDetalhesAlertaTexto(tokens, guardar) {
  const alerta = Number(tokens[16]);
  if ([1, 2, 70, 71, 72].includes(alerta) && tokens.length >= 19) {
    guardar("SET_SPD", 17, Number);
    guardar("MAX_SPD", 18, Number);
    return 2;
  }
  if ([73, 74].includes(alerta) && tokens.length >= 20) {
    guardar("GEO_ID", 17);
    guardar("SET_SPD", 18, Number);
    guardar("MAX_SPD", 19, Number);
    return 3;
  }
  return 0;
}

function parseST310UTexto(texto, modeloRastreador = "ST310U") {
  let tokens = texto.replace(/[\r\n]+$/, "").split(";").map((token) => token.trim());
  const tipo = tokens[0].toUpperCase().slice("ST300".length);
  if (!Object.prototype.hasOwnProperty.call(ST310U_RELATORIOS, tipo)) {
    return {
      campos: {},
      bytes: tokens,
      aviso: `Cabeçalho ST300 não reconhecido: ${tokens[0] || "(vazio)"}.`,
      separador: ";",
      perfil: modeloRastreador,
    };
  }
  const problemas = [];
  const v = {};
  const guardar = (chave, indice, conversor = (valor) => valor) => {
    if (tokens[indice] !== undefined) v[chave] = { v: conversor(tokens[indice]), i: indice, f: indice + 1 };
  };
  const mapaBase = [
    ["DEV_ID", 1], ["MODEL", 2], ["SW_VER", 3], ["DATE", 4], ["TIME", 5], ["CELL", 6],
    ["LAT", 7, Number], ["LON", 8, Number], ["SPD", 9, Number], ["CRS", 10, Number],
    ["SATT", 11], ["FIX", 12], ["DIST", 13, Number], ["PWR_VOLT", 14, Number], ["IO", 15],
  ];
  v.HDR = { v: tokens[0], i: 0, f: 1 };
  for (const [chave, indice, conversor] of mapaBase) guardar(chave, indice, conversor);

  const indiceEvento = tipo === "STT" ? undefined : 16;
  if (tipo === "STT") {
    guardar("MODE", 16);
    guardar("MSG_NUM", 17);
    st300LerOpcionaisTexto(tokens, 18, guardar, problemas);
  } else if (tipo === "UEX" && modeloRastreador === "ST340UR") {
    let inicio = 0;
    for (let i = 0; i < 16; i++) inicio = texto.indexOf(";", inicio) + 1;
    const fimLen = texto.indexOf(";", inicio);
    const comprimento = Number(texto.slice(inicio, fimLen));
    const inicioData = fimLen + 1;
    const fimData = inicioData + comprimento;
    const separadorData = texto[fimData];
    if (!Number.isInteger(comprimento) || comprimento < 0 || comprimento > 500 || separadorData !== ";") {
      problemas.push("LEN/DATA inválidos ou incompletos no relatório UEX");
    } else {
      const dados = texto.slice(inicioData, fimData);
      const restantes = texto.slice(fimData + 1).split(";");
      tokens = tokens.slice(0, 16).concat([String(comprimento), dados], restantes);
      guardar("LEN", 16, Number);
      guardar("DATA", 17);
      guardar("CHK_SUM", 18);
      guardar("H_METER", 19, Number);
      guardar("BCK_VOLT", 20, Number);
      guardar("MSG_TYPE", 21, Number);
      if (tokens.length >= 24) {
        guardar("DID", 22);
        guardar("DID_REG", 23, Number);
      }
      if (tokens.length >= 31) {
        ["CELL_ID", "MCC", "MNC", "RX_LVL", "LAC", "TM_ADV", "GPS_ON_OFF"]
          .forEach((chave, n) => guardar(chave, 24 + n, chave === "CELL_ID" || chave === "LAC" ? undefined : Number));
      }
      const soma = [...dados].reduce((total, caractere) => total + caractere.charCodeAt(0), 0) & 0xff;
      if (tokens[18] && Number.parseInt(tokens[18], 16) !== soma) problemas.push("CHK_SUM não confere com a soma dos bytes de DATA");
    }
  } else if (tipo !== "ALV") {
    guardar(tipo === "EMG" ? "EMG_ID" : tipo === "EVT" ? "EVT_ID" : "ALERT_ID", indiceEvento);
    const camposAlerta = tipo === "ALT" ? st300LerDetalhesAlertaTexto(tokens, guardar) : 0;
    const temForcaDpa = tipo === "ALT" && [46, 47, 48].includes(Number(v.ALERT_ID && v.ALERT_ID.v));
    const fimOpcionais = st300LerOpcionaisTexto(tokens, 17 + camposAlerta, guardar, problemas, temForcaDpa);
    if (temForcaDpa && tokens[fimOpcionais] !== undefined) guardar("FORCE", fimOpcionais, Number);
  }

  const minimo = tipo === "ALV" ? 2 : tipo === "STT" ? 18 : tipo === "UEX" ? 22 : 17;
  if (tokens.length < minimo) problemas.push(`pacote incompleto: esperados ao menos ${minimo} campos, recebidos ${tokens.length}`);
  const maximo = tipo === "STT" ? 31 : tipo === "ALV" ? 2 : tipo === "UEX" ? 31 : tipo === "ALT" ? 33 : 30;
  if (tokens.length > maximo) problemas.push("há campos extras após o fim do relatório");
  if (v.IO && !/^[01]{6}$/.test(String(v.IO.v))) problemas.push("campo I/O deve conter 6 bits");
  for (const chave of ["LAT", "LON", "SPD", "CRS"]) {
    if (v[chave] && !Number.isFinite(v[chave].v)) problemas.push(`campo ${chave} não é numérico`);
  }
  for (const chave of ["DIST", "PWR_VOLT", "H_METER", "BCK_VOLT"]) {
    if (v[chave] && !Number.isFinite(Number(v[chave].v))) problemas.push(`campo ${chave} não é numérico`);
  }
  if (tipo !== "ALV" && v.DATE && !/^\d{8}$/.test(String(v.DATE.v))) problemas.push("data fora do formato AAAAMMDD");
  if (tipo !== "ALV" && v.TIME && !/^\d{2}:\d{2}:\d{2}$/.test(String(v.TIME.v))) problemas.push("hora fora do formato HH:MM:SS");

  const bytes = tokens.slice();
  return {
    campos: st310uMontarCampos(v, tipo, "texto", bytes, ";", modeloRastreador),
    bytes,
    aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "",
    separador: ";",
    perfil: modeloRastreador,
  };
}

function parseST310UZip(bytes, modeloRastreador = "ST310U") {
  const tipoNome = Object.keys(ST310U_RELATORIOS).find((chave) => ST310U_RELATORIOS[chave][1] === bytes[3]);
  const problemas = [];
  const v = {};
  let pos = 3;
  let tamanhoDeclarado = null;
  const limite = bytes[bytes.length - 1] === "03" ? bytes.length - 1 : bytes.length;
  const ler = (inicio, fim) => bytes.slice(inicio, fim).join("");
  const pegar = (chave, tamanho, conversor = (bruto) => bruto) => {
    const inicio = pos;
    pos += tamanho;
    if (pos > limite) {
      problemas.push(`o pacote termina antes do campo ${chave}`);
      return;
    }
    const bruto = ler(inicio, pos);
    v[chave] = { v: conversor(bruto), i: inicio, f: pos };
  };
  const lerBCD = (hex) => st310uBcd(hex);
  const bcdHexTexto = (hex) => st310uBcdTexto((hex.match(/../g) || [])) || hex;
  const inteiro = (hex) => hexParaInt(hex);
  const bcdDecimal3 = (hex) => {
    const valor = hexParaInt(hex.slice(0, 4));
    const fracao = lerBCD(hex.slice(4, 6));
    return fracao === null ? Number.NaN : valor + fracao / 100;
  };
  const signed16 = (hex) => {
    const valor = hexParaInt(hex);
    return valor & 0x8000 ? valor - 0x10000 : valor;
  };
  const ascii = (hex) => (hex.match(/../g) || [])
    .map((byte) => Number.parseInt(byte, 16))
    .filter((byte) => byte !== 0)
    .map((byte) => String.fromCharCode(byte))
    .join("");

  v.HDR = { v: bytes[3], i: 3, f: 4 };
  if (!tipoNome) return { campos: {}, bytes, aviso: "Pacote ST300 Zip não reconhecido.", perfil: modeloRastreador };
  if (bytes.length < 4) problemas.push("pacote incompleto: faltam cabeçalho ou comprimento");
  if (bytes[0] !== "02") problemas.push("STX inválido (esperado 0x02)");
  if (bytes[bytes.length - 1] !== "03") problemas.push("ETX ausente ou inválido (esperado 0x03)");
  if (bytes.length >= 3) {
    tamanhoDeclarado = hexParaInt(ler(1, 3));
  }

  pos = 4;
  pegar("DEV_ID", 5, (hex) => {
    const bcd = st310uBcdTexto(hex.match(/../g) || []);
    return bcd ? bcd.slice(0, 9) : hex;
  });
  if (tipoNome === "ALV") {
    if (pos < limite) problemas.push(`${limite - pos} byte(s) inesperado(s) após o ID do keep-alive`);
  } else {
    pegar("MODEL", 1, inteiro);
    pegar("SW_VER", 2, st310uFirmwareZip);
    pegar("DATE_TIME", 6, bcdHexTexto);
    if (v.DATE_TIME && v.DATE_TIME.v.length === 12) {
      const data = `20${v.DATE_TIME.v.slice(0, 2)}${v.DATE_TIME.v.slice(2, 4)}${v.DATE_TIME.v.slice(4, 6)}`;
      const hora = `${v.DATE_TIME.v.slice(6, 8)}:${v.DATE_TIME.v.slice(8, 10)}:${v.DATE_TIME.v.slice(10, 12)}`;
      v.DATE = { v: data, i: v.DATE_TIME.i, f: v.DATE_TIME.f };
      v.TIME = { v: hora, i: v.DATE_TIME.i, f: v.DATE_TIME.f };
    } else if (v.DATE_TIME) {
      problemas.push("DATE_TIME contém bytes BCD inválidos");
    }
    pegar("CELL", 3, (hex) => hex);
    pegar("LAT", 4, (hex) => hex);
    pegar("LON", 4, (hex) => hex);
    const latitudeBruta = v.LAT;
    const longitudeBruta = v.LON;
    pegar("SPD", 3, bcdDecimal3);
    pegar("CRS", 3, bcdDecimal3);
    pegar("SATT_FIX", 1, inteiro);
    if (latitudeBruta) {
      const bytesHex = latitudeBruta.v.match(/../g);
      const fracao = st310uBcdTexto(bytesHex.slice(1));
      const sinal = hexParaInt(v.SATT_FIX && v.SATT_FIX.v || "0") & 0x40 ? -1 : 1;
      v.LAT.v = fracao === null ? Number.NaN : sinal * (hexParaInt(bytesHex[0]) + Number(`0.${fracao}`));
    }
    if (longitudeBruta) {
      const bytesHex = longitudeBruta.v.match(/../g);
      const fracao = st310uBcdTexto(bytesHex.slice(1));
      const sinal = hexParaInt(v.SATT_FIX && v.SATT_FIX.v || "0") & 0x20 ? -1 : 1;
      v.LON.v = fracao === null ? Number.NaN : sinal * (hexParaInt(bytesHex[0]) + Number(`0.${fracao}`));
    }
    pegar("DIST", 4, inteiro);
    pegar("PWR_VOLT", 2, (hex) => {
      const volts = lerBCD(hex.slice(2, 4));
      return volts === null ? Number.NaN : hexParaInt(hex.slice(0, 2)) + volts / 100;
    });
    pegar("IO", 1, inteiro);
    if (tipoNome === "STT") {
      pegar("MODE", 1, inteiro);
      pegar("MSG_NUM", 2, inteiro);
    } else if (tipoNome === "UEX") {
      pegar("LEN", 2, inteiro);
      if (v.LEN && v.LEN.v <= 500) {
        pegar("DATA", v.LEN.v, (hex) => String.fromCharCode(...(hex.match(/../g) || []).map((byte) => Number.parseInt(byte, 16))));
      } else if (v.LEN) {
        problemas.push("LEN excede o limite de 500 bytes");
      }
      pegar("CHK_SUM", 1, inteiro);
    } else {
      pegar(tipoNome === "EMG" ? "EMG_ID" : tipoNome === "EVT" ? "EVT_ID" : "ALERT_ID", 1, inteiro);
    }
    if (tipoNome === "ALT") {
      const alerta = Number(v.ALERT_ID && v.ALERT_ID.v);
      const comprimentoSemDetalhes = [
        pos + 7 - 3,
        pos + 8 - 3,
        pos + 15 - 3,
        pos + 17 - 3,
        pos + 18 - 3,
      ];
      const pacoteSemDetalhes = tamanhoDeclarado !== null &&
        tamanhoDeclarado !== bytes.length - 4 &&
        comprimentoSemDetalhes.includes(tamanhoDeclarado);
      if ([1, 2, 70, 71, 72].includes(alerta) && limite - pos >= 6 && !pacoteSemDetalhes) {
        pegar("SET_SPD", 3, bcdDecimal3);
        pegar("MAX_SPD", 3, bcdDecimal3);
      } else if ([73, 74].includes(alerta) && limite - pos >= 8 && !pacoteSemDetalhes) {
        pegar("GEO_ID", 2, inteiro);
        pegar("SET_SPD", 3, bcdDecimal3);
        pegar("MAX_SPD", 3, bcdDecimal3);
      }
    }

    const bytesOpcionais = limite - pos;
    const alertaDpa = tipoNome === "ALT" && [46, 47, 48].includes(Number(v.ALERT_ID && v.ALERT_ID.v));
    const forcaSemLbs = alertaDpa && bytesOpcionais === 4;
    const lerForca = (hex) => {
      const fracao = st310uBcdTexto((hex.match(/../g) || []).slice(1));
      return fracao === null ? Number.NaN : hexParaInt(hex.slice(0, 2)) + Number(`0.${fracao}`);
    };
    if (forcaSemLbs) pegar("FORCE", 4, lerForca);
    const pareceLbsModerno = (inicio) => limite - inicio >= 19 &&
      bytes.slice(inicio + 5, inicio + 13).every((byte) => byte && /^[0-9A-F]{2}$/.test(byte) &&
        Number.parseInt(byte, 16) >= 0x30 && Number.parseInt(byte, 16) <= 0x39);
    const lbsSemHmeter = forcaSemLbs || pareceLbsModerno(pos) ||
      (modeloRastreador === "ST340UR" && bytesOpcionais === 10);
    if (!lbsSemHmeter && bytesOpcionais >= 7) {
      pegar("H_METER", 4, inteiro);
      pegar("BCK_VOLT", 2, (hex) => {
        const volts = lerBCD(hex.slice(2, 4));
        return volts === null ? Number.NaN : hexParaInt(hex.slice(0, 2)) + volts / 100;
      });
      pegar("MSG_TYPE", 1, inteiro);
    } else if (!lbsSemHmeter && bytesOpcionais > 0) {
      problemas.push("campos opcionais H_METER/BCK_VOLT/MSG_TYPE incompletos");
    }

    let bytesDepoisStatus = limite - pos;
    const flagDid = (indice) => ["00", "01"].includes(bytes[indice]);
    const tamanhosRedeOpcional = [0, 4, 10, 14, 19, 23];
    if (bytesDepoisStatus >= 10 && flagDid(pos + 9) && modeloRastreador !== "ST340UR" &&
        tamanhosRedeOpcional.includes(bytesDepoisStatus - 10)) {
      pegar("RPM", 2, inteiro);
      pegar("DID", 7, bcdHexTexto);
      pegar("DID_REG", 1, inteiro);
    } else if (bytesDepoisStatus >= 8 && flagDid(pos + 7) &&
        tamanhosRedeOpcional.includes(bytesDepoisStatus - 8)) {
      pegar("DID", 7, bcdHexTexto);
      pegar("DID_REG", 1, inteiro);
    }

    bytesDepoisStatus = limite - pos;
    if (bytesDepoisStatus >= 19) {
      pegar("CELL_ID", 5, (hex) => hex);
      pegar("MCC", 4, ascii);
      pegar("MNC", 4, ascii);
      pegar("RX_LVL", 2, signed16);
      pegar("LAC", 2, (hex) => hex);
      pegar("TM_ADV", 1, inteiro);
      pegar("GPS_ON_OFF", 1, inteiro);
    } else if (bytesDepoisStatus >= 10) {
      pegar("CELL_ID", 2, (hex) => hex);
      pegar("MCC", 2, (hex) => hexParaInt(hex));
      pegar("MNC", 1, inteiro);
      pegar("RX_LVL", 2, signed16);
      pegar("LAC", 2, (hex) => hex);
      pegar("TM_ADV", 1, inteiro);
    } else if (bytesDepoisStatus > 0 && !(alertaDpa && bytesDepoisStatus === 4)) {
      problemas.push("campos opcionais de localização celular incompletos");
    }

    if (alertaDpa && !v.FORCE && limite - pos >= 4) {
      pegar("FORCE", 4, lerForca);
    }
    if (tipoNome === "UEX" && v.DATA && v.CHK_SUM) {
      const soma = [...String(v.DATA.v)].reduce((total, caractere) => total + caractere.charCodeAt(0), 0) & 0xff;
      if (soma !== v.CHK_SUM.v) problemas.push("CHK_SUM não confere com a soma dos bytes de DATA");
    }
  }

  if (tamanhoDeclarado !== null) {
    const tamanhosValidos = [bytes.length - 4];
    if (v.MSG_TYPE) tamanhosValidos.push(v.MSG_TYPE.f - 3);
    if (v.DID_REG) tamanhosValidos.push(v.DID_REG.f - 3);
    if (!tamanhosValidos.includes(tamanhoDeclarado)) {
      problemas.push(`PKT_LEN declara ${tamanhoDeclarado} bytes, recebidos ${bytes.length - 4}`);
    }
  }

  if (v.SATT_FIX) {
    const info = Number(v.SATT_FIX.v);
    v.FIX = { v: info >> 7 & 1, i: v.SATT_FIX.i, f: v.SATT_FIX.f };
    v.SATT = { v: info & 0x1f, i: v.SATT_FIX.i, f: v.SATT_FIX.f };
  }
  for (const chave of ["LAT", "LON", "SPD", "CRS", "PWR_VOLT", "BCK_VOLT"]) {
    if (v[chave] && !Number.isFinite(Number(v[chave].v))) problemas.push(`campo ${chave} contém valor inválido ou BCD incorreto`);
  }
  if (v.PWR_VOLT) v.PWR_VOLT.v = Number.isFinite(v.PWR_VOLT.v) ? `${formatarNumeroBR(v.PWR_VOLT.v, 2)}` : String(v.PWR_VOLT.v);
  if (v.BCK_VOLT) v.BCK_VOLT.v = Number.isFinite(v.BCK_VOLT.v) ? `${formatarNumeroBR(v.BCK_VOLT.v, 1)}` : String(v.BCK_VOLT.v);
  if (v.SPD && Number.isFinite(v.SPD.v)) v.SPD.v = formatarNumeroBR(v.SPD.v, 3);
  if (v.CRS && Number.isFinite(v.CRS.v)) v.CRS.v = formatarNumeroBR(v.CRS.v, 3);
  if (tipoNome === "ALV" && bytes.length !== 10) problemas.push("tamanho inesperado para keep-alive (esperados 10 bytes)");

  return {
    campos: st310uMontarCampos(v, tipoNome, "Zip", bytes, "", modeloRastreador),
    bytes,
    aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "",
    perfil: modeloRastreador,
  };
}

function st340URLinhaExtra(label, bruto, final, inicioByte, fimByte) {
  return { label, bruto, final: String(final), inicioByte, fimByte };
}

function parseST340URViagemTexto(texto) {
  const bytes = texto.replace(/[\r\n]+$/, "").split(";").map((token) => token.trim());
  const problemas = [];
  const v = {};
  const guardar = (chave, indice, conversor = (valor) => valor) => {
    if (bytes[indice] !== undefined) v[chave] = { v: conversor(bytes[indice]), i: indice, f: indice + 1 };
  };
  v.HDR = { v: bytes[0], i: 0, f: 1 };
  [["DEV_ID", 1], ["MODEL", 2], ["SW_VER", 3], ["DATE", 4], ["TIME", 5], ["DIST", 6, Number],
    ["PWR_VOLT", 7, Number], ["H_METER", 8, Number], ["BCK_VOLT", 9, Number], ["MSG_TYPE", 10, Number]]
    .forEach(([chave, indice, conversor]) => guardar(chave, indice, conversor));
  if (bytes.length >= 28) guardar("DID", 27);

  const nomes = [
    "Distância da viagem (m)", "Duração da viagem (min)", "Tempo parado (min)", "Tempo em movimento (min)",
    "Latitude inicial", "Longitude inicial", "Latitude final", "Longitude final",
    "Velocidade média (km/h)", "Velocidade máxima (km/h)", "Tempo em excesso de velocidade (min)",
    "Tempo em faixa econômica alta (min)", "Tempo em faixa econômica baixa (min)",
    "Tempo em faixa econômica (min)", "Tempo acima do RPM máximo (min)",
    "Tempo em ponto morto (min)", "ID do motorista",
  ];
  const linhasExtras = bytes.slice(11).map((bruto, n) => {
    const indice = n + 11;
    const motorista = indice === bytes.length - 1;
    const final = motorista ? `iButton ${bruto}`
      : n === 0 ? `${bruto} m`
        : n >= 4 && n <= 7 ? formatarCoordenada(Number(bruto))
          : n === 8 || n === 9 ? `${bruto} km/h`
            : `${bruto} min`;
    return st340URLinhaExtra(
      motorista ? "ID do motorista" : nomes[n] || `Campo de viagem ${n + 1}`,
      bruto,
      final,
      indice,
      indice + 1,
    );
  });
  if (bytes.length < 28) problemas.push(`relatório HTE incompleto: esperados 28 campos, recebidos ${bytes.length}`);
  if (bytes[6] !== undefined && !Number.isFinite(Number(bytes[6]))) problemas.push("DIST não é numérico");
  if (bytes[7] !== undefined && !Number.isFinite(Number(bytes[7]))) problemas.push("PWR_VOLT não é numérico");

  return {
    campos: st310uMontarCampos(v, "HTE", "texto", bytes, ";", "ST340UR"),
    bytes,
    aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "",
    separador: ";",
    perfil: "ST340UR",
    linhasExtras,
  };
}

function parseST340URViagemZip(bytes) {
  const problemas = [];
  const v = {};
  const linhasExtras = [];
  let pos = 3;
  const limite = bytes[bytes.length - 1] === "03" ? bytes.length - 1 : bytes.length;
  const ler = (inicio, fim) => bytes.slice(inicio, fim).join("");
  const pegar = (chave, tamanho, conversor = (hex) => hex) => {
    const inicio = pos;
    pos += tamanho;
    if (pos > limite) {
      problemas.push(`o pacote termina antes do campo ${chave}`);
      return;
    }
    v[chave] = { v: conversor(ler(inicio, pos)), i: inicio, f: pos };
  };
  const inteiro = (hex) => hexParaInt(hex);
  const bcdTexto = (hex) => st310uBcdTexto((hex.match(/../g) || [])) || hex;
  const bcd3 = (hex) => {
    const fracao = st310uBcd(hex.slice(4, 6));
    return fracao === null ? Number.NaN : hexParaInt(hex.slice(0, 4)) + fracao / 100;
  };
  const coordenada = (hex, sinalNegativo) => {
    const fracao = st310uBcdTexto((hex.slice(2).match(/../g) || []));
    return fracao === null ? Number.NaN : (sinalNegativo ? -1 : 1) * (hexParaInt(hex.slice(0, 2)) + Number(`0.${fracao}`));
  };
  const linha = (label, campo, final) => {
    if (campo) linhasExtras.push(st340URLinhaExtra(label, ler(campo.i, campo.f), final, campo.i, campo.f));
  };

  v.HDR = { v: bytes[3], i: 3, f: 4 };
  pos = 4;
  if (bytes[0] !== "02") problemas.push("STX inválido (esperado 0x02)");
  if (bytes[bytes.length - 1] !== "03") problemas.push("ETX ausente ou inválido (esperado 0x03)");
  if (bytes.length >= 3 && hexParaInt(ler(1, 3)) !== bytes.length - 4) problemas.push("PKT_LEN não confere com o tamanho recebido");
  pegar("DEV_ID", 5, (hex) => bcdTexto(hex).slice(0, 9));
  pegar("MODEL", 1, inteiro);
  pegar("SW_VER", 2, st310uFirmwareZip);
  pegar("DATE_TIME", 6, bcdTexto);
  if (v.DATE_TIME && v.DATE_TIME.v.length === 12) {
    v.DATE = { v: `20${v.DATE_TIME.v.slice(0, 6)}`, i: v.DATE_TIME.i, f: v.DATE_TIME.f };
    v.TIME = { v: `${v.DATE_TIME.v.slice(6, 8)}:${v.DATE_TIME.v.slice(8, 10)}:${v.DATE_TIME.v.slice(10, 12)}`, i: v.DATE_TIME.i, f: v.DATE_TIME.f };
  } else if (v.DATE_TIME) {
    problemas.push("DATE_TIME contém bytes BCD inválidos");
  }
  pegar("DIST", 4, inteiro);
  pegar("PWR_VOLT", 2, (hex) => {
    const fracao = st310uBcd(hex.slice(2));
    return fracao === null ? Number.NaN : hexParaInt(hex.slice(0, 2)) + fracao / 100;
  });
  pegar("H_METER", 4, inteiro);
  pegar("BCK_VOLT", 2, (hex) => {
    const fracao = st310uBcd(hex.slice(2));
    return fracao === null ? Number.NaN : hexParaInt(hex.slice(0, 2)) + fracao / 100;
  });
  pegar("MSG_TYPE", 1, inteiro);
  const definicoes = [
    ["TRAVEL_DIST", 3, inteiro, "Distância da viagem (m)"],
    ["TRAVEL_TIME", 2, inteiro, "Duração da viagem (min)"],
    ["TIME_STOP", 2, inteiro, "Tempo parado (min)"],
    ["TIME_MOVING", 2, inteiro, "Tempo em movimento (min)"],
    ["LAT_TRAVEL_ST", 4, (hex) => coordenada(hex, false), "Latitude inicial"],
    ["LON_TRAVEL_ST", 4, (hex) => coordenada(hex, false), "Longitude inicial"],
    ["LAT_TRAVEL_FI", 4, (hex) => coordenada(hex, false), "Latitude final"],
    ["LON_TRAVEL_FI", 4, (hex) => coordenada(hex, false), "Longitude final"],
  ];
  definicoes.forEach(([chave, tamanho, conversor]) => pegar(chave, tamanho, conversor));
  pegar("POS_SIGN", 1, inteiro);
  const sinais = Number(v.POS_SIGN && v.POS_SIGN.v || 0);
  ["LAT_TRAVEL_ST", "LON_TRAVEL_ST", "LAT_TRAVEL_FI", "LON_TRAVEL_FI"].forEach((chave, indice) => {
    if (v[chave]) v[chave].v = Math.abs(v[chave].v) * (sinais & (1 << (3 - indice)) ? -1 : 1);
  });
  pegar("AVERAGE_SPD", 3, bcd3);
  pegar("MAX_SPD", 3, bcd3);
  pegar("TIME_OVER_SPD", 2, inteiro);
  pegar("TIME_ECO_UP", 2, inteiro);
  pegar("TIME_ECO_DOWN", 2, inteiro);
  pegar("TIME_ECO_INSIDE", 2, inteiro);
  pegar("TIME_OVER_RPM", 2, inteiro);
  pegar("TIME_DC", 2, inteiro);
  pegar("DID", 7, bcdTexto);
  [
    ["LAT_TRAVEL_ST", "Latitude inicial", (valor) => formatarCoordenada(Number(valor))],
    ["LON_TRAVEL_ST", "Longitude inicial", (valor) => formatarCoordenada(Number(valor))],
    ["LAT_TRAVEL_FI", "Latitude final", (valor) => formatarCoordenada(Number(valor))],
    ["LON_TRAVEL_FI", "Longitude final", (valor) => formatarCoordenada(Number(valor))],
    ["TRAVEL_DIST", "Distância da viagem (m)", (valor) => `${valor} m`],
    ["TRAVEL_TIME", "Duração da viagem (min)", (valor) => `${valor} min`],
    ["TIME_STOP", "Tempo parado (min)", (valor) => `${valor} min`],
    ["TIME_MOVING", "Tempo em movimento (min)", (valor) => `${valor} min`],
    ["AVERAGE_SPD", "Velocidade média (km/h)", (valor) => `${st310uNumero(valor)} km/h`],
    ["MAX_SPD", "Velocidade máxima (km/h)", (valor) => `${st310uNumero(valor)} km/h`],
    ["TIME_OVER_SPD", "Tempo em excesso de velocidade (min)", (valor) => `${valor} min`],
    ["TIME_ECO_UP", "Tempo em faixa econômica alta (min)", (valor) => `${valor} min`],
    ["TIME_ECO_DOWN", "Tempo em faixa econômica baixa (min)", (valor) => `${valor} min`],
    ["TIME_ECO_INSIDE", "Tempo em faixa econômica (min)", (valor) => `${valor} min`],
    ["TIME_OVER_RPM", "Tempo acima do RPM máximo (min)", (valor) => `${valor} min`],
    ["TIME_DC", "Tempo em ponto morto (min)", (valor) => `${valor} min`],
    ["DID", "ID do motorista", (valor) => `iButton ${valor}`],
  ].forEach(([chave, label, formatar]) => linha(label, v[chave], formatar(v[chave] && v[chave].v)));
  if (v.HDR && bytes.length < 83) problemas.push("relatório HTE Zip incompleto");
  for (const chave of ["PWR_VOLT", "BCK_VOLT", "AVERAGE_SPD", "MAX_SPD"]) {
    if (v[chave] && !Number.isFinite(Number(v[chave].v))) problemas.push(`${chave} contém valor inválido ou BCD incorreto`);
  }
  if (v.PWR_VOLT) v.PWR_VOLT.v = Number.isFinite(v.PWR_VOLT.v) ? formatarNumeroBR(v.PWR_VOLT.v, 2) : String(v.PWR_VOLT.v);
  if (v.BCK_VOLT) v.BCK_VOLT.v = Number.isFinite(v.BCK_VOLT.v) ? formatarNumeroBR(v.BCK_VOLT.v, 1) : String(v.BCK_VOLT.v);
  return {
    campos: st310uMontarCampos(v, "HTE", "Zip", bytes, "", "ST340UR"),
    bytes,
    aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "",
    perfil: "ST340UR",
    linhasExtras,
  };
}

function parseST340URTexto(texto) {
  if (/^ST300HTE;/i.test(texto)) return parseST340URViagemTexto(texto);
  return parseST310UTexto(texto, "ST340UR");
}

function parseST340URZip(bytes) {
  if (bytes[3] === "1B") return parseST340URViagemZip(bytes);
  return parseST310UZip(bytes, "ST340UR");
}

// Protocolo RST (Absolut) "ASCII RST" v1.03: texto ASCII RST;STATUS;MODELO;FIRMWARE;SERIAL;SEQ;TIPO;campo;...;FIM;
// Mensagens do rastreador→servidor. "base de tracking" = os 23 campos de posição/status comuns a quase
// toda mensagem; ID:1/2/37 ainda trazem, depois dela, os bits de informações adicionais + dados variáveis.
const RST_MODELOS = {
  "RST-VT": "Rastreador RST-VT",
  "RST-DTMF": "Rastreador RST-DTMF",
  "RST-ABS": "Rastreador RST-ABSOLUT",
  "RST-VT-EVO": "Rastreador RST-VT EVO",
  "RST-VT-PLUS": "Rastreador RST-VT PLUS",
  "RST-VTv2": "Rastreador RST-VTv2",
  "RST-LCv2": "Rastreador RST-LCv2",
  "RST-MINI": "Rastreador RST-MINI",
  "RST-CARGA": "Rastreador RST-CARGA",
};

const RST_MENSAGENS = {
  1: "Tracking",
  2: "Tracking em sleep",
  3: "Ignição ligada",
  4: "Ignição desligada",
  5: "Início do modo sleep",
  6: "ACK do servidor para o rastreador",
  7: "Reset do rastreador",
  8: "Solicita timestamp",
  9: "Evento sensor",
  11: "Resposta parâmetros",
  12: "Resposta informações do modem",
  13: "Resposta posição",
  20: "Evento botão de pânico",
  21: "NACK do servidor para o rastreador",
  22: "Evento perda da antena GPS",
  23: "Evento conexão da antena GPS",
  24: "Jammer detectado",
  25: "Evento remoção da bateria externa",
  26: "Evento conexão da bateria externa",
  27: "Evento remoção da bateria interna",
  28: "Evento conexão da bateria interna",
  29: "Dados da viagem",
  30: "Dados do estacionamento",
  31: "Defeito de hardware",
  34: "Alvo executado",
  36: "Início do modo super sleep",
  37: "Tracking em super sleep",
  38: "Bloqueio pelo antifurto",
  39: "Desbloqueio pelo botão antifurto",
  40: "Violação do antifurto",
  41: "Bloqueio manobrista",
  42: "Violação manobrista",
  43: "Evento operadora conectada",
  44: "Evento defeito sensor de temperatura",
  45: "Evento macro",
  46: "Evento formulário",
  47: "Evento embarcado",
  48: "Evento erro de senha",
  51: "Evento perda de teclado",
  55: "Evento ID de motorista",
  59: "Evento motor ocioso",
  61: "Teste de número de IP",
};

const RST_OPERADORAS = {
  0: "Tim", 1: "Claro", 2: "Oi", 3: "Vivo", 4: "Amazônia Telecom", 5: "Br Telecom",
  6: "Telemig", 7: "Sercomtel", 8: "Ctbc Celular", 9: "Claro Argentina", 10: "Movistar Argentina",
  11: "Telecom Per", 12: "Claro Uruguai", 13: "Movistar Uruguai", 14: "Antel",
};

const RST_TIPO_SENSOR = {
  1: "Habilitado", 2: "Botão de pânico", 3: "Botão antifurto", 4: "Painel", 5: "Teclado",
  6: "Porta motorista", 7: "Porta carona", 8: "Carreta", 9: "Porta baú", 10: "Porta baú lateral",
  11: "Quinta roda", 12: "Caixa falsa", 13: "Portas cabine", 14: "Velocidade alarme",
  15: "Bateria monitorada", 16: "Rastreador de carreta", 17: "Acoplamento móvel",
  18: "Sensor configurável 1", 19: "Sensor configurável 2", 20: "Sensor configurável 3",
  21: "Sensor configurável 4", 22: "Sensor configurável 5", 23: "Sensor configurável 6",
  24: "Sensor configurável 7", 25: "Sensor configurável 8", 26: "Ar condicionado", 27: "Plataforma",
  28: "Betoneira mecânica lado direito", 29: "Betoneira mecânica lado esquerdo",
  30: "Betoneira eletrônica lado direito", 31: "Betoneira eletrônica lado esquerdo",
  32: "Sensor de chuva", 33: "Sensor de embreagem", 34: "Freio de estacionamento",
  35: "Farol baixo", 36: "Farol alto", 37: "Lanterna",
  38: "Sensor de chuva para o alerta de velocidade", 39: "Sensor horímetro",
  40: "Sensor saturação filtro ar", 41: "Sensor saturação filtro hd", 42: "Sensor pressão óleo motor",
  43: "Botão controle de diesel", 44: "Botão entregue", 45: "Botão em trânsito", 46: "Botão parado",
  47: "Botão aguardando cliente", 48: "Sensor catraca lado direito", 49: "Sensor catraca lado esquerdo",
  50: "Sensor catraca luz", 51: "Sensor base estabilizadora", 52: "Sensor betoneira descarregando",
  53: "Sensor passageiro", 54: "Sensor modo avião", 55: "Sensor tamper",
  56: "Sensor horímetro led 1", 57: "Sensor horímetro led 2", 58: "Sensor horímetro led 3",
  59: "Sensor horímetro led 4", 60: "Sensor betoneira único", 61: "Sensor analógico",
  62: "Sensor freio motor",
};

const RST_NUMERO_SENSOR = {
  1: "Sensor 1 do rastreador", 2: "Sensor 2 do rastreador", 3: "Sensor 3 do rastreador",
  4: "Sensor 4 do rastreador", 5: "Sensor 5 do rastreador", 6: "Sensor 6 do rastreador",
  7: "Sensor 1 do teclado", 8: "Sensor 2 do teclado", 9: "Sensor 3 do teclado", 10: "Sensor 4 do teclado",
};

const RST_DEFEITOS_HARDWARE = {
  1: "Defeito no modulo GPS", 2: "Modulo de GPS sem visada por mais de X tempo configurado",
  3: "Falha ao gravar na memória flash externa", 4: "Falha ao gravar na área de log",
  5: "Falha ao gravar o histograma de telemetria", 6: "Erro no Timestamp do GPS",
  7: "Erro ao efetuar reset no modulo GPS",
};

const RST_SENHA_ERRO = {
  2: "Senha para abrir ou fechar baú", 3: "Senha para bloqueio ou desbloqueio",
  4: "Senha para lacre ou deslacre porta motorista", 5: "Senha para lacre ou deslacre porta carona",
  6: "Senha para lacre ou deslacre porta baú", 7: "Senha para lacre ou deslacre carreta",
  8: "Senha para envio de macro", 9: "Senha para colocar em modo viagem ou parado",
};

const RST_CAUSA_RESET = {
  0: "Causa indefinida", 1: "Causa perda de clock base", 2: "Causa travamento do firmware",
  3: "Causa interrupção invalida", 4: "Causa instrução indefinida", 5: "Causa violação de memória",
  6: "Causa comando do bootloader remoto", 7: "Causa por baixa tensão", 8: "Causa interrupção NMI",
  9: "Causa interrupção de hard fault", 10: "Causa interrupção de memory fault",
  11: "Causa interrupção de bus fault", 12: "Causa interrupção de usage fault",
  13: "Causa interrupção de SVC", 14: "Causa interrupção de debug", 15: "Causa interrupção de pend sv",
  16: "Causa falha no número serial",
};

// Tabela de eventos embarcados (mensagem ID 47). Entradas "Não usado" foram omitidas (fallback genérico).
const RST_EVENTOS_EMBARCADOS = {
  1: "Evento trava baú um aberto pelo teclado", 2: "Evento trava baú um fechado pelo teclado",
  3: "Evento sirene ligada pelo teclado", 4: "Evento sirene desligada pelo teclado",
  5: "Evento porta do motorista lacrada pelo teclado", 6: "Evento porta do motorista deslacrada pelo teclado",
  7: "Evento porta do carona lacrada pelo teclado", 8: "Evento porta do carona deslacrada pelo teclado",
  9: "Evento porta do baú lacrada pelo teclado", 10: "Evento porta do baú deslacrada pelo teclado",
  11: "Evento carreta lacrada pelo teclado", 12: "Evento carreta deslacrada pelo teclado",
  13: "Evento sistema totalmente lacrado", 14: "Evento sistema totalmente deslacrado",
  15: "Evento solicita abertura de baú", 16: "Evento solicita fechamento de baú",
  17: "Evento solicita desbloqueio", 18: "Evento solicita lacra porta motorista",
  19: "Evento solicita deslacra porta motorista", 20: "Evento solicita lacra porta carona",
  21: "Evento solicita deslacra porta carona", 22: "Evento solicita lacra porta baú",
  23: "Evento solicita deslacra porta baú", 24: "Evento solicita lacra carreta",
  25: "Evento solicita deslacra carreta", 26: "Evento violação botão pânico",
  27: "Evento violação lacre porta motorista", 28: "Evento violação lacre porta carona",
  29: "Evento violação lacre porta baú fundo", 30: "Evento violação lacre porta baú lateral",
  31: "Evento violação do painel", 32: "Evento violação do teclado", 33: "Evento violação da carreta",
  34: "Evento senha de coação no teclado", 35: "Evento senha geral no teclado",
  36: "Evento sistema em modo liberado", 37: "Evento sistema em modo protegido",
  38: "Evento solicita bloqueio", 39: "Evento sirene ligada um minuto", 40: "Evento partida suspeita",
  41: "Evento solicita desbloqueio motorista", 42: "Evento veículo bloqueado teclado motorista",
  43: "Evento veículo desbloqueado teclado motorista", 44: "Evento veículo bloqueado violação regras",
  45: "Evento sirene ligada violação regras", 46: "Evento pisca ligada violação regras",
  47: "Evento veículo bloqueado regra macro", 48: "Evento veículo desbloqueado regra macro",
  49: "Evento veículo em modo viagem", 50: "Evento veículo em modo parado",
  51: "Evento solicita modo viagem", 52: "Evento solicita modo parado",
  53: "Evento veículo bloqueado manobra", 54: "Evento veículo desbloqueado manobra",
  55: "Evento veículo movimento suspeito", 56: "Evento veículo bloqueado pela central",
  57: "Evento veículo desbloqueado pela central", 58: "Evento veículo bloqueado silencioso pela central",
  59: "Evento veículo corte antena GPS e bateria removida", 60: "Evento veículo desbloqueado movimento suspeito",
  61: "Evento betoneira girando LD mecânico", 62: "Evento betoneira girando LE mecânico",
  63: "Evento betoneira parada mecânico", 64: "Evento betoneira girando LD eletrônico",
  65: "Evento betoneira girando LE eletrônico", 66: "Evento betoneira parada eletrônico",
  67: "Evento alerta velocidade sem chuva", 68: "Evento alerta velocidade com chuva",
  69: "Evento alerta velocidade máxima sem chuva", 70: "Evento alerta velocidade máxima com chuva",
  71: "Evento id não cadastrado", 72: "Evento tempo em velocidade máxima alerta",
  73: "Evento dados sensor horímetro um", 74: "Evento dados sensor horímetro dois",
  75: "Evento dados sensor horímetro três", 76: "Evento dados sensor horímetro quatro",
  77: "Evento dados sensor horímetro cinco", 78: "Evento dados sensor horímetro seis",
  79: "Evento dados sensor horímetro rpm", 80: "Evento alerta excesso sensor rpm",
  81: "Evento veículo bloqueado movimento suspeito", 82: "Evento veículo desbloqueado movimento suspeito",
  83: "Evento veículo bloqueado alvo", 84: "Evento veículo desbloqueado alvo",
  85: "Evento veículo bloqueado automático", 86: "Evento veículo desbloqueado automático",
  87: "Evento veículo bloqueado serial", 88: "Evento veículo desbloqueado serial",
  89: "Evento veículo bloqueado id motorista", 90: "Evento veículo desbloqueado id motorista",
  91: "Evento veículo bloqueado mensagem SMS", 92: "Evento veículo desbloqueado mensagem SMS",
  93: "Evento alerta temperatura máxima", 94: "Evento alerta temperatura mínima",
  95: "Evento alerta temperatura restaure", 96: "Evento sensor hodômetro calibrado",
  97: "Evento sensor hodômetro re-calibrado", 98: "Evento betoneira temporizadores",
  99: "Evento veículo bloqueado dentro cerca", 100: "Evento veículo desbloqueado dentro cerca",
  101: "Evento veículo bloqueado fora cerca", 102: "Evento veículo desbloqueado fora cerca",
  103: "Evento alerta dentro cerca eletrônica", 104: "Evento alerta fora cerca eletrônica",
  105: "Evento id carreta conectado", 106: "Evento id carreta desconectado",
  107: "Evento trava baú dois aberto pelo teclado", 108: "Evento trava baú dois fechado pelo teclado",
  109: "Evento trava baú três aberto pelo teclado", 110: "Evento trava baú três fechado pelo teclado",
  111: "Evento trava baú um aberto pela central", 112: "Evento trava baú um fechado pela central",
  113: "Evento trava baú dois aberto pela central", 114: "Evento trava baú dois fechado pela central",
  115: "Evento trava baú três aberto pela central", 116: "Evento trava baú três fechado pela central",
  117: "Evento veículo bloqueado sensor", 118: "Evento dentro alvo betoneira", 119: "Evento fora alvo betoneira",
  120: "Evento veículo bloqueado alvo volátil", 121: "Evento veículo mensagem alvo volátil",
  122: "Evento betoneira chegou cliente", 123: "Evento betoneira saiu cliente",
  124: "Evento veículo bloqueado lacre betoneira", 125: "Evento veículo mensagem lacre betoneira",
  126: "Evento apaga todos os ids motorista", 127: "Evento apaga todos os ids carretas",
  128: "Evento veículo bloqueado regra jammer", 129: "Evento dentro ponto controle",
  130: "Evento fora ponto controle", 131: "Evento veículo bloqueado perda satélite",
  132: "Evento debug betoneira lado direito", 133: "Evento debug betoneira lado esquerdo",
  134: "Evento veículo bloqueado pela central satélite", 135: "Evento veículo desbloqueado pela central satélite",
  136: "Evento veículo parado Agroterenas", 137: "Evento acelerômetro freada brusca",
  138: "Evento acelerômetro aceleração brusca", 139: "Evento tempo total sensor embreagem acionado",
  140: "Evento tempo total em banguela", 141: "Evento alerta velocidade dentro ponto controle",
  142: "Evento alerta velocidade fora ponto controle", 143: "Evento betoneira dados percurso fora alvo",
  144: "Evento betoneira dados percurso dentro alvo", 145: "Evento betoneira dados percurso fora alvo volátil",
  146: "Evento betoneira dados percurso dentro alvo volátil", 147: "Evento betoneira dentro alvo abastecimento",
  148: "Evento betoneira fora alvo abastecimento", 149: "Evento veículo desbloqueado regra jammer",
  150: "Evento sensor maquina em nível zero", 151: "Evento sensor maquina em nível um",
  152: "Evento sensor maquina pulsando", 153: "Evento abastecimento não autorizado diesel",
  154: "Evento abastecimento não autorizado diesel total", 155: "Evento betoneira girando carregando",
  156: "Evento graneleiro aberto", 157: "Evento graneleiro fechado", 158: "Evento antena GPS externa em curto",
  159: "Evento antena GPS externa normal", 160: "Evento vibração acelerômetro violado",
  161: "Evento vibração acelerômetro restaure", 162: "Evento sensor umidade normal",
  163: "Evento sensor umidade máxima", 164: "Evento sensor umidade mínima",
  165: "Evento sensor base violado", 166: "Evento sensor base restaurado",
  167: "Evento monitor sensor base violado", 168: "Evento monitor sensor umidade violado",
  169: "Evento monitor sensor temperatura violado", 170: "Evento monitor vibração violado",
  171: "Evento monitor velocidade violado", 172: "Evento monitor desbloqueado senha",
  173: "Evento betoneira botão descarregamento", 174: "Evento perda medidor Omnicomm",
  175: "Evento roubo combustível medidor Omnicomm", 176: "Evento abastecimento combustível medidor Omnicomm",
  177: "Evento conexão medidor Omnicomm", 178: "Evento contagem tempo id carreta",
  179: "Evento sensor an5 acima do limite", 180: "Evento sensor an5 abaixo do limite",
  181: "Evento inclinômetro eixo x", 182: "Evento inclinômetro eixo y", 183: "Evento inclinômetro eixo z",
  184: "Evento uso senha configuração rastreador", 185: "Evento diesel abastecimento acima máximo",
  186: "Evento diesel abastecimento abaixo mínimo", 187: "Evento diesel tanque abaixo mínimo",
  188: "Evento câmera serial violação", 189: "Evento câmera serial restaure",
  190: "Evento impressora serial violação", 191: "Evento impressora serial restaure",
  192: "Evento balança serial violação", 193: "Evento balança serial restaure",
  194: "Evento id motorista balança (evento não enviado)", 195: "Evento modulo RF sem comunicação (evento não enviado)",
  196: "Evento tamper violação", 197: "Evento tamper restaure", 198: "Evento violação transitório acelerômetro",
  199: "Evento bateria interna baixa", 200: "Evento velocidade máxima dentro cerca eletrônica",
  201: "Evento veículo bloqueado regra horário", 202: "Evento veículo desbloqueado regra horário",
  203: "Evento betoneira descarregamento rpm", 204: "Evento modulo RF motivo ativação embarcada (evento não enviado)",
  205: "Evento perda sensor TPMS", 206: "Evento perda sensor pressão externo",
  207: "Evento sensor pressão externo mínimo", 208: "Evento sensor pressão externo máximo",
  209: "Evento modulo RF motivo desativação embarcada (evento não enviado)", 210: "Evento monitor bateria interna ativo",
  211: "Evento veículo bloqueado regra velocidade", 212: "Evento veículo desbloqueado regra velocidade",
  213: "Leitor analógico externo conectado", 214: "Leitor analógico externo desconectado",
  218: "Evento de erro na fonte de alimentação (válido somente para um modelo de rastreador)",
};

function rstCampo(campos, tokens, chave, idx, final) {
  const presente = idx < tokens.length && String(tokens[idx]).toUpperCase() !== "FIM";
  campos[chave] = {
    bruto: presente ? tokens[idx] : "",
    final,
    inicioByte: idx,
    fimByte: presente ? idx + 1 : idx,
  };
}

// Preenche os 23 campos comuns de posição/status ("payload igual ao da mensagem de tracking");
// devolve o próximo índice livre após esse bloco.
function rstTrackingBase(campos, tokens, idx) {
  rstCampo(campos, tokens, "timestampEvento", idx, `Timestamp do evento: ${tokens[idx] ?? "-"}`);
  rstCampo(campos, tokens, "timestampGps", idx + 1, `Timestamp do GPS: ${tokens[idx + 1] ?? "-"}`);
  rstCampo(campos, tokens, "latitude", idx + 2, `Latitude: ${tokens[idx + 2] ?? "-"}`);
  rstCampo(campos, tokens, "longitude", idx + 3, `Longitude: ${tokens[idx + 3] ?? "-"}`);
  rstCampo(campos, tokens, "velocidade", idx + 4, `Velocidade: ${tokens[idx + 4] ?? "-"} Km/h`);
  rstCampo(campos, tokens, "direcao", idx + 5, `Direção: ${tokens[idx + 5] ?? "-"}°`);
  rstCampo(campos, tokens, "altitude", idx + 6, `Altitude: ${tokens[idx + 6] ?? "-"} m`);
  rstCampo(campos, tokens, "validadeGps", idx + 7, tokens[idx + 7] === "1" ? "GPS válido" : "GPS inválido");
  rstCampo(campos, tokens, "satelites", idx + 8, `Satélites: ${tokens[idx + 8] ?? "-"}`);
  rstCampo(campos, tokens, "hdop", idx + 9, `HDOP: ${tokens[idx + 9] ?? "-"}`);
  rstCampo(campos, tokens, "statusSensores1", idx + 10, `Status sensores 1 (hex): ${tokens[idx + 10] ?? "-"}`);
  rstCampo(campos, tokens, "statusSensores2", idx + 11, `Status sensores 2 (hex): ${tokens[idx + 11] ?? "-"}`);
  rstCampo(campos, tokens, "statusTeclado", idx + 12, `Status sensores do teclado (hex): ${tokens[idx + 12] ?? "-"}`);
  rstCampo(campos, tokens, "statusAtuadores1", idx + 13, `Status atuadores 1 (hex): ${tokens[idx + 13] ?? "-"}`);
  rstCampo(campos, tokens, "statusAtuadores2", idx + 14, `Status atuadores 2 (hex): ${tokens[idx + 14] ?? "-"}`);
  rstCampo(campos, tokens, "tensaoExterna", idx + 15, `Tensão bateria externa: ${tokens[idx + 15] ?? "-"} V`);
  rstCampo(campos, tokens, "tensaoInterna", idx + 16, `Tensão bateria interna: ${tokens[idx + 16] ?? "-"} V`);
  rstCampo(campos, tokens, "hodometroGps", idx + 17, `Hodômetro GPS: ${tokens[idx + 17] ?? "-"} km`);
  rstCampo(campos, tokens, "sinalGsm", idx + 18, `Nível sinal GSM: ${tokens[idx + 18] ?? "-"} (0-31)`);
  rstCampo(campos, tokens, "sensorTemperatura", idx + 19, `Sensor de temperatura (hex): ${tokens[idx + 19] ?? "-"}`);
  rstCampo(campos, tokens, "lacresSensores", idx + 20, `Lacres dos sensores (hex): ${tokens[idx + 20] ?? "-"}`);
  rstCampo(campos, tokens, "status1Rastreador", idx + 21, `Status 1 do rastreador (hex): ${tokens[idx + 21] ?? "-"}`);
  rstCampo(campos, tokens, "status2Rastreador", idx + 22, `Status 2 do rastreador (hex): ${tokens[idx + 22] ?? "-"}`);
  return idx + 23;
}

// Mensagens ID:1/2/37 continuam com os bits de informações adicionais (8 hex) e os dados variáveis.
function rstInformacoesAdicionais(campos, tokens, idx) {
  if (idx >= tokens.length || tokens[idx] === "FIM") return;
  const bitsHex = tokens[idx];
  rstCampo(campos, tokens, "bitsAdicionais", idx, `Bits de informações adicionais (hex): ${bitsHex}`);
  const restantes = tokens.slice(idx + 1).filter((t) => t && t !== "FIM");
  if (restantes.length) {
    campos.dadosAdicionais = {
      bruto: restantes.join(";"),
      final: `Dados adicionais (bruto, conforme bits acima): ${restantes.join(";")}`,
      inicioByte: idx + 1,
      fimByte: tokens.length - 1,
    };
  }
}

function parseRSTTexto(texto) {
  const tokens = texto.split(";").map((t) => t.trim());
  const campos = {};
  const problemas = [];

  if (tokens.length < 7) problemas.push("header incompleto (esperado ao menos 7 campos antes do payload)");
  if (!/FIM;?\s*$/i.test(texto)) problemas.push("fim 'FIM;' ausente");

  rstCampo(campos, tokens, "preamble", 0, `Preamble: ${tokens[0] ?? "-"}`);
  rstCampo(
    campos,
    tokens,
    "statusMsg",
    1,
    (tokens[1] || "").toUpperCase() === "L" ? "Mensagem de log (L)" : "Mensagem atual (A)"
  );
  const modelo = tokens[2] || "";
  rstCampo(campos, tokens, "modelo", 2, RST_MODELOS[modelo] ? `${modelo} — ${RST_MODELOS[modelo]}` : `${modelo} (modelo desconhecido)`);
  rstCampo(campos, tokens, "firmware", 3, `Versão de firmware: ${tokens[3] ?? "-"}`);
  rstCampo(campos, tokens, "serial", 4, `Número serial do equipamento: ${tokens[4] ?? "-"}`);
  rstCampo(campos, tokens, "sequencia", 5, `Número de sequência: ${tokens[5] ?? "-"}`);
  const tipoMsg = parseInt(tokens[6], 10);
  rstCampo(
    campos,
    tokens,
    "tipoMsg",
    6,
    `Tipo de mensagem: ${tokens[6] ?? "-"} — ${RST_MENSAGENS[tipoMsg] || "desconhecido"}`
  );
  campos.possivelRastreador = {
    bruto: tokens[0] || "",
    final: `Absolut (${modelo || "RST"})`,
    inicioByte: 0,
    fimByte: tokens[0] ? 1 : 0,
  };
  campos.tipoPacote = {
    bruto: tokens[6] || "",
    final: RST_MENSAGENS[tipoMsg] || `Desconhecido (${tokens[6] || "-"})`,
    inicioByte: 6,
    fimByte: tokens[6] !== undefined ? 7 : 6,
  };

  let idx = 7;
  switch (tipoMsg) {
    case 1: // Tracking
    case 2: // Tracking em sleep
    case 37: // Tracking em super sleep
      idx = rstTrackingBase(campos, tokens, idx);
      rstInformacoesAdicionais(campos, tokens, idx);
      break;
    case 6: // ACK — só header
    case 8: // Solicita timestamp — só header
    case 21: // NACK — só header
    case 61: // Teste de número de IP — só header
      break;
    case 7: // Reset do rastreador
      idx = rstTrackingBase(campos, tokens, idx);
      rstCampo(campos, tokens, "origemReset", idx, `Origem do reset (hex, bits): ${tokens[idx] ?? "-"}`);
      rstCampo(
        campos,
        tokens,
        "causaReset",
        idx + 1,
        `Causa do reset: ${tokens[idx + 1] ?? "-"} — ${RST_CAUSA_RESET[parseInt(tokens[idx + 1], 10)] || "desconhecida"}`
      );
      break;
    case 9: { // Evento sensor
      idx = rstTrackingBase(campos, tokens, idx);
      const tipoSensor = parseInt(tokens[idx], 10);
      const numSensor = parseInt(tokens[idx + 1], 10);
      rstCampo(campos, tokens, "tipoSensor", idx, `Tipo do sensor: ${tokens[idx] ?? "-"} — ${RST_TIPO_SENSOR[tipoSensor] || "desconhecido"}`);
      rstCampo(campos, tokens, "numeroSensor", idx + 1, `Número do sensor: ${tokens[idx + 1] ?? "-"} — ${RST_NUMERO_SENSOR[numSensor] || "desconhecido"}`);
      rstCampo(campos, tokens, "tipoEvento", idx + 2, tokens[idx + 2] === "1" ? "Violação do sensor" : "Restaure do sensor");
      break;
    }
    case 11: // Resposta parâmetros (não segue o payload de tracking)
      rstCampo(campos, tokens, "tempoTracking", idx, `Tempo envio tracking (s): ${tokens[idx] ?? "-"}`);
      rstCampo(campos, tokens, "tempoInicioSleep", idx + 1, `Tempo início modo sleep (s): ${tokens[idx + 1] ?? "-"}`);
      rstCampo(campos, tokens, "tempoTrackingSleep", idx + 2, `Tempo envio tracking em sleep (s): ${tokens[idx + 2] ?? "-"}`);
      rstCampo(campos, tokens, "tempoGpsFix", idx + 3, `Tempo aguarda GPS fix (s): ${tokens[idx + 3] ?? "-"}`);
      rstCampo(campos, tokens, "tempoGpsSemVisada", idx + 4, `Tempo envio msg GPS sem visada (s): ${tokens[idx + 4] ?? "-"}`);
      {
        const op = parseInt(tokens[idx + 5], 10);
        rstCampo(campos, tokens, "operadora1", idx + 5, `Operadora simcard 1: ${tokens[idx + 5] ?? "-"} — ${RST_OPERADORAS[op] || "desconhecida"}`);
      }
      rstCampo(campos, tokens, "apn1", idx + 6, tokens[idx + 6] === "1" ? "APN configurável" : "APN padrão da operadora");
      rstCampo(campos, tokens, "servidor1", idx + 7, `Servidor 1 (IP:porta): ${tokens[idx + 7] ?? "-"}`);
      rstCampo(campos, tokens, "servidor2", idx + 8, `Servidor 2 (IP:porta): ${tokens[idx + 8] ?? "-"}`);
      rstCampo(campos, tokens, "servidor3", idx + 9, `Servidor 3 (IP:porta): ${tokens[idx + 9] ?? "-"}`);
      rstCampo(campos, tokens, "servidor4", idx + 10, `Servidor 4 (IP:porta): ${tokens[idx + 10] ?? "-"}`);
      rstCampo(campos, tokens, "qtdLog", idx + 11, `Quantidade de mensagens no log: ${tokens[idx + 11] ?? "-"}`);
      break;
    case 12: // Resposta informações do modem (não segue o payload de tracking)
      rstCampo(campos, tokens, "serialModem", idx, `Número serial do modem: ${tokens[idx] ?? "-"}`);
      rstCampo(campos, tokens, "simcard1", idx + 1, `Número simcard 1: ${tokens[idx + 1] ?? "-"}`);
      rstCampo(campos, tokens, "simcard2", idx + 2, `Número simcard 2: ${tokens[idx + 2] ?? "-"}`);
      break;
    case 13: // Resposta posição
    case 22: case 23: case 24: case 25: case 26: case 27: case 28: // eventos simples sem dados extras
    case 36: case 38: case 39: case 40: case 41: case 42: case 44: case 51:
      idx = rstTrackingBase(campos, tokens, idx);
      break;
    case 3: case 4: case 5: // ignição ligada/desligada, início sleep — base sem dados adicionais
      idx = rstTrackingBase(campos, tokens, idx);
      break;
    case 20: // Evento botão de pânico
      idx = rstTrackingBase(campos, tokens, idx);
      rstCampo(campos, tokens, "numeroSensor", idx, `Número do sensor: ${tokens[idx] ?? "-"} — ${RST_NUMERO_SENSOR[parseInt(tokens[idx], 10)] || "desconhecido"}`);
      break;
    case 29: { // Dados da viagem (campos próprios, não é o payload de tracking) — blocos de
      // velocidade máxima são variáveis: só existem tantos quantos "Qtd velocidades máximas" indicar.
      const nomesFixo1 = [
        "Timestamp equip. (ignição ligada)", "Timestamp GPS (ignição ligada)", "Latitude (ignição ligada)",
        "Longitude (ignição ligada)", "Tempo ignição ligada (s)", "Metros percorridos", "Validade GPS",
        "Satélites", "Leituras válidas GPS", "Leituras inválidas GPS", "Correções GPS", "Tempo GPS inválido (s)",
        "Contador único", "Velocidade média (km/h)", "Veloc. média faixa 1", "Veloc. média faixa 2",
        "Veloc. média faixa 3", "Qtd velocidades máximas",
      ];
      let pos = idx;
      nomesFixo1.forEach((nome, i) => rstCampo(campos, tokens, `viagem${i}`, pos + i, `${nome}: ${tokens[pos + i] ?? "-"}`));
      pos += nomesFixo1.length;
      const qtdVelMax = parseInt(tokens[idx + nomesFixo1.length - 1], 10) || 0;
      for (let v = 1; v <= Math.min(qtdVelMax, 5); v++) {
        rstCampo(campos, tokens, `velMax${v}_valor`, pos, `Velocidade máxima ${v} (km/h): ${tokens[pos] ?? "-"}`);
        rstCampo(campos, tokens, `velMax${v}_lat`, pos + 1, `Latitude velocidade máxima ${v}: ${tokens[pos + 1] ?? "-"}`);
        rstCampo(campos, tokens, `velMax${v}_long`, pos + 2, `Longitude velocidade máxima ${v}: ${tokens[pos + 2] ?? "-"}`);
        rstCampo(campos, tokens, `velMax${v}_ts`, pos + 3, `Timestamp velocidade máxima ${v}: ${tokens[pos + 3] ?? "-"}`);
        pos += 4;
      }
      const nomesFixo2 = [
        "Timestamp equip. (ignição desligada)", "Timestamp GPS (ignição desligada)",
        "Latitude (ignição desligada)", "Longitude (ignição desligada)", "Validade GPS (ignição desligada)",
        "Satélites (ignição desligada)", "Ocorrências excesso velocidade", "Para uso futuro",
        "Ocorrências aceleração brusca", "Ocorrências freada brusca",
      ];
      nomesFixo2.forEach((nome, i) => rstCampo(campos, tokens, `viagemFim${i}`, pos + i, `${nome}: ${tokens[pos + i] ?? "-"}`));
      break;
    }
    case 30: { // Dados do estacionamento (campos próprios)
      const nomes = [
        "Timestamp equip. (ignição desligada)", "Timestamp GPS (ignição desligada)", "Latitude (ignição desligada)",
        "Longitude (ignição desligada)", "Tempo ignição desligada (s)", "Validade GPS", "Satélites",
        "Contador único", "Timestamp equip. (ignição ligada)", "Timestamp GPS (ignição ligada)",
        "Latitude (ignição ligada)", "Longitude (ignição ligada)", "Validade GPS (ignição ligada)",
        "Satélites (ignição ligada)",
      ];
      nomes.forEach((nome, i) => rstCampo(campos, tokens, `estac${i}`, idx + i, `${nome}: ${tokens[idx + i] ?? "-"}`));
      break;
    }
    case 31: // Defeito de hardware
      idx = rstTrackingBase(campos, tokens, idx);
      rstCampo(campos, tokens, "tipoDefeito", idx, `Tipo de defeito: ${tokens[idx] ?? "-"} — ${RST_DEFEITOS_HARDWARE[parseInt(tokens[idx], 10)] || "desconhecido"}`);
      break;
    case 34: // Alvo executado
      idx = rstTrackingBase(campos, tokens, idx);
      rstCampo(campos, tokens, "idAlvo", idx, `ID do alvo: ${tokens[idx] ?? "-"}`);
      rstCampo(campos, tokens, "latAlvo", idx + 1, `Latitude do alvo: ${tokens[idx + 1] ?? "-"}`);
      rstCampo(campos, tokens, "longAlvo", idx + 2, `Longitude do alvo: ${tokens[idx + 2] ?? "-"}`);
      rstCampo(campos, tokens, "regraAlvo", idx + 3, tokens[idx + 3] === "2" ? "Regra: desbloqueia veículo no alvo" : "Regra: bloqueia veículo no alvo");
      rstCampo(campos, tokens, "toleranciaAlvo", idx + 4, `Tolerância (m): ${tokens[idx + 4] ?? "-"}`);
      break;
    case 43: { // Evento operadora conectada
      idx = rstTrackingBase(campos, tokens, idx);
      const op = parseInt(tokens[idx], 10);
      rstCampo(campos, tokens, "indexOperadora", idx, `Operadora atual: ${tokens[idx] ?? "-"} — ${RST_OPERADORAS[op] || "desconhecida"}`);
      rstCampo(campos, tokens, "tamanhoNome", idx + 1, `Tamanho do nome da operadora: ${tokens[idx + 1] ?? "-"}`);
      rstCampo(campos, tokens, "nomeOperadora", idx + 2, `Nome da operadora: ${tokens[idx + 2] ?? "-"}`);
      break;
    }
    case 45: // Evento macro
      idx = rstTrackingBase(campos, tokens, idx);
      rstCampo(campos, tokens, "numeroMacro", idx, `Número da macro: ${tokens[idx] ?? "-"}`);
      rstCampo(campos, tokens, "regraMacro", idx + 1, `Regra executada (hex, bits): ${tokens[idx + 1] ?? "-"}`);
      rstCampo(campos, tokens, "tamanhoTextoMacro", idx + 2, `Tamanho do texto: ${tokens[idx + 2] ?? "-"}`);
      rstCampo(campos, tokens, "textoMacro", idx + 3, `Texto da macro: ${tokens[idx + 3] ?? "-"}`);
      break;
    case 46: // Evento formulário
      idx = rstTrackingBase(campos, tokens, idx);
      rstCampo(campos, tokens, "numeroFormulario", idx, `Número do formulário: ${tokens[idx] ?? "-"}`);
      rstCampo(campos, tokens, "regraFormulario", idx + 1, `Regra executada (hex, bits): ${tokens[idx + 1] ?? "-"}`);
      rstCampo(campos, tokens, "tamanhoTextoFormulario", idx + 2, `Tamanho do texto: ${tokens[idx + 2] ?? "-"}`);
      rstCampo(campos, tokens, "textoFormulario", idx + 3, `Texto do formulário: ${tokens[idx + 3] ?? "-"}`);
      break;
    case 47: { // Evento embarcado
      idx = rstTrackingBase(campos, tokens, idx);
      const codEvento = parseInt(tokens[idx], 10);
      rstCampo(campos, tokens, "codigoEvento", idx, `Código do evento: ${tokens[idx] ?? "-"} — ${RST_EVENTOS_EMBARCADOS[codEvento] || "evento desconhecido"}`);
      const restantes = tokens.slice(idx + 1).filter((t) => t && t !== "FIM");
      if (restantes.length) {
        campos.dadosEvento = {
          bruto: restantes.join(";"),
          final: `Dados do evento (formato varia por código, ver documentação): ${restantes.join(";")}`,
          inicioByte: idx + 1,
          fimByte: tokens.length - 1,
        };
      }
      break;
    }
    case 48: // Evento erro de senha
      idx = rstTrackingBase(campos, tokens, idx);
      rstCampo(campos, tokens, "tipoSenha", idx, `Tipo de senha: ${tokens[idx] ?? "-"} — ${RST_SENHA_ERRO[parseInt(tokens[idx], 10)] || "desconhecido"}`);
      break;
    case 55: // Evento ID de motorista
      idx = rstTrackingBase(campos, tokens, idx);
      rstCampo(campos, tokens, "idMotorista", idx, `Número serial do ID (iButton): ${tokens[idx] ?? "-"}`);
      rstCampo(campos, tokens, "regraId", idx + 1, `Regra do ID (hex, bits): ${tokens[idx + 1] ?? "-"}`);
      break;
    case 59: // Evento motor ocioso
      idx = rstTrackingBase(campos, tokens, idx);
      rstCampo(campos, tokens, "tempoMotorOcioso", idx, `Tempo total motor ocioso (s): ${tokens[idx] ?? "-"}`);
      rstCampo(campos, tokens, "idMotorista", idx + 1, `ID do motorista: ${tokens[idx + 1] ?? "-"}`);
      break;
    default:
      if (tokens.length > idx) {
        const restantes = tokens.slice(idx).filter((t) => t && t !== "FIM");
        if (restantes.length) {
          campos.payloadBruto = {
            bruto: restantes.join(";"),
            final: `Mensagem ID ${tokens[6]} não detalhada no parser — payload bruto: ${restantes.join(";")}`,
            inicioByte: idx,
            fimByte: tokens.length - 1,
          };
        }
        problemas.push("tipo de mensagem não totalmente mapeado neste parser (payload mostrado em bruto)");
      }
  }

  const linhasExtras = Object.entries(campos)
    .filter(([chave]) => !["possivelRastreador", "tipoPacote", "preamble", "tipoMsg"].includes(chave))
    .map(([chave, campo]) => ({
      label: chave.replace(/([A-Z])/g, " $1").replace(/^./, (letra) => letra.toUpperCase()),
      ...campo,
    }));

  return {
    campos,
    bytes: tokens,
    aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "",
    separador: ";",
    perfil: "RST",
    linhasExtras,
  };
}

// Protocolo MT2000 (Mobilogix) "T Message" v1.3.8: texto ASCII [TIMESTAMP,TIPO,campo,...,campo]
// Tx = rastreador → servidor, Sx = servidor → rastreador. Os campos de cada tipo vêm em ordem fixa.
// [nome, grupo]: o grupo define a lista de campos (MT_CAMPOS) e em qual linha o tipo aparece.
const MT_TIPOS = {
  T1: ["Login", "login"],
  T14: ["Heartbeat (ignição desligada)", "heartbeat"],
  T3: ["Posição periódica", "relatorio"],
  T4: ["Posição pedida pelo servidor (resposta ao S4)", "relatorio"],
  T17: ["Mudança de direção (curva)", "relatorio"],
  T20: ["Posição por distância percorrida", "relatorio"],
  T21: ["Ignição ligada (início de viagem)", "relatorio"],
  T22: ["Ignição desligada (fim de viagem)", "relatorio"],
  T23: ["Posição com ignição desligada", "relatorio"],
  T31: ["Posição antes de dormir (sleep)", "relatorio"],
  T8: ["Bateria interna baixa", "alerta"],
  T9: ["Vibração com ignição desligada", "alerta"],
  T10: ["Alimentação principal removida", "alerta"],
  T11: ["Bateria do veículo baixa", "alerta"],
  T12: ["Saída da cerca", "alerta"],
  T13: ["Excesso de velocidade", "alerta"],
  T15: ["Reboque (movimento com ignição desligada)", "alerta"],
  T18: ["Entrada de uso geral ativada", "alerta"],
  T19: ["Entrada de uso geral desativada", "alerta"],
  T24: ["Alimentação principal reconectada", "alerta"],
  T25: ["Bateria do veículo normalizada", "alerta"],
  T26: ["Jammer detectado", "alerta"],
  T27: ["Tombamento (90°)", "alerta"],
  T28: ["Capotamento (180°)", "alerta"],
  T29: ["Tensão alta na bateria do veículo", "alerta"],
  T30: ["Tensão da bateria do veículo normalizada", "alerta"],
  T32: ["Bateria interna normalizada", "alerta"],
  T33: ["Tensão alta na bateria interna", "alerta"],
  T34: ["Tensão da bateria interna normalizada", "alerta"],
  T5: ["Resposta de leitura de configuração", "t5"],
  T6: ["Confirmação de configuração / início de FOTA", "t6"],
  T7: ["Confirmação de reinício", "t7"],
  T16: ["Atualização de firmware (FOTA) concluída", "t16"],
  S1: ["Servidor: resposta ao login", "s1"],
  S4: ["Servidor: pedido de posição", "s4"],
  S5: ["Servidor: leitura de configuração", "s5"],
  S6: ["Servidor: gravação de configuração", "s6"],
  S7: ["Servidor: reiniciar rastreador", "sx"],
};
const MT_CAMPOS = {
  login: ["REPT_TYPE", "PRT_VER", "SN", "MSISDN", "ICCID", "PASS", "IMSI", "IMEI"],
  heartbeat: ["REPT_TYPE", "PRT_VER", "SN", "TERM_STATUS", "BAT_VOLT"],
  relatorio: [
    "REPT_TYPE", "PRT_VER", "SN", "TERM_STATUS", "BAT_VOLT", "LOC_STATUS", "LAT", "LON", "SPEED", "DIR",
    "INT_BATT", "ODO_TRIP", "ODO_TOTAL", "HORIMETER", "HDOP", "MCC", "MNC", "LAC", "CELL_ID", "RX_LEVEL", "SERIAL_COUNTER",
  ],
  t5: ["PARAM_VAL", "SN", "SERIAL_COUNTER"],
  t6: ["PARAM_VAL", "ACCEPT", "SN", "SERIAL_COUNTER"],
  t7: ["ACCEPT", "SERIAL_COUNTER"],
  t16: ["REPT_TYPE", "PRT_VER", "SN", "STATUS", "SERIAL_COUNTER"],
  s1: ["STATUS"],
  s4: ["PERIOD", "COUNT"],
  s5: ["PARAM"],
  s6: ["PARAM_VAL"],
  sx: [],
};
MT_CAMPOS.alerta = MT_CAMPOS.relatorio;

function parseMT2000(textoOriginal) {
  // PDFs e e-mails trocam "-" por hífens Unicode; o buffer manda várias mensagens coladas com \r\n.
  const texto = textoOriginal.replace(/[‐-–−]/g, "-").replace(/\\r\\n/g, "\n");
  const problemas = [];
  const mensagens = texto.match(/\[[^\]]*\]?/g) || [];
  if (mensagens.length > 1) {
    problemas.push(`vieram ${mensagens.length} mensagens coladas (descarga do buffer); mostrando só a primeira`);
  }
  const msg = mensagens[0] || texto;
  if (!/\]\s*$/.test(msg)) problemas.push("fim ] ausente");
  const tokens = msg.replace(/^\s*\[/, "").replace(/\]\s*$/, "").split(",").map((t) => t.trim());

  const tipo = (tokens[1] || "").toUpperCase();
  const [nomeTipo, grupo] = MT_TIPOS[tipo] || [
    /^S\d+$/.test(tipo) ? "Servidor: confirmação (ACK) de mensagem do rastreador" : `Desconhecido (${tipo})`,
    /^S\d+$/.test(tipo) ? "sx" : null,
  ];
  if (!grupo) problemas.push(`tipo ${tipo} não está no manual v1.3.8`);

  const v = {};
  const entrada = (pos) => (tokens[pos] !== undefined && tokens[pos] !== "" ? { v: tokens[pos], i: pos, f: pos + 1 } : undefined);
  v.TS = entrada(0);
  (MT_CAMPOS[grupo] || []).forEach((nome, n) => {
    const e = entrada(n + 2);
    if (e) v[nome] = e;
  });
  const qtdPayload = tokens.length - 2;
  if (["relatorio", "alerta"].includes(grupo) && ![10, 12, 21].includes(qtdPayload)) {
    problemas.push(`esperado 10, 12 ou 21 campos depois do tipo (conforme a versão do firmware), vieram ${qtdPayload}`);
  }

  const campos = {};
  const campo = criarCampoPorEntradas(campos, (i, f) => tokens.slice(i, f).join(","));
  const num = (x, casas) => formatarNumeroBR(Number(x), casas);
  const volts = (x) => `${String(x).replace(".", ",")} V`;

  campos.possivelRastreador = { bruto: "[ ]", final: "MT2000 (Mobilogix) — protocolo T Message" };
  campos.tipoPacote = { bruto: tokens[1], final: nomeTipo, inicioByte: 1, fimByte: 2 };

  // Timestamp do GPS "AAAA-MM-DD HH:MM:SS" (alguns firmwares usam ":" entre data e hora), em UTC.
  const ts = v.TS && v.TS.v.match(/(\d{4})-(\d{2})-(\d{2})[ :T](\d{2}):(\d{2}):(\d{2})/);
  if (ts) {
    const [, a, m, d, hh, mi, ss] = ts.map(Number);
    const brasilia = new Date(Date.UTC(a, m - 1, d, hh, mi, ss) - 3 * 60 * 60 * 1000);
    campo("data", [v.TS], () => formatarDataBR(brasilia));
    campo("hora", [v.TS], () => `${formatarHoraBR(brasilia)} (Brasília, convertido do UTC do GPS)`);
  }

  campo("numeroSerial", [v.SN], String);
  campo("idImei", [v.IMEI], String);
  campo("iccid", [v.ICCID], String);
  campo("telefone", [v.MSISDN], String);
  campo("firmware", [v.PRT_VER], (x) => `Protocolo ${x}`);
  campo("contador", [v.SERIAL_COUNTER], String);
  campo("backup", [v.REPT_TYPE], (x) => (x === "0" ? "Sim (reenvio do buffer)" : "Não (tempo real)"));
  // O próprio tipo diz o motivo do envio (relatórios) ou o alarme (alertas).
  if (grupo === "relatorio") campos.motivoEnvio = { ...campos.tipoPacote };
  if (grupo === "alerta") campos.alarme = { ...campos.tipoPacote };

  // LOC_STATUS (3 dígitos): satélites + sinal GSM (0-9) + fix (0 sem fix, 1 atual, 2 última posição válida).
  campo("satelites", [v.LOC_STATUS], (s) => s[0]);
  campo("gpsFixo", [v.LOC_STATUS], (s) =>
    ({ 0: "Sem fix (sem posição)", 1: "GPS fixado (posição atual)", 2: "Sem fix agora — última posição válida" }[s[2]] ||
      `Desconhecido (${s[2]})`)
  );
  campo("sinalGsm", [v.LOC_STATUS, v.RX_LEVEL], (s, rx) => `${s[1]}/9${rx !== undefined ? ` (RX level ${rx})` : ""}`);
  campo("latitude", [v.LAT], (x) => formatarCoordenada(parseFloat(x)));
  campo("longitude", [v.LON], (x) => formatarCoordenada(parseFloat(x)));
  campo("velocidade", [v.SPEED], (x) => `${x} km/h`);
  campo("curso", [v.DIR], (x) => `${x}°`);
  campo("hdop", [v.HDOP], (x) => num(x, 2));
  campo("lbs", [v.CELL_ID, v.MCC, v.MNC, v.LAC], (cell, mcc, mnc, lac) =>
    [mcc && `MCC ${Number(mcc)}`, mnc && `MNC ${Number(mnc)}`, lac && `LAC ${lac}`, `Cell ID ${cell}`].filter(Boolean).join(", ")
  );
  campo("tensao", [v.BAT_VOLT], volts);
  campo("bateria", [v.INT_BATT], volts);
  campo("odometro", [v.ODO_TOTAL, v.ODO_TRIP], (total, trip) =>
    [`${num(Number(total) / 1000, 2)} km total`, trip !== undefined && `${num(Number(trip) / 1000, 2)} km na viagem`]
      .filter(Boolean)
      .join("; ")
  );
  campo("horimetro", [v.HORIMETER], (x) => `${num(Number(x) / 60, 1)} h (${x} min)`);

  // TERM_STATUS: 2 dígitos hex. bit0 1=saída desativada; bit1 alimentação externa; bit2 ignição (física ou
  // virtual); bit3 em movimento; bit4 dentro da cerca; bit5 fio ACC; bit6 0=movimento indevido; bit7 standby.
  const status = (x) => parseInt(x, 16);
  campo("ignicao", [v.TERM_STATUS], (x) => (status(x) & 0x04 ? "Ligada" : "Desligada"));
  campo("entrada1", [v.TERM_STATUS], (x) => (status(x) & 0x20 ? "Ativa (fio ACC/pós-chave)" : "Inativa (fio ACC/pós-chave)"));
  campo("saida1", [v.TERM_STATUS], (x) => (status(x) & 0x01 ? "Desativada" : "Ativada (normalmente usada para bloqueio)"));
  campo("statusExtra", [v.TERM_STATUS], (x) => {
    const s = status(x);
    return [
      s & 0x02 ? "Alimentação externa conectada" : "Alimentação externa desconectada",
      s & 0x08 ? "em movimento" : "parado",
      s & 0x10 ? "dentro da cerca" : "fora da cerca",
      s & 0x40 ? "movimento permitido" : "movimento indevido",
      s & 0x80 ? "modo standby" : "modo operação",
    ].join("; ");
  });

  // Mensagens de configuração / servidor.
  const aceito = (x) => (x === "1" ? "aceito" : x === "0" ? "recusado" : `status ${x}`);
  if (grupo === "t5") campo("comando", [v.PARAM_VAL], (x) => `Configuração lida: ${x}`);
  if (grupo === "t6") campo("comando", [v.PARAM_VAL, v.ACCEPT], (p, a) => `${p} — ${aceito(a)}`);
  if (grupo === "t7") campo("comando", [v.ACCEPT], (a) => `Reinício ${aceito(a)}`);
  if (grupo === "t16") campo("comando", [v.STATUS], (s) => (s === "1" ? "FOTA concluída com sucesso" : "FOTA com erro"));
  if (grupo === "s1") campo("comando", [v.STATUS], (s) => (s === "1" ? "Login aceito" : "Login recusado (o rastreador vai dormir)"));
  if (grupo === "s4") campo("comando", [v.COUNT, v.PERIOD], (c, p) => `Enviar ${c} posição(ões), a cada ${p || 0} s`);
  if (grupo === "s5") campo("comando", [v.PARAM], (x) => `Ler ${x}`);
  if (grupo === "s6") campo("comando", [v.PARAM_VAL], (x) => `Gravar ${x}`);

  return {
    campos,
    bytes: tokens,
    aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "",
    separador: ",",
    perfil: "MT2000",
  };
}

// Protocolo Teltonika (AVL — Codec 8 / Codec 8 Extended), conforme a wiki oficial
// (wiki.teltonika-gps.com/view/Teltonika_Data_Sending_Protocols). Pacote binário:
// Preamble(4)=00000000 | Tamanho dos dados(4) | Codec ID(1) | Nº registros(1) |
// registros AVL | Nº registros de novo(1) | CRC-16(4, só os 2 últimos bytes valem).
// Codec 8 usa 1 byte para ID/contadores de I/O; Codec 8 Extended usa 2 bytes (e tem um
// grupo a mais, NX, para valores de tamanho variável) — é a diferença que a Teltonika
// recomenda migrar para poder usar AVL IDs acima de 255.
const TELTONIKA_CODEC = { "08": "Codec 8", "8E": "Codec 8 Extended", "10": "Codec 16", "0C": "Codec 12 (comandos GPRS)" };

// Nome e conversão dos AVL IDs mais comuns, conforme a Teltonika Data Sending Parameters ID
// de FMC130 (a mesma numeração AVL vale para a família FMB9XX/FMB130/FMM130/FMC130).
// IDs não mapeados aqui aparecem como "IO <id>" com o valor bruto em hex e decimal.
// 3º item do array = true quando o conversor recebe o hex bruto (texto/ID), não o inteiro.
const TELTONIKA_IO_INFO = {
  1: ["Entrada Digital 1", (v) => (v ? "Ativa" : "Inativa")],
  2: ["Entrada Digital 2", (v) => (v ? "Ativa" : "Inativa")],
  3: ["Entrada Digital 3", (v) => (v ? "Ativa" : "Inativa")],
  4: ["Contador de pulsos (Entrada Digital 1)", (v) => String(v)],
  5: ["Contador de pulsos (Entrada Digital 2)", (v) => String(v)],
  6: ["Entrada Analógica 2", (v) => `${(v / 1000).toFixed(3)} V`],
  9: ["Entrada Analógica 1", (v) => `${(v / 1000).toFixed(3)} V`],
  10: ["Status do cartão SD", (v) => (v ? "Presente" : "Ausente/erro")],
  12: ["Combustível usado (GPS)", (v) => `${(v / 1000).toFixed(3)} L`],
  13: ["Taxa de consumo (GPS)", (v) => `${(v / 100).toFixed(2)} L/100km`],
  15: ["Pontuação eco (Eco Score)", (v) => (v / 100).toFixed(2)],
  16: ["Odômetro total", (v) => `${(v / 1000).toFixed(2)} km`],
  17: ["Acelerômetro eixo X", (v) => `${telInt16Signed(v)} mG`],
  18: ["Acelerômetro eixo Y", (v) => `${telInt16Signed(v)} mG`],
  19: ["Acelerômetro eixo Z", (v) => `${telInt16Signed(v)} mG`],
  20: ["Bateria do sensor BLE #2", (v) => `${v}%`],
  21: ["Sinal GSM", (v) => `Nível ${v}`],
  22: ["Bateria do sensor BLE #3", (v) => `${v}%`],
  23: ["Bateria do sensor BLE #4", (v) => `${v}%`],
  24: ["Velocidade (GPS)", (v) => `${v} km/h`],
  25: ["Temperatura BLE #1", telBleTemp],
  26: ["Temperatura BLE #2", telBleTemp],
  27: ["Temperatura BLE #3", telBleTemp],
  28: ["Temperatura BLE #4", telBleTemp],
  29: ["Bateria do sensor BLE #1", (v) => `${v}%`],
  30: ["Número de DTCs (OBD)", (v) => String(v)],
  31: ["Carga do motor, % (OBD)", (v) => `${v}%`],
  32: ["Temperatura do líquido de arrefecimento (OBD)", (v) => `${v} °C`],
  33: ["Ajuste de combustível de curto prazo 1 (OBD)", (v) => `${v}%`],
  34: ["Pressão de combustível (OBD)", (v) => `${v} kPa`],
  35: ["Pressão absoluta no coletor de admissão (OBD)", (v) => `${v} kPa`],
  36: ["RPM do motor (OBD)", (v) => `${v} rpm`],
  37: ["Velocidade do veículo (OBD)", (v) => `${v} km/h`],
  38: ["Avanço de ignição (OBD)", (v) => `${v}°`],
  39: ["Temperatura do ar de admissão (OBD)", (v) => `${v} °C`],
  40: ["Fluxo de ar MAF (OBD)", (v) => `${(v / 100).toFixed(2)} g/s`],
  41: ["Posição da borboleta (OBD)", (v) => `${v}%`],
  42: ["Tempo de funcionamento desde partida (OBD)", (v) => `${v} s`],
  43: ["Distância percorrida com MIL ligada (OBD)", (v) => `${v} km`],
  44: ["Pressão relativa do trilho de combustível (OBD)", (v) => `${(v / 10).toFixed(1)} kPa`],
  45: ["Pressão direta do trilho de combustível (OBD)", (v) => `${(v / 10).toFixed(1)} kPa`],
  46: ["EGR comandado (OBD)", (v) => `${v}%`],
  47: ["Erro de EGR (OBD)", (v) => `${v}%`],
  48: ["Nível de combustível (OBD)", (v) => `${v}%`],
  49: ["Distância desde códigos limpos (OBD)", (v) => `${v} km`],
  50: ["Pressão barométrica (OBD)", (v) => `${v} kPa`],
  51: ["Tensão do módulo de controle (OBD)", (v) => `${v} mV`],
  52: ["Valor de carga absoluta (OBD)", (v) => `${v}%`],
  53: ["Temperatura do ar ambiente (OBD)", (v) => `${v} °C`],
  54: ["Tempo com MIL ligada (OBD)", (v) => `${v} min`],
  55: ["Tempo desde códigos limpos (OBD)", (v) => `${v} min`],
  56: ["Pressão absoluta do trilho de combustível (OBD)", (v) => `${v * 10} kPa`],
  57: ["Autonomia da bateria híbrida (OBD)", (v) => `${v}%`],
  58: ["Temperatura do óleo do motor (OBD)", (v) => `${v} °C`],
  59: ["Avanço da injeção de combustível (OBD)", (v) => `${(v * 0.01).toFixed(2)}°`],
  60: ["Taxa de consumo do motor (OBD)", (v) => `${(v / 100).toFixed(2)} L/h`],
  66: ["Tensão externa", (v) => `${(v / 1000).toFixed(2)} V`],
  67: ["Tensão da bateria interna", (v) => `${(v / 1000).toFixed(2)} V`],
  68: ["Corrente da bateria interna", (v) => `${v} mA`],
  69: ["Status GNSS", (v) => ({ 0: "Desligado", 1: "Ligado, com fix", 2: "Ligado, sem fix", 3: "Em sleep" }[v] ?? String(v))],
  72: ["Temperatura Dallas 1", (v) => `${(telInt32Signed(v) / 10).toFixed(1)} °C`],
  73: ["Temperatura Dallas 2", (v) => `${(telInt32Signed(v) / 10).toFixed(1)} °C`],
  74: ["Temperatura Dallas 3", (v) => `${(telInt32Signed(v) / 10).toFixed(1)} °C`],
  75: ["Temperatura Dallas 4", (v) => `${(telInt32Signed(v) / 10).toFixed(1)} °C`],
  78: ["Chave iButton (ID do motorista)", (hex) => hex.toUpperCase(), true],
  80: ["Modo de dado", (v) => String(v)],
  81: ["Velocidade (CAN)", (v) => `${v} km/h`],
  82: ["Pedal do acelerador (CAN)", (v) => `${v}%`],
  83: ["Combustível usado (CAN)", (v) => `${(v / 10).toFixed(1)} L`],
  84: ["Nível de combustível, litros (CAN)", (v) => `${(v / 10).toFixed(1)} L`],
  85: ["RPM do motor (CAN)", (v) => `${v} rpm`],
  87: ["Odômetro total (CAN)", (v) => `${(v / 1000).toFixed(2)} km`],
  89: ["Nível de combustível, % (CAN)", (v) => `${v}%`],
  102: ["Horímetro do motor (CAN)", (v) => `${(v / 60).toFixed(2)} h`],
  105: ["Odômetro total contado (CAN)", (v) => `${(v / 1000).toFixed(2)} km`],
  107: ["Combustível usado contado (CAN)", (v) => `${(v / 10).toFixed(1)} L`],
  113: ["Nível da bateria interna", (v) => `${v}%`],
  114: ["Torque do motor, % (CAN)", (v) => `${v}%`],
  115: ["Temperatura do motor (CAN)", (v) => `${((v << 16 >> 16) / 10).toFixed(1)} °C`],
  179: ["Saída Digital 1", (v) => (v ? "Ativa" : "Inativa")],
  180: ["Saída Digital 2", (v) => (v ? "Ativa" : "Inativa")],
  181: ["PDOP", (v) => (v / 10).toFixed(1)],
  182: ["HDOP", (v) => (v / 10).toFixed(1)],
  86: ["Umidade BLE #1", (v) => `${(v / 10).toFixed(1)}%RH`],
  104: ["Umidade BLE #2", (v) => `${(v / 10).toFixed(1)}%RH`],
  106: ["Umidade BLE #3", (v) => `${(v / 10).toFixed(1)}%RH`],
  108: ["Umidade BLE #4", (v) => `${(v / 10).toFixed(1)}%RH`],
  175: ["Evento de autogeofence", (v) => (v ? "Entrada" : "Saída")],
  199: ["Odômetro parcial (trip)", (v) => `${(v / 1000).toFixed(2)} km`],
  200: ["Modo de repouso (sleep)", (v) => String(v)],
  205: ["ID da célula GSM (Cell ID)", (v) => String(v)],
  206: ["Código de área GSM (LAC)", (v) => String(v)],
  207: ["Tag RFID (ID lida)", (hex) => hex.toUpperCase(), true],
  236: ["Alarme", (v) => (v ? "Disparado" : "Normal")],
  237: ["Tipo de rede (Network Type)", (v) => String(v)],
  238: ["ID de usuário (User ID)", (hex) => hex.toUpperCase(), true],
  239: ["Ignição", (v) => (v ? "Ligada" : "Desligada")],
  240: ["Movimento", (v) => (v ? "Em movimento" : "Parado")],
  241: ["Operadora GSM ativa", (v) => String(v)],
  243: ["Duração do evento de condução econômica (ms)", (v) => `${v} ms`],
  246: ["Reboque (Towing)", (v) => (v ? "Detectado" : "Normal")],
  247: ["Detecção de colisão (Crash)", (v) => (v === 2 ? "Registro de rastro da colisão (Crash Trace Record)" : v ? "Colisão detectada" : "Normal")],
  248: ["Imobilizador", (v) => ({ 0: "iButton não conectado", 1: "iButton conectado (imobilizador)", 2: "iButton conectado (condução autorizada)" }[v] ?? String(v))],
  249: ["Interferência GNSS (jamming)", (v) => (v ? "Início da interferência" : "Fim da interferência")],
  250: ["Evento de viagem (trip)", (v) => ({ 0: "Viagem finalizada", 1: "Viagem iniciada", 2: "Status: Trabalho", 3: "Status: Particular" }[v] ?? (v >= 4 && v <= 9 ? `Status customizado ${v}` : String(v)))],
  251: ["Marcha lenta (Idling)", (v) => (v ? "Em marcha lenta" : "Normal")],
  252: ["Desconexão de energia (Unplug)", (v) => (v ? "Desconectado" : "Normal")],
  253: ["Tipo de condução econômica (green driving)", (v) => ({ 1: "Aceleração", 2: "Frenagem", 3: "Curva" }[v] ?? String(v))],
  254: ["Valor da condução econômica (green driving)", (v) => `${(v / 10).toFixed(1)} g`],
  255: ["Excesso de velocidade", (v) => `${v} km/h`],
  263: ["Status Bluetooth", (v) => String(v)],
  303: ["Movimento instantâneo", (v) => (v ? "Em movimento" : "Parado")],
  317: ["Contador de eventos de colisão", (v) => String(v)],
  325: ["VIN (CAN)", (hex) => hexParaTexto(hex).replace(/\0+$/, ""), true],
  380: ["Saída Digital 3", (v) => (v ? "Ativa" : "Inativa")],
  381: ["Ground Sense", (v) => (v ? "Ativo" : "Inativo")],
  449: ["Contador de tempo com ignição ligada", (v) => `${(v / 3600).toFixed(2)} h`],
};

// Mesma ideia de telInt32Signed, mas pra campos AVL de 2 bytes com sinal (ex: acelerômetro).
function telInt16Signed(v) {
  return v > 0x7fff ? v - 0x10000 : v;
}

// BLE Temperature #1-4 (IDs 25-28): multiplicador 0.1 °C, com códigos de erro fixos.
function telBleTemp(v) {
  if (v === 4000) return "Erro: sensor em estado anormal";
  if (v === 3000) return "Erro: sensor não encontrado";
  if (v === 2000) return "Erro: falha ao interpretar dado do sensor";
  return `${(telInt16Signed(v) / 10).toFixed(1)} °C`;
}

// IDs de evento "Geofencing Zone N" (1-50) não seguem uma faixa contígua — mapeados conforme
// a tabela "Eventual I/O elements" da documentação FMB9XX.
const TELTONIKA_GEOFENCE_ZONA_ID = {
  1: 155, 2: 156, 3: 157, 4: 158, 5: 159, 6: 61, 7: 62, 8: 63, 9: 64, 10: 65,
  11: 70, 12: 88, 13: 91, 14: 92, 15: 93, 16: 94, 17: 95, 18: 96, 19: 97, 20: 98,
  21: 99, 22: 153, 23: 154, 24: 190, 25: 191, 26: 192, 27: 193, 28: 194, 29: 195, 30: 196,
  31: 197, 32: 198, 33: 208, 34: 209, 35: 216, 36: 217, 37: 218, 38: 219, 39: 220, 40: 221,
  41: 222, 42: 223, 43: 224, 44: 225, 45: 226, 46: 227, 47: 228, 48: 229, 49: 230, 50: 231,
};
for (const [zona, id] of Object.entries(TELTONIKA_GEOFENCE_ZONA_ID)) {
  TELTONIKA_IO_INFO[id] = [`Geofence zona ${zona} (evento)`, (v) => (v ? "Entrada" : "Saída")];
}

// Converte um inteiro sem sinal (até 32 bits, como hexParaInt devolve) pro valor com sinal
// equivalente — necessário pros campos AVL de 4 bytes que são "Signed" (ex: temperatura Dallas).
function telInt32Signed(v) {
  return v > 0x7fffffff ? v - 0x100000000 : v;
}

// IDs que ganham o badge colorido de uma chave já existente (ver quebraStringTom/
// quebraStringNivelBateria) quando viram linha dinâmica da tabela.
const TELTONIKA_IO_CHAVE_BADGE = {
  239: "ignicao",
  113: "bateria",
  236: "alarme",
  246: "alarme",
  251: "alarme",
  252: "alarme",
  249: "alarme",
};

function telIoNomeFinal(id, valorHex) {
  const info = TELTONIKA_IO_INFO[id];
  if (!info) {
    const v = hexParaInt(valorHex || "0");
    return { nome: `IO ${id}`, final: `0x${valorHex} (${v})` };
  }
  const [nome, conversor, usaHexBruto] = info;
  return { nome, final: conversor(usaHexBruto ? valorHex : hexParaInt(valorHex || "0")) };
}

// CRC-16/IBM (ARC): poly 0xA001, init 0x0000 — o cálculo usado pelo protocolo Teltonika.
function crc16Ibm(bytesHex) {
  let crc = 0x0000;
  for (const h of bytesHex) {
    crc ^= parseInt(h, 16);
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
  }
  return crc & 0xffff;
}

// Lê o bloco de elementos de I/O a partir de "pos". No Codec 8 (não extendido) o Event IO ID,
// os contadores e os IDs de cada item usam 1 byte; no Codec 8 Extended usam 2 bytes e há um
// grupo a mais (NX) para valores de tamanho variável (Length (2) + Value (N)).
function telParseIoBloco(bytes, pos, extendido) {
  const tamId = extendido ? 2 : 1;
  const ler = (p, q) => bytes.slice(p, p + q).join("");
  if (pos + tamId * 2 > bytes.length) return null;
  const eventoId = hexParaInt(ler(pos, tamId));
  pos += tamId * 2; // Event IO ID + Nº total de IDs (a soma dos grupos abaixo já dá esse total).
  const itens = [];
  for (const tamanhoValor of [1, 2, 4, 8]) {
    if (pos + tamId > bytes.length) break;
    const n = hexParaInt(ler(pos, tamId));
    pos += tamId;
    for (let i = 0; i < n && pos + tamId + tamanhoValor <= bytes.length; i++) {
      const id = hexParaInt(ler(pos, tamId));
      const inicioValor = pos + tamId;
      itens.push({ id, valorHex: ler(inicioValor, tamanhoValor), inicio: pos, fim: inicioValor + tamanhoValor });
      pos = inicioValor + tamanhoValor;
    }
  }
  if (extendido && pos + tamId <= bytes.length) {
    const nx = hexParaInt(ler(pos, tamId));
    pos += tamId;
    for (let i = 0; i < nx && pos + tamId + 2 <= bytes.length; i++) {
      const id = hexParaInt(ler(pos, tamId));
      const tamanhoValor = hexParaInt(ler(pos + tamId, 2));
      const inicioValor = pos + tamId + 2;
      if (inicioValor + tamanhoValor > bytes.length) break;
      itens.push({ id, valorHex: ler(inicioValor, tamanhoValor), inicio: pos, fim: inicioValor + tamanhoValor });
      pos = inicioValor + tamanhoValor;
    }
  }
  return { eventoId, itens, fimPos: pos };
}

// Pacote de identificação (handshake), enviado antes dos pacotes AVL: 2 bytes de tamanho +
// IMEI em ASCII (sem preamble). Devolve null quando o hex não bate com esse formato, pra
// quebrarString() seguir tentando os outros protocolos.
function parseTeltonikaImei(bytes) {
  const tamanho = hexParaInt(bytes[0] + bytes[1]);
  if (!(tamanho >= 8 && tamanho <= 17) || bytes.length !== 2 + tamanho) return null;
  const imeiHex = bytes.slice(2, 2 + tamanho).join("");
  const imei = hexParaTexto(imeiHex);
  if (!/^[0-9]+$/.test(imei)) return null;
  return {
    campos: {
      possivelRastreador: { bruto: bytes.slice(0, 2).join(""), final: "Teltonika (protocolo AVL) — identificação", inicioByte: 0, fimByte: 2 },
      tipoPacote: { bruto: bytes.slice(0, 2).join(""), final: "Login (identificação por IMEI)", inicioByte: 0, fimByte: 2 },
      idImei: { bruto: imeiHex, final: imei, inicioByte: 2, fimByte: 2 + tamanho },
    },
    bytes,
    aviso: "",
    perfil: "TELTONIKA",
  };
}

// Codec 12: comando/resposta GPRS Teltonika em texto ASCII (ex: "getinfo", "#GET VERSION"),
// não é um registro AVL. Layout: Preamble(4) | Tamanho dos dados(4) | Codec ID(1)=0x0C |
// Qtd de comandos(1, ignorado) | Tipo(1)=0x05 comando / 0x06 resposta | Tamanho do comando(4) |
// Comando (ASCII) | Qtd de comandos de novo(1) | CRC-16(4, só os 2 últimos bytes valem).
function parseTeltonikaCodec12(bytes) {
  const ler = (p, q) => bytes.slice(p, p + q).join("");
  const campos = {
    possivelRastreador: { bruto: ler(0, 4), final: "Teltonika — Codec 12 (comando/resposta GPRS)", inicioByte: 0, fimByte: 4 },
  };
  if (bytes.length < 15) {
    return { campos, bytes, aviso: "Aviso: pacote incompleto para decodificar o Codec 12.", perfil: "TELTONIKA" };
  }

  const problemas = [];
  const dataFieldLength = hexParaInt(ler(4, 4));
  campos.tipoPacote = { bruto: bytes[8], final: TELTONIKA_CODEC["0C"], inicioByte: 8, fimByte: 9 };

  const tipoMsgHex = bytes[10].toUpperCase();
  campos.tipoMensagem = {
    bruto: bytes[10],
    final: tipoMsgHex === "05" ? "Comando (servidor → equipamento)" : tipoMsgHex === "06" ? "Resposta (equipamento → servidor)" : `Desconhecido (0x${tipoMsgHex})`,
    inicioByte: 10,
    fimByte: 11,
  };

  const tamanhoComando = hexParaInt(ler(11, 4));
  const inicioComando = 15;
  const fimComando = inicioComando + tamanhoComando;
  const qtdFim = fimComando + 1;
  if (bytes.length < qtdFim + 4) {
    problemas.push("pacote menor que o esperado pelo tamanho de comando declarado");
    return { campos, bytes, aviso: `Aviso: ${problemas.join("; ")}.`, perfil: "TELTONIKA" };
  }

  const comandoHex = ler(inicioComando, tamanhoComando);
  campos.comando = { bruto: comandoHex, final: hexParaTexto(comandoHex).replace(/\r\n$/, ""), inicioByte: inicioComando, fimByte: fimComando };
  campos.qtdComandos = {
    bruto: ler(fimComando, 1),
    final: `${hexParaInt(ler(fimComando, 1))} comando(s)`,
    inicioByte: fimComando,
    fimByte: qtdFim,
  };

  const crcFull = ler(qtdFim, 4);
  campos.crc = { bruto: crcFull, final: `0x${crcFull.toUpperCase()}`, inicioByte: qtdFim, fimByte: qtdFim + 4 };

  const tamanhoTotalEsperado = 12 + dataFieldLength;
  if (bytes.length !== tamanhoTotalEsperado) {
    problemas.push(`tamanho declarado ${tamanhoTotalEsperado} bytes, recebidos ${bytes.length}`);
  } else {
    const crcCalculado = crc16Ibm(bytes.slice(8, 8 + dataFieldLength));
    const crcRecebido = hexParaInt(ler(qtdFim + 2, 2));
    if (crcRecebido !== crcCalculado) problemas.push("CRC-16 não confere");
  }

  return { campos, bytes, aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "", perfil: "TELTONIKA" };
}

// Pacote AVL (posições). Decodifica campo a campo só o 1º registro do pacote (igual o GT06 faz
// com o layout de exemplo); "ioElementos" lista todos os IOs desse registro.
function parseTeltonikaAvl(bytes) {
  const ler = (p, q) => bytes.slice(p, p + q).join("");
  const campos = {
    possivelRastreador: { bruto: ler(0, 4), final: "Teltonika (protocolo AVL)", inicioByte: 0, fimByte: 4 },
  };
  if (bytes.length < 10) {
    return { campos, bytes, aviso: "Aviso: pacote incompleto — faltam bytes do cabeçalho (tamanho/codec/nº de registros).", perfil: "TELTONIKA" };
  }

  const problemas = [];
  const dataFieldLength = hexParaInt(ler(4, 4));
  const codecIdHex = bytes[8].toUpperCase();
  const extendido = codecIdHex === "8E";
  campos.tipoPacote = {
    bruto: bytes[8],
    final: TELTONIKA_CODEC[codecIdHex] || `Desconhecido (0x${codecIdHex})`,
    inicioByte: 8,
    fimByte: 9,
  };

  const numeroDeDados = hexParaInt(bytes[9]);
  campos.contador = { bruto: bytes[9], final: `${numeroDeDados} registro(s) AVL no pacote`, inicioByte: 9, fimByte: 10 };

  const tamanhoTotalEsperado = 12 + dataFieldLength;
  if (bytes.length !== tamanhoTotalEsperado) {
    problemas.push(`tamanho declarado ${tamanhoTotalEsperado} bytes, recebidos ${bytes.length}`);
  } else {
    const crcCalculado = crc16Ibm(bytes.slice(8, 8 + dataFieldLength));
    const crcRecebido = hexParaInt(ler(8 + dataFieldLength + 2, 2));
    if (crcRecebido !== crcCalculado) problemas.push("CRC-16 não confere");
  }

  if (codecIdHex !== "08" && !extendido) {
    problemas.push(`codec 0x${codecIdHex} ainda não é decodificado campo a campo (só Codec 8 e Codec 8 Extended)`);
    return { campos, bytes, aviso: `Aviso: ${problemas.join("; ")}.`, perfil: "TELTONIKA" };
  }

  const pos0 = 10;
  if (bytes.length >= pos0 + 24) {
    let pos = pos0;
    const epochMs = hexParaInt(ler(pos, 8));
    const dataUtc = new Date(epochMs);
    const dataBrasilia = new Date(dataUtc.getTime() - 3 * 60 * 60 * 1000);
    campos.data = { bruto: ler(pos, 8), final: formatarDataBR(dataBrasilia), inicioByte: pos, fimByte: pos + 8 };
    campos.hora = { bruto: ler(pos, 8), final: formatarHoraBR(dataBrasilia), inicioByte: pos, fimByte: pos + 8 };
    pos += 8;
    pos += 1; // Priority (0 baixa, 1 alta, 2 pânico) — ainda sem campo próprio na tabela padrão.

    const lonHex = ler(pos, 4);
    const latHex = ler(pos + 4, 4);
    const altHex = ler(pos + 8, 2);
    const anguloHex = ler(pos + 10, 2);
    const satHex = ler(pos + 12, 1);
    const velHex = ler(pos + 13, 2);
    const lon = telInt32Signed(hexParaInt(lonHex)) / 10000000;
    const lat = telInt32Signed(hexParaInt(latHex)) / 10000000;
    const satelites = hexParaInt(satHex);

    campos.longitude = { bruto: lonHex, final: formatarCoordenada(lon), inicioByte: pos, fimByte: pos + 4 };
    campos.latitude = { bruto: latHex, final: formatarCoordenada(lat), inicioByte: pos + 4, fimByte: pos + 8 };
    campos.altitude = { bruto: altHex, final: `${hexParaInt(altHex)} m`, inicioByte: pos + 8, fimByte: pos + 10 };
    campos.curso = { bruto: anguloHex, final: `${hexParaInt(anguloHex)}°`, inicioByte: pos + 10, fimByte: pos + 12 };
    campos.satelites = { bruto: satHex, final: String(satelites), inicioByte: pos + 12, fimByte: pos + 13 };
    campos.velocidade = { bruto: velHex, final: `${hexParaInt(velHex)} km/h`, inicioByte: pos + 13, fimByte: pos + 15 };
    campos.gpsFixo = {
      bruto: satHex,
      final: satelites > 0 ? "Posicionado (GPS)" : "Sem fix (0 satélites)",
      inicioByte: pos + 12,
      fimByte: pos + 13,
    };
    pos += 15;

    const bloco = telParseIoBloco(bytes, pos, extendido);
    let linhasExtras = [];
    if (bloco) {
      campos.motivoEnvio = {
        bruto: ler(pos, extendido ? 2 : 1),
        final:
          bloco.eventoId === 0
            ? "Registro periódico (sem IO de evento)"
            : `${telIoNomeFinal(bloco.eventoId, "0").nome} mudou de valor (gerou o registro)`,
        inicioByte: pos,
        fimByte: pos + (extendido ? 2 : 1),
      };

      // Cada equipamento/configuração manda um conjunto diferente de IOs — em vez de um
      // esquema fixo de colunas, cada IO que vier no pacote vira a sua própria linha na tabela
      // (nome a partir de TELTONIKA_IO_INFO; "IO <id>" quando não é um ID conhecido).
      linhasExtras = bloco.itens.map((it) => {
        const { nome, final } = telIoNomeFinal(it.id, it.valorHex);
        return {
          label: nome,
          bruto: it.valorHex,
          final,
          inicioByte: it.inicio,
          fimByte: it.fim,
          chave: TELTONIKA_IO_CHAVE_BADGE[it.id],
        };
      });
    }

    if (numeroDeDados > 1) {
      problemas.push(`pacote tem ${numeroDeDados} registros AVL — só o 1º está decodificado campo a campo aqui`);
    }

    return {
      campos,
      bytes,
      aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "",
      perfil: "TELTONIKA",
      linhasExtras,
    };
  }

  return { campos, bytes, aviso: problemas.length ? `Aviso: ${problemas.join("; ")}.` : "", perfil: "TELTONIKA" };
}

// Devolve { campos, bytes, aviso, separador, perfil }: campos[chave] = { bruto, final, inicioByte, fimByte }
// (campo ausente = não encontrado nessa string → exibe "-").
// aviso = erro de entrada ou problema de tamanho/CRC; "" quando está tudo certo.
// Roteamento: RST;... → RST (Absolut); *ET → E3; ~ → J-R12 String; { → J-R12 JSON; [ → MT2000;
// ST300STT;/... → ST310U/ST340UR; STT;/ALT;... → Suntech Universal;
// hex 5E... → J-R12 Zip; hex 81/82/83... → Suntech Zip; hex 00000000... → Teltonika AVL;
// hex 02+tamanho+10..14/16/1B → ST310U/ST340UR Zip; hex 00+tamanho+IMEI ASCII → Teltonika (login); hex 78 78 → GT06.
// Decodifica ignorando a auto-detecção por conteúdo, usando o parser do protocolo escolhido no menu
// "Escolher protocolo" do Quebra-String — útil quando fabricantes diferentes reaproveitam o mesmo
// formato de pacote (ex.: GT06 x X3Tech, ambos 78 78/79 79 + CRC-ITU) e o conteúdo sozinho não dá
// pra diferenciar com segurança.
function quebrarStringForcado(texto, protocolo) {
  switch (protocolo) {
    case "rst":
      return parseRSTTexto(texto);
    case "e3":
      return parseE3(texto);
    case "mt2000":
      return parseMT2000(texto);
    case "st310u-texto":
      return parseST310UTexto(texto);
    case "st340ur-texto":
      return parseST340URTexto(texto);
    case "suntech-texto":
      return parseSuntechNormal(texto);
    case "jr12-texto":
      return parseJR12String(texto);
    case "jr12-json":
      return parseJR12Json(texto);
  }

  // Demais protocolos forçados são todos em hex — mesma limpeza/validação usada na auto-detecção.
  const hexLimpo = texto.replace(/0x/gi, "").replace(/[\s:,\-]+/g, "").toUpperCase();
  if (!hexLimpo) return { campos: {}, bytes: [], aviso: "" };
  if (hexLimpo.length % 2 !== 0 || !/^[0-9A-F]+$/.test(hexLimpo)) {
    return { campos: {}, bytes: [], aviso: "Entrada inválida: use hex em número par de dígitos." };
  }
  const bytes = hexParaBytes(hexLimpo);

  switch (protocolo) {
    case "jr12-zip":
      return parseJR12Zip(bytes);
    case "suntech-zip":
      return parseSuntechZip(bytes);
    case "st310u-zip":
      return parseST310UZip(bytes);
    case "st340ur-zip":
      return parseST340URZip(bytes);
    case "teltonika":
      return bytes.length > 8 && bytes[8].toUpperCase() === "0C" ? parseTeltonikaCodec12(bytes) : parseTeltonikaAvl(bytes);
    case "teltonika-login":
      return (
        parseTeltonikaImei(bytes) || {
          campos: {},
          bytes,
          aviso: "Não reconheci como pacote de login Teltonika (2 bytes de tamanho + IMEI em ASCII).",
        }
      );
    case "gt06":
      return { campos: parseGT06(bytes), bytes, aviso: gt06Validar(bytes), perfil: "GT06" };
    case "x3tech":
      return { campos: parseX3Tech(bytes), bytes, aviso: gt06Validar(bytes), perfil: "X3TECH" };
    default:
      return { campos: {}, bytes, aviso: `Protocolo "${protocolo}" não reconhecido.` };
  }
}

function quebrarString(strBruta, forcarProtocolo = "auto") {
  const texto = (strBruta || "").trim().replace(/^(\\r\\n)+/, "").trim();
  if (forcarProtocolo && forcarProtocolo !== "auto") return quebrarStringForcado(texto, forcarProtocolo);
  if (/^RST;/i.test(texto)) return parseRSTTexto(texto);
  if (/^\*?ET\s*,/i.test(texto)) return parseE3(texto);
  if (texto.startsWith("[")) return parseMT2000(texto);
  if (/^ST300(STT|EMG|EVT|ALT|ALV|UEX|HTE);/i.test(texto)) {
    const ehST340 = /^ST300(UEX|HTE);/i.test(texto) || texto.split(";")[2] === "04";
    return ehST340 ? parseST340URTexto(texto) : parseST310UTexto(texto);
  }
  if (/^A?(STT|ALT|ALV|UEX|TRV|CAM|FTR|CID|MNT|RFA|GED|PRM|ACK|CRR);/i.test(texto)) return parseSuntechNormal(texto);
  if (texto.startsWith("~")) return parseJR12String(texto);
  if (texto.startsWith("{")) return parseJR12Json(texto);

  // Aceita "0x78 0x78", "78:78", "78-78", "78,78" além de hex corrido.
  const hexLimpo = texto.replace(/0x/gi, "").replace(/[\s:,\-]+/g, "").toUpperCase();
  if (!hexLimpo) return { campos: {}, bytes: [], aviso: "" };
  if (hexLimpo.length % 2 !== 0 || !/^[0-9A-F]+$/.test(hexLimpo)) {
    return {
      campos: {},
      bytes: [],
      aviso:
        "Entrada inválida: use hex em número par de dígitos (GT06, J-R12 Zip, Suntech Zip, ST310U/ST340UR Zip, Teltonika), texto *ET (E3), ~...$ ou JSON (J-R12), ST300STT;... (ST310U/ST340UR), STT;... (Suntech), [...] (MT2000).",
    };
  }

  const bytes = hexParaBytes(hexLimpo);
  if (bytes[0] === "02" && Object.values(ST310U_RELATORIOS).some(([, hdr]) => hdr === bytes[3])) {
    return bytes[3] === "1B" || bytes[3] === "16" || bytes[9] === "04"
      ? parseST340URZip(bytes)
      : parseST310UZip(bytes);
  }
  if (bytes[0] === "5E") return parseJR12Zip(bytes);
  if (ST_ZIP_HDR[bytes[0]]) return parseSuntechZip(bytes);
  if (bytes.slice(0, 4).join("") === "00000000") {
    return bytes.length > 8 && bytes[8].toUpperCase() === "0C" ? parseTeltonikaCodec12(bytes) : parseTeltonikaAvl(bytes);
  }
  if (bytes[0] === "00" && bytes.length >= 4) {
    const possivelImei = parseTeltonikaImei(bytes);
    if (possivelImei) return possivelImei;
  }
  const prefixo = bytes[0] + bytes[1];
  if (prefixo !== "7878" && prefixo !== "7979") {
    return {
      campos: {},
      bytes,
      aviso:
        "Equipamento não reconhecido: o hex precisa começar com 78 78 ou 79 79 (GT06/CRX1/CRX3), 5E (J-R12 Zip), 81/82/83... (Suntech Zip), 02 ... 10–14/16/1B (ST310U/ST340UR Zip) ou 00 00 00 00 (Teltonika AVL).",
    };
  }

  return { campos: parseGT06(bytes), bytes, aviso: gt06Validar(bytes), perfil: "GT06" };
}

export { QUEBRA_STRING_CAMPOS, QUEBRA_STRING_PERFIS, GT06_NIVEL_BATERIA, quebrarString };
