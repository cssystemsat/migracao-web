"""App em http://127.0.0.1:5000 com o banco e as integrações de PRODUÇÃO
(grava em produção). Só roda de propósito, pelo atalho:

    .venv/Scripts/python.exe -m scripts.dev.em_producao scripts.dev.run_local

Para testar no local use o servidor isolado (scripts/dev/servidor_local.py,
porta 5052). Ver CONTRIBUTING.md, seção 8.
"""
import ambiente

if not ambiente.em_producao():
    raise SystemExit(
        "run_local é o app com o banco de PRODUÇÃO. Para o local: "
        ".venv/Scripts/python.exe -m scripts.dev.servidor_local (porta 5052). "
        "Para produção de propósito: .venv/Scripts/python.exe -m scripts.dev.em_producao scripts.dev.run_local"
    )
ambiente.carregar()

import app  # noqa: E402

app.app.run(host="127.0.0.1", port=5000, debug=False, threaded=True)
