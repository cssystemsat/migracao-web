/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { spawnSync } from "node:child_process";

// Windows: a mesma pasta pode chegar como "c:\..." (VS Code, cmd) ou
// "C:\..." (PowerShell). Com a letra minúscula o npx carrega o Vitest por
// "c:\...\vitest.mjs", mas o Vitest normaliza a raiz para "C:/": o setup.ts
// importa uma segunda cópia do Vitest e TODOS os testes falham com "Vitest
// failed to find the current suite". Como o Vitest já foi carregado quando
// esta config roda, a saída é reiniciá-lo uma vez com a letra maiúscula.
const comUnidadeMaiuscula = (caminho: string) => caminho.replace(/^[a-z]:/, (u) => u.toUpperCase());
const entrada = process.argv[1] ?? "";
if (process.platform === "win32" && /[\\/]vitest[\\/]/.test(entrada) && /^[a-z]:/.test(entrada)) {
  const r = spawnSync(process.execPath, [...process.execArgv, comUnidadeMaiuscula(entrada), ...process.argv.slice(2)], {
    cwd: comUnidadeMaiuscula(process.cwd()),
    stdio: "inherit",
  });
  process.exit(r.status ?? 1);
}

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
