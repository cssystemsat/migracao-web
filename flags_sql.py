"""Camada ÚNICA de escrita das flags do cliente (ocorrências, ver models.Flag).

Regra: ninguém mais grava `Cliente.flag` direto — toda alteração passa por
aqui, e cada função grava ocorrência + evento + `Cliente.flag` na MESMA
transação (nunca ficam dessincronizados). Os campos legados
`Cliente.flag_status/flag_problema/flag_prazo` também são espelhados aqui
enquanto a página Flags antiga existir.

`autor` = (usuario_id, nome) de quem fez a ação. Erros de regra de negócio
levantam FlagErro (mensagem pronta pra mostrar na tela).

Ganchos pra integrações futuras:
- Churn: encerrar com desfecho="virou_churn" só fica na flag; a tela abre
  em seguida o formulário de cancelamento do cliente (registro de churn pela
  Ficha, 2026-12-05). `ao_registrar_churn` e `ao_desfazer_churn` são os
  ganchos do caminho inverso (registrar/desfazer churn do cliente).
"""
from datetime import date, datetime, timezone

from sqlalchemy import func

import responsavel_sql
from db_sql import obter_sessao, obter_sessao_leitura
from models import (
    Cliente, ClienteChurn, Flag, FlagAcompanhante, FlagAnexo, FlagEvento, Usuario, UsuarioSupervisaoFase,
)

NIVEIS = ("yellow", "red", "black")
NIVEL_PARA_CAMPO_CLIENTE = {"yellow": "Yellow Flag", "red": "Red Flag", "black": "Black Flag"}
CAMPO_CLIENTE_PARA_NIVEL = {v: k for k, v in NIVEL_PARA_CAMPO_CLIENTE.items()}
# Colunas do quadro, na ordem (2026-12-10). "escalonar" e "fora_setor" saíram;
# a migração e5b1c9d3a7f4 levou as abertas para "tratativa".
STATUS_ABERTA = ("nova", "plano", "tratativa", "comercial", "coordenacao_cs", "futuro_churn")
STATUS_TODOS = STATUS_ABERTA + ("resolvida",)
DESFECHOS = ("resolvida", "virou_churn", "cancelada")
# Parte final do `caminho` por desfecho (ex. "yellow>red>churn").
DESFECHO_NO_CAMINHO = {"resolvida": "resolvida", "virou_churn": "churn", "cancelada": "cancelada"}

PROBLEMA_MAX = 4000
TEXTO_MAX = 4000


class FlagErro(Exception):
    """Regra de negócio violada — mensagem pronta pro usuário."""


def _agora():
    return datetime.now(timezone.utc)


def _utc(dt):
    """SQLite devolve datetime sem fuso; Postgres devolve com. Normaliza pra
    UTC com fuso antes de fazer conta de dias."""
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _dias_desde(dt, agora=None):
    agora = agora or _agora()
    return max(0, (agora.date() - _utc(dt).astimezone(timezone.utc).date()).days)


def _autor(autor):
    autor_id, autor_nome = autor if autor else (None, "")
    return autor_id or None, autor_nome or ""


# --- Supervisor por fase (acompanhantes sugeridos) ---------------------------
# Sem nomes fixos: usa a "Supervisão" do cadastro de usuários
# (usuario_supervisao_fases), separada da carteira — ex.: supervisor do
# Onboarding com carteira Ongoing.

def sugerir_acompanhantes(estagio, sessao=None):
    """Ids dos supervisores de CS da fase `estagio` (onboarding/ongoing)."""
    def _consultar(s):
        alvo = (estagio or "").strip().lower()
        if not alvo:
            return []
        return [uid for (uid,) in s.query(Usuario.id)
                .join(UsuarioSupervisaoFase, UsuarioSupervisaoFase.usuario_id == Usuario.id)
                .filter(Usuario.ativo.is_(True), UsuarioSupervisaoFase.fase == alvo)
                .order_by(Usuario.usuario)]

    if sessao is not None:
        return _consultar(sessao)
    with obter_sessao_leitura() as s:
        return _consultar(s)


def fases_supervisao_do_cliente(cliente):
    """Fase(s) a consultar, em ordem de preferência (2026-12-05): cliente em
    implantação (responsavel_sql.em_implantacao) -> Implantação, e se a
    fase não tiver supervisor nenhum, Onboarding; senão, o estagio."""
    if responsavel_sql.em_implantacao(cliente):
        return ["implantacao", "onboarding"]
    return [cliente.estagio or "onboarding"]


def supervisores_do_cliente(cliente, sessao):
    """Ids dos supervisores da fase atual do cliente; sem nenhum em
    Implantação, os do Onboarding (fases_supervisao_do_cliente)."""
    for fase in fases_supervisao_do_cliente(cliente):
        ids = sugerir_acompanhantes(fase, sessao)
        if ids:
            return ids
    return []


def sugerir_para_cliente(cliente_id, sessao=None):
    """Acompanhantes automáticos (2026-12-11): supervisores da FASE ATUAL DO
    CLIENTE + o CSM responsável + o implantador (só se o cliente estiver em
    implantação). Sem repetição; usuários inativos ficam de fora."""
    def _consultar(s):
        cliente = s.get(Cliente, cliente_id)
        if not cliente:
            return []
        ids = supervisores_do_cliente(cliente, s)
        extras = [cliente.responsavel_usuario_id]
        if responsavel_sql.em_implantacao(cliente):
            extras.append(cliente.implantador_usuario_id)
        extras = [e for e in extras if e]
        if extras:
            ativos = {uid for (uid,) in s.query(Usuario.id)
                      .filter(Usuario.id.in_(extras), Usuario.ativo.is_(True))}
            ids = list(ids) + [e for e in extras if e in ativos]
        return list(dict.fromkeys(ids))

    if sessao is not None:
        return _consultar(sessao)
    with obter_sessao_leitura() as s:
        return _consultar(s)


# --- Responsável da flag (2027-01-02) ------------------------------------------
# É o responsável principal do cliente (responsavel_sql). Toda troca, de onde
# vier (Ficha, "Implantado", fase, planilha, transferência), passa por
# alinhar_responsavel, na mesma transação da troca no cliente.

def antes_da_troca(cliente):
    """Tirar ANTES de mudar o cliente, para alinhar_responsavel comparar."""
    return {"principal": responsavel_sql.responsavel(cliente), "nome": responsavel_sql.nome_exibido(cliente),
            "csm_id": cliente.responsavel_usuario_id}


def gravar_responsavel(sessao, flag, cliente, autor, de_vazio="", texto=""):
    """Põe na flag aberta o responsável principal de agora. Troca de pessoa vira
    evento; só ganhar/perder o id ou mudar o nome da mesma pessoa, não."""
    novo_id, novo_nome = responsavel_sql.responsavel(cliente)
    velho_id, velho_nome = flag.responsavel_usuario_id, (flag.responsavel_nome or "").strip()
    flag.responsavel_usuario_id, flag.responsavel_nome = novo_id, novo_nome
    mesma_pessoa = novo_id == velho_id if novo_id and velho_id else novo_nome == velho_nome
    if mesma_pessoa:
        return None
    return _evento(sessao, flag, "responsavel", autor, de=velho_nome or de_vazio,
                   para=responsavel_sql.nome_exibido(cliente), texto=texto)


def alinhar_responsavel(sessao, cliente, antes, autor=None, texto=""):
    """Chamar depois de mudar fase, "Implantado", CS ou implantador. Se o
    responsável principal mudou, a flag aberta vai junto (transferir o CS de um
    cliente em implantação não mexe nela). CS novo entra como acompanhante;
    ninguém é removido."""
    csm_id = cliente.responsavel_usuario_id
    csm_novo = bool(csm_id) and csm_id != antes["csm_id"]
    if responsavel_sql.responsavel(cliente) == antes["principal"] and not csm_novo:
        return
    flag = sessao.query(Flag).filter(Flag.cliente_id == cliente.id, Flag.encerrada_em.is_(None)).first()
    if not flag:
        return
    if responsavel_sql.responsavel(cliente) != antes["principal"]:
        gravar_responsavel(sessao, flag, cliente, autor, de_vazio=antes["nome"], texto=texto)
    if csm_novo and not sessao.get(FlagAcompanhante, (flag.id, csm_id)):
        usuario = sessao.get(Usuario, csm_id)
        if usuario and usuario.ativo:
            sessao.add(FlagAcompanhante(flag_id=flag.id, usuario_id=csm_id))


# --- Conversão pra dict -------------------------------------------------------

def _evento_para_dict(e):
    return {
        "id": e.id, "flag_id": e.flag_id, "tipo": e.tipo, "de": e.de, "para": e.para,
        "autor_id": e.autor_id, "autor_nome": e.autor_nome,
        "data": _utc(e.data).isoformat(), "texto": e.texto,
    }


def _flag_para_dict(f, cliente, acompanhantes=None, eventos=None, agora=None):
    """Responsável: flag aberta mostra o principal do cliente agora; encerrada,
    o que ficou gravado (o da época)."""
    agora = agora or _agora()
    if cliente is not None and f.encerrada_em is None:
        responsavel = responsavel_sql.responsavel(cliente)[0], responsavel_sql.nome_exibido(cliente)
    else:
        responsavel = f.responsavel_usuario_id, f.responsavel_nome
    fim = _utc(f.encerrada_em) or agora
    d = {
        "id": f.id,
        "cliente_id": f.cliente_id,
        "nivel": f.nivel,
        "flag": NIVEL_PARA_CAMPO_CLIENTE.get(f.nivel, ""),
        "status": f.status,
        "status_desde": _utc(f.status_desde).isoformat(),
        "problema": f.problema,
        "plano_acao": f.plano_acao,
        "prazo": f.prazo,
        "aberta_por_id": f.aberta_por_id,
        "aberta_por_nome": f.aberta_por_nome,
        "aberta_em": _utc(f.aberta_em).isoformat(),
        "data_aproximada": bool(f.data_aproximada),
        "responsavel_usuario_id": responsavel[0],
        "responsavel_nome": responsavel[1],
        "encerrada_em": _utc(f.encerrada_em).isoformat() if f.encerrada_em else None,
        "aberta": f.encerrada_em is None,
        "resolucao": f.resolucao,
        "desfecho": f.desfecho,
        "caminho": f.caminho,
        "retirada_quadro_em": _utc(f.retirada_quadro_em).isoformat() if f.retirada_quadro_em else None,
        # Dias em flag: até hoje (aberta) ou até o encerramento.
        "dias_em_flag": max(0, (fim.date() - _utc(f.aberta_em).date()).days),
        "dias_no_status": _dias_desde(f.status_desde, agora) if f.encerrada_em is None else 0,
    }
    if acompanhantes is not None:
        d["acompanhantes"] = acompanhantes
    if eventos is not None:
        d["eventos"] = eventos
    return d


def _acompanhantes_de(sessao, flag_ids):
    """{flag_id: [{"id", "nome"}]} — nome de exibição do usuário."""
    if not flag_ids:
        return {}
    linhas = (
        sessao.query(FlagAcompanhante.flag_id, Usuario.id, Usuario.nome, Usuario.sobrenome, Usuario.usuario)
        .join(Usuario, Usuario.id == FlagAcompanhante.usuario_id)
        .filter(FlagAcompanhante.flag_id.in_(flag_ids))
        .all()
    )
    saida = {fid: [] for fid in flag_ids}
    for fid, uid, nome, sobrenome, usuario in linhas:
        exibicao = " ".join(p for p in (nome, sobrenome) if p).strip() or usuario
        saida[fid].append({"id": uid, "nome": exibicao})
    return saida


# --- Sincronização com o cliente ---------------------------------------------

def _sincronizar_cliente(sessao, cliente_id, flag_aberta):
    """Cliente.flag (+ espelhos legados) derivados da ocorrência aberta."""
    cliente = sessao.get(Cliente, cliente_id)
    if not cliente:
        return
    if flag_aberta is None:
        cliente.flag = ""
        cliente.flag_status = ""
        cliente.flag_problema = ""
        cliente.flag_prazo = ""
    else:
        cliente.flag = NIVEL_PARA_CAMPO_CLIENTE[flag_aberta.nivel]
        cliente.flag_status = "" if flag_aberta.status == "nova" else flag_aberta.status
        cliente.flag_problema = flag_aberta.problema
        cliente.flag_prazo = flag_aberta.prazo


def _evento(sessao, flag, tipo, autor, de="", para="", texto="", data=None):
    autor_id, autor_nome = _autor(autor)
    ev = FlagEvento(
        flag_id=flag.id, tipo=tipo, de=de or "", para=para or "",
        autor_id=autor_id, autor_nome=autor_nome, texto=texto or "", data=data or _agora(),
    )
    sessao.add(ev)
    return ev


def _carregar(sessao, flag_id, exigir_aberta=True):
    flag = sessao.get(Flag, flag_id)
    if not flag:
        raise FlagErro("Flag não encontrada.")
    if exigir_aberta and flag.encerrada_em is not None:
        raise FlagErro("Esta flag já foi encerrada.")
    return flag


def _validar_nivel(nivel):
    nivel = (nivel or "").strip().lower()
    nivel = CAMPO_CLIENTE_PARA_NIVEL.get(nivel.title(), nivel)  # aceita "Red Flag" também
    if nivel not in NIVEIS:
        raise FlagErro("Nível de flag inválido.")
    return nivel


def _validar_data_iso(valor, rotulo):
    valor = (valor or "").strip()[:10]
    if not valor:
        return ""
    try:
        date.fromisoformat(valor)
    except ValueError:
        raise FlagErro(f"{rotulo} inválido(a).")
    return valor


def _resposta(sessao, flag, com_eventos=False):
    sessao.flush()
    acomp = _acompanhantes_de(sessao, [flag.id])[flag.id]
    eventos = None
    if com_eventos:
        eventos = [_evento_para_dict(e) for e in
                   sessao.query(FlagEvento).filter_by(flag_id=flag.id).order_by(FlagEvento.data, FlagEvento.id)]
    return _flag_para_dict(flag, sessao.get(Cliente, flag.cliente_id), acompanhantes=acomp, eventos=eventos)


# --- Operações -----------------------------------------------------------------

def abrir(cliente_id, nivel, problema, autor, plano_acao="", prazo="", acompanhantes=None):
    """Abre a ocorrência. `acompanhantes`=None -> sugere o supervisor da fase
    do cliente; lista (mesmo vazia) -> usa a lista dada."""
    nivel = _validar_nivel(nivel)
    problema = (problema or "").strip()[:PROBLEMA_MAX]
    if not problema:
        raise FlagErro("Descreva o problema para abrir a flag.")
    prazo = _validar_data_iso(prazo, "Prazo")
    autor_id, autor_nome = _autor(autor)
    with obter_sessao() as sessao:
        cliente = sessao.get(Cliente, cliente_id)
        if not cliente:
            raise FlagErro("Cliente não encontrado.")
        if sessao.get(ClienteChurn, cliente_id):
            raise FlagErro("Este cliente está em churn. Não é possível abrir uma flag.")
        if sessao.query(Flag.id).filter(Flag.cliente_id == cliente_id, Flag.encerrada_em.is_(None)).first():
            raise FlagErro("Este cliente já tem uma flag aberta. Mude o nível dela em vez de abrir outra.")
        agora = _agora()
        responsavel_id, responsavel_nome = responsavel_sql.responsavel(cliente)
        flag = Flag(
            cliente_id=cliente_id, nivel=nivel, status="nova", status_desde=agora,
            problema=problema, plano_acao=(plano_acao or "").strip()[:TEXTO_MAX], prazo=prazo,
            aberta_por_id=autor_id, aberta_por_nome=autor_nome, aberta_em=agora, data_aproximada=False,
            responsavel_usuario_id=responsavel_id, responsavel_nome=responsavel_nome, caminho=nivel,
        )
        sessao.add(flag)
        sessao.flush()
        ids = sugerir_para_cliente(cliente_id, sessao) if acompanhantes is None else acompanhantes
        _gravar_acompanhantes(sessao, flag.id, ids)
        _evento(sessao, flag, "abertura", autor, para=nivel, texto=problema, data=agora)
        _sincronizar_cliente(sessao, cliente_id, flag)
        return _resposta(sessao, flag)


def mudar_nivel(flag_id, nivel, autor, texto=""):
    nivel = _validar_nivel(nivel)
    with obter_sessao() as sessao:
        flag = _carregar(sessao, flag_id)
        if flag.nivel == nivel:
            return _resposta(sessao, flag)
        anterior = flag.nivel
        flag.nivel = nivel
        flag.caminho = f"{flag.caminho}>{nivel}" if flag.caminho else nivel
        _evento(sessao, flag, "mudou_nivel", autor, de=anterior, para=nivel, texto=(texto or "").strip()[:TEXTO_MAX])
        _sincronizar_cliente(sessao, flag.cliente_id, flag)
        return _resposta(sessao, flag)


def mudar_status(flag_id, status, autor):
    """Só colunas de flag ABERTA. Ir pra "resolvida" é encerrar() (pede
    resolução + desfecho)."""
    status = (status or "").strip()
    if status == "resolvida":
        raise FlagErro("Para resolver, encerre a flag informando a resolução.")
    if status not in STATUS_ABERTA:
        raise FlagErro("Status inválido.")
    with obter_sessao() as sessao:
        flag = _carregar(sessao, flag_id)
        if flag.status == status:
            return _resposta(sessao, flag)
        anterior = flag.status
        flag.status = status
        flag.status_desde = _agora()
        _evento(sessao, flag, "mudou_status", autor, de=anterior, para=status)
        _sincronizar_cliente(sessao, flag.cliente_id, flag)
        return _resposta(sessao, flag)


def editar_detalhes(flag_id, autor, problema=None, plano_acao=None, prazo=None):
    """Problema / plano de ação / prazo. Sem evento (não é marco); quem chama
    registra na auditoria. Funciona também em flag encerrada (correção)."""
    with obter_sessao() as sessao:
        flag = _carregar(sessao, flag_id, exigir_aberta=False)
        if problema is not None:
            problema = problema.strip()[:PROBLEMA_MAX]
            if not problema:
                raise FlagErro("O problema não pode ficar vazio.")
            flag.problema = problema
        if plano_acao is not None:
            flag.plano_acao = plano_acao.strip()[:TEXTO_MAX]
        if prazo is not None:
            flag.prazo = _validar_data_iso(prazo, "Prazo")
        if flag.encerrada_em is None:
            _sincronizar_cliente(sessao, flag.cliente_id, flag)
        return _resposta(sessao, flag)


def corrigir_data_abertura(flag_id, nova_data, autor):
    """`nova_data` "AAAA-MM-DD". Desmarca data_aproximada e gera evento."""
    nova_data = _validar_data_iso(nova_data, "Data de abertura")
    if not nova_data:
        raise FlagErro("Informe a data de abertura.")
    nova = datetime.fromisoformat(nova_data).replace(hour=12, tzinfo=timezone.utc)
    if nova.date() > _agora().date():
        raise FlagErro("A data de abertura não pode ser no futuro.")
    with obter_sessao() as sessao:
        flag = _carregar(sessao, flag_id, exigir_aberta=False)
        if flag.encerrada_em is not None and nova > _utc(flag.encerrada_em):
            raise FlagErro("A data de abertura não pode ser depois do encerramento.")
        anterior = _utc(flag.aberta_em).date().isoformat()
        era_aproximada = flag.data_aproximada
        flag.aberta_em = nova
        flag.data_aproximada = False
        # Status nunca pode "começar" antes da abertura.
        if _utc(flag.status_desde) < nova:
            flag.status_desde = nova
        _evento(sessao, flag, "data_corrigida", autor, de=anterior + (" (aproximada)" if era_aproximada else ""),
                para=nova_data)
        return _resposta(sessao, flag)


def adicionar_nota(flag_id, texto, autor):
    texto = (texto or "").strip()[:TEXTO_MAX]
    if not texto:
        raise FlagErro("Escreva a nota.")
    with obter_sessao() as sessao:
        flag = _carregar(sessao, flag_id, exigir_aberta=False)
        _evento(sessao, flag, "nota", autor, texto=texto)
        return _resposta(sessao, flag)


def registrar_notificacao(flag_id, destinatarios, texto, autor):
    """Só o REGISTRO do evento (fase 7 chama _notificar pra cada destinatário).
    `destinatarios` = lista de nomes, guardada no `para`."""
    with obter_sessao() as sessao:
        flag = _carregar(sessao, flag_id, exigir_aberta=False)
        _evento(sessao, flag, "notificacao", autor, para=", ".join(destinatarios)[:500],
                texto=(texto or "").strip()[:TEXTO_MAX])
        return _resposta(sessao, flag)


def definir_acompanhantes(flag_id, usuario_ids, autor):
    with obter_sessao() as sessao:
        flag = _carregar(sessao, flag_id, exigir_aberta=False)
        _gravar_acompanhantes(sessao, flag.id, usuario_ids)
        return _resposta(sessao, flag)


def _gravar_acompanhantes(sessao, flag_id, usuario_ids):
    ids = []
    for uid in usuario_ids or []:
        uid = str(uid or "").strip()
        if uid and uid not in ids:
            ids.append(uid)
    validos = {u for (u,) in sessao.query(Usuario.id).filter(Usuario.id.in_(ids))} if ids else set()
    sessao.query(FlagAcompanhante).filter_by(flag_id=flag_id).delete()
    for uid in ids:
        if uid in validos:
            sessao.add(FlagAcompanhante(flag_id=flag_id, usuario_id=uid))


def encerrar(flag_id, resolucao, desfecho, autor, _sessao=None):
    """Caminho ÚNICO de encerramento (kanban → Resolvida e Ficha → Encerrar).
    desfecho "virou_churn" escolhido à mão só fica registrado na flag (não
    cria ClienteChurn); a tela abre em seguida o formulário de cancelamento,
    que pode ser fechado sem registrar. O inverso vale: registrar churn do
    cliente encerra a flag por aqui (ao_registrar_churn)."""
    if desfecho not in DESFECHOS:
        raise FlagErro("Escolha o desfecho da flag.")
    resolucao = (resolucao or "").strip()[:TEXTO_MAX]
    if not resolucao and desfecho == "resolvida":
        raise FlagErro("Descreva como a flag foi resolvida.")

    def _fazer(sessao):
        flag = _carregar(sessao, flag_id)
        agora = _agora()
        flag.encerrada_em = agora
        flag.resolucao = resolucao
        flag.desfecho = desfecho
        anterior = flag.status
        flag.status = "resolvida"
        flag.status_desde = agora
        flag.caminho = f"{flag.caminho}>{DESFECHO_NO_CAMINHO[desfecho]}"
        _evento(sessao, flag, "encerramento", autor, de=anterior, para=desfecho, texto=resolucao, data=agora)
        _sincronizar_cliente(sessao, flag.cliente_id, None)
        return _resposta(sessao, flag)

    if _sessao is not None:
        return _fazer(_sessao)
    with obter_sessao() as sessao:
        return _fazer(sessao)


def retirar_do_quadro(flag_id, autor):
    """Tira uma flag ENCERRADA do quadro antes dos DIAS_RESOLVIDA_NO_QUADRO.
    Só esconde do quadro (a Ficha continua mostrando) e registra evento.
    Repetir não faz nada."""
    with obter_sessao() as sessao:
        flag = _carregar(sessao, flag_id, exigir_aberta=False)
        if flag.encerrada_em is None:
            raise FlagErro("Só flag encerrada pode ser retirada do quadro.")
        if flag.retirada_quadro_em is None:
            flag.retirada_quadro_em = _agora()
            _evento(sessao, flag, "retirada_quadro", autor, data=flag.retirada_quadro_em,
                    texto="Saiu do quadro de Flags; continua na Ficha do cliente.")
        return _resposta(sessao, flag)

# --- Anexos (2026-12-15) -------------------------------------------------------
# Arquivo/imagem guardado como data URL base64 em flag_anexos (ver
# models.FlagAnexo). Só em flag aberta; remover = quem enviou ou adm (a rota
# diz se é adm). Imagem já chega redimensionada do navegador.

ANEXO_MAX_BYTES = 5 * 1024 * 1024
# base64 cresce ~4/3 + o prefixo "data:<mime>;base64,".
ANEXO_MAX_CHARS = ANEXO_MAX_BYTES * 4 // 3 + 200
ANEXOS_MAX_POR_FLAG = 10
ANEXO_TIPOS_IMAGEM = ("image/jpeg", "image/png", "image/webp", "image/gif")
ANEXO_TIPOS_PERMITIDOS = ANEXO_TIPOS_IMAGEM + (
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/msword",
    "text/csv",
    "text/plain",
)


def _anexo_para_dict(a):
    return {
        "id": a.id, "flag_id": a.flag_id, "nome_arquivo": a.nome_arquivo,
        "tipo_mime": a.tipo_mime, "tamanho": a.tamanho,
        "imagem": a.tipo_mime in ANEXO_TIPOS_IMAGEM,
        "enviado_por_id": a.enviado_por_id, "enviado_por_nome": a.enviado_por_nome,
        "enviado_em": _utc(a.enviado_em).isoformat(),
    }


def _anexos_de(sessao, flag_id):
    """Metadados (nunca o conteúdo), na ordem de envio."""
    colunas = (FlagAnexo.id, FlagAnexo.flag_id, FlagAnexo.nome_arquivo, FlagAnexo.tipo_mime,
               FlagAnexo.tamanho, FlagAnexo.enviado_por_id, FlagAnexo.enviado_por_nome, FlagAnexo.enviado_em)
    linhas = sessao.query(*colunas).filter(FlagAnexo.flag_id == flag_id).order_by(FlagAnexo.enviado_em, FlagAnexo.id)
    return [_anexo_para_dict(linha) for linha in linhas]


def adicionar_anexo(flag_id, nome_arquivo, conteudo, tamanho, autor):
    """`conteudo` = data URL. O tipo vale o que está no prefixo da data URL."""
    nome_arquivo = (nome_arquivo or "").strip().replace("\\", "/").split("/")[-1][:200]
    conteudo = conteudo or ""
    if not nome_arquivo:
        raise FlagErro("Informe o nome do arquivo.")
    cabecalho, _, dados = conteudo.partition(",")
    if not cabecalho.startswith("data:") or not cabecalho.endswith(";base64") or not dados:
        raise FlagErro("Arquivo inválido.")
    tipo_mime = cabecalho[5:-7].lower()
    if tipo_mime not in ANEXO_TIPOS_PERMITIDOS:
        raise FlagErro("Tipo de arquivo não aceito. Use imagem (JPG, PNG, WEBP, GIF), PDF, Excel, Word, CSV ou TXT.")
    if len(conteudo) > ANEXO_MAX_CHARS:
        raise FlagErro("Arquivo muito grande (máximo 5 MB).")
    tamanho_real = len(dados) * 3 // 4 - dados[-2:].count("=")
    autor_id, autor_nome = _autor(autor)
    with obter_sessao() as sessao:
        flag = _carregar(sessao, flag_id)
        qtd = sessao.query(func.count(FlagAnexo.id)).filter(FlagAnexo.flag_id == flag.id).scalar()
        if qtd >= ANEXOS_MAX_POR_FLAG:
            raise FlagErro(f"A flag já tem {ANEXOS_MAX_POR_FLAG} anexos. Remova algum para anexar outro.")
        anexo = FlagAnexo(
            flag_id=flag.id, nome_arquivo=nome_arquivo, tipo_mime=tipo_mime,
            tamanho=int(tamanho or 0) or tamanho_real, conteudo=conteudo,
            enviado_por_id=autor_id, enviado_por_nome=autor_nome,
        )
        sessao.add(anexo)
        _evento(sessao, flag, "anexo", autor, para=nome_arquivo)
        sessao.flush()
        return {"flag": _resposta(sessao, flag), "anexo": _anexo_para_dict(anexo)}


def remover_anexo(flag_id, anexo_id, autor, sou_admin=False):
    autor_id, _ = _autor(autor)
    with obter_sessao() as sessao:
        flag = _carregar(sessao, flag_id)
        anexo = sessao.get(FlagAnexo, anexo_id)
        if not anexo or anexo.flag_id != flag.id:
            raise FlagErro("Anexo não encontrado.")
        if not sou_admin and (not autor_id or anexo.enviado_por_id != autor_id):
            raise FlagErro("Só quem enviou o anexo (ou um adm) pode removê-lo.")
        nome = anexo.nome_arquivo
        sessao.delete(anexo)
        _evento(sessao, flag, "anexo_removido", autor, para=nome)
        return {"flag": _resposta(sessao, flag), "nome_arquivo": nome}


def obter_anexo_arquivo(anexo_id):
    """Com conteúdo — só pra servir o arquivo."""
    with obter_sessao_leitura() as sessao:
        anexo = sessao.get(FlagAnexo, anexo_id)
        if not anexo:
            return None
        return {"nome_arquivo": anexo.nome_arquivo, "tipo_mime": anexo.tipo_mime, "conteudo": anexo.conteudo}


# --- Ganchos de churn (chamados por clientes_sql.registrar_churn/remover_churn) -

def ao_registrar_churn(cliente_id, autor, texto="Cliente registrado como churn.", _sessao=None):
    """Encerra a flag aberta do cliente (se houver) com desfecho virou_churn.
    Devolve a ocorrência encerrada ou None. `_sessao`: a do registro de churn
    (clientes_sql.registrar_churn), pra ser tudo uma transação só."""
    if _sessao is None:
        with obter_sessao() as sessao:
            return ao_registrar_churn(cliente_id, autor, texto, _sessao=sessao)
    flag = _sessao.query(Flag).filter(Flag.cliente_id == cliente_id, Flag.encerrada_em.is_(None)).first()
    if not flag:
        return None
    return encerrar(flag.id, texto, "virou_churn", autor, _sessao=_sessao)


def ao_desfazer_churn(cliente_id, autor, _sessao=None):
    """NÃO reabre a flag (decisão 2026-12-05): só registra evento na última
    ocorrência encerrada como virou_churn, se houver."""
    if _sessao is None:
        with obter_sessao() as sessao:
            return ao_desfazer_churn(cliente_id, autor, _sessao=sessao)
    flag = (
        _sessao.query(Flag)
        .filter(Flag.cliente_id == cliente_id, Flag.desfecho == "virou_churn")
        .order_by(Flag.encerrada_em.desc())
        .first()
    )
    if not flag:
        return None
    _evento(_sessao, flag, "churn_desfeito", autor, texto="Churn do cliente foi desfeito; a flag continua encerrada.")
    return _resposta(_sessao, flag)


# --- Leitura ---------------------------------------------------------------------

def ocorrencia_aberta(cliente_id):
    with obter_sessao_leitura() as sessao:
        flag = sessao.query(Flag).filter(Flag.cliente_id == cliente_id, Flag.encerrada_em.is_(None)).first()
        return _resposta(sessao, flag) if flag else None


def obter(flag_id):
    """Detalhe com acompanhantes e todos os eventos."""
    with obter_sessao_leitura() as sessao:
        flag = sessao.get(Flag, flag_id)
        if not flag:
            return None
        d = _resposta(sessao, flag, com_eventos=True)
        d["anexos"] = _anexos_de(sessao, flag.id)
        c = sessao.get(Cliente, flag.cliente_id)
        d["cliente"] = {"id": c.id, "nome": c.cliente, "idcentral": c.idcentral} if c else None
        return d


def listar_do_cliente(cliente_id):
    """Todas as ocorrências do cliente, mais recente primeiro, cada uma com
    seus eventos (a Ficha monta Timeline e Detalhado a partir deles)."""
    with obter_sessao_leitura() as sessao:
        flags = sessao.query(Flag).filter(Flag.cliente_id == cliente_id).order_by(Flag.aberta_em.desc()).all()
        ids = [f.id for f in flags]
        acomp = _acompanhantes_de(sessao, ids)
        eventos = {fid: [] for fid in ids}
        if ids:
            for e in (sessao.query(FlagEvento).filter(FlagEvento.flag_id.in_(ids))
                      .order_by(FlagEvento.data, FlagEvento.id)):
                eventos[e.flag_id].append(_evento_para_dict(e))
        agora = _agora()
        cliente = sessao.get(Cliente, cliente_id)
        return [_flag_para_dict(f, cliente, acompanhantes=acomp[f.id], eventos=eventos[f.id], agora=agora) for f in flags]


# Encerrada fica no quadro (coluna Resolvida) por 7 dias e depois some só do
# quadro; continua na Ficha (listar_do_cliente), nada é apagado.
DIAS_RESOLVIDA_NO_QUADRO = 7


def listar_quadro(dias_resolvidas=DIAS_RESOLVIDA_NO_QUADRO):
    """Ocorrências pro quadro: todas as abertas + encerradas nos últimos
    `dias_resolvidas` dias. Cada item já vem com dados básicos do cliente."""
    from datetime import timedelta

    limite = _agora() - timedelta(days=dias_resolvidas)
    with obter_sessao_leitura() as sessao:
        linhas = (
            sessao.query(Flag, Cliente)
            .join(Cliente, Cliente.id == Flag.cliente_id)
            .filter((Flag.encerrada_em.is_(None))
                    | ((Flag.encerrada_em >= limite) & Flag.retirada_quadro_em.is_(None)))
            .all()
        )
        acomp = _acompanhantes_de(sessao, [f.id for f, _ in linhas])
        agora = _agora()
        saida = []
        for f, c in linhas:
            d = _flag_para_dict(f, c, acompanhantes=acomp[f.id], agora=agora)
            d["cliente"] = {
                "id": c.id, "nome": c.cliente, "idcentral": c.idcentral, "estagio": c.estagio,
                "csm": c.csm_nome, "persona": c.persona,
                # Só em implantação (mesma regra da fase de supervisão);
                # vazio nas outras fases.
                "implantador": (c.implantador_nome or "") if responsavel_sql.em_implantacao(c) else "",
            }
            saida.append(d)
        return saida


def resumo_abertas_por_cliente():
    """{cliente_id: {"flag_id", "dias_em_flag", "data_aproximada"}} das
    ocorrências abertas — pro resumo leve na lista de clientes (tag com dias)."""
    with obter_sessao_leitura() as sessao:
        linhas = sessao.query(Flag.id, Flag.cliente_id, Flag.aberta_em, Flag.data_aproximada).filter(
            Flag.encerrada_em.is_(None)
        ).all()
    agora = _agora()
    return {
        cid: {"flag_id": fid, "dias_em_flag": _dias_desde(aberta, agora), "data_aproximada": bool(aprox)}
        for fid, cid, aberta, aprox in linhas
    }


def contar_por_cliente():
    """{cliente_id: nº de ocorrências} (qualquer estado)."""
    with obter_sessao_leitura() as sessao:
        return dict(sessao.query(Flag.cliente_id, func.count(Flag.id)).group_by(Flag.cliente_id).all())
