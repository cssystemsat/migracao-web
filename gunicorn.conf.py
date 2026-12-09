"""Configuração do gunicorn em produção (Render). Lido AUTOMATICAMENTE da
pasta de onde o gunicorn é iniciado (raiz do repositório): o Start Command no
Render continua só `gunicorn app:app`. Precedência no gunicorn: este arquivo
< variável GUNICORN_CMD_ARGS < argumentos na linha de comando — então nada
de flags no Start Command nem GUNICORN_CMD_ARGS no Render, senão este arquivo
deixa de valer. Ver docs/DOCUMENTACAO_TECNICA.md (Stack) e
docs/HISTORICO_DECISOES.md (2026-12-09, concorrência com gthread).
"""

# Um processo com várias threads: atende requisições em paralelo (antes era
# `sync` com 1 thread, uma requisição por vez — o polling de um job esperava
# a tela pesada de outra pessoa terminar).
worker_class = "gthread"

# NÃO AUMENTAR: workers > 1 está bloqueado. O estado de cada Conversor
# (rotas/conversores/*: CONVERSOR_*_UPLOADS) ainda fica em memória do
# processo — com dois processos, o passo seguinte de um conversor pode cair
# no outro e não achar a planilha. Jobs, uploads, prévia da sincronização com
# a planilha e KML já estão no banco. Fixar aqui também ignora uma eventual
# WEB_CONCURRENCY no ambiente.
workers = 1

# Quase todo o trabalho é espera de rede (SSX, Firestore, Postgres, Google),
# então threads rendem bem e custam pouca memória. 8 dá folga para o polling
# dos jobs de várias pessoas + telas pesadas ao mesmo tempo. O pool do
# SQLAlchemy (5 + 10 de overflow, db_sql.py) comporta as 8 threads mais as
# threads de job/heartbeat, que abrem e fecham a sessão a cada acesso.
threads = 8

# No gthread o timeout mede se o PROCESSO está vivo (o laço principal avisa o
# arbiter enquanto as threads trabalham), não o tempo de cada requisição —
# uma requisição lenta não derruba mais o worker (e com ele os jobs em
# thread). 120 s dá margem para o worker não ser reciclado à toa.
timeout = 120
