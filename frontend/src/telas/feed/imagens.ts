import { IMAGEM_MAX_CHARS } from "./dados";

// Lado maior das imagens anexadas depois de redimensionar.
const LADO_MAX = 1600;

function lerComoDataUrl(arquivo: File) {
  return new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    leitor.onload = () => resolve(String(leitor.result || ""));
    leitor.readAsDataURL(arquivo);
  });
}

// Data URL pronta para enviar: JPG/PNG/WEBP são redimensionados e regravados
// em JPEG (PNG que cabe no limite fica PNG, mantendo a transparência); GIF
// vai como está para não perder a animação.
export async function prepararImagem(arquivo: File) {
  const original = await lerComoDataUrl(arquivo);
  if (arquivo.type === "image/gif") return original;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Arquivo de imagem inválido."));
    i.src = original;
  });
  const escala = Math.min(1, LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * escala);
  canvas.height = Math.round(img.naturalHeight * escala);
  const ctx = canvas.getContext("2d");
  if (!ctx) return original;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if (arquivo.type === "image/png") {
    const png = canvas.toDataURL("image/png");
    if (png.length <= IMAGEM_MAX_CHARS) return png;
  }
  // Fundo branco só no JPEG (PNG transparente que não coube vira JPEG).
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}
