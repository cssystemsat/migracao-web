"""Equipe, presença, Tarefas e Feed.

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import base64
import time
from datetime import datetime

from flask import Blueprint, Response, jsonify, request, session

import clientes_sql
import feed_sql
import impedimentos_sql
import objetivos_sql
import tarefa_comentarios_sql
import tarefas_sql
import usuarios_sql
from auditoria import diff_campos, registrar_acao

from rotas.comum import _data_valida, FUSO_BR, _hoje_mm_dd, _notificar, requer_operador, _sou_admin

bp = Blueprint("equipe", __name__)


def _hoje_iso():
    return datetime.now(FUSO_BR).strftime("%Y-%m-%d")


@bp.route("/api/presenca", methods=["GET"])
def presenca():
    """Heartbeat do navegador (o before_request já gravou o acesso) + ids de
    quem está online agora — visível pra todos os logados."""
    return jsonify(ok=True, online=usuarios_sql.usuarios_online())


# --- EQUIPE (página de cada funcionário, visível pra todos os logados) ---
@bp.route("/api/equipe")
def api_listar_equipe():
    return jsonify(ok=True, usuarios=usuarios_sql.listar_equipe())


@bp.route("/api/equipe/<usuario_id>")
def api_perfil_equipe(usuario_id):
    """Perfil + carteira de clientes + tarefas entre quem está vendo e essa
    pessoa (as que um passou pro outro). Na própria página, tarefas vem vazio
    — as próprias ficam em Minha Conta."""
    perfil = usuarios_sql.perfil_publico(usuario_id)
    if not perfil:
        return jsonify(ok=False, error="Funcionário não encontrado."), 404
    eu = session.get("app_usuario_id", "")
    tarefas = tarefas_sql.listar_entre(eu, usuario_id) if eu and eu != usuario_id else []
    return jsonify(
        ok=True, perfil=perfil, eu_mesmo=(eu == usuario_id),
        clientes=clientes_sql.listar_clientes_do_usuario(usuario_id), tarefas=tarefas,
    )


@bp.route("/api/equipe/<usuario_id>/foto")
def api_foto_equipe(usuario_id):
    foto = usuarios_sql.obter_foto(usuario_id)
    if not foto or not foto.startswith("data:"):
        return "", 404
    cabecalho, _, b64 = foto.partition(",")
    mimetype = cabecalho.split(":")[1].split(";")[0] if ":" in cabecalho else "image/jpeg"
    return Response(base64.b64decode(b64), mimetype=mimetype, headers={"Cache-Control": "private, max-age=300"})


# --- TAREFAS (vinculadas a um cliente, atribuídas a um usuário do app) ---
# Coleção top-level (não subcoleção de clientes) de propósito: precisa ser
# consultada tanto por cliente_id (Ficha > Visão Geral) quanto por
# responsavel_id (Minha Conta > Tarefas) sem duplicar dado em dois lugares.
# cliente_nome/responsavel_nome ficam denormalizados no próprio doc da tarefa
# (mesmo racional de "ultima_acao" no cadastro do cliente) pra Minha Conta
# não precisar de 1 fetch extra por cliente diferente na lista.
TAREFA_RESULTADOS = ["concluida", "cancelada"]


def _dados_tarefa(data):
    titulo = str(data.get("titulo", "")).strip()
    data_limite = str(data.get("data_limite", "")).strip()
    if not titulo or not _data_valida(data_limite):
        return None
    return {
        "titulo": titulo,
        "descricao": str(data.get("descricao", "")).strip(),
        "data_limite": data_limite,
        # Ausente no payload = pública (padrão do formulário novo).
        "publica": bool(data.get("publica", True)),
    }


# Rótulos amigáveis pro diff de edição de tarefa (auditoria.diff_campos).
ROTULOS_TAREFA = {
    "titulo": "Título",
    "descricao": "Descrição",
    "data_limite": "Data limite",
    "responsavel_nome": "Responsável",
    "cliente_nome": "Cliente vinculado",
    "publica": "Pública",
    "urgencia": "Urgência",
}


def _urgencia_ou_erro(data, dados):
    """Valida e copia "urgencia" do payload para dados. Ausente = não mexe
    (na criação, fica "normal"). -> resposta de erro 400 ou None."""
    if "urgencia" not in data:
        return None
    valor = str(data.get("urgencia") or "").strip().lower()
    if valor not in tarefas_sql.URGENCIAS:
        return jsonify(ok=False, error="Urgência inválida: use normal, alta ou urgente."), 400
    dados["urgencia"] = valor
    return None


def _proxima_acao_ou_erro(data, cliente_id, dados):
    """Tarefa criada como próxima ação (Dashboard de Implantação): copia a
    marca e a ligação para `dados`. Precisa de cliente, e o impedimento ou o
    objetivo tem que ser dele. -> resposta de erro 400 ou None."""
    if data.get("proxima_acao") is not True:
        return None
    if not cliente_id:
        return jsonify(ok=False, error="A próxima ação precisa de um cliente."), 400
    ligacao = {c: data[c] for c in ("impedimento_id", "objetivo_id") if data.get(c) is not None}
    if len(ligacao) > 1 or any(type(v) is not int for v in ligacao.values()):
        return jsonify(ok=False, error="Ligue a próxima ação a um impedimento ou a um objetivo."), 400
    if "impedimento_id" in ligacao:
        contexto = impedimentos_sql.buscar_contexto(ligacao["impedimento_id"])
        if contexto is None or contexto[0] != cliente_id:
            return jsonify(ok=False, error="Impedimento não encontrado para este cliente."), 400
    if "objetivo_id" in ligacao and objetivos_sql.buscar_objetivo_do_cliente(ligacao["objetivo_id"], cliente_id) is None:
        return jsonify(ok=False, error="Objetivo não encontrado para este cliente."), 400
    dados.update(ligacao, proxima_acao=True)
    return None


@bp.route("/api/tarefas", methods=["GET"])
def listar_tarefas():
    """Sempre filtrado no SQL, nunca a tabela inteira — evita ler tarefa de
    todo mundo só pra montar a lista de 1 cliente ou de 1 usuário."""
    cliente_id_raw = request.args.get("cliente_id", "").strip()
    apenas_minhas = request.args.get("apenas_minhas") == "1"
    minhas_e_criadas = request.args.get("minhas_e_criadas") == "1"
    publicas = request.args.get("publicas") == "1"
    usuario_id = session.get("app_usuario_id", "")
    if cliente_id_raw:
        if not cliente_id_raw.isdigit():
            return jsonify(ok=True, tarefas=[])
        lista = tarefas_sql.listar_por_cliente(int(cliente_id_raw))
    elif apenas_minhas:
        lista = tarefas_sql.listar_apenas_minhas(usuario_id)
    elif minhas_e_criadas:
        lista = tarefas_sql.listar_minhas_e_criadas(usuario_id)
    elif publicas:
        # Quadro de tarefas (Equipe): visível a todo usuário logado.
        lista = tarefas_sql.listar_publicas()
    else:
        return jsonify(ok=False, error="Informe cliente_id, apenas_minhas=1, minhas_e_criadas=1 ou publicas=1."), 400
    lista.sort(key=lambda t: (bool(t.get("concluida")), t.get("data_limite", "")))
    # Contador do card: uma consulta agregada para a lista inteira.
    qtds = tarefa_comentarios_sql.contar_por_tarefa(t["id"] for t in lista)
    for t in lista:
        t["comentarios_qtd"] = qtds.get(t["id"], 0)
    return jsonify(ok=True, tarefas=lista)


@bp.route("/api/tarefas", methods=["POST"])
@requer_operador
def criar_tarefa():
    data = request.get_json(force=True) or {}
    dados = _dados_tarefa(data)
    if dados is None:
        return jsonify(ok=False, error="Informe o título e uma data limite válida."), 400
    erro = _urgencia_ou_erro(data, dados)
    if erro:
        return erro

    # Cliente é opcional — sem ele, a tarefa só aparece em Minha Conta de quem
    # for o responsável (nunca cai em nenhuma Ficha, já que lá a lista vem
    # filtrada por cliente_id).
    cliente_id_raw = str(data.get("cliente_id", "")).strip()
    cliente_id = None
    cliente_dados = {}
    if cliente_id_raw:
        if not cliente_id_raw.isdigit():
            return jsonify(ok=False, error="Cliente não encontrado."), 404
        cliente_id = int(cliente_id_raw)
        cliente_dados = clientes_sql.buscar_cliente_por_id(cliente_id)
        if not cliente_dados:
            return jsonify(ok=False, error="Cliente não encontrado."), 404

    erro = _proxima_acao_ou_erro(data, cliente_id, dados)
    if erro:
        return erro

    responsavel_id = str(data.get("responsavel_id", "")).strip()
    responsavel_dados = usuarios_sql.buscar_usuario_por_id(responsavel_id)
    if not responsavel_dados:
        return jsonify(ok=False, error="Responsável não encontrado."), 404

    dados.update({
        "cliente_id": cliente_id,
        "idcentral": cliente_dados.get("idcentral", ""),
        "cliente_nome": cliente_dados.get("cliente", ""),
        "responsavel_id": responsavel_id,
        "responsavel_nome": responsavel_dados.get("nome_responsavel") or responsavel_dados.get("usuario") or "",
        "concluida": False,
        "concluida_em": "",
        "criado_por": session.get("app_usuario_id", ""),
        # Mesmo critério de nome do responsavel_nome (nome_responsavel, senão login).
        "criado_por_nome": session.get("app_usuario_responsavel") or session.get("app_usuario_nome", ""),
        "criado_em": time.strftime("%Y-%m-%d"),
    })
    tarefa = tarefas_sql.criar_tarefa(dados)
    registrar_acao(
        acao="criar", entidade_tipo="tarefa", entidade_id=tarefa["id"],
        entidade_nome=tarefa["titulo"], titulo=tarefas_sql.TITULO_TAREFA_CRIADA,
        cliente_id=tarefa["cliente_id"] or None, idcentral=tarefa["idcentral"],
        cliente_nome=tarefa["cliente_nome"], tipo_historico="tarefa", tarefa_id=tarefa["id"],
    )
    _notificar(
        tarefa["responsavel_id"], "tarefa_criada", entidade_tipo="tarefa", entidade_id=tarefa["id"],
        origem_usuario_id=tarefa["criado_por"], origem_usuario_nome=tarefa["criado_por_nome"],
    )
    return jsonify(ok=True, tarefa=tarefa)


@bp.route("/api/tarefas/<int:tarefa_id>", methods=["PUT"])
@requer_operador
def editar_tarefa(tarefa_id):
    atual = tarefas_sql.buscar_tarefa(tarefa_id)
    if not atual:
        return jsonify(ok=False, error="Tarefa não encontrada."), 404
    data = request.get_json(force=True) or {}
    dados = _dados_tarefa(data)
    if dados is None:
        return jsonify(ok=False, error="Informe o título e uma data limite válida."), 400
    # Edição sem o campo não mexe na visibilidade (não vira pública sozinha).
    if "publica" not in data:
        dados.pop("publica", None)
    erro = _urgencia_ou_erro(data, dados)
    if erro:
        return erro

    responsavel_id = str(data.get("responsavel_id", "")).strip()
    if responsavel_id:
        responsavel_dados = usuarios_sql.buscar_usuario_por_id(responsavel_id)
        if not responsavel_dados:
            return jsonify(ok=False, error="Responsável não encontrado."), 404
        dados["responsavel_id"] = responsavel_id
        dados["responsavel_nome"] = responsavel_dados.get("nome_responsavel") or responsavel_dados.get("usuario") or ""

    # Cliente é opcional — o formulário só deixa trocar quando a tarefa ainda
    # não tinha cliente (uma vez vinculada, o campo fica travado no modal), mas
    # aceita tanto "adicionar cliente" numa tarefa solta quanto reenviar o
    # mesmo id (o que também atualiza idcentral/cliente_nome se o cliente foi
    # renomeado desde então).
    if "cliente_id" in data:
        cliente_id_raw = str(data.get("cliente_id", "")).strip()
        if cliente_id_raw:
            if not cliente_id_raw.isdigit():
                return jsonify(ok=False, error="Cliente não encontrado."), 404
            cliente_dados = clientes_sql.buscar_cliente_por_id(int(cliente_id_raw))
            if not cliente_dados:
                return jsonify(ok=False, error="Cliente não encontrado."), 404
            dados["cliente_id"] = int(cliente_id_raw)
            dados["idcentral"] = cliente_dados.get("idcentral", "")
            dados["cliente_nome"] = cliente_dados.get("cliente", "")
        else:
            dados["cliente_id"] = None
            dados["idcentral"] = ""
            dados["cliente_nome"] = ""
        # A próxima ação é daquele cliente: trocar ou tirar o cliente desfaz.
        if dados["cliente_id"] != atual["cliente_id"]:
            dados.update(proxima_acao=False, impedimento_id=None, objetivo_id=None)

    tarefa_completa = tarefas_sql.editar_tarefa(tarefa_id, dados)
    mudancas = diff_campos(atual, tarefa_completa, ROTULOS_TAREFA)
    if mudancas:
        registrar_acao(
            acao="editar", entidade_tipo="tarefa", entidade_id=tarefa_id,
            entidade_nome=tarefa_completa.get("titulo", ""), mudancas=mudancas, titulo="Tarefa editada",
            cliente_id=tarefa_completa.get("cliente_id") or None, idcentral=tarefa_completa.get("idcentral", ""),
            cliente_nome=tarefa_completa.get("cliente_nome", ""), tipo_historico="tarefa", tarefa_id=tarefa_id,
        )
    _registrar_troca_de_cliente(tarefa_id, atual, tarefa_completa)
    return jsonify(ok=True, tarefa=tarefa_completa)


def _registrar_troca_de_cliente(tarefa_id, antes, depois):
    """Vínculo com cliente mudou na edição: "Desvinculada do cliente" fica sob
    o cliente antigo e "Vinculada ao cliente" sob o novo, para os dois
    aparecerem no Histórico > Detalhado de cada Ficha (2026-12-10)."""
    cliente_antes = antes.get("cliente_id") or None
    cliente_depois = depois.get("cliente_id") or None
    if cliente_antes == cliente_depois:
        return
    titulo_tarefa = depois.get("titulo", "")
    if cliente_antes:
        registrar_acao(
            acao="desvincular_cliente", entidade_tipo="tarefa", entidade_id=tarefa_id,
            entidade_nome=titulo_tarefa, titulo=tarefas_sql.TITULO_TAREFA_DESVINCULADA,
            cliente_id=cliente_antes, idcentral=antes.get("idcentral", ""),
            cliente_nome=antes.get("cliente_nome", ""), tipo_historico="tarefa", tarefa_id=tarefa_id,
        )
    if cliente_depois:
        registrar_acao(
            acao="vincular_cliente", entidade_tipo="tarefa", entidade_id=tarefa_id,
            entidade_nome=titulo_tarefa, titulo=tarefas_sql.TITULO_TAREFA_VINCULADA,
            cliente_id=cliente_depois, idcentral=depois.get("idcentral", ""),
            cliente_nome=depois.get("cliente_nome", ""), tipo_historico="tarefa", tarefa_id=tarefa_id,
        )


@bp.route("/api/tarefas/<int:tarefa_id>/concluir", methods=["POST"])
@requer_operador
def concluir_tarefa(tarefa_id):
    dados_atuais = tarefas_sql.buscar_tarefa(tarefa_id)
    if not dados_atuais:
        return jsonify(ok=False, error="Tarefa não encontrada."), 404
    # "concluida" continua significando "encerrada" (sai da lista de pendentes)
    # — o desfecho de verdade fica em "resultado": concluída ou cancelada
    # (não pôde ser feita). Cancelar exige descrição, pra quem criou a tarefa
    # entender o porquê. Tarefa antiga encerrada sem "resultado" = concluída.
    data = request.get_json(silent=True) or {}
    resultado = data.get("resultado") if data.get("resultado") in TAREFA_RESULTADOS else "concluida"
    descricao = str(data.get("descricao", "")).strip()[:1000]
    if resultado == "cancelada" and not descricao:
        return jsonify(ok=False, error="Descreva por que a tarefa foi cancelada."), 400
    quem_encerrou = session.get("app_usuario_responsavel") or session.get("app_usuario_nome", "")
    tarefas_sql.concluir_tarefa(
        tarefa_id, resultado, descricao, quem_encerrou, time.strftime("%Y-%m-%d"),
    )
    # Avisa quem delegou (criou) a tarefa. Se quem encerrou foi o próprio
    # criador, criar_notificacao ignora (não notifica o autor do evento).
    if not dados_atuais.get("concluida"):
        _notificar(
            dados_atuais.get("criado_por", ""),
            "tarefa_concluida" if resultado == "concluida" else "tarefa_cancelada",
            entidade_tipo="tarefa", entidade_id=tarefa_id,
            origem_usuario_id=session.get("app_usuario_id", ""), origem_usuario_nome=quem_encerrou,
            detalhe=dados_atuais.get("titulo", ""),
        )
    else:
        # Já encerrada: troca direta de desfecho (Quadro de tarefas, 2026-12-10).
        # Só notifica se o desfecho mudou de verdade (encerrada sem resultado
        # = concluída, como no resto do app).
        anterior = "cancelada" if dados_atuais.get("resultado") == "cancelada" else "concluida"
        if anterior != resultado:
            rotulo = {"concluida": "Concluída", "cancelada": "Cancelada"}
            _notificar(
                dados_atuais.get("criado_por", ""), "tarefa_desfecho_trocado",
                entidade_tipo="tarefa", entidade_id=tarefa_id,
                origem_usuario_id=session.get("app_usuario_id", ""), origem_usuario_nome=quem_encerrou,
                texto=(f"Tarefa “{dados_atuais.get('titulo', '')}” mudou de {rotulo[anterior]} "
                       f"para {rotulo[resultado]} por {quem_encerrou}"),
            )
    registrar_acao(
        acao="concluir" if resultado == "concluida" else "cancelar", entidade_tipo="tarefa", entidade_id=tarefa_id,
        entidade_nome=dados_atuais.get("titulo", ""),
        titulo=tarefas_sql.TITULO_TAREFA_CONCLUIDA if resultado == "concluida" else tarefas_sql.TITULO_TAREFA_CANCELADA,
        cliente_id=dados_atuais.get("cliente_id") or None, idcentral=dados_atuais.get("idcentral", ""),
        cliente_nome=dados_atuais.get("cliente_nome", ""), tipo_historico="tarefa", tarefa_id=tarefa_id,
        # Motivo do cancelamento / descrição opcional da conclusão aparecem no
        # Histórico > Detalhado da Ficha (gravado desde 2026-12-10).
        descricao=descricao or None,
    )
    return jsonify(ok=True)


@bp.route("/api/tarefas/<int:tarefa_id>/reabrir", methods=["POST"])
@requer_operador
def reabrir_tarefa(tarefa_id):
    dados_atuais = tarefas_sql.buscar_tarefa(tarefa_id)
    if not dados_atuais:
        return jsonify(ok=False, error="Tarefa não encontrada."), 404
    tarefas_sql.reabrir_tarefa(tarefa_id)
    registrar_acao(
        acao="reabrir", entidade_tipo="tarefa", entidade_id=tarefa_id,
        entidade_nome=dados_atuais.get("titulo", ""), titulo=tarefas_sql.TITULO_TAREFA_REABERTA,
        cliente_id=dados_atuais.get("cliente_id") or None, idcentral=dados_atuais.get("idcentral", ""),
        cliente_nome=dados_atuais.get("cliente_nome", ""), tipo_historico="tarefa", tarefa_id=tarefa_id,
    )
    return jsonify(ok=True)


@bp.route("/api/tarefas/<int:tarefa_id>/andamento", methods=["POST"])
@requer_operador
def tarefa_em_andamento(tarefa_id):
    """Marca/desmarca "Em andamento" (Quadro de tarefas). Tarefa encerrada é
    reaberta antes, pra nunca ficar concluída e em andamento ao mesmo tempo."""
    dados_atuais = tarefas_sql.buscar_tarefa(tarefa_id)
    if not dados_atuais:
        return jsonify(ok=False, error="Tarefa não encontrada."), 404
    # Mover no Quadro de tarefas é exclusivo do responsável.
    if dados_atuais.get("responsavel_id") != session.get("app_usuario_id", ""):
        return jsonify(ok=False, error="Só o responsável pela tarefa pode mudar o status dela."), 403
    em_andamento = bool((request.get_json(silent=True) or {}).get("em_andamento", True))
    if dados_atuais.get("concluida"):
        tarefas_sql.reabrir_tarefa(tarefa_id)
        # Sair de Concluída/Cancelada no Quadro é reabrir: grava o momento
        # "Reaberta" (Histórico > Detalhado da Ficha), como a rota /reabrir.
        registrar_acao(
            acao="reabrir", entidade_tipo="tarefa", entidade_id=tarefa_id,
            entidade_nome=dados_atuais.get("titulo", ""), titulo=tarefas_sql.TITULO_TAREFA_REABERTA,
            cliente_id=dados_atuais.get("cliente_id") or None, idcentral=dados_atuais.get("idcentral", ""),
            cliente_nome=dados_atuais.get("cliente_nome", ""), tipo_historico="tarefa", tarefa_id=tarefa_id,
        )
    tarefa = tarefas_sql.definir_em_andamento(tarefa_id, em_andamento)
    if em_andamento != bool(dados_atuais.get("em_andamento")) or dados_atuais.get("concluida"):
        registrar_acao(
            acao="editar", entidade_tipo="tarefa", entidade_id=tarefa_id,
            entidade_nome=dados_atuais.get("titulo", ""),
            titulo="Tarefa em andamento" if em_andamento else "Tarefa voltou para pendente",
            cliente_id=dados_atuais.get("cliente_id") or None, idcentral=dados_atuais.get("idcentral", ""),
            cliente_nome=dados_atuais.get("cliente_nome", ""), tipo_historico="tarefa", tarefa_id=tarefa_id,
        )
    return jsonify(ok=True, tarefa=tarefa)


@bp.route("/api/tarefas/<int:tarefa_id>", methods=["DELETE"])
@requer_operador
def excluir_tarefa(tarefa_id):
    dados_atuais = tarefas_sql.buscar_tarefa(tarefa_id)
    if not dados_atuais:
        return jsonify(ok=False, error="Tarefa não encontrada."), 404
    tarefas_sql.excluir_tarefa(tarefa_id)
    registrar_acao(
        acao="excluir", entidade_tipo="tarefa", entidade_id=tarefa_id,
        entidade_nome=dados_atuais.get("titulo", ""), titulo="Tarefa excluída",
        cliente_id=dados_atuais.get("cliente_id") or None, idcentral=dados_atuais.get("idcentral", ""),
        cliente_nome=dados_atuais.get("cliente_nome", ""), tipo_historico="tarefa", tarefa_id=tarefa_id,
    )
    return jsonify(ok=True)


# --- COMENTÁRIOS NAS TAREFAS (2026-12-10) ---
# Comenta quem vê a tarefa (mesmo encerrada). Notifica quem criou e o
# responsável, menos quem escreveu; @menção só para quem vê a tarefa (privada:
# quem criou e o responsável). O autor edita e apaga o próprio; admin apaga
# qualquer um. Exclusão lógica ("Comentário removido"). Tudo vai para o log
# de auditoria (sem cliente_id: não entra no historico_cliente).
TAREFA_COMENTARIO_MAX = 2000


def _pode_ver_tarefa(t):
    """Vê a tarefa: quem criou, o responsável, todos se pública, quem acessa
    a Ficha se vinculada a cliente, e admin."""
    uid = session.get("app_usuario_id", "")
    return bool(
        _sou_admin()
        or (uid and uid in (t.get("criado_por"), t.get("responsavel_id")))
        or t.get("publica")
        or t.get("cliente_id")
    )


def _mencionaveis_validos(t, ids):
    """Filtra os ids do @: tarefa privada só aceita quem criou e o
    responsável; pública, qualquer usuário existente."""
    if not isinstance(ids, list):
        return []
    validos = []
    for usuario_id in dict.fromkeys(str(i).strip() for i in ids if str(i).strip()):
        if not t.get("publica") and usuario_id not in (t.get("criado_por"), t.get("responsavel_id")):
            continue
        if usuarios_sql.buscar_usuario_por_id(usuario_id):
            validos.append(usuario_id)
    return validos


def _comentario_com_permissoes(c):
    uid = session.get("app_usuario_id", "")
    meu = bool(uid) and c.get("autor_id") == uid
    c["pode_editar"] = meu and not c["removido"]
    c["pode_excluir"] = (meu or _sou_admin()) and not c["removido"]
    return c


def _tarefa_visivel_ou_erro(tarefa_id):
    t = tarefas_sql.buscar_tarefa(tarefa_id)
    if not t:
        return None, (jsonify(ok=False, error="Tarefa não encontrada."), 404)
    if not _pode_ver_tarefa(t):
        return None, (jsonify(ok=False, error="Você não tem acesso a essa tarefa."), 403)
    return t, None


def _texto_comentario(data):
    texto = str(data.get("texto", "")).strip()
    return texto if texto and len(texto) <= TAREFA_COMENTARIO_MAX else None


@bp.route("/api/tarefas/<int:tarefa_id>/comentarios", methods=["GET"])
def listar_comentarios_tarefa(tarefa_id):
    _, erro = _tarefa_visivel_ou_erro(tarefa_id)
    if erro:
        return erro
    return jsonify(ok=True, comentarios=[_comentario_com_permissoes(c) for c in tarefa_comentarios_sql.listar(tarefa_id)])


@bp.route("/api/tarefas/<int:tarefa_id>/historico", methods=["GET"])
def historico_tarefa(tarefa_id):
    """Histórico completo da tarefa (seção do modal de detalhes, 2026-12-14);
    o Detalhado da Ficha mostra só um resumo por tarefa."""
    _, erro = _tarefa_visivel_ou_erro(tarefa_id)
    if erro:
        return erro
    return jsonify(ok=True, itens=tarefas_sql.listar_historico_tarefa(tarefa_id))


@bp.route("/api/tarefas/<int:tarefa_id>/comentarios", methods=["POST"])
@requer_operador
def criar_comentario_tarefa(tarefa_id):
    t, erro = _tarefa_visivel_ou_erro(tarefa_id)
    if erro:
        return erro
    data = request.get_json(force=True) or {}
    texto = _texto_comentario(data)
    if texto is None:
        return jsonify(ok=False, error=f"Escreva o comentário (até {TAREFA_COMENTARIO_MAX} caracteres)."), 400
    autor_id, autor_nome = session.get("app_usuario_id", ""), session.get("app_usuario_nome", "")
    comentario = tarefa_comentarios_sql.criar(tarefa_id, texto, autor_id, autor_nome)
    registrar_acao(
        acao="comentar", entidade_tipo="tarefa", entidade_id=tarefa_id,
        entidade_nome=t.get("titulo", ""), titulo="Comentário na tarefa",
        metadados={"comentario_id": comentario["id"], "texto": texto},
    )
    # Quem criou e o responsável recebem "comentou"; mencionado que não é
    # nenhum dos dois recebe "te marcou" (uma notificação por pessoa).
    avisados = set()
    for destino in (t.get("criado_por"), t.get("responsavel_id")):
        if destino and destino != autor_id and destino not in avisados:
            avisados.add(destino)
            _notificar(
                destino, "tarefa_comentario", entidade_tipo="tarefa", entidade_id=tarefa_id,
                origem_usuario_id=autor_id, origem_usuario_nome=autor_nome, detalhe=t.get("titulo", ""),
            )
    for destino in _mencionaveis_validos(t, data.get("mencionados")):
        if destino != autor_id and destino not in avisados:
            avisados.add(destino)
            _notificar(
                destino, "tarefa_mencao", entidade_tipo="tarefa", entidade_id=tarefa_id,
                origem_usuario_id=autor_id, origem_usuario_nome=autor_nome, detalhe=t.get("titulo", ""),
            )
    return jsonify(ok=True, comentario=_comentario_com_permissoes(comentario))


def _comentario_da_rota(comentario_id):
    c = tarefa_comentarios_sql.buscar(comentario_id)
    if not c:
        return None, None, (jsonify(ok=False, error="Comentário não encontrado."), 404)
    t, erro = _tarefa_visivel_ou_erro(c["tarefa_id"])
    if erro:
        return None, None, erro
    if c["removido"]:
        return None, None, (jsonify(ok=False, error="Esse comentário foi removido."), 409)
    return c, t, None


@bp.route("/api/tarefas/comentarios/<int:comentario_id>", methods=["PUT"])
@requer_operador
def editar_comentario_tarefa(comentario_id):
    c, t, erro = _comentario_da_rota(comentario_id)
    if erro:
        return erro
    if c.get("autor_id") != session.get("app_usuario_id", ""):
        return jsonify(ok=False, error="Só quem escreveu pode editar o comentário."), 403
    texto = _texto_comentario(request.get_json(force=True) or {})
    if texto is None:
        return jsonify(ok=False, error=f"Escreva o comentário (até {TAREFA_COMENTARIO_MAX} caracteres)."), 400
    if texto == c["texto"]:
        return jsonify(ok=True, comentario=_comentario_com_permissoes(tarefa_comentarios_sql.obter(comentario_id)))
    novo = tarefa_comentarios_sql.editar(comentario_id, texto)
    registrar_acao(
        acao="editar_comentario", entidade_tipo="tarefa", entidade_id=c["tarefa_id"],
        entidade_nome=t.get("titulo", ""), titulo="Comentário da tarefa editado",
        mudancas=[{"campo": "comentario", "rotulo": "Comentário", "valor_de": c["texto"], "valor_para": texto}],
        metadados={"comentario_id": comentario_id},
    )
    return jsonify(ok=True, comentario=_comentario_com_permissoes(novo))


@bp.route("/api/tarefas/comentarios/<int:comentario_id>", methods=["DELETE"])
@requer_operador
def remover_comentario_tarefa(comentario_id):
    c, t, erro = _comentario_da_rota(comentario_id)
    if erro:
        return erro
    uid = session.get("app_usuario_id", "")
    if c.get("autor_id") != uid and not _sou_admin():
        return jsonify(ok=False, error="Só quem escreveu (ou um admin) pode apagar o comentário."), 403
    nome = session.get("app_usuario_nome", "")
    removido = tarefa_comentarios_sql.remover(comentario_id, uid, nome)
    registrar_acao(
        acao="remover_comentario", entidade_tipo="tarefa", entidade_id=c["tarefa_id"],
        entidade_nome=t.get("titulo", ""), titulo="Comentário da tarefa removido",
        metadados={"comentario_id": comentario_id, "texto": c["texto"], "autor_nome": c.get("autor_nome", "")},
    )
    return jsonify(ok=True, comentario=_comentario_com_permissoes(removido))


# --- FEED (publicações da equipe, estilo comunidade: curtidas e comentários) ---
# Publicação não é vinculada a cliente (o seletor saiu do composer; posts
# antigos podem ter cliente_id, a coluna continua no banco). Pode levar até
# FEED_IMAGENS_MAX imagens, já redimensionadas no navegador.
FEED_PAGINA = 20
FEED_PAGINA_MAX = 100
FEED_TEXTO_MAX = 2000
FEED_IMAGENS_MAX = 4
FEED_IMAGEM_MAX_CHARS = 1_500_000
FEED_IMAGEM_TIPOS = ("data:image/jpeg;", "data:image/png;", "data:image/webp;", "data:image/gif;")


def _feed_pode_excluir(autor_id):
    return session.get("app_usuario_id", "") == autor_id or session.get("app_usuario_perfil") == "adm"


def _feed_texto_valido(data):
    texto = str(data.get("texto", "")).strip()
    return texto if texto and len(texto) <= FEED_TEXTO_MAX else None


def _feed_imagens_validas(data):
    """Devolve (lista_de_data_urls, erro). Lista vazia é válido."""
    imagens = data.get("imagens") or []
    if not isinstance(imagens, list):
        return None, "Imagens inválidas."
    if len(imagens) > FEED_IMAGENS_MAX:
        return None, f"No máximo {FEED_IMAGENS_MAX} imagens por publicação."
    for imagem in imagens:
        if not isinstance(imagem, str) or not imagem.startswith(FEED_IMAGEM_TIPOS) or ";base64," not in imagem:
            return None, "Formato de imagem não aceito (use JPG, PNG, WEBP ou GIF)."
        if len(imagem) > FEED_IMAGEM_MAX_CHARS:
            return None, "Imagem muito grande — tente uma menor."
    return imagens, None


def _feed_notificar_mencionados(data, entidade_id, origem_usuario_id, origem_usuario_nome):
    """`mencionados` vem do autocomplete do @ no Feed (lista de ids de
    usuário escolhidos ao digitar, não um parse do texto livre — ver
    frontend/src/mencao.tsx, MenuMencao). Ids inválidos ou repetidos
    são só ignorados, nunca erro — a publicação não deve falhar por isso."""
    ids = data.get("mencionados") or []
    if not isinstance(ids, list):
        return
    for usuario_id in dict.fromkeys(str(i).strip() for i in ids if str(i).strip()):
        if not usuarios_sql.buscar_usuario_por_id(usuario_id):
            continue
        _notificar(
            usuario_id, "mencao", entidade_tipo="post", entidade_id=entidade_id,
            origem_usuario_id=origem_usuario_id, origem_usuario_nome=origem_usuario_nome,
        )


#  "autor_id" fixo (não é o id de nenhum Usuario real) — o post sai como
# publicado por uma espécie de mascote do sistema, não pela própria pessoa
# aniversariante, então só admin apaga (ver _feed_pode_excluir).
SASHA_AUTOR_ID = "sasha-robo"
SASHA_AUTOR_NOME = "Sasha Robô"


def _gerar_posts_aniversario_hoje():
    """Publica automaticamente no feed quem faz aniversário hoje (campo
    "aniversario" de Minha Conta), assinado pela Sasha Robô. "aniversario_post_em"
    (Usuario, Postgres) guarda a última data (YYYY-MM-DD) em que já postou —
    sem isso, cada carregamento do feed no dia criaria um post novo."""
    hoje = _hoje_mm_dd()
    hoje_iso = _hoje_iso()
    for usuario in usuarios_sql.usuarios_aniversariantes_hoje(hoje):
        if usuario.get("aniversario_post_em") == hoje_iso:
            continue
        nome = f"{usuario.get('nome', '')} {usuario.get('sobrenome', '')}".strip() or usuario.get("usuario", "")
        feed_sql.criar_post(
            texto=f"🎉 Hoje é aniversário de {nome}! A equipe deseja um feliz aniversário!",
            autor_id=SASHA_AUTOR_ID, autor_nome=SASHA_AUTOR_NOME,
            cliente_id=None, cliente_nome="", tipo="aniversario",
        )
        usuarios_sql.marcar_aniversario_postado(usuario["id"], hoje_iso)


@bp.route("/api/feed", methods=["GET"])
def listar_feed():
    """Publicações mais recentes primeiro, paginadas pelo `criado_em` da última
    (cursor `antes_de`). `limite` deixa o front recarregar tudo que já está na
    tela de uma vez, sem perder as páginas já carregadas."""
    if not request.args.get("antes_de", "").strip():
        # Só na primeira página (não em "carregar mais") — ponto natural em
        # que todo mundo que abre o Feed passa, sem precisar de agendador.
        _gerar_posts_aniversario_hoje()
    try:
        limite = min(max(int(request.args.get("limite", FEED_PAGINA)), 1), FEED_PAGINA_MAX)
    except ValueError:
        limite = FEED_PAGINA
    antes_de = request.args.get("antes_de", "").strip()
    cursor = None
    if antes_de:
        try:
            cursor = datetime.fromisoformat(antes_de)
        except ValueError:
            return jsonify(ok=False, error="Cursor inválido."), 400
    posts = feed_sql.listar_feed(cursor, limite, session.get("app_usuario_id", ""), _sou_admin())
    return jsonify(ok=True, posts=posts)


@bp.route("/api/feed/<int:post_id>", methods=["GET"])
def obter_post_feed(post_id):
    """Pra abrir uma publicação específica a partir de uma notificação do
    sininho quando ela não está entre as últimas carregadas na tela (ver
    feedFocarPost em static/js/equipe.js)."""
    post = feed_sql.buscar_post_completo(post_id, session.get("app_usuario_id", ""), _sou_admin())
    if not post:
        return jsonify(ok=False, error="Publicação não encontrada ou removida."), 404
    return jsonify(ok=True, post=post)


@bp.route("/api/feed", methods=["POST"])
@requer_operador
def criar_post_feed():
    data = request.get_json(force=True) or {}
    imagens, erro_imagens = _feed_imagens_validas(data)
    if erro_imagens:
        return jsonify(ok=False, error=erro_imagens), 400
    # Só imagem (sem texto) também vale como publicação.
    texto = str(data.get("texto", "")).strip()
    if len(texto) > FEED_TEXTO_MAX or (not texto and not imagens):
        return jsonify(ok=False, error=f"Escreva a publicação (até {FEED_TEXTO_MAX} caracteres) ou anexe uma imagem."), 400

    post = feed_sql.criar_post(
        texto=texto, autor_id=session.get("app_usuario_id", ""), autor_nome=session.get("app_usuario_nome", ""),
        cliente_id=None, cliente_nome="", imagens=imagens,
    )
    registrar_acao(
        acao="criar", entidade_tipo="post", entidade_id=post["id"],
        entidade_nome=(texto or f"[{len(imagens)} imagem(ns)]")[:80], titulo="Publicação no feed",
    )
    _feed_notificar_mencionados(data, post["id"], post["autor_id"], post["autor_nome"])
    return jsonify(ok=True, post=post)


@bp.route("/api/feed/imagem/<int:imagem_id>")
def imagem_post_feed(imagem_id):
    """Serve a imagem anexada como arquivo de verdade (o JSON do feed só
    leva os ids). Id é sequencial e a imagem não muda — cache longo."""
    imagem = feed_sql.obter_imagem(imagem_id)
    if not imagem or not imagem.startswith("data:"):
        return "", 404
    cabecalho, _, b64 = imagem.partition(",")
    mimetype = cabecalho.split(":")[1].split(";")[0] if ":" in cabecalho else "image/jpeg"
    return Response(base64.b64decode(b64), mimetype=mimetype, headers={"Cache-Control": "private, max-age=86400"})


@bp.route("/api/feed/<int:post_id>", methods=["DELETE"])
@requer_operador
def excluir_post_feed(post_id):
    post = feed_sql.buscar_post(post_id)
    if not post:
        return jsonify(ok=False, error="Publicação não encontrada."), 404
    if not _feed_pode_excluir(post.get("autor_id", "")):
        return jsonify(ok=False, error="Só quem publicou (ou um admin) pode excluir."), 403
    # Comentários/curtidas somem junto via ON DELETE CASCADE.
    feed_sql.excluir_post(post_id)
    registrar_acao(
        acao="excluir", entidade_tipo="post", entidade_id=post_id,
        entidade_nome=str(post.get("texto", ""))[:80], titulo="Publicação excluída do feed",
        cliente_id=post.get("cliente_id") or None, cliente_nome=post.get("cliente_nome", ""),
    )
    return jsonify(ok=True)


@bp.route("/api/feed/<int:post_id>/curtir", methods=["POST"])
@requer_operador
def curtir_post_feed(post_id):
    post = feed_sql.buscar_post(post_id)
    if not post:
        return jsonify(ok=False, error="Publicação não encontrada."), 404
    curtido, total = feed_sql.alternar_curtida(post_id, session.get("app_usuario_id", ""))
    if curtido:  # só ao curtir, nunca ao descurtir
        _notificar(
            post["autor_id"], "curtida", entidade_tipo="post", entidade_id=post_id,
            origem_usuario_id=session.get("app_usuario_id", ""), origem_usuario_nome=session.get("app_usuario_nome", ""),
        )
    return jsonify(ok=True, curtido_por_mim=curtido, curtidas_total=total)


@bp.route("/api/feed/<int:post_id>/comentarios", methods=["GET"])
def listar_comentarios_feed(post_id):
    comentarios = feed_sql.listar_comentarios(post_id)
    for c in comentarios:
        c["pode_excluir"] = _feed_pode_excluir(c.get("autor_id", ""))
    return jsonify(ok=True, comentarios=comentarios)


@bp.route("/api/feed/<int:post_id>/comentarios", methods=["POST"])
@requer_operador
def criar_comentario_feed(post_id):
    data = request.get_json(force=True) or {}
    texto = _feed_texto_valido(data)
    if texto is None:
        return jsonify(ok=False, error=f"Escreva o comentário (até {FEED_TEXTO_MAX} caracteres)."), 400
    post = feed_sql.buscar_post(post_id)
    if not post:
        return jsonify(ok=False, error="Publicação não encontrada."), 404

    autor_id, autor_nome = session.get("app_usuario_id", ""), session.get("app_usuario_nome", "")
    comentario = feed_sql.criar_comentario(post_id, texto, autor_id, autor_nome)
    comentario["pode_excluir"] = True  # quem comenta sempre pode excluir o próprio comentário
    _notificar(
        post["autor_id"], "comentario", entidade_tipo="post", entidade_id=post_id,
        origem_usuario_id=autor_id, origem_usuario_nome=autor_nome,
    )
    _feed_notificar_mencionados(data, post_id, autor_id, autor_nome)
    return jsonify(ok=True, comentario=comentario)


@bp.route("/api/feed/comentarios/<int:comentario_id>", methods=["DELETE"])
@requer_operador
def excluir_comentario_feed(comentario_id):
    comentario = feed_sql.buscar_comentario(comentario_id)
    if not comentario:
        return jsonify(ok=False, error="Comentário não encontrado."), 404
    if not _feed_pode_excluir(comentario.get("autor_id", "")):
        return jsonify(ok=False, error="Só quem comentou (ou um admin) pode excluir."), 403
    feed_sql.excluir_comentario(comentario_id)
    return jsonify(ok=True)
