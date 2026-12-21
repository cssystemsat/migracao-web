// Tipos do motor.js (decodificadores do Quebra-String, em JS de propósito).

// Um campo decodificado. inicioByte/fimByte: posições (fim exclusivo) na
// lista de bytes/tokens, para ligar a linha da tabela à faixa de bytes.
export type CampoDecodificado = {
  bruto?: string;
  final?: string | number;
  inicioByte?: number;
  fimByte?: number;
};

// Linha fora do esquema fixo (ex.: cada elemento de I/O do Teltonika).
export type LinhaExtra = CampoDecodificado & { label: string; chave?: string };

export type ResultadoQuebraString = {
  campos: Record<string, CampoDecodificado | undefined>;
  bytes: string[];
  aviso?: string;
  separador?: string; // exibido entre os tokens (texto); hex não tem
  perfil?: string; // chave de QUEBRA_STRING_PERFIS; sem perfil, sem tabela
  linhasExtras?: LinhaExtra[];
};

export const QUEBRA_STRING_CAMPOS: readonly { chave: string; label: string }[];
export const QUEBRA_STRING_PERFIS: Readonly<Record<string, readonly string[]>>;
export const GT06_NIVEL_BATERIA: readonly string[];
export function quebrarString(strBruta: string, forcarProtocolo?: string): ResultadoQuebraString;
