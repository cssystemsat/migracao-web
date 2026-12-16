import { api } from "../../api";
import type { FlagDetalhe, UsuarioOpcao } from "./detalhe/tipos";

// Chamada às rotas de flag (/api/flags/...): {ok:false} vira Error com a
// mensagem do servidor, como o flagApi do JS antigo.
type Resposta = { ok: boolean; error?: string; flag?: FlagDetalhe; usuarios?: UsuarioOpcao[] };

export async function flagApi(url: string, metodo = "GET", corpo?: unknown) {
  const init: RequestInit = { method: metodo };
  if (corpo !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(corpo);
  }
  const data = await api<Resposta>(url, init);
  if (!data.ok) throw new Error(data.error || "Falha na operação.");
  return data;
}
