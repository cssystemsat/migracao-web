"""Tags <script>/<link> das telas React (frontend/, build do Vite).

O build (``cd frontend && npm run build``) gera ``static/dist/`` com o
``manifest.json`` que liga a entrada (``src/main.tsx``) ao arquivo com hash.
``tags()`` lê o manifest e devolve as tags para o ``index.html``.

- Sem ``static/dist/manifest.json`` (build não rodado): devolve vazio. O
  sistema funciona igual; só as telas React não montam.
- Com ``VITE_DEV_SERVER`` (ex.: ``http://localhost:5173``): aponta para o
  servidor do Vite, com recarga ao salvar. Ver "Ambiente local" na
  DOCUMENTACAO_TECNICA.md.
"""
import json
import os
from pathlib import Path

from markupsafe import Markup, escape

ENTRADA = "src/main.tsx"
PASTA_DIST = Path(__file__).resolve().parent / "static" / "dist"
URL_DIST = "/static/dist/"

_cache = {"mtime": None, "manifest": None}


def _ler_manifest(pasta=PASTA_DIST):
    arquivo = Path(pasta) / "manifest.json"
    try:
        mtime = arquivo.stat().st_mtime
    except OSError:
        return None
    if _cache["mtime"] != mtime or _cache.get("pasta") != str(pasta):
        with open(arquivo, encoding="utf-8") as f:
            _cache.update(mtime=mtime, manifest=json.load(f), pasta=str(pasta))
    return _cache["manifest"]


def _tags_dev(servidor):
    base = servidor.rstrip("/")
    # Preâmbulo do @vitejs/plugin-react: necessário quando a página não vem do
    # index.html do próprio Vite (aqui vem do Flask).
    preambulo = (
        f'<script type="module">import RefreshRuntime from "{base}/@react-refresh";'
        "RefreshRuntime.injectIntoGlobalHook(window);"
        "window.$RefreshReg$ = () => {};"
        "window.$RefreshSig$ = () => (type) => type;"
        "window.__vite_plugin_react_preamble_installed__ = true;</script>"
    )
    return Markup(
        preambulo
        + f'\n<script type="module" src="{escape(base)}/@vite/client"></script>'
        + f'\n<script type="module" src="{escape(base)}/{ENTRADA}"></script>'
    )


def tags(pasta=PASTA_DIST, servidor_dev=None):
    servidor = servidor_dev if servidor_dev is not None else os.environ.get("VITE_DEV_SERVER", "")
    if servidor:
        return _tags_dev(servidor)
    manifest = _ler_manifest(pasta)
    if not manifest or ENTRADA not in manifest:
        return Markup("")
    entrada = manifest[ENTRADA]
    partes = []
    vistos = set()

    def css_de(chave):
        if chave in vistos or chave not in manifest:
            return
        vistos.add(chave)
        item = manifest[chave]
        for imp in item.get("imports", []):
            css_de(imp)
        for css in item.get("css", []):
            partes.append(f'<link rel="stylesheet" href="{escape(URL_DIST + css)}">')

    css_de(ENTRADA)
    for imp in entrada.get("imports", []):
        if imp in manifest:
            partes.append(f'<link rel="modulepreload" href="{escape(URL_DIST + manifest[imp]["file"])}">')
    partes.append(f'<script type="module" src="{escape(URL_DIST + entrada["file"])}"></script>')
    return Markup("\n".join(partes))
