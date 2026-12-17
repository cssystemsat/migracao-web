import { useCallback, useEffect, useRef, useState } from "react";
import { Botao } from "../../componentes/Botao";
import { Modal } from "../../componentes/Modal";

// Ajuste da foto de perfil (arrastar + zoom, prévia em círculo). A imagem
// fica num quadrado de VISOR px; ao salvar, o mesmo enquadramento é
// redesenhado em TAMANHO px e vira JPEG base64 (avatar pequeno).
export const VISOR = 260;
export const TAMANHO = 200;
const ZOOM_MAX = 4;

type Corte = { escalaMin: number; escala: number; x: number; y: number };

// Nunca deixa aparecer fundo vazio dentro do quadrado.
export function limitar(c: Corte, w: number, h: number): Corte {
  const lw = w * c.escala;
  const lh = h * c.escala;
  return { ...c, x: Math.min(0, Math.max(VISOR - lw, c.x)), y: Math.min(0, Math.max(VISOR - lh, c.y)) };
}

// Zoom mantendo parado o ponto sob o cursor (ou o centro, pelo slider).
export function comZoom(c: Corte, zoom: number, w: number, h: number, cx = VISOR / 2, cy = VISOR / 2): Corte {
  const z = Math.min(ZOOM_MAX, Math.max(1, zoom));
  const escala = c.escalaMin * z;
  const fator = escala / c.escala;
  return limitar({ ...c, escala, x: cx - (cx - c.x) * fator, y: cy - (cy - c.y) * fator }, w, h);
}

// Começa centralizado, cobrindo o quadrado.
export function corteInicial(w: number, h: number): Corte {
  const escalaMin = VISOR / Math.min(w, h);
  return { escalaMin, escala: escalaMin, x: (VISOR - w * escalaMin) / 2, y: (VISOR - h * escalaMin) / 2 };
}

function desenhar(canvas: HTMLCanvasElement, img: HTMLImageElement, c: Corte, tamanho: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const k = tamanho / VISOR;
  ctx.fillStyle = "#fff"; // JPEG não tem transparência
  ctx.fillRect(0, 0, tamanho, tamanho);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, c.x * k, c.y * k, img.width * c.escala * k, img.height * c.escala * k);
}

export function CorteFoto({ img, aoCancelar, aoSalvar }: {
  img: HTMLImageElement; aoCancelar: () => void; aoSalvar: (foto: string) => Promise<void>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [corte, setCorte] = useState(() => corteInicial(img.width, img.height));
  const [salvando, setSalvando] = useState(false);
  const arrasto = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const corteAtual = useRef(corte);
  corteAtual.current = corte;

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = VISOR * dpr;
    cv.height = VISOR * dpr;
    desenhar(cv, img, corte, VISOR * dpr);
  }, [img, corte]);

  const escalaTela = () => VISOR / (canvas.current?.getBoundingClientRect().width || VISOR);

  // wheel com preventDefault precisa de listener não passivo.
  const aoRodar = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const r = canvas.current!.getBoundingClientRect();
    const k = VISOR / (r.width || VISOR);
    const c = corteAtual.current;
    const zoom = (c.escala / c.escalaMin) * (e.deltaY < 0 ? 1.08 : 1 / 1.08);
    setCorte(comZoom(c, zoom, img.width, img.height, (e.clientX - r.left) * k, (e.clientY - r.top) * k));
  }, [img]);
  useEffect(() => {
    const cv = canvas.current;
    cv?.addEventListener("wheel", aoRodar, { passive: false });
    return () => cv?.removeEventListener("wheel", aoRodar);
  }, [aoRodar]);

  const salvar = async () => {
    const cv = document.createElement("canvas");
    cv.width = TAMANHO;
    cv.height = TAMANHO;
    desenhar(cv, img, corte, TAMANHO);
    setSalvando(true);
    try {
      await aoSalvar(cv.toDataURL("image/jpeg", 0.85));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal titulo="Ajustar foto" aoFechar={aoCancelar} className="modal-foto-corte" focarCampo={false}>
      <p className="foto-corte-dica">Arraste a imagem para posicionar e use o zoom para aproximar.</p>
      <div className="foto-corte-area">
        <canvas ref={canvas} className={arrasto.current ? "arrastando" : undefined} aria-label="Enquadramento da foto"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            arrasto.current = { px: e.clientX, py: e.clientY, x: corte.x, y: corte.y };
            e.currentTarget.classList.add("arrastando");
          }}
          onPointerMove={(e) => {
            const a = arrasto.current;
            if (!a) return;
            const k = escalaTela();
            setCorte((c) => limitar({ ...c, x: a.x + (e.clientX - a.px) * k, y: a.y + (e.clientY - a.py) * k }, img.width, img.height));
          }}
          onPointerUp={(e) => { arrasto.current = null; e.currentTarget.classList.remove("arrastando"); }}
          onPointerCancel={(e) => { arrasto.current = null; e.currentTarget.classList.remove("arrastando"); }} />
        <div className="foto-corte-mascara" />
      </div>
      <label className="foto-corte-zoom">
        <span>−</span>
        <input type="range" min="1" max={ZOOM_MAX} step="0.01" aria-label="Zoom" value={corte.escala / corte.escalaMin}
          onChange={(e) => setCorte((c) => comZoom(c, Number(e.target.value), img.width, img.height))} />
        <span>+</span>
      </label>
      <Botao papel="primary" carregando={salvando} onClick={salvar}>Salvar foto</Botao>
    </Modal>
  );
}
