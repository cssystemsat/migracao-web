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

// Retira uma flag encerrada do quadro (POST /api/flags/<id>/retirar-quadro).
// true = retirou (quem chamou atualiza a sua tela); a flag continua na Ficha.
export async function flagsRetirarDoQuadro(f: { id: number; cliente?: { nome?: string | null } | null }) {
  if (!confirm(`Retirar a flag de ${f.cliente ? f.cliente.nome : "este cliente"} do quadro agora?\n\nEla continua guardada na Ficha do cliente.`)) return false;
  try {
    await flagApi(`/api/flags/${f.id}/retirar-quadro`, "POST");
    return true;
  } catch (e) {
    alert((e as Error).message);
    return false;
  }
}
