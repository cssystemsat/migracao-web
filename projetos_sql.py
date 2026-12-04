"""Acesso SQL a Projetos do cliente (cliente_projetos + cliente_projeto_etapas).

Projeto = apoio pontual a um cliente (integração/API com terceiro, entrega de
desenvolvimento, configuração...) — N por cliente, vários ativos ao mesmo
tempo, separado da jornada (Implantação/Onboarding/Ongoing). Regras de
negócio (auditoria, acontecimentos na Timeline, trava de encerrado,
permissões) ficam nas rotas em app.py; aqui só leitura/escrita de dados.

- Progresso = etapas concluídas / total, calculado na hora, nunca gravado.
- `atualizado_em` é carimbado em QUALQUER mudança do projeto ou das etapas —
  é a base do "sem movimentação há N dias".
"""
from datetime import date, datetime, timezone

from sqlalchemy import func

from db_sql import obter_sessao, obter_sessao_leitura
from models import Cliente, ClienteProjeto, ClienteProjetoEtapa, LogAuditoria

STATUS_ATIVOS = ("planejado", "em_andamento", "paralisado")
STATUS_ENCERRADOS = ("concluido", "cancelado")
ESTADOS_ETAPA = ("pendente", "em_andamento", "concluido")
ETAPAS_PADRAO = ("Levantamento inicial", "Configuração do projeto", "Validação com o cliente")
# Projeto ativo sem nenhuma mudança há mais que isso = "sem movimentação"
# (selo no card e filtro/KPI do CRM → Projetos). Decisão da usuária, 2026-12-04.
DIAS_SEM_MOVIMENTACAO = 15

CAMPOS_EDITAVEIS = (
    "titulo", "status", "qtd_placas", "hardware", "prazo", "o_que_falta",
    "motivo_parado", "anotacoes", "data_inicio",
)


def _agora_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _hoje():
    return date.today().isoformat()


def dias_sem_movimentacao(atualizado_em, hoje=None):
    """Dias inteiros desde `atualizado_em` (ISO). None se não der pra calcular."""
    if not atualizado_em:
        return None
    try:
        quando = datetime.fromisoformat(atualizado_em)
    except ValueError:
        return None
    if quando.tzinfo is None:
        quando = quando.replace(tzinfo=timezone.utc)
    hoje = hoje or datetime.now(timezone.utc)
    return max(0, (hoje - quando).days)


def _etapa_para_dict(e):
    return {
        "id": e.id,
        "projeto_id": e.projeto_id,
        "nome": e.nome,
        "estado": e.estado,
        "data": e.data,
        "observacao": e.observacao,
        "ordem": e.ordem,
        "concluida_em": e.concluida_em,
    }


def _projeto_para_dict(p):
    etapas = [_etapa_para_dict(e) for e in p.etapas]
    concluidas = sum(1 for e in etapas if e["estado"] == "concluido")
    total = len(etapas)
    ativo = p.status in STATUS_ATIVOS
    dias = dias_sem_movimentacao(p.atualizado_em)
    return {
        "id": p.id,
        "cliente_id": p.cliente_id,
        "titulo": p.titulo,
        "status": p.status,
        "ativo": ativo,
        "qtd_placas": p.qtd_placas,
        "hardware": p.hardware,
        "prazo": p.prazo,
        "prazo_vencido": bool(ativo and p.prazo and p.prazo < _hoje()),
        "o_que_falta": p.o_que_falta,
        "motivo_parado": p.motivo_parado,
        "anotacoes": p.anotacoes,
        "data_inicio": p.data_inicio,
        "data_fim": p.data_fim,
        "criado_por_nome": p.criado_por_nome,
        "criado_em": p.criado_em,
        "atualizado_em": p.atualizado_em,
        "atualizado_por_nome": p.atualizado_por_nome,
        "etapas": etapas,
        "etapas_total": total,
        "etapas_concluidas": concluidas,
        "progresso": round(concluidas * 100 / total) if total else 0,
        "dias_sem_movimentacao": dias,
        "sem_movimentacao": bool(ativo and dias is not None and dias > DIAS_SEM_MOVIMENTACAO),
    }


def _ordenar(lista):
    # Ativos primeiro; dentro de cada grupo, o mais recentemente mexido em cima.
    lista.sort(key=lambda p: p["atualizado_em"], reverse=True)
    lista.sort(key=lambda p: not p["ativo"])
    return lista


def listar_projetos_cliente(cliente_id):
    with obter_sessao_leitura() as sessao:
        projetos = sessao.query(ClienteProjeto).filter(ClienteProjeto.cliente_id == cliente_id).all()
        return _ordenar([_projeto_para_dict(p) for p in projetos])


def listar_todos_projetos():
    """Todos os projetos, cada um com o resumo do cliente (pro CRM → Projetos
    calcular fase/responsável exibidos no front, igual às outras listas)."""
    with obter_sessao_leitura() as sessao:
        linhas = (
            sessao.query(ClienteProjeto, Cliente)
            .join(Cliente, Cliente.id == ClienteProjeto.cliente_id)
            .all()
        )
        lista = []
        for p, c in linhas:
            d = _projeto_para_dict(p)
            d["cliente"] = {
                "id": c.id,
                "idcentral": c.idcentral,
                "cliente": c.cliente,
                "estagio": c.estagio,
                "tem_implantacao": c.tem_implantacao,
                "implantado": c.implantado,
                "csm": c.csm_nome,
                "implantador": c.implantador_nome,
                "vendedor": c.vendedor_nome,
            }
            lista.append(d)
    return _ordenar(lista)


def contar_ativos_por_cliente():
    """{cliente_id: nº de projetos ativos} — só clientes com pelo menos um."""
    with obter_sessao_leitura() as sessao:
        linhas = (
            sessao.query(ClienteProjeto.cliente_id, func.count(ClienteProjeto.id))
            .filter(ClienteProjeto.status.in_(STATUS_ATIVOS))
            .group_by(ClienteProjeto.cliente_id)
            .all()
        )
    return dict(linhas)


def buscar_projeto(projeto_id):
    with obter_sessao_leitura() as sessao:
        p = sessao.get(ClienteProjeto, projeto_id)
        return _projeto_para_dict(p) if p else None


def _carimbar(p, usuario_nome):
    p.atualizado_em = _agora_iso()
    p.atualizado_por_nome = usuario_nome or ""


def criar_projeto(cliente_id, campos, usuario_nome=""):
    """Cria o projeto já com as 3 etapas padrão."""
    agora = _agora_iso()
    p = ClienteProjeto(
        cliente_id=cliente_id,
        criado_por_nome=usuario_nome or "",
        criado_em=agora,
        atualizado_em=agora,
        atualizado_por_nome=usuario_nome or "",
    )
    for campo in CAMPOS_EDITAVEIS:
        if campo in campos:
            setattr(p, campo, campos[campo])
    if not p.status:
        p.status = "planejado"
    if not p.data_inicio:
        p.data_inicio = _hoje()
    p.etapas = [ClienteProjetoEtapa(nome=nome, ordem=i) for i, nome in enumerate(ETAPAS_PADRAO)]
    with obter_sessao() as sessao:
        sessao.add(p)
        sessao.flush()
        return _projeto_para_dict(p)


def editar_projeto(projeto_id, campos, usuario_nome=""):
    """Atualiza só os campos presentes em `campos` (também `data_fim`, usado
    por encerrar/reabrir). Devolve o dict novo, ou None se não existe."""
    with obter_sessao() as sessao:
        p = sessao.get(ClienteProjeto, projeto_id)
        if not p:
            return None
        for campo in (*CAMPOS_EDITAVEIS, "data_fim"):
            if campo in campos:
                setattr(p, campo, campos[campo])
        _carimbar(p, usuario_nome)
        sessao.flush()
        return _projeto_para_dict(p)


def excluir_projeto(projeto_id):
    with obter_sessao() as sessao:
        p = sessao.get(ClienteProjeto, projeto_id)
        if not p:
            return False
        sessao.delete(p)
        return True


def buscar_etapa(etapa_id):
    with obter_sessao_leitura() as sessao:
        e = sessao.get(ClienteProjetoEtapa, etapa_id)
        return _etapa_para_dict(e) if e else None


def criar_etapa(projeto_id, nome, data="", usuario_nome=""):
    with obter_sessao() as sessao:
        p = sessao.get(ClienteProjeto, projeto_id)
        if not p:
            return None
        ordem = max((e.ordem for e in p.etapas), default=-1) + 1
        e = ClienteProjetoEtapa(projeto_id=projeto_id, nome=nome, data=data or "", ordem=ordem)
        sessao.add(e)
        _carimbar(p, usuario_nome)
        sessao.flush()
        return _etapa_para_dict(e)


def editar_etapa(etapa_id, campos, usuario_nome=""):
    """Campos aceitos: nome, estado, data, observacao. Carimba `concluida_em`
    ao concluir (e limpa ao desfazer) e o `atualizado_em` do projeto."""
    with obter_sessao() as sessao:
        e = sessao.get(ClienteProjetoEtapa, etapa_id)
        if not e:
            return None
        estado_antes = e.estado
        for campo in ("nome", "estado", "data", "observacao"):
            if campo in campos:
                setattr(e, campo, campos[campo])
        if e.estado == "concluido" and estado_antes != "concluido":
            e.concluida_em = _agora_iso()
        elif e.estado != "concluido":
            e.concluida_em = ""
        _carimbar(e.projeto, usuario_nome)
        sessao.flush()
        return _etapa_para_dict(e)


def excluir_etapa(etapa_id, usuario_nome=""):
    with obter_sessao() as sessao:
        e = sessao.get(ClienteProjetoEtapa, etapa_id)
        if not e:
            return False
        _carimbar(e.projeto, usuario_nome)
        sessao.delete(e)
        return True


def listar_historico_projeto(projeto_id):
    """Linha do tempo do projeto = log_auditoria (entidade_tipo="projeto"),
    mais recente primeiro, com o antes → depois de cada campo."""
    with obter_sessao_leitura() as sessao:
        logs = (
            sessao.query(LogAuditoria)
            .filter(LogAuditoria.entidade_tipo == "projeto", LogAuditoria.entidade_id == str(projeto_id))
            .order_by(LogAuditoria.timestamp.desc(), LogAuditoria.id.desc())
            .all()
        )
        return [
            {
                "id": log.id,
                "timestamp": log.timestamp.replace(tzinfo=log.timestamp.tzinfo or timezone.utc).isoformat(),
                "usuario_nome": log.usuario_nome,
                "acao": log.acao,
                "titulo": (log.metadados or {}).get("titulo", ""),
                "mudancas": [
                    {"campo": m.campo, "rotulo": m.rotulo, "valor_de": m.valor_de, "valor_para": m.valor_para}
                    for m in log.mudancas
                ],
            }
            for log in logs
        ]
