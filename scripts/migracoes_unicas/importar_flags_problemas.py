"""Importação única das flags do sistema antigo (2026-12-10): export CSV da
tabela de cards de "Problemas" (quadro de Flags antigo) -> flags,
flag_eventos e flag_acompanhantes, ligadas aos clientes do CRM.

Decisão do usuário: RESETA as flags que existem hoje (todas, com eventos e
acompanhantes) e grava as da planilha. Antes de apagar, o --aplicar salva
uma cópia de tudo em backups/ (pasta fora do git).

O CSV tem dados de clientes: fica FORA do repositório (não commitar).

Uso (da raiz, DATABASE_URL apontando pro banco certo; em produção, pelo
scripts.dev.em_producao):
    python -m scripts.migracoes_unicas.importar_flags_problemas <arquivo.csv>
        Prévia: valida, liga clientes e usuários e mostra o que faria.
    python -m scripts.migracoes_unicas.importar_flags_problemas <arquivo.csv> --aplicar
        Salva o backup, apaga as flags atuais e grava as da planilha (tudo
        numa transação). Recusa se alguma linha ficou sem cliente.

Regras:
- Cliente: `clientKey` "central:N" / "ongoing:central:N" -> idcentral N;
  outros ("nome:...", "codigo:...") ou idcentral inexistente -> nome
  normalizado igual ao do cadastro (um só).
- isActive=1 -> flag ABERTA na coluna equivalente (as 77 do quadro antigo).
  No sistema antigo, precisa_escalonar era a coluna "Encaminhado ao
  comercial" e fora_do_setor, "Coordenação/Gerência de CS".
- isActive=0 -> flag ENCERRADA (histórico da Ficha), em updatedAt:
  etapa resolvida -> desfecho "resolvida" ("virou_churn" se a situação do
  cliente era "11 - Cancelado"); qualquer outra etapa -> "cancelada"
  (flag retirada do quadro antigo).
- Abertura = createdAt; data aproximada quando é um dos lotes de carga do
  sistema antigo (createdAt em LOTES_APROXIMADOS).
- Responsável: usuário do sistema pelo nome escrito em `responsible`; sem
  nome ou sem usuário equivalente -> o CSM do cliente (como no abrir()).
- Eventos: abertura, nota "Importada do sistema antigo" (com etapa e
  situação antigas) e, se encerrada, encerramento.
"""
import csv
import json
import os
import re
import sys
import unicodedata
from datetime import date, datetime, timezone

ETAPA_PARA_STATUS = {
    "nova_flag": "nova",
    "plano_acao_feito": "plano",
    "em_tratativa": "tratativa",
    "precisa_escalonar": "comercial",
    "fora_do_setor": "coordenacao_cs",
    "futuro_churn": "futuro_churn",
    "resolvida": "resolvida",
}
ROTULO_ETAPA_ANTIGA = {
    "nova_flag": "Nova Flag", "plano_acao_feito": "Plano de ação feito", "em_tratativa": "Em tratativa",
    "precisa_escalonar": "Encaminhado ao comercial", "fora_do_setor": "Coordenação/Gerência de CS",
    "futuro_churn": "Futuro Churn", "resolvida": "Resolvida",
}
NIVEL_POR_FLAG = {"yellow flag": "yellow", "red flag": "red", "black flag": "black"}
# Cargas em lote do sistema antigo: a data real de abertura não é essa.
LOTES_APROXIMADOS = ("2026-10-04T03:22", "2026-12-08T13:43")
COLUNAS = ("id", "clientKey", "clientName", "flag", "stage", "problem", "actionPlan", "dueDate",
           "responsible", "isActive", "updatedBy", "createdAt", "updatedAt", "status")
AUTOR_IMPORTACAO = "Importação (sistema antigo)"


def normalizar(texto):
    sem_acento = unicodedata.normalize("NFKD", str(texto or "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", sem_acento.lower()).strip()


def _data_hora(valor):
    valor = (valor or "").strip()
    if not valor:
        return None
    return datetime.fromisoformat(valor.replace("Z", "+00:00")).astimezone(timezone.utc)


# --- Leitura ---------------------------------------------------------------

def ler_csv(caminho):
    """-> {"linhas": [dict], "erros": [(nº, id, msg)]}. Não toca no banco."""
    with open(caminho, encoding="utf-8-sig", newline="") as f:
        leitor = csv.DictReader(f)
        faltando = [c for c in COLUNAS if c not in (leitor.fieldnames or [])]
        if faltando:
            raise SystemExit(f"Colunas ausentes no CSV: {', '.join(faltando)}")
        brutas = list(leitor)
    linhas, erros = [], []
    for numero, b in enumerate(brutas, start=2):
        ident = (b.get("id") or "").strip()
        problemas = []
        etapa = (b.get("stage") or "").strip()
        nivel = NIVEL_POR_FLAG.get((b.get("flag") or "").strip().lower())
        if etapa not in ETAPA_PARA_STATUS:
            problemas.append(f"etapa desconhecida: {etapa!r}")
        if not nivel:
            problemas.append(f"flag desconhecida: {b.get('flag')!r}")
        ativa = (b.get("isActive") or "").strip()
        if ativa not in ("0", "1"):
            problemas.append(f"isActive inválido: {ativa!r}")
        try:
            criada = _data_hora(b.get("createdAt"))
            atualizada = _data_hora(b.get("updatedAt")) or criada
            if not criada:
                problemas.append("createdAt vazio")
        except ValueError:
            problemas.append("createdAt/updatedAt inválido")
            criada = atualizada = None
        prazo = (b.get("dueDate") or "").strip()[:10]
        if prazo:
            try:
                date.fromisoformat(prazo)
            except ValueError:
                problemas.append(f"dueDate inválido: {prazo!r}")
        if ativa == "1" and etapa == "resolvida":
            problemas.append("flag ativa na etapa resolvida")
        if problemas:
            erros.extend((numero, ident, p) for p in problemas)
            continue
        linhas.append({
            "linha": numero, "id_antigo": ident,
            "chave": (b.get("clientKey") or "").strip(), "nome": (b.get("clientName") or "").strip(),
            "nivel": nivel, "etapa": etapa, "ativa": ativa == "1",
            "problema": (b.get("problem") or "").strip(), "plano": (b.get("actionPlan") or "").strip(),
            "prazo": prazo, "responsavel": (b.get("responsible") or "").strip(),
            "autor_email": (b.get("updatedBy") or "").strip(),
            "criada": criada, "atualizada": max(atualizada, criada),
            "aproximada": (b.get("createdAt") or "").startswith(LOTES_APROXIMADOS),
            "situacao": (b.get("status") or "").strip(),
        })
    return {"linhas": linhas, "erros": erros}


# --- Ligações ----------------------------------------------------------------

def ligar_clientes(sessao, linhas):
    """Preenche linha["cliente_id"] (ou None) e devolve os nomes sem cliente."""
    from models import Cliente

    clientes = sessao.query(Cliente.id, Cliente.idcentral, Cliente.cliente).all()
    por_idcentral = {str(ic).strip(): cid for cid, ic, _ in clientes}
    por_nome = {}
    for cid, _, nome in clientes:
        por_nome.setdefault(normalizar(nome), []).append(cid)
    sem_cliente = []
    for linha in linhas:
        cid = None
        m = re.match(r"^(?:ongoing:)?central:(.+)$", linha["chave"])
        if m:
            cid = por_idcentral.get(m.group(1).strip())
        if cid is None:
            candidatos = por_nome.get(normalizar(linha["nome"]), [])
            cid = candidatos[0] if len(candidatos) == 1 else None
        linha["cliente_id"] = cid
        if cid is None:
            sem_cliente.append(linha)
    return sem_cliente


def mapa_usuarios(sessao):
    """{nome normalizado: (id, nome de exibição)}; nome que serve a mais de
    um usuário ativo fica de fora (ambíguo)."""
    from models import Usuario

    candidatos = {}
    for u in sessao.query(Usuario).filter(Usuario.ativo.is_(True)):
        exibicao = " ".join(p for p in (u.nome, u.sobrenome) if p).strip() or u.usuario
        chaves = {normalizar(exibicao), normalizar(u.nome), normalizar(u.usuario), normalizar(u.nome_responsavel),
                  # Primeiro nome ("Luiz" para "Luiz Felipe"): só vale se for único.
                  normalizar(exibicao).split(" ")[0]}
        if u.email:
            chaves.add("email " + u.email.strip().lower())
        for chave in chaves - {""}:
            candidatos.setdefault(chave, set()).add((u.id, exibicao))
    return {k: next(iter(v)) for k, v in candidatos.items() if len(v) == 1}


def ligar_responsaveis(sessao, linhas):
    """Preenche responsavel_id/nome (usuário pelo nome escrito; senão o CSM do
    cliente) e autor_id/nome (updatedBy). Devolve os nomes não reconhecidos."""
    from models import Cliente

    usuarios = mapa_usuarios(sessao)
    nao_reconhecidos = {}
    for linha in linhas:
        escrito = linha["responsavel"]
        achado = usuarios.get(normalizar(escrito)) if escrito else None
        if not achado and escrito:
            # "Ana." / "Luiz Felipe Alves da Silva": tenta o primeiro nome.
            achado = usuarios.get(normalizar(escrito).split(" ")[0])
            if not achado:
                nao_reconhecidos[escrito] = nao_reconhecidos.get(escrito, 0) + 1
        if achado:
            linha["responsavel_id"], linha["responsavel_nome"] = achado
        else:
            c = sessao.get(Cliente, linha["cliente_id"]) if linha.get("cliente_id") else None
            linha["responsavel_id"] = c.responsavel_usuario_id if c else None
            linha["responsavel_nome"] = (c.csm_nome or "") if c else ""
        email = linha["autor_email"].lower()
        autor = usuarios.get("email " + email) if email else None
        linha["autor_id"], linha["autor_nome"] = autor or (None, email.split("@")[0] if email else AUTOR_IMPORTACAO)
    return nao_reconhecidos


# --- Montagem -----------------------------------------------------------------

def desfecho_de(linha):
    if linha["etapa"] == "resolvida":
        return "virou_churn" if linha["situacao"].startswith("11") else "resolvida"
    return "cancelada"


def conferir_abertas(linhas):
    """Mais de uma flag ativa para o mesmo cliente quebra a regra de uma
    aberta por cliente: devolve [(cliente_id, [linhas])]."""
    por_cliente = {}
    for linha in linhas:
        if linha["ativa"] and linha.get("cliente_id"):
            por_cliente.setdefault(linha["cliente_id"], []).append(linha)
    return [(cid, ls) for cid, ls in por_cliente.items() if len(ls) > 1]


def _texto_nota(linha):
    partes = [f"Importada do sistema antigo (card {linha['id_antigo']}), etapa \"{ROTULO_ETAPA_ANTIGA[linha['etapa']]}\"."]
    if linha["situacao"]:
        partes.append(f"Situação do cliente no sistema antigo: {linha['situacao']}.")
    if linha["responsavel"] and linha["responsavel"] != linha.get("responsavel_nome"):
        partes.append(f"Responsável escrito lá: {linha['responsavel']}.")
    if linha["aproximada"]:
        partes.append("A data de abertura é a da carga do sistema antigo (aproximada).")
    return " ".join(partes)


def gravar(sessao, linhas, agora=None):
    """Apaga TODAS as flags e grava as linhas (sessão do chamador; o commit é
    dele). Linhas sem cliente são ignoradas (o main recusa antes)."""
    import flags_sql
    from models import Cliente, Flag, FlagAcompanhante, FlagEvento, Notificacao

    agora = agora or datetime.now(timezone.utc)
    sessao.query(Notificacao).filter(Notificacao.entidade_tipo == "flag").delete(synchronize_session=False)
    sessao.query(FlagAcompanhante).delete(synchronize_session=False)
    sessao.query(FlagEvento).delete(synchronize_session=False)
    sessao.query(Flag).delete(synchronize_session=False)
    sessao.query(Cliente).filter(
        (Cliente.flag != "") | (Cliente.flag_status != "") | (Cliente.flag_problema != "") | (Cliente.flag_prazo != "")
    ).update({"flag": "", "flag_status": "", "flag_problema": "", "flag_prazo": ""}, synchronize_session=False)
    sessao.flush()

    criadas = {"abertas": 0, "encerradas": 0}
    for linha in sorted(linhas, key=lambda x: x["criada"]):
        if not linha.get("cliente_id"):
            continue
        encerrada = not linha["ativa"]
        desfecho = desfecho_de(linha) if encerrada else ""
        status = "resolvida" if encerrada else ETAPA_PARA_STATUS[linha["etapa"]]
        flag = Flag(
            cliente_id=linha["cliente_id"], nivel=linha["nivel"], status=status,
            status_desde=linha["atualizada"], problema=linha["problema"][:flags_sql.PROBLEMA_MAX],
            plano_acao=linha["plano"][:flags_sql.TEXTO_MAX], prazo=linha["prazo"],
            aberta_por_id=linha["autor_id"], aberta_por_nome=linha["autor_nome"], aberta_em=linha["criada"],
            data_aproximada=linha["aproximada"],
            responsavel_usuario_id=linha["responsavel_id"], responsavel_nome=linha["responsavel_nome"],
            encerrada_em=linha["atualizada"] if encerrada else None,
            resolucao=("Encerrada no sistema antigo." if encerrada else ""), desfecho=desfecho,
            caminho=linha["nivel"] + (f">{flags_sql.DESFECHO_NO_CAMINHO[desfecho]}" if encerrada else ""),
        )
        sessao.add(flag)
        sessao.flush()
        autor = (linha["autor_id"], linha["autor_nome"])
        flags_sql._evento(sessao, flag, "abertura", autor, para=linha["nivel"], texto=linha["problema"], data=linha["criada"])
        flags_sql._evento(sessao, flag, "nota", (None, AUTOR_IMPORTACAO), texto=_texto_nota(linha), data=agora)
        if encerrada:
            flags_sql._evento(sessao, flag, "encerramento", autor, de=ROTULO_ETAPA_ANTIGA[linha["etapa"]],
                              para=desfecho, texto=flag.resolucao, data=linha["atualizada"])
            criadas["encerradas"] += 1
        else:
            flags_sql._gravar_acompanhantes(sessao, flag.id, flags_sql.sugerir_para_cliente(linha["cliente_id"], sessao))
            flags_sql._sincronizar_cliente(sessao, linha["cliente_id"], flag)
            criadas["abertas"] += 1
    sessao.flush()
    return criadas


def backup(sessao, pasta="backups"):
    """Cópia JSON de flags, eventos, acompanhantes e notificações de flag."""
    from models import Flag, FlagAcompanhante, FlagEvento, Notificacao

    def linhas(modelo, filtro=None):
        q = sessao.query(modelo)
        if filtro is not None:
            q = q.filter(filtro)
        return [{c.name: getattr(o, c.key) for c in modelo.__table__.columns} for o in q]

    dados = {
        "flags": linhas(Flag), "flag_eventos": linhas(FlagEvento), "flag_acompanhantes": linhas(FlagAcompanhante),
        "notificacoes": linhas(Notificacao, Notificacao.entidade_tipo == "flag"),
    }
    os.makedirs(pasta, exist_ok=True)
    caminho = os.path.join(pasta, f"flags_antes_importacao_{datetime.now():%Y%m%d_%H%M%S}.json")
    with open(caminho, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, indent=1, default=str)
    return caminho, {k: len(v) for k, v in dados.items()}


# --- Execução -------------------------------------------------------------------

def main(argv):
    arquivos = [a for a in argv if not a.startswith("--")]
    if len(arquivos) != 1:
        raise SystemExit(__doc__)
    aplicar = "--aplicar" in argv

    from db_sql import obter_sessao, obter_sessao_leitura
    from models import Cliente, ClienteChurn, Flag

    lido = ler_csv(arquivos[0])
    linhas, erros = lido["linhas"], lido["erros"]
    print(f"Linhas válidas: {len(linhas)}  ·  erros: {len(erros)}")
    for numero, ident, msg in erros:
        print(f"  ERRO linha {numero} (id {ident}): {msg}")
    if erros:
        raise SystemExit("\nNada foi gravado: corrija os erros acima no arquivo e rode de novo.")

    with obter_sessao_leitura() as s:
        sem_cliente = ligar_clientes(s, linhas)
        nao_reconhecidos = ligar_responsaveis(s, linhas)
        repetidas = conferir_abertas(linhas)
        nomes = {cid: nome for cid, nome in s.query(Cliente.id, Cliente.cliente)}
        em_churn = {cid for (cid,) in s.query(ClienteChurn.cliente_id)}
        atuais = s.query(Flag).count()

    ativas = [x for x in linhas if x["ativa"]]
    print()
    print("GRAVAÇÃO" if aplicar else "PRÉVIA (nada gravado; rode com --aplicar para gravar)")
    print(f"  flags atuais no banco (serão APAGADAS): {atuais}")
    print(f"  abertas a criar (quadro): {sum(1 for x in ativas if x.get('cliente_id'))} de {len(ativas)}")
    por_status = {}
    for x in ativas:
        por_status[ETAPA_PARA_STATUS[x["etapa"]]] = por_status.get(ETAPA_PARA_STATUS[x["etapa"]], 0) + 1
    for status, rotulo in (("nova", "Nova Flag"), ("plano", "Plano de ação feito"), ("tratativa", "Em tratativa"),
                           ("comercial", "Encaminhado ao comercial"), ("coordenacao_cs", "Coordenação/Gerência de CS"),
                           ("futuro_churn", "Futuro Churn")):
        print(f"    {rotulo}: {por_status.get(status, 0)}")
    encerradas = [x for x in linhas if not x["ativa"]]
    print(f"  encerradas a criar (só histórico da Ficha): {sum(1 for x in encerradas if x.get('cliente_id'))} de {len(encerradas)}")
    for d in ("resolvida", "virou_churn", "cancelada"):
        print(f"    desfecho {d}: {sum(1 for x in encerradas if desfecho_de(x) == d)}")
    print(f"  datas de abertura aproximadas (carga em lote): {sum(1 for x in linhas if x['aproximada'])}")

    if sem_cliente:
        print(f"\nSEM CLIENTE NO CRM ({len(sem_cliente)}) — corrija o nome/idcentral no CSV ou no cadastro:")
        for x in sem_cliente:
            print(f"  - linha {x['linha']}: {x['nome']} ({x['chave']}){'' if x['ativa'] else ' [encerrada]'}")
    if repetidas:
        print(f"\nMAIS DE UMA FLAG ATIVA NO MESMO CLIENTE ({len(repetidas)}) — deixe só uma ativa no CSV:")
        for cid, ls in repetidas:
            print(f"  - {nomes.get(cid)}: linhas {', '.join(str(x['linha']) for x in ls)}")
    churn = [x for x in ativas if x.get("cliente_id") in em_churn]
    if churn:
        print(f"\naviso: flag ativa em cliente já registrado como churn ({len(churn)}) — entra aberta mesmo assim:")
        for x in churn:
            print(f"  - {nomes.get(x['cliente_id'])}")
    diferentes = [x for x in linhas if x.get("cliente_id") and normalizar(nomes.get(x["cliente_id"])) != normalizar(x["nome"])]
    if diferentes:
        print(f"\nconferir: nome na planilha diferente do CRM ({len(diferentes)}):")
        for x in diferentes:
            print(f"  - {x['nome']}  ->  {nomes.get(x['cliente_id'])} ({x['chave']})")
    if nao_reconhecidos:
        print("\nResponsáveis sem usuário equivalente (ficam com o CSM do cliente):")
        for nome, qtd in sorted(nao_reconhecidos.items()):
            print(f"  - {nome}: {qtd}")

    if not aplicar:
        return
    if sem_cliente or repetidas:
        raise SystemExit("\nNada foi gravado: resolva os itens acima e rode de novo.")
    with obter_sessao() as s:
        caminho, qtd = backup(s)
        print(f"\nBackup das flags atuais: {caminho} ({qtd})")
        criadas = gravar(s, linhas)
    print(f"GRAVADO: {criadas['abertas']} abertas e {criadas['encerradas']} encerradas.")


if __name__ == "__main__":
    main(sys.argv[1:])
