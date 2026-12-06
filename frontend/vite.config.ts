/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Flask local (servidor isolado: scripts/dev/servidor_local.py). Dá pra trocar
// com FLASK_URL=http://127.0.0.1:5000 npm run dev.
const FLASK_URL = process.env.FLASK_URL || "http://127.0.0.1:5052";

export default defineConfig(({ command }) => ({
  plugins: [react()],
  // O build é servido pelo Flask em /static/dist/ (ver vite_assets.py); no
  // servidor de desenvolvimento os arquivos ficam na raiz (/@vite/client, /src/…).
  base: command === "build" ? "/static/dist/" : "/",
  build: {
    outDir: "../static/dist",
    emptyOutDir: true,
    manifest: "manifest.json",
    // A tela de Churn (React + Recharts) dá ~680 kB (~200 kB gzip). Ela só
    // desce quando a tela abre (import() no main.tsx); a entrada fica em ~2 kB.
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      // Sem index.html próprio: as telas React são "ilhas" montadas dentro do
      // index.html do Flask (window.montarTela<Nome>(container)).
      input: "src/main.tsx",
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Tudo que não é do próprio Vite (/@vite, /src, /node_modules…) vai pro
    // Flask: as páginas, /static e /api. Abrindo http://localhost:5173 a página
    // e a API ficam na mesma origem (cookie de sessão funciona) e as telas
    // React recarregam ao salvar (HMR).
    proxy: {
      "^/(?!@|src/|node_modules/).*": { target: FLASK_URL, changeOrigin: false },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/testes/setup.ts"],
  },
}));
