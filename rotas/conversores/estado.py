"""Estado em memória dos Conversores (2026-12-09).

Cada Conversor guarda a planilha carregada e os registros em edição num
dicionário do processo (file_id -> entry), usado ao longo de ~10 rotas. Isso
continua em memória — e por isso o gunicorn fica com 1 worker (ver
gunicorn.conf.py) —, mas sem crescer para sempre: cada `get` marca o último
uso e cada planilha nova descarta as paradas há mais de PARADO_SEGUNDOS.
Todo acesso continua dentro do lock de cada conversor.
"""
import time

PARADO_SEGUNDOS = 3 * 3600


class UploadsConversor(dict):
    """dict file_id -> entry (dict). `get` marca o último uso; guardar uma
    entrada nova (`dic[file_id] = entry`) primeiro limpa as paradas."""

    def get(self, chave, padrao=None):
        entry = super().get(chave, padrao)
        if isinstance(entry, dict):
            entry["_usado_em"] = time.monotonic()
        return entry

    def __setitem__(self, chave, entry):
        self.limpar_parados()
        entry["_usado_em"] = time.monotonic()
        super().__setitem__(chave, entry)

    def limpar_parados(self, agora=None):
        agora = time.monotonic() if agora is None else agora
        parados = [k for k, e in self.items() if agora - e.get("_usado_em", agora) > PARADO_SEGUNDOS]
        for chave in parados:
            del self[chave]
        return len(parados)
