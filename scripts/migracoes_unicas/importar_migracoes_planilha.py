"""Importação única do histórico de migrações (2026-12-15) a partir da
planilha preenchida pelo time (modelo: aba "Migrações", uma linha por
tentativa de migração).

Uso (DATABASE_URL apontando pro banco certo):
    python -m scripts.migracoes_unicas.importar_migracoes_planilha <planilha.xlsx>
        Prévia: não grava nada. Mostra o que vai ser apagado/criado, os erros
        (que impedem a importação) e os avisos.
    python -m scripts.migracoes_unicas.importar_migracoes_planilha <planilha.xlsx> --aplicar
        Grava tudo numa transação só. Recusa se houver qualquer erro.

Decisões da usuária (2026-12-15):
- O painel passa a ter SÓ o que está na planilha, mais as migrações dos
  clientes em MANTER (DPS Control). Todas as outras migrações já
  cadastradas são apagadas (com veículos, modelos de comando e os
  acontecimentos de Migração da Timeline delas). Por isso rodar de novo é
  seguro: reimporta do zero, mantendo só as de MANTER.
- Vínculo com o cliente: pela coluna IdCentral (o número do IdCentral, que
  no banco fica em Cliente.codigo_idcentral; também aceita o idcentral da
  base, ex. SSX_ACATREM). Sem IdCentral: procura pelo nome da empresa
  (exato, normalizado) — inclusive clientes de churn. Não achou = empresa
  FORA DO CRM: a migração fica só no controle de Migração (cliente_id nulo,
  nome em Migracao.nome_empresa).
- Código repetido no cadastro (ex.: 829 em dois clientes): desempata pelo
  nome; se não der, é erro.
- Cada migração importada de cliente do CRM gera acontecimentos de Migração
  na Timeline (início e, se encerrada, finalização/cancelamento) com as
  datas da planilha.
"""
import argparse
import re
import sys
import unicodedata
import warnings
from collections import defaultdict
from datetime import date
from difflib import SequenceMatcher

import openpyxl

MANTER = ["DPS Control"]
RESPONSAVEL_TIMELINE = "Importação de migrações"
ABA = "Migrações"

STATUS = {
    "em andamento": ("em_andamento", ""),
    "paralisada": ("em_andamento", "paralisada"),
    "paralisado": ("em_andamento", "paralisada"),
    "finalizada": ("concluida", "concluida"),
    "finalizado": ("concluida", "concluida"),
    "concluida": ("concluida", "concluida"),
    "finalizada com pendencias": ("concluida", "concluida_pendencias"),
    "finalizado com pendencias": ("concluida", "concluida_pendencias"),
    "cancelada": ("cancelada", ""),
    "cancelado": ("cancelada", ""),
}
ETAPAS = {
    "analise coleta de dados": "analise",
    "aguardando envio de comandos": "aguardando_comandos",
    "comando enviado": "comando_enviado",
    "conferencia e reenvio": "conferencia",
}
SUFIXOS = re.compile(r"\b(ltda|me|epp|eireli|s ?a|mei)\b")


def normalizar(txt):
    txt = unicodedata.normalize("NFKD", str(txt or "")).encode("ascii", "ignore").decode("ascii").lower()
    txt = " ".join(re.sub(r"[^a-z0-9]+", " ", txt).split())
    return " ".join(SUFIXOS.sub(" ", txt).split())


def texto(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def parse_data(v):
    """(AAAA-MM-DD ou None, erro ou None). Aceita data do Excel e DD/MM/AA(AA)."""
    if v in (None, ""):
        return None, None
    if hasattr(v, "year"):
        return date(v.year, v.month, v.day).isoformat(), None
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{2}|\d{4})", texto(v))
    if not m:
        return None, f"data inválida '{texto(v)}'"
    ano = int(m[3]) + (2000 if len(m[3]) == 2 else 0)
    try:
        return date(ano, int(m[2]), int(m[1])).isoformat(), None
    except ValueError:
        return None, f"data inválida '{texto(v)}'"


def parse_int(v):
    t = texto(v)
    if not t:
        return 0, None
    if re.fullmatch(r"\d+", t):
        return int(t), None
    return 0, f"não é número: '{t}'"


def ler_planilha(caminho):
    warnings.filterwarnings("ignore", module="openpyxl")
    wb = openpyxl.load_workbook(caminho, data_only=True, read_only=True)
    ws = wb[ABA]
    linhas = list(ws.iter_rows(values_only=True))
    cab = [texto(c) for c in linhas[0]]
    saida = []
    for n, row in enumerate(linhas[1:], start=2):
        if not any(texto(v) for v in row):
            continue
        saida.append((n, dict(zip(cab, row))))
    return saida


def _parecido(a, b):
    a, b = normalizar(a), normalizar(b)
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    if a in b or b in a:
        return 0.9
    return SequenceMatcher(None, a, b).ratio()


def _vincular(idc, empresa, clientes):
    """(cliente ou None, como, erro). clientes: dicts id/cliente/idcentral/codigo."""
    if idc:
        cands = [c for c in clientes if c["codigo"] == idc] or [c for c in clientes if c["idcentral"] == idc]
        if not cands:
            return None, None, f"IdCentral {idc} não existe no painel"
        if len(cands) == 1:
            return cands[0], "idcentral", None
        melhor = max(cands, key=lambda c: _parecido(c["cliente"], empresa))
        outros = [c for c in cands if c is not melhor]
        if _parecido(melhor["cliente"], empresa) >= 0.6 and all(
            _parecido(c["cliente"], empresa) < _parecido(melhor["cliente"], empresa) for c in outros
        ):
            return melhor, "idcentral (desempate pelo nome)", None
        nomes = ", ".join(c["cliente"] for c in cands)
        return None, None, f"IdCentral {idc} está em {len(cands)} clientes ({nomes}) e o nome não desempata"
    alvo = normalizar(empresa)
    cands = [c for c in clientes if normalizar(c["cliente"]) == alvo]
    if len(cands) == 1:
        return cands[0], "nome", None
    if len(cands) > 1:
        nomes = ", ".join(f"{c['cliente']} ({c['codigo'] or c['idcentral']})" for c in cands)
        return None, None, f"sem IdCentral e o nome bate com {len(cands)} clientes ({nomes})"
    return None, "fora_crm", None


def planejar(linhas, clientes, migracoes_existentes):
    """Monta o plano sem tocar no banco.
    migracoes_existentes: dicts id/cliente_id/cliente_nome/status/etapa."""
    manter_norm = {normalizar(n) for n in MANTER}
    manter = [m for m in migracoes_existentes if normalizar(m["cliente_nome"]) in manter_norm]
    apagar = [m for m in migracoes_existentes if m not in manter]
    itens, erros, avisos = [], [], []
    ativas_por_cliente = defaultdict(list)
    for m in manter:
        if m["status"] == "em_andamento" and m["cliente_id"]:
            ativas_por_cliente[m["cliente_id"]].append(f"migração mantida no painel ({m['cliente_nome']})")

    for n, d in linhas:
        e, a = [], []
        empresa = texto(d.get("Empresa"))
        idc = texto(d.get("IdCentral"))
        if idc in ("-", "--", "0"):
            idc = ""
        rotulo = f"linha {n} ({empresa or 'sem nome'})"
        if not empresa:
            e.append("Empresa vazia")
        st_txt = texto(d.get("Status"))
        status, extra = STATUS.get(normalizar(st_txt), (None, None))
        if not status:
            e.append(f"status inválido '{st_txt}'" if st_txt else "sem status")
        etapa_txt = texto(d.get("Etapa"))
        etapa = ETAPAS.get(normalizar(etapa_txt)) if etapa_txt else "analise"
        if etapa_txt and not etapa:
            e.append(f"etapa inválida '{etapa_txt}'")
        if extra == "paralisada":
            etapa = "paralisada"
        inicio, err = parse_data(d.get("Data de início"))
        if err:
            e.append(f"início: {err}")
        elif not inicio:
            e.append("sem data de início")
        fim, err = parse_data(d.get("Data de fim"))
        if err:
            e.append(f"fim: {err}")
        encerrada = status in ("concluida", "cancelada")
        if encerrada and not fim and not err:
            e.append("encerrada sem data de fim")
        if not encerrada and fim:
            a.append("tem data de fim mas está ativa — a data de fim será ignorada")
            fim = None
        if inicio and fim and fim < inicio:
            e.append(f"fim ({fim}) antes do início ({inicio})")
        motivo_par = texto(d.get("Motivo da paralisação"))
        if extra == "paralisada" and not motivo_par:
            e.append("paralisada sem motivo")
        motivo_canc = texto(d.get("Motivo do cancelamento"))
        resumo = texto(d.get("Resultado / resumo"))
        obs = texto(d.get("Observações"))
        if obs:
            resumo = f"{resumo}\n{obs}".strip()
        pendencias = texto(d.get("Pendências"))
        if extra == "concluida_pendencias" and not pendencias:
            e.append("com pendências mas sem descrever as pendências")
        qtd_placas, err = parse_int(d.get("Qtd. de placas"))
        if err:
            e.append(f"Qtd. de placas {err}")
        qtd_clientes, err = parse_int(d.get("Qtd. de clientes"))
        if err:
            e.append(f"Qtd. de clientes {err}")
        link = texto(d.get("Link da planilha"))
        if link and not link.lower().startswith("http"):
            a.append(f"link da planilha não parece link: '{link[:60]}'")

        cliente, como, err = _vincular(idc, empresa, clientes)
        if err:
            e.append(err)
        if cliente and status == "em_andamento":
            ativas_por_cliente[cliente["id"]].append(rotulo)

        for x in e:
            erros.append(f"{rotulo}: {x}")
        for x in a:
            avisos.append(f"{rotulo}: {x}")
        if e:
            continue
        itens.append({
            "linha": n,
            "empresa": empresa,
            "cliente_id": cliente["id"] if cliente else None,
            "cliente_nome": cliente["cliente"] if cliente else "",
            "vinculo": como,
            "campos": {
                "nome_empresa": empresa,
                "status": status,
                "etapa": etapa,
                "motivo_paralisacao": motivo_par if etapa == "paralisada" else "",
                "plataforma_origem": texto(d.get("Plataforma de origem")),
                "link_planilha": link,
                "qtd_placas": qtd_placas,
                "qtd_clientes": qtd_clientes,
                "data_inicio": inicio,
                "data_fim": fim or "",
                "motivo": motivo_canc if status == "cancelada" else "",
                "resultado": extra if status == "concluida" else "",
                "resumo": resumo if status == "concluida" else "",
                "pendencias": pendencias if extra == "concluida_pendencias" else "",
                "encerrado_por": texto(d.get("Responsável pelo encerramento")) if encerrada else "",
            },
        })

    for cliente_id, onde in ativas_por_cliente.items():
        if len(onde) > 1:
            erros.append(f"cliente {cliente_id}: mais de uma migração ativa ({'; '.join(onde)}) — só pode uma")
    return {"itens": itens, "erros": erros, "avisos": avisos, "apagar": apagar, "manter": manter}


def _eventos_timeline(migracao_id, campos):
    def ev(titulo, data, descricao=""):
        return {
            "setor": "Migração", "tag": "Migração", "titulo": titulo, "descricao": descricao,
            "data": data, "responsavel": RESPONSAVEL_TIMELINE,
            "origem_tipo": "migracao", "origem_id": str(migracao_id),
        }
    plataforma = campos["plataforma_origem"]
    eventos = [ev("Migração iniciada", campos["data_inicio"], f"Plataforma de origem: {plataforma}" if plataforma else "")]
    if campos["status"] == "concluida":
        rotulo = "Concluída com pendências" if campos["resultado"] == "concluida_pendencias" else "Concluída"
        desc = f"Resultado: {rotulo}"
        if campos["resumo"]:
            desc += f"\n{campos['resumo']}"
        if campos["pendencias"]:
            desc += f"\nPendências: {campos['pendencias']}"
        eventos.append(ev("Migração finalizada", campos["data_fim"], desc))
    elif campos["status"] == "cancelada":
        eventos.append(ev("Migração cancelada", campos["data_fim"], f"Motivo: {campos['motivo']}" if campos["motivo"] else ""))
    elif campos["etapa"] == "paralisada":
        eventos.append(ev("Migração paralisada", campos["data_inicio"], f"Motivo: {campos['motivo_paralisacao']}"))
    return eventos


def _carregar_banco():
    from db_sql import obter_sessao_leitura
    from models import Cliente, Migracao

    with obter_sessao_leitura() as sessao:
        clientes = [
            {"id": i, "cliente": nome or "", "idcentral": (idc or "").strip(), "codigo": (cod or "").strip()}
            for i, nome, idc, cod in sessao.query(Cliente.id, Cliente.cliente, Cliente.idcentral, Cliente.codigo_idcentral)
        ]
        nomes = {c["id"]: c["cliente"] for c in clientes}
        migs = [
            {"id": mid, "cliente_id": cid, "cliente_nome": nomes.get(cid, ""), "status": st, "etapa": et}
            for mid, cid, st, et in sessao.query(Migracao.id, Migracao.cliente_id, Migracao.status, Migracao.etapa)
        ]
    return clientes, migs


def aplicar(plano):
    import cliente_eventos_sql
    from db_sql import obter_sessao
    from models import ClienteEvento, Migracao, MigracaoModeloComando, MigracaoSsxSyncJob, MigracaoVeiculo

    ids_apagar = [m["id"] for m in plano["apagar"]]
    clientes_tocados = {m["cliente_id"] for m in plano["apagar"] if m["cliente_id"]}
    with obter_sessao() as sessao:
        if ids_apagar:
            origem = [str(i) for i in ids_apagar]
            sessao.query(ClienteEvento).filter(
                ClienteEvento.origem_tipo == "migracao", ClienteEvento.origem_id.in_(origem),
            ).delete(synchronize_session=False)
            for modelo in (MigracaoVeiculo, MigracaoModeloComando, MigracaoSsxSyncJob):
                sessao.query(modelo).filter(modelo.migracao_id.in_(ids_apagar)).delete(synchronize_session=False)
            sessao.query(Migracao).filter(Migracao.id.in_(ids_apagar)).delete(synchronize_session=False)
        for item in plano["itens"]:
            nova = Migracao(cliente_id=item["cliente_id"], **item["campos"])
            sessao.add(nova)
            sessao.flush()
            if item["cliente_id"]:
                for ev in _eventos_timeline(nova.id, item["campos"]):
                    sessao.add(ClienteEvento(cliente_id=item["cliente_id"], **ev))
                clientes_tocados.add(item["cliente_id"])
    for cliente_id in clientes_tocados:
        cliente_eventos_sql.recalcular_ultima_acao(cliente_id)
    return len(ids_apagar), len(plano["itens"])


def imprimir(plano):
    itens = plano["itens"]
    por = defaultdict(int)
    for i in itens:
        chave = i["campos"]["status"] if i["campos"]["etapa"] != "paralisada" or i["campos"]["status"] != "em_andamento" else "paralisada"
        por[(chave, "fora do CRM" if i["cliente_id"] is None else "no CRM")] += 1
    print(f"Prontas para importar: {len(itens)}")
    for (st, v), q in sorted(por.items()):
        print(f"  {st:14} {v:12} {q}")
    print(f"\nVínculo pelo nome (sem IdCentral): {sum(1 for i in itens if i['vinculo'] == 'nome')}")
    for i in itens:
        if i["vinculo"] == "nome":
            print(f"  linha {i['linha']}: {i['empresa']} -> {i['cliente_nome']}")
    for i in itens:
        if i["vinculo"] and "desempate" in i["vinculo"]:
            print(f"  linha {i['linha']}: {i['empresa']} -> {i['cliente_nome']} (código repetido, desempate pelo nome)")
    print(f"\nFora do CRM: {sum(1 for i in itens if i['cliente_id'] is None)}")
    print(f"\nMigrações já no painel que serão APAGADAS: {len(plano['apagar'])}")
    for m in plano["apagar"]:
        print(f"  #{m['id']} {m['cliente_nome'] or '(sem cliente)'} — {m['status']}")
    print(f"Migrações mantidas: {len(plano['manter'])}")
    for m in plano["manter"]:
        print(f"  #{m['id']} {m['cliente_nome']} — {m['status']}")
    print(f"\nERROS (impedem importar): {len(plano['erros'])}")
    for x in plano["erros"]:
        print(f"  {x}")
    print(f"\nAvisos: {len(plano['avisos'])}")
    for x in plano["avisos"]:
        print(f"  {x}")


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument("planilha")
    p.add_argument("--aplicar", action="store_true")
    args = p.parse_args(argv)
    import app  # noqa: F401 — configura o banco (DATABASE_URL)

    clientes, migs = _carregar_banco()
    plano = planejar(ler_planilha(args.planilha), clientes, migs)
    imprimir(plano)
    if not args.aplicar:
        print("\nPrévia — nada foi gravado. Use --aplicar para gravar.")
        return 0
    if plano["erros"]:
        print("\nNÃO aplicado: corrija os erros acima.")
        return 1
    apagadas, criadas = aplicar(plano)
    print(f"\nAplicado: {apagadas} migração(ões) apagada(s), {criadas} importada(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
