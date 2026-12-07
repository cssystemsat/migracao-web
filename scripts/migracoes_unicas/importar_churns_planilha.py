"""Importação única da aba CHURNS da planilha de CS para o banco (2026-12-06,
Fase 3 do docs/PLANO_MIGRACAO_REACT.md): cada linha vira um cliente
cancelado (Cliente + ClienteChurn). Depois dela, a página de Churn passa a
ler só do banco (CHURN_LER_PLANILHA = False, em commit separado).

Uso (DATABASE_URL apontando pro banco certo):
    python -m scripts.migracoes_unicas.importar_churns_planilha
        Prévia: não grava nada. Escreve a planilha de decisões (caminho
        impresso no fim, fora do projeto) e lista os casos duvidosos.
    python -m scripts.migracoes_unicas.importar_churns_planilha --aplicar <decisoes.csv>
        Grava, seguindo a coluna "decisao" do arquivo. Recusa se algum caso
        duvidoso estiver sem decisão ou se a planilha mudou desde a prévia.
        Coluna opcional "detalhe" no arquivo: texto que entra no "Detalhe do
        motivo" daquela linha (somado ao motivo fora da lista, se houver).

Como cada linha é tratada (coluna "situacao_import" da prévia):
- novo: o nome não bate com nenhum cliente do cadastro. Decisão padrão
  "criar": cliente novo com ID central provisório churn-planilha-<linha>
  (trocável depois na Ficha), fora da implantação (tem_implantacao=False,
  fase de entrada = Tipo da planilha), já cancelado.
- ja_cancelado: o nome bate com UM cliente que já tem cancelamento no
  sistema. Decisão padrão "pular" (vale o do sistema).
- duvidoso: precisa de decisão (criar / ligar:<id do cliente> / pular):
  nome bate com cliente ATIVO (ligar = cancelar esse cliente), bate com mais
  de um, é parecido com algum, aparece repetido na planilha, data de saída
  inválida, motivo fora da lista, ou situação "Protestado" (a decidir se
  conta como cancelamento).

O nome é comparado normalizado (sem acento, maiúscula, pontuação e sufixos
como LTDA/ME/EIRELI) só aqui, nesta importação.

Rodar de novo é seguro: linha cujo cliente churn-planilha-<linha> já existe,
ou cliente ligado que já está cancelado, é pulada.
"""
import csv
import difflib
import os
import re
import sys
import unicodedata
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import app
import clientes_sql
from rotas import crm
from rotas.comum import _parse_data_planilha
from db_sql import obter_sessao, obter_sessao_leitura
from models import Cliente, ClienteChurn

REGISTRADO_POR = "Importação da aba CHURNS"
SIMILARIDADE_MINIMA = 0.85
COLUNAS = [
    "linha", "nome", "situacao", "tipo", "data_entrada", "data_saida", "motivo_planilha",
    "motivo_lista", "situacao_import", "duvida", "candidatos", "decisao",
]
SUFIXOS = re.compile(r"\b(ltda|me|epp|eireli|s ?a|mei)\b")
# Grafia da planilha -> CHURN_MOTIVOS (comparando normalizado).
MOTIVO_APELIDOS = {
    "sem contato e se torna inadiplente": "Sem contato e se torna inadimplente",
    "discordancia contratual valores": "Discordância contratual (valores)",
    "discordancia contratual tecnica": "Discordância contratual (técnica)",
}


def normalizar_nome(txt):
    txt = unicodedata.normalize("NFKD", str(txt or "")).encode("ascii", "ignore").decode("ascii").lower()
    txt = " ".join(re.sub(r"[^a-z0-9]+", " ", txt).split())
    return " ".join(SUFIXOS.sub(" ", txt).split())


def _norm_motivo(txt):
    txt = unicodedata.normalize("NFKD", str(txt or "")).encode("ascii", "ignore").decode("ascii").lower()
    return " ".join(re.sub(r"[^a-z0-9/]+", " ", txt).split())


def mapear_motivo(txt):
    """(motivo da lista, reconhecido?). Vazio = ("", True): "não informado"."""
    if not str(txt or "").strip():
        return "", True
    n = _norm_motivo(txt)
    for motivo in clientes_sql.CHURN_MOTIVOS:
        if _norm_motivo(motivo) == n:
            return motivo, True
    if n in MOTIVO_APELIDOS:
        return MOTIVO_APELIDOS[n], True
    return "", False


def ler_planilha():
    """Linhas da aba CHURNS: (número da linha, registro de crm._linha_churn_para_dict)."""
    df = crm._buscar_planilha_churn()
    indices = crm._indices_colunas_churn(df.iloc[0].tolist())
    linhas = []
    for i in range(1, len(df)):
        row = df.iloc[i].tolist()
        if crm._col(row, indices.get("nome")):
            linhas.append((i + 1, crm._linha_churn_para_dict(row, i, indices)))  # i+1 = linha como na planilha
    return linhas


def ler_cadastro():
    with obter_sessao_leitura() as s:
        cancelados = {cid for (cid,) in s.query(ClienteChurn.cliente_id)}
        return [
            {"id": c.id, "idcentral": c.idcentral, "nome": c.cliente, "cancelado": c.id in cancelados,
             "norm": normalizar_nome(c.cliente)}
            for c in s.query(Cliente)
        ]


def classificar(linhas, cadastro):
    por_norm = {}
    for c in cadastro:
        por_norm.setdefault(c["norm"], []).append(c)
    idcentrais = {c["idcentral"] for c in cadastro}
    repetidos = {}
    for _, r in linhas:
        n = normalizar_nome(r["nome"])
        repetidos[n] = repetidos.get(n, 0) + 1
    hoje = date.today().isoformat()

    saida = []
    for num, r in linhas:
        n = normalizar_nome(r["nome"])
        motivo, motivo_ok = mapear_motivo(r["motivo_cancelamento"])
        exatos = por_norm.get(n, [])
        parecidos = [] if exatos else [
            c for c in cadastro
            if c["norm"] and difflib.SequenceMatcher(None, n, c["norm"]).ratio() >= SIMILARIDADE_MINIMA
        ]
        duvidas = []
        if f"churn-planilha-{num}" in idcentrais:
            situacao, decisao = "ja_importado", "pular"
        elif len(exatos) == 1 and exatos[0]["cancelado"]:
            situacao, decisao = "ja_cancelado", "pular"
        else:
            if len(exatos) == 1:
                duvidas.append("nome igual a um cliente ATIVO do cadastro")
            elif len(exatos) > 1:
                duvidas.append(f"nome igual a {len(exatos)} clientes do cadastro")
            if parecidos:
                duvidas.append("nome parecido com cliente do cadastro")
            if repetidos[n] > 1:
                duvidas.append("nome repetido na planilha")
            if not r["data_saida_iso"]:
                duvidas.append("data de saída inválida ou vazia")
            if not motivo_ok:
                duvidas.append("motivo fora da lista (vai pro detalhe)")
            if r["situacao"].strip().lower() == "protestado":
                duvidas.append('situação "Protestado": a decidir se conta')
            situacao, decisao = ("duvidoso", "") if duvidas else ("novo", "criar")
        if r["data_saida_iso"] and r["data_saida_iso"] > hoje and situacao in ("novo", "duvidoso"):
            duvidas.append("saída no futuro (conta só a partir da data)")
        candidatos = exatos or parecidos
        saida.append({
            "linha": num, "nome": r["nome"], "situacao": r["situacao"], "tipo": r["tipo"],
            "data_entrada": r["data_entrada"], "data_saida": r["data_saida"],
            "motivo_planilha": r["motivo_cancelamento"], "motivo_lista": motivo,
            "situacao_import": situacao, "duvida": "; ".join(duvidas),
            "candidatos": " | ".join(
                f"{c['id']} · {c['idcentral']} · {c['nome']}{' (cancelado)' if c['cancelado'] else ''}"
                for c in candidatos[:5]
            ),
            "decisao": decisao, "_registro": r,
        })
    return saida


def caminho_padrao():
    pasta = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "migracao-web-teste"
    pasta.mkdir(parents=True, exist_ok=True)
    return pasta / "importacao_churns_decisoes.csv"


def escrever_previa(itens, caminho):
    with open(caminho, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLUNAS, delimiter=";", extrasaction="ignore")
        w.writeheader()
        w.writerows(itens)


def ler_decisoes(caminho):
    with open(caminho, encoding="utf-8-sig", newline="") as f:
        return {int(l["linha"]): l for l in csv.DictReader(f, delimiter=";")}


def _campos_churn(item):
    r = item["_registro"]
    detalhe = "" if item["motivo_lista"] or not r["motivo_cancelamento"] else r["motivo_cancelamento"]
    # Coluna opcional "detalhe" do arquivo de decisões: texto da usuária pra
    # essa linha (ex.: "Cliente voltou depois: ver cadastro 272").
    detalhe = "\n".join(t for t in (detalhe, item.get("detalhe_extra", "")) if t)
    return {
        "data_saida": r["data_saida_iso"],
        "tipo": r["tipo"],
        "motivo_cancelamento": item["motivo_lista"],
        "motivo_detalhe": detalhe,
        "motivo_cliente": r["motivo_cliente"],
        "motivo_csm": r["motivo_csm"],
        "motivo_financeiro": r["motivo_financeiro"],
        "motivo_comercial": r["motivo_comercial"],
        "boleto_valor": r["boleto_valor"],
    }


def _criar(sessao, item):
    r = item["_registro"]
    fase = r["tipo"].strip().lower()
    fase = fase if fase in ("onboarding", "ongoing") else "ongoing"
    cliente = Cliente(
        idcentral=f"churn-planilha-{item['linha']}", cliente=r["nome"], tem_implantacao=False,
        estagio=fase, fase_entrada=fase, data_entrada=_parse_data_planilha(r["data_entrada"]),
        persona=r["persona"], objetivo=r["objetivo"], decisor_nome=r["decisor"],
        csm_nome=r["csm"], vendedor_nome=r["vendedor"],
    )
    sessao.add(cliente)
    sessao.flush()
    campos = _campos_churn(item)
    churn = ClienteChurn(
        cliente_id=cliente.id, registrado_em=datetime.now().isoformat(timespec="seconds"),
        registrado_por=REGISTRADO_POR,
        **{k: (Decimal(str(v)) if k == "boleto_valor" and v is not None else v) for k, v in campos.items()},
    )
    sessao.add(churn)
    return {"id": cliente.id, "cliente": cliente.cliente, "idcentral": cliente.idcentral}


def aplicar(itens, decisoes):
    erros = []
    for item in itens:
        d = decisoes.get(item["linha"])
        if not d or normalizar_nome(d["nome"]) != normalizar_nome(item["nome"]):
            erros.append(f"linha {item['linha']}: não confere com a prévia (a planilha mudou? rode a prévia de novo)")
            continue
        decisao = (d.get("decisao") or "").strip().lower()
        if not (decisao in ("criar", "pular") or re.fullmatch(r"ligar:\d+", decisao)):
            erros.append(f"linha {item['linha']} ({item['nome']}): decisão vazia ou inválida: {decisao!r}")
        if decisao != "pular" and not item["_registro"]["data_saida_iso"]:
            erros.append(f"linha {item['linha']} ({item['nome']}): sem data de saída válida, só dá pra pular")
        item["decisao"] = decisao
        item["detalhe_extra"] = (d.get("detalhe") or "").strip()
    if len(decisoes) != len(itens):
        erros.append(f"o arquivo tem {len(decisoes)} linhas e a planilha {len(itens)}")
    if erros:
        print("Nada foi gravado:")
        print("\n".join(f"  - {e}" for e in erros))
        raise SystemExit(1)

    criados, ligados, pulados = [], [], 0
    with app.app.test_request_context():
        from flask import session
        session["app_usuario_nome"] = REGISTRADO_POR
        with obter_sessao() as sessao:
            for item in itens:
                if item["decisao"] == "criar" and item["situacao_import"] != "ja_importado":
                    criados.append((item, _criar(sessao, item)))
        for item in itens:
            if not item["decisao"].startswith("ligar:"):
                pulados += item["decisao"] == "pular" or item["situacao_import"] == "ja_importado"
                continue
            cid = int(item["decisao"].split(":")[1])
            if clientes_sql.obter_churn(cid):
                print(f"  linha {item['linha']}: cliente {cid} já está cancelado, pulado")
                pulados += 1
                continue
            if not clientes_sql.registrar_churn(cid, _campos_churn(item), REGISTRADO_POR):
                print(f"  linha {item['linha']}: cliente {cid} não existe, pulado")
                pulados += 1
                continue
            ligados.append((item, clientes_sql.buscar_cliente_por_id(cid)))
        for item, cliente in criados + ligados:
            crm._churn_auditar(
                cliente, "criar",
                f"Cancelamento importado da planilha (saída em {clientes_sql._iso_para_br(item['_registro']['data_saida_iso'])})",
                descricao=item["motivo_lista"] or None,
            )
    print(f"Gravado: {len(criados)} clientes novos, {len(ligados)} ligados a clientes do cadastro, {pulados} pulados.")


def main():
    itens = classificar(ler_planilha(), ler_cadastro())
    if "--aplicar" in sys.argv:
        i = sys.argv.index("--aplicar")
        if i + 1 >= len(sys.argv):
            raise SystemExit("Informe o arquivo de decisões: --aplicar <decisoes.csv>")
        aplicar(itens, ler_decisoes(sys.argv[i + 1]))
        return

    contagem = {}
    for item in itens:
        contagem[item["situacao_import"]] = contagem.get(item["situacao_import"], 0) + 1
    caminho = caminho_padrao()
    escrever_previa(itens, caminho)
    print(f"Prévia (nada foi gravado). Linhas na aba CHURNS: {len(itens)}")
    for situacao in ("novo", "ja_cancelado", "ja_importado", "duvidoso"):
        print(f"  {situacao}: {contagem.get(situacao, 0)}")
    duvidosos = [x for x in itens if x["situacao_import"] == "duvidoso"]
    if duvidosos:
        print("\nCasos duvidosos (preencha a coluna 'decisao': criar / ligar:<id> / pular):")
        for x in duvidosos:
            print(f"  linha {x['linha']}: {x['nome']} — {x['duvida']}")
            if x["candidatos"]:
                print(f"      candidatos: {x['candidatos']}")
    print(f"\nArquivo de decisões: {caminho}")
    print("Contém nomes de clientes: não envie para fora nem coloque no projeto. Apague ao terminar.")


if __name__ == "__main__":
    main()
