"""Firestore FALSO em memória (com persistência opcional em JSON), pra subir o
app sem tocar no Firebase real. O Firestore hoje só guarda resíduos
(rastreadores/comandos) — o banco principal é SQL (DATABASE_URL).

Extraído do antigo dev_offline_preview.py (2026-12-05; apagado em 06/12/2026). Uso:
    from scripts.dev.firestore_fake import instalar
    instalar(arquivo_json_ou_None)   # ANTES de `import app`
"""
import json
import os
import threading
import time
import uuid
from datetime import datetime

import firebase_admin
from firebase_admin import credentials as fb_credentials, firestore as fb_firestore
from google.cloud.firestore import ArrayRemove, ArrayUnion, Increment

class StorePersistente(dict):
    """Dict {caminho(tupla): dados} que se grava em ARQUIVO_DADOS. A gravação
    é agrupada (1s depois da última escrita) — importar mil veículos não vira
    mil regravações do arquivo."""

    def __init__(self, arquivo=None):
        super().__init__()
        self._arquivo = arquivo
        self._lock = threading.Lock()
        self._timer = None

    def carregar(self):
        if not self._arquivo or not os.path.exists(self._arquivo):
            return False
        with open(self._arquivo, encoding="utf-8") as f:
            for caminho, dados in json.load(f):
                self[tuple(caminho)] = dados
        return True

    def marcar_alterado(self):
        if not self._arquivo:
            return
        with self._lock:
            if self._timer is None:
                self._timer = threading.Timer(1.0, self.gravar)
                self._timer.daemon = True
                self._timer.start()

    def gravar(self):
        if not self._arquivo:
            return
        with self._lock:
            self._timer = None
            # Lista de [caminho, dados] (não "a/b/c": id de documento pode ter "/").
            conteudo = [[list(k), v] for k, v in list(self.items())]
        tmp = self._arquivo + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(conteudo, f, ensure_ascii=False, default=str)
        os.replace(tmp, self._arquivo)


class FakeSnapshot:
    def __init__(self, doc_id, data, reference=None):
        self.id = doc_id
        self._data = data
        self.exists = data is not None
        self.reference = reference

    def to_dict(self):
        return dict(self._data) if self._data is not None else None


def _match(data, filtros):
    for f in filtros:
        atual = data.get(f.field_path)
        if f.op_string == "==" and atual != f.value:
            return False
        if f.op_string == "<" and not (atual is not None and _chave_ordem(atual) < _chave_ordem(f.value)):
            return False
        if f.op_string == "array_contains" and f.value not in (atual or []):
            return False
    return True


def _chave_ordem(valor):
    """Datas viram ISO (ver _normalizar_valor). Aqui o lado da consulta pode
    chegar como datetime e o gravado como texto — os dois passam pelo mesmo
    isoformat() antes de comparar, senão "T" e " " quebram a ordem."""
    if isinstance(valor, datetime):
        return valor.isoformat()
    if isinstance(valor, str):
        try:
            return datetime.fromisoformat(valor).isoformat()
        except ValueError:
            return valor
    return str(valor)


def _normalizar_valor(valor):
    """Datetime vira texto ISO ao gravar — é o que o JSON local guardaria de
    qualquer forma (default=str), mas aqui já fica certo na memória."""
    return valor.isoformat() if hasattr(valor, "isoformat") else valor


def _aplicar_dados(atual, data):
    """Mescla `data` em `atual` entendendo os sentinelas do Firestore que o
    app usa: ArrayUnion, ArrayRemove e Increment."""
    for chave, valor in data.items():
        if isinstance(valor, ArrayUnion):
            lista = list(atual.get(chave) or [])
            lista.extend(v for v in valor._values if v not in lista)
            atual[chave] = lista
        elif isinstance(valor, ArrayRemove):
            atual[chave] = [v for v in (atual.get(chave) or []) if v not in valor._values]
        elif isinstance(valor, Increment):
            atual[chave] = (atual.get(chave) or 0) + valor._value
        else:
            atual[chave] = _normalizar_valor(valor)
    return atual


class FakeDocumentRef:
    def __init__(self, store, path):
        self._store = store
        self.path = path
        self.id = path[-1]

    def get(self):
        return FakeSnapshot(self.id, self._store.get(self.path), reference=self)

    def set(self, data, merge=False):
        if merge and self.path in self._store:
            atual = _aplicar_dados(dict(self._store[self.path]), data)
            self._store[self.path] = atual
        else:
            self._store[self.path] = _aplicar_dados({}, data)
        self._store.marcar_alterado()

    def update(self, data):
        atual = _aplicar_dados(dict(self._store.get(self.path, {})), data)
        self._store[self.path] = atual
        self._store.marcar_alterado()

    def delete(self):
        self._store.pop(self.path, None)
        self._store.marcar_alterado()

    def collection(self, nome):
        return FakeCollectionRef(self._store, self.path + (nome,))

    @property
    def parent(self):
        """Collection que contém este documento — imita DocumentReference.parent
        do client de verdade (usado por collection_group pra achar o pai)."""
        return FakeCollectionRef(self._store, self.path[:-1])


class FakeCollectionRef:
    def __init__(self, store, path, filtros=None, limite=None, ordem=None):
        self._store = store
        self.path = path
        self._filtros = filtros or []
        self._limite = limite
        self._ordem = ordem or []

    def document(self, doc_id=None):
        if doc_id is None:
            doc_id = uuid.uuid4().hex
        return FakeDocumentRef(self._store, self.path + (doc_id,))

    @property
    def parent(self):
        """Documento que contém esta coleção — None se for coleção raiz (ex.:
        db.collection("clientes").parent). Imita CollectionReference.parent."""
        if len(self.path) <= 1:
            return None
        return FakeDocumentRef(self._store, self.path[:-1])

    def where(self, filter=None):
        return FakeCollectionRef(self._store, self.path, self._filtros + [filter], self._limite, self._ordem)

    def limit(self, n):
        return FakeCollectionRef(self._store, self.path, self._filtros, n, self._ordem)

    def order_by(self, campo, direction="ASCENDING"):
        return FakeCollectionRef(self._store, self.path, self._filtros, self._limite,
                                 self._ordem + [(campo, direction == "DESCENDING")])

    def count(self):
        return _Contagem(sum(1 for _ in self.stream()))

    def stream(self):
        prefixo = self.path
        resultados = []
        for caminho, dados in list(self._store.items()):
            if len(caminho) == len(prefixo) + 1 and caminho[:-1] == prefixo and _match(dados, self._filtros):
                resultados.append(FakeSnapshot(caminho[-1], dados, reference=FakeDocumentRef(self._store, caminho)))
        # Ordena do último critério pro primeiro (sort estável = ordem composta).
        for campo, desc in reversed(self._ordem):
            resultados.sort(key=lambda s: (s._data.get(campo) is None, str(s._data.get(campo) or "")), reverse=desc)
        if self._limite is not None:
            resultados = resultados[: self._limite]
        return iter(resultados)


class FakeClient:
    def __init__(self, store):
        self._store = store

    def collection(self, nome):
        return FakeCollectionRef(self._store, (nome,))

    def collection_group(self, nome):
        resultados = []
        for caminho, dados in list(self._store.items()):
            # Nome da coleção é sempre o penúltimo segmento do caminho do documento.
            if len(caminho) >= 2 and caminho[-2] == nome:
                resultados.append(FakeSnapshot(caminho[-1], dados, reference=FakeDocumentRef(self._store, caminho)))
        return _ResultadoFixo(resultados)


class _ResultadoFixo:
    def __init__(self, resultados):
        self._resultados = resultados

    def where(self, filter=None):
        return _ResultadoFixo([s for s in self._resultados if _match(s._data, [filter])])

    def count(self):
        return _Contagem(len(self._resultados))

    def stream(self):
        return iter(self._resultados)


class _Contagem:
    """Imita o retorno de query.count().get(): [[AggregationResult(value=n)]]."""
    def __init__(self, n):
        self.value = n

    def get(self):
        return [[self]]



def instalar(arquivo=None):
    """Troca o client do Firestore pelo fake. Chamar antes de `import app`."""
    import atexit
    os.environ.setdefault("FIREBASE_CREDENTIALS_JSON", '{"type": "service_account"}')
    store = StorePersistente(arquivo)
    store.carregar()
    if arquivo:
        atexit.register(store.gravar)
    fake = FakeClient(store)
    fb_credentials.Certificate = lambda *a, **k: object()
    firebase_admin.initialize_app = lambda *a, **k: None
    fb_firestore.client = lambda *a, **k: fake
    return fake
