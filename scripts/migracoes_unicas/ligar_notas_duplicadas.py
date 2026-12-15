"""Notas que já viraram acontecimento ANTES de 2026-12-15 ficaram duplicadas:
o antigo "Registrar como acontecimento" criava um evento novo e a nota
continuava existindo. Este script acha esses pares e (com --aplicar) liga a
nota ao acontecimento por `cliente_comentarios.evento_id` — a nota some da
lista de notas e o acontecimento ganha "veio de uma nota". Nada é apagado.

Par = mesmo cliente, nota ainda solta (sem evento_id) e texto da nota
IDÊNTICO à descrição do acontecimento (só os espaços das pontas ignorados).

Relatório:
  LIGAR    1 nota <-> 1 acontecimento, sem ambiguidade
  REVISAR  a nota bate com mais de um acontecimento, ou o acontecimento com
           mais de uma nota — fica de fora (decidir à mão)

Uso (DATABASE_URL apontando pro banco certo; faça backup antes em produção):
    python -m scripts.migracoes_unicas.ligar_notas_duplicadas            # só lista
    python -m scripts.migracoes_unicas.ligar_notas_duplicadas --aplicar  # grava
Em produção: python -m scripts.dev.em_producao scripts.migracoes_unicas.ligar_notas_duplicadas [--aplicar]
"""
import sys
from collections import defaultdict

from db_sql import obter_sessao
from models import ClienteComentario, ClienteEvento


def encontrar_pares(notas, eventos):
    """Função pura. `notas`: [(id, cliente_id, texto)] só das soltas;
    `eventos`: [(id, cliente_id, descricao)] sem nota ligada.
    Devolve (ligar, revisar): ligar = [(nota_id, evento_id)];
    revisar = [(nota_ids, evento_ids)] de cada grupo ambíguo."""
    notas_por_chave = defaultdict(list)
    for nid, cid, texto in notas:
        t = (texto or "").strip()
        if t:
            notas_por_chave[(cid, t)].append(nid)
    eventos_por_chave = defaultdict(list)
    for eid, cid, descricao in eventos:
        d = (descricao or "").strip()
        if d:
            eventos_por_chave[(cid, d)].append(eid)
    ligar, revisar = [], []
    for chave in sorted(set(notas_por_chave) & set(eventos_por_chave), key=lambda c: (c[0], c[1])):
        ns, es = sorted(notas_por_chave[chave]), sorted(eventos_por_chave[chave])
        if len(ns) == 1 and len(es) == 1:
            ligar.append((ns[0], es[0]))
        else:
            revisar.append((ns, es))
    return ligar, revisar


def main(aplicar):
    with obter_sessao() as s:
        ligados = {e for (e,) in s.query(ClienteComentario.evento_id).filter(ClienteComentario.evento_id.isnot(None))}
        notas = [
            (n.id, n.cliente_id, n.texto)
            for n in s.query(ClienteComentario).filter(ClienteComentario.evento_id.is_(None))
        ]
        eventos = [
            (e.id, e.cliente_id, e.descricao)
            for e in s.query(ClienteEvento).filter(ClienteEvento.origem_tipo.is_(None))
            if e.id not in ligados
        ]
        ligar, revisar = encontrar_pares(notas, eventos)
        por_nota = {n.id: n for n in s.query(ClienteComentario).filter(ClienteComentario.id.in_([n for n, _ in ligar] or [0]))}
        for nid, eid in ligar:
            nota = por_nota[nid]
            print(f"LIGAR    cliente {nota.cliente_id}  nota {nid} ({nota.autor_nome}, {nota.criado_em:%d/%m/%Y %H:%M}) "
                  f"-> acontecimento {eid}  | {nota.texto[:70]!r}")
            if aplicar:
                nota.evento_id = eid
        for ns, es in revisar:
            print(f"REVISAR  notas {ns} x acontecimentos {es}")
        print(f"\n{len(ligar)} para ligar, {len(revisar)} para revisar."
              + ("" if aplicar else " Nada gravado (rode com --aplicar)."))
        if not aplicar:
            s.rollback()


if __name__ == "__main__":
    main("--aplicar" in sys.argv)
