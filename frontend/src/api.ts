// Fetch único das telas React. Trata a resposta igual ao parseJsonResponse
// do static/js/nucleo.js, com as mesmas mensagens, pra quem usa o sistema não
// ver diferença entre uma tela React e uma antiga.

export class ErroApi extends Error {
  constructor(mensagem: string, readonly status: number) {
    super(mensagem);
    this.name = "ErroApi";
  }
}

// Mesmas regras do parseJsonResponse: sessão expirada (fetch seguiu o redirect
// pro /login-app), corpo que não é JSON com erro HTTP (ex.: timeout do Render
// devolvendo HTML) e corpo que não é JSON com 200. JSON válido volta como
// veio, inclusive {ok: false, error} — quem chama decide o que fazer.
export async function lerRespostaJson<T>(resp: Response): Promise<T> {
  const texto = await resp.text();
  if (resp.redirected && new URL(resp.url).pathname === "/login-app") {
    throw new ErroApi("Sua sessão expirou. Entre novamente e repita a operação.", resp.status);
  }
  try {
    return JSON.parse(texto) as T;
  } catch {
    if (!resp.ok) {
      throw new ErroApi("O servidor demorou para responder. Tente novamente em alguns segundos.", resp.status);
    }
    throw new ErroApi("Resposta inesperada do servidor.", resp.status);
  }
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, { credentials: "same-origin", ...init });
  return lerRespostaJson<T>(resp);
}
