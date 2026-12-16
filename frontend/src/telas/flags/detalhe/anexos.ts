// Anexos da flag (2026-12-15): tipos aceitos, tamanho e preparo do arquivo
// no navegador. Imagem é reduzida (lado maior até 1600px, igual ao Feed)
// antes de enviar; GIF e os outros arquivos vão como estão. Limites e tipos
// são conferidos de novo no backend (flags_sql).

export const ANEXO_MAX_BYTES = 5 * 1024 * 1024;
const LADO_MAX = 1600;

// tipo → ícone (Material Symbols).
export const ANEXO_TIPOS: Record<string, string> = {
  "image/jpeg": "image", "image/png": "image", "image/webp": "image", "image/gif": "image",
  "application/pdf": "picture_as_pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "table_chart",
  "application/vnd.ms-excel": "table_chart",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "description",
  "application/msword": "description",
  "text/csv": "table_chart",
  "text/plain": "description",
};

// Navegador às vezes não informa o tipo (ex.: .csv no Windows): cai pela extensão.
const POR_EXTENSAO: Record<string, string> = {
  pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword", csv: "text/csv", txt: "text/plain",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
};

export const ANEXO_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,.pdf,.xlsx,.xls,.docx,.doc,.csv,.txt";

export function tipoDoArquivo(arquivo: { name: string; type: string }): string | undefined {
  if (ANEXO_TIPOS[arquivo.type]) return arquivo.type;
  const ext = (arquivo.name.split(".").pop() || "").toLowerCase();
  return POR_EXTENSAO[ext];
}

export function tamanhoTexto(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// Print colado não tem nome: "print-2026-12-16-14-30-00.png".
export function nomeDoArquivo(arquivo: { name: string }, agora = new Date()) {
  return arquivo.name || `print-${agora.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
}

// Tamanho real (bytes) do conteúdo de um data URL base64.
export function bytesDoDataUrl(dataUrl: string) {
  const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);
}

// Data URL com o tipo certo no prefixo (o FileReader pode gravar
// "application/octet-stream" quando o navegador não conhece o tipo).
export function trocarTipoDataUrl(dataUrl: string, tipo: string) {
  return `data:${tipo};base64,${dataUrl.slice(dataUrl.indexOf(",") + 1)}`;
}

function lerDataUrl(arquivo: File) {
  return new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    leitor.onload = () => resolve(String(leitor.result || ""));
    leitor.readAsDataURL(arquivo);
  });
}

async function prepararImagem(arquivo: File, tipo: string) {
  const original = trocarTipoDataUrl(await lerDataUrl(arquivo), tipo);
  if (tipo === "image/gif") return original;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Arquivo de imagem inválido."));
    i.src = original;
  });
  const escala = Math.min(1, LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
  if (escala === 1 && arquivo.size <= ANEXO_MAX_BYTES) return original;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * escala);
  canvas.height = Math.round(img.naturalHeight * escala);
  const ctx = canvas.getContext("2d");
  if (!ctx) return original;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if (tipo === "image/png") return canvas.toDataURL("image/png");
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

// Corpo do POST /api/flags/<id>/anexos. Lança Error com o motivo curto
// ("maior que 5 MB", "tipo de arquivo não aceito").
export async function prepararAnexo(arquivo: File) {
  const nome = nomeDoArquivo(arquivo);
  const tipo = tipoDoArquivo(arquivo);
  if (!tipo) throw new Error("tipo de arquivo não aceito");
  const imagem = tipo.startsWith("image/");
  if (!imagem && arquivo.size > ANEXO_MAX_BYTES) throw new Error("maior que 5 MB");
  const conteudo = imagem ? await prepararImagem(arquivo, tipo) : trocarTipoDataUrl(await lerDataUrl(arquivo), tipo);
  // Tamanho real do que vai ser guardado (imagem pode ter encolhido).
  const tamanho = bytesDoDataUrl(conteudo);
  if (tamanho > ANEXO_MAX_BYTES) throw new Error("maior que 5 MB");
  return { nome_arquivo: nome, conteudo, tamanho };
}
