"""Estado das operações longas que rodam numa thread (tabela `jobs`,
2026-12-09). Ver models.Job.

Antes cada tela tinha um dicionário *_JOBS em memória: num restart/deploy do
Render o status se perdia e, com mais de um worker do gunicorn, o polling
podia cair num processo que não conhecia o job. Agora:

- A rota cria o job (`criar_job`) e dispara a função com
  `iniciar_job_em_thread`, que também mantém um heartbeat a cada
  HEARTBEAT_SEGUNDOS enquanto a função roda (o envio de SMS dorme entre
  linhas; a verificação SSX faz chamadas de até 120 s).
- A função grava o andamento por `ProgressoJob` (em lote: no máximo a cada
  1 s ou 20 itens, e sempre no fim) e termina com `concluir` ou `falhar`.
- `buscar` marca como "interrompido" um job "rodando" sem sinal de vida há
  mais de INTERROMPIDO_APOS (o processo que rodava morreu). Toda escrita do
  andamento só vale com status "rodando": um job interrompido não volta.
- Logs: ficam todos os erros e só as últimas LIMITE_LOGS_COMUNS mensagens
  comuns. No Postgres o append é `logs || novos` (não regrava a lista); a
  cada FOLGA_COMPACTACAO mensagens comuns a mais, uma gravação descarta as
  mais antigas. No SQLite (servidor local e testes) é ler-somar-gravar.
- A thread nunca usa `session`: token/auth são resolvidos na requisição e
  passados como argumento — e nunca gravados aqui.
"""
import json
import logging
import os
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select, text, update

from db_sql import obter_sessao, obter_sessao_leitura
from models import Job

INTERROMPIDO_APOS = timedelta(seconds=int(os.environ.get("JOB_INTERROMPIDO_APOS_SEGUNDOS", "120")))
HEARTBEAT_SEGUNDOS = float(os.environ.get("JOB_HEARTBEAT_SEGUNDOS", "30"))
MENSAGEM_INTERROMPIDO = "O servidor reiniciou durante a operação. Confira o log para ver até onde foi."
LIMITE_LOGS_COMUNS = 500
FOLGA_COMPACTACAO = 100
DIAS_GUARDADOS = 30
_INTERVALO_LIMPEZA_SEGUNDOS = 3600
_ultima_limpeza = 0.0

_log = logging.getLogger(__name__)


class JobEncerrado(Exception):
    """O job deixou de estar "rodando" (foi marcado como interrompido)
    enquanto a thread ainda trabalhava: ela para sem gravar mais nada."""


def _agora():
    return datetime.now(timezone.utc)


def _eh_postgres(sessao):
    return sessao.get_bind().dialect.name == "postgresql"


def compactar_logs(logs, manter=LIMITE_LOGS_COMUNS):
    """Todos os erros + as `manter` mensagens comuns mais recentes, na
    ordem original. Mesma regra do SQL do Postgres em atualizar_progresso."""
    comuns = [i for i, entrada in enumerate(logs) if not entrada.get("e")]
    descartar = set(comuns[:max(len(comuns) - manter, 0)])
    return [entrada for i, entrada in enumerate(logs) if i not in descartar]


# --- Escrita --------------------------------------------------------------

def criar_job(tipo, total=0, usuario_id=None):
    """Cria o job já como "rodando" e devolve o id (uuid hex)."""
    _limpar_antigos_se_preciso()
    job_id = uuid.uuid4().hex
    agora = _agora()
    with obter_sessao() as sessao:
        sessao.add(Job(id=job_id, tipo=tipo, status="rodando", total=total, atual=0, sucessos=0, erros=0,
                       logs=[], usuario_id=usuario_id or None, criado_em=agora, atualizado_em=agora))
    return job_id


_SQL_APPEND_PG = text("""
    UPDATE jobs SET
        logs = logs || CAST(:novos AS jsonb),
        atual = COALESCE(:atual, atual), sucessos = COALESCE(:sucessos, sucessos),
        erros = COALESCE(:erros, erros), atualizado_em = :agora
    WHERE id = :id AND status = 'rodando'
""")

# Mesma regra de compactar_logs: numera as entradas (WITH ORDINALITY),
# conta as comuns da mais nova pra mais velha e fica com erros + as `manter`
# comuns mais recentes, na ordem original.
_SQL_APPEND_COMPACTANDO_PG = text("""
    UPDATE jobs SET
        logs = (
            SELECT COALESCE(jsonb_agg(x.elem ORDER BY x.ord), CAST('[]' AS jsonb))
            FROM (
                SELECT t.elem, t.ord,
                       row_number() OVER (PARTITION BY (t.elem ->> 'e') IS NOT NULL ORDER BY t.ord DESC) AS rn
                FROM jsonb_array_elements(jobs.logs || CAST(:novos AS jsonb)) WITH ORDINALITY AS t(elem, ord)
            ) x
            WHERE (x.elem ->> 'e') IS NOT NULL OR x.rn <= :manter
        ),
        atual = COALESCE(:atual, atual), sucessos = COALESCE(:sucessos, sucessos),
        erros = COALESCE(:erros, erros), atualizado_em = :agora
    WHERE id = :id AND status = 'rodando'
""")


def atualizar_progresso(job_id, atual=None, sucessos=None, erros=None, novos_logs=(), manter_ultimos=None):
    """Grava o andamento e acrescenta `novos_logs` (entradas
    {"i", "m", "e"?} — ver ProgressoJob). Com `manter_ultimos`, descarta
    as mensagens comuns mais antigas além desse número. Devolve False se o
    job não está mais "rodando" (nada é gravado)."""
    novos_logs = list(novos_logs)
    agora = _agora()
    with obter_sessao() as sessao:
        if _eh_postgres(sessao):
            params = {"id": job_id, "novos": json.dumps(novos_logs, ensure_ascii=False), "atual": atual,
                      "sucessos": sucessos, "erros": erros, "agora": agora}
            if manter_ultimos is not None:
                resultado = sessao.execute(_SQL_APPEND_COMPACTANDO_PG, {**params, "manter": manter_ultimos})
            else:
                resultado = sessao.execute(_SQL_APPEND_PG, params)
            return resultado.rowcount == 1

        job = sessao.get(Job, job_id, with_for_update=True)
        if job is None or job.status != "rodando":
            return False
        logs = list(job.logs or []) + novos_logs
        if manter_ultimos is not None:
            logs = compactar_logs(logs, manter_ultimos)
        job.logs = logs
        if atual is not None:
            job.atual = atual
        if sucessos is not None:
            job.sucessos = sucessos
        if erros is not None:
            job.erros = erros
        job.atualizado_em = agora
        return True


def _encerrar(job_id, **valores):
    agora = _agora()
    with obter_sessao() as sessao:
        resultado = sessao.execute(
            update(Job).where(Job.id == job_id, Job.status == "rodando")
            .values(atualizado_em=agora, concluido_em=agora, **valores)
        )
        return resultado.rowcount == 1


def concluir(job_id, resultado=None):
    valores = {"status": "concluido"}
    if resultado is not None:
        valores["resultado"] = resultado
    return _encerrar(job_id, **valores)


def falhar(job_id, mensagem):
    return _encerrar(job_id, status="erro", erro=str(mensagem))


def heartbeat(job_id):
    with obter_sessao() as sessao:
        sessao.execute(update(Job).where(Job.id == job_id, Job.status == "rodando").values(atualizado_em=_agora()))


# --- Leitura --------------------------------------------------------------

def _como_dict(job):
    return {
        "id": job.id, "tipo": job.tipo, "status": job.status, "total": job.total, "atual": job.atual,
        "sucessos": job.sucessos, "erros": job.erros, "logs": list(job.logs or []),
        "resultado": dict(job.resultado) if job.resultado else None, "erro": job.erro,
        "usuario_id": job.usuario_id, "criado_em": job.criado_em, "atualizado_em": job.atualizado_em,
        "concluido_em": job.concluido_em,
    }


def _marcar_interrompidos(sessao, *filtros):
    agora = _agora()
    return sessao.execute(
        update(Job).where(Job.status == "rodando", Job.atualizado_em < agora - INTERROMPIDO_APOS, *filtros)
        .values(status="interrompido", erro=MENSAGEM_INTERROMPIDO, concluido_em=agora)
    ).rowcount


def buscar(job_id, tipo=None):
    """O job como dict, ou None se não existe (ou é de outro `tipo`). Um job
    "rodando" sem sinal de vida há mais de INTERROMPIDO_APOS vira
    "interrompido" aqui (o processo que o rodava morreu)."""
    with obter_sessao_leitura() as sessao:
        job = sessao.get(Job, job_id)
        if job is None or (tipo is not None and job.tipo != tipo):
            return None
        dados = _como_dict(job)
    if dados["status"] == "rodando" and _sem_sinal_de_vida(dados["atualizado_em"]):
        with obter_sessao() as sessao:
            _marcar_interrompidos(sessao, Job.id == job_id)
        with obter_sessao_leitura() as sessao:
            dados = _como_dict(sessao.get(Job, job_id))
    return dados


def _sem_sinal_de_vida(atualizado_em):
    if atualizado_em.tzinfo is None:  # SQLite devolve sem fuso (gravado em UTC)
        atualizado_em = atualizado_em.replace(tzinfo=timezone.utc)
    return _agora() - atualizado_em > INTERROMPIDO_APOS


def rodando_do_tipo(tipo):
    """Id de um job desse tipo ainda vivo, ou None (os sem sinal de vida
    viram "interrompido" antes)."""
    with obter_sessao() as sessao:
        _marcar_interrompidos(sessao, Job.tipo == tipo)
        return sessao.scalar(select(Job.id).where(Job.tipo == tipo, Job.status == "rodando")
                             .order_by(Job.criado_em.desc()).limit(1))


def montar_status(job, logs_desde=None):
    """JSON das rotas de status: o mesmo formato dos dicionários antigos
    (status, atual, total, sucessos, erros, logs como lista de textos) com
    os campos de `resultado` no topo. `logs_desde=N` devolve só as
    mensagens de posição >= N; `logs_total` diz a próxima posição."""
    logs = job["logs"]
    logs_total = logs[-1]["i"] + 1 if logs else 0
    if logs_desde:
        logs = [entrada for entrada in logs if entrada["i"] >= logs_desde]
    corpo = {
        "status": job["status"], "atual": job["atual"], "total": job["total"],
        "sucessos": job["sucessos"], "erros": job["erros"],
        "logs": [entrada["m"] for entrada in logs], "logs_total": logs_total,
    }
    if job["erro"]:
        corpo["erro"] = job["erro"]
    corpo.update(job["resultado"] or {})
    return corpo


# --- Limpeza --------------------------------------------------------------

def limpar_antigos(dias=DIAS_GUARDADOS):
    with obter_sessao() as sessao:
        return sessao.execute(delete(Job).where(Job.criado_em < _agora() - timedelta(days=dias))).rowcount


def _limpar_antigos_se_preciso():
    """No máximo uma vez por hora por processo, ao criar um job."""
    global _ultima_limpeza
    if time.monotonic() - _ultima_limpeza < _INTERVALO_LIMPEZA_SEGUNDOS and _ultima_limpeza:
        return
    _ultima_limpeza = time.monotonic()
    try:
        limpar_antigos()
    except Exception:
        _log.exception("Falha ao limpar jobs antigos")


# --- Andamento em lote ----------------------------------------------------

class ProgressoJob:
    """Acumula o andamento de um job e grava no máximo a cada `intervalo`
    segundos ou `lote` itens — e sempre em `finalizar()`. Só a thread do
    job escreve nos logs dele, então ela sabe a posição de cada mensagem e
    quantas comuns já estão no banco (para decidir quando compactar).

    Se o job deixou de estar "rodando" (interrompido), a gravação levanta
    JobEncerrado e a thread para. Falha de banco numa gravação intermediária
    não derruba o job: as mensagens ficam pendentes para a próxima."""

    def __init__(self, job_id, intervalo=1.0, lote=20):
        self.job_id = job_id
        self.atual = self.sucessos = self.erros = 0
        self._intervalo = intervalo
        self._lote = lote
        self._pendentes = []
        self._proxima_posicao = 0
        self._comuns_no_banco = 0
        self._itens_sem_gravar = 0
        self._ultima_gravacao = time.monotonic()

    def log(self, mensagem, erro=False):
        entrada = {"i": self._proxima_posicao, "m": str(mensagem)}
        if erro:
            entrada["e"] = True
        self._proxima_posicao += 1
        self._pendentes.append(entrada)

    def registrar(self, atual, sucesso, mensagem=None):
        """Um item processado: soma sucesso/erro, registra a mensagem (como
        erro se `sucesso` é falso) e grava se já passou do intervalo/lote."""
        self.atual = atual
        if sucesso:
            self.sucessos += 1
        else:
            self.erros += 1
        if mensagem is not None:
            self.log(mensagem, erro=not sucesso)
        self._itens_sem_gravar += 1
        if self._itens_sem_gravar >= self._lote or time.monotonic() - self._ultima_gravacao >= self._intervalo:
            self.gravar(tolerar_falha=True)

    def gravar(self, tolerar_falha=False):
        novos = self._pendentes
        comuns_novas = sum(1 for entrada in novos if not entrada.get("e"))
        manter = None
        if self._comuns_no_banco + comuns_novas > LIMITE_LOGS_COMUNS + FOLGA_COMPACTACAO:
            manter = LIMITE_LOGS_COMUNS
        try:
            ok = atualizar_progresso(self.job_id, self.atual, self.sucessos, self.erros, novos, manter_ultimos=manter)
        except Exception:
            if not tolerar_falha:
                raise
            _log.warning("Falha ao gravar andamento do job %s; tenta de novo na próxima", self.job_id, exc_info=True)
            return
        if not ok:
            raise JobEncerrado(self.job_id)
        self._pendentes = []
        self._comuns_no_banco = LIMITE_LOGS_COMUNS if manter is not None else self._comuns_no_banco + comuns_novas
        self._itens_sem_gravar = 0
        self._ultima_gravacao = time.monotonic()

    def finalizar(self, resultado=None):
        """Grava o que falta e marca o job como concluído."""
        self.gravar()
        concluir(self.job_id, resultado)


# --- Thread ---------------------------------------------------------------

def _logger_do_app():
    try:
        from flask import current_app, has_app_context
        if has_app_context():
            return current_app._get_current_object().logger
    except ImportError:
        pass
    return _log


def iniciar_job_em_thread(job_id, func, *args):
    """Roda `func(job_id, *args)` numa thread daemon, com uma segunda thread
    de heartbeat a cada HEARTBEAT_SEGUNDOS até a função terminar. Exceção
    inesperada: logger.exception + falhar(). A função é responsável por
    concluir o job (ProgressoJob.finalizar / concluir / falhar).

    Não passe nada que dependa de `session`: resolva token/auth na
    requisição e mande como argumento."""
    logger = _logger_do_app()
    terminou = threading.Event()

    def batimento():
        while not terminou.wait(HEARTBEAT_SEGUNDOS):
            try:
                heartbeat(job_id)
            except Exception:
                logger.warning("Falha no heartbeat do job %s", job_id, exc_info=True)

    def rodar():
        try:
            func(job_id, *args)
        except JobEncerrado:
            logger.info("Job %s parou: não está mais rodando (interrompido)", job_id)
        except Exception as e:
            logger.exception("Falha inesperada no job %s", job_id)
            try:
                falhar(job_id, f"Falha inesperada: {e}")
            except Exception:
                logger.exception("Falha ao marcar o job %s como erro", job_id)
        finally:
            terminou.set()

    threading.Thread(target=batimento, daemon=True, name=f"job-{job_id[:8]}-heartbeat").start()
    thread = threading.Thread(target=rodar, daemon=True, name=f"job-{job_id[:8]}")
    thread.start()
    return thread
