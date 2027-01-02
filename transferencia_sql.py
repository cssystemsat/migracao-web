"""Transferir carteira (2026-12-05): passa clientes de um responsável pra
outro de uma vez — CSM, Implantador ou Consultor Comercial. Ver
docs/HISTORICO_DECISOES.md (perfil do usuário, fase 4).

Regras:
- Só clientes ativos (sem churn). Implantador: só implantação em aberto.
- Destino ativo e elegível POR CLIENTE (mesma regra das listas de
  responsável: usuarios_sql.carteira_cobre). Quem não tem destino elegível
  volta em `inelegiveis`, com o motivo, e não é transferido.
- Com `origem_id`, só clientes que ainda são dela (não sobrescreve troca
  feita por outra pessoa no meio tempo). Sem origem (seleção nas listas),
  vale o responsável atual de cada cliente.
- Grava id + nome em texto. A flag ABERTA acompanha quando muda o responsável
  principal (flags_sql.alinhar_responsavel): transferir o implantador leva a
  flag; transferir o CS de cliente em implantação não. O registro no histórico e a notificação ficam com
  quem chama (app.py), depois do commit.
"""
from sqlalchemy import select

import flags_sql
import responsavel_sql
import usuarios_sql
from db_sql import obter_sessao, obter_sessao_leitura
from models import Cliente, ClienteChurn, Usuario

# tipo -> (coluna id, coluna nome, campo do histórico/auditoria)
TIPOS = {
    "csm": ("responsavel_usuario_id", "csm_nome", "csm"),
    "implantador": ("implantador_usuario_id", "implantador_nome", "implantador"),
    "comercial": ("vendedor_usuario_id", "vendedor_nome", "vendedor"),
}


class TransferenciaErro(ValueError):
    pass


def _nome(u):
    return (u.nome_responsavel or u.usuario or "") if u else ""


def _vinculo(tipo, cliente):
    if tipo == "comercial":
        return {"vinculo": "comercial", "fase": ""}
    if tipo == "implantador":
        return {"vinculo": "implantador", "fase": "implantacao"}
    return {"vinculo": "csm", "fase": cliente.estagio or "onboarding"}


def _motivo_inelegivel(tipo, cliente, destino, atrib):
    if not destino.ativo:
        return "Destino está desativado."
    if usuarios_sql.carteira_cobre(_vinculo(tipo, cliente), destino.area, atrib):
        return None
    if tipo == "comercial":
        return "Destino não é do Comercial com carteira."
    fase = usuarios_sql.FASES_EQUIPE_ROTULO.get(_vinculo(tipo, cliente)["fase"], "")
    return f"Destino não tem carteira em {fase}."


def _carregar(sessao, tipo, destino_id, origem_id, cliente_ids):
    if tipo not in TIPOS:
        raise TransferenciaErro("Tipo inválido (csm, implantador ou comercial).")
    if not origem_id and not cliente_ids:
        raise TransferenciaErro("Informe a origem ou os clientes.")
    destino = sessao.get(Usuario, destino_id) if destino_id else None
    if not destino:
        raise TransferenciaErro("Escolha o usuário de destino.")
    if origem_id and destino_id == origem_id:
        raise TransferenciaErro("Origem e destino são a mesma pessoa.")
    # CS só transfere pra CS (CSM/Implantador); Comercial só pra Comercial.
    area_tipo = usuarios_sql.AREA_CARTEIRA_SEM_FASES if tipo == "comercial" else usuarios_sql.AREA_CARTEIRA_COM_FASES
    origem = sessao.get(Usuario, origem_id) if origem_id else None
    if origem and origem.area != area_tipo:
        raise TransferenciaErro(f"{_nome(origem)} não é da área {area_tipo}: esse tipo não se aplica.")
    if destino.area != area_tipo:
        raise TransferenciaErro(f"Destino precisa ser da área {area_tipo}.")
    col_id = getattr(Cliente, TIPOS[tipo][0])
    consulta = sessao.query(Cliente).filter(Cliente.id.not_in(select(ClienteChurn.cliente_id)))
    if origem_id:
        consulta = consulta.filter(col_id == origem_id)
    if cliente_ids:
        consulta = consulta.filter(Cliente.id.in_([int(i) for i in cliente_ids]))
    clientes = consulta.order_by(Cliente.cliente).all()
    if tipo == "implantador":
        clientes = [c for c in clientes if responsavel_sql.em_implantacao(c)]
    atrib = usuarios_sql.atribuicoes_de(sessao, destino)
    return destino, atrib, clientes


def _resumo(tipo, c):
    col_id, col_nome, _ = TIPOS[tipo]
    return {"cliente_id": c.id, "idcentral": c.idcentral, "cliente": c.cliente, "estagio": c.estagio,
            "atual_id": getattr(c, col_id), "atual_nome": getattr(c, col_nome)}


def simular(tipo, destino_id, origem_id=None, cliente_ids=None):
    with obter_sessao_leitura() as sessao:
        destino, atrib, clientes = _carregar(sessao, tipo, destino_id, origem_id, cliente_ids)
        transferiveis, inelegiveis = [], []
        for c in clientes:
            if getattr(c, TIPOS[tipo][0]) == destino.id:
                continue  # já é do destino
            motivo = _motivo_inelegivel(tipo, c, destino, atrib)
            if motivo:
                inelegiveis.append({**_resumo(tipo, c), "motivo": motivo})
            else:
                transferiveis.append(_resumo(tipo, c))
        return {"destino": {"id": destino.id, "nome": _nome(destino)},
                "transferiveis": transferiveis, "inelegiveis": inelegiveis}


def liberar_csm_fora_da_fase(cliente_ids=None, autor=None, _sessao=None):
    """Cliente ativo cujo CSM não tem carteira na fase atual dele fica SEM CSM
    (pendente pro adm escolher) — regra de 2026-12-05: ao mudar de fase o
    cliente sai da carteira de quem não atende a fase nova. Sem `cliente_ids`
    varre todos (correção única no deploy). Devolve
    [{cliente_id, idcentral, cliente, de}]; o histórico fica com quem chama.
    `_sessao`: a da edição do cliente (clientes_sql.atualizar_cliente), que
    alinha a flag no fim; sem ela, a flag é alinhada aqui."""
    if _sessao is None:
        with obter_sessao() as sessao:
            return _liberar_csm(sessao, cliente_ids, autor, alinhar_flag=True)
    return _liberar_csm(_sessao, cliente_ids, autor, alinhar_flag=False)


def _liberar_csm(sessao, cliente_ids, autor, alinhar_flag):
    liberados = []
    consulta = sessao.query(Cliente).filter(Cliente.responsavel_usuario_id.isnot(None),
                                            Cliente.id.not_in(select(ClienteChurn.cliente_id)))
    if cliente_ids is not None:
        consulta = consulta.filter(Cliente.id.in_([int(i) for i in cliente_ids]))
    cache = {}
    for c in consulta.all():
        uid = c.responsavel_usuario_id
        if uid not in cache:
            u = sessao.get(Usuario, uid)
            cache[uid] = (u, usuarios_sql.atribuicoes_de(sessao, u) if u else {})
        u, atrib = cache[uid]
        if u and usuarios_sql.carteira_cobre(_vinculo("csm", c), u.area, atrib):
            continue
        liberados.append({"cliente_id": c.id, "idcentral": c.idcentral, "cliente": c.cliente,
                          "de": c.csm_nome or _nome(u)})
        antes = flags_sql.antes_da_troca(c)
        c.responsavel_usuario_id = None
        c.csm_nome = ""
        if alinhar_flag:
            flags_sql.alinhar_responsavel(sessao, c, antes, autor, "CS sem carteira na fase do cliente")
    return liberados


def aplicar(tipo, destino_id, autor, origem_id=None, cliente_ids=None):
    """Transfere os elegíveis numa transação só. Devolve
    {"transferidos": [{cliente_id, idcentral, cliente, de, para}], "inelegiveis": [...]}."""
    col_id, col_nome, _ = TIPOS[tipo]
    with obter_sessao() as sessao:
        destino, atrib, clientes = _carregar(sessao, tipo, destino_id, origem_id, cliente_ids)
        nome_destino = _nome(destino)
        transferidos, inelegiveis = [], []
        for c in clientes:
            if getattr(c, col_id) == destino.id:
                continue
            motivo = _motivo_inelegivel(tipo, c, destino, atrib)
            if motivo:
                inelegiveis.append({**_resumo(tipo, c), "motivo": motivo})
                continue
            de_id, de_nome = getattr(c, col_id), getattr(c, col_nome)
            antes = flags_sql.antes_da_troca(c)
            setattr(c, col_id, destino.id)
            setattr(c, col_nome, nome_destino)
            flags_sql.alinhar_responsavel(sessao, c, antes, autor, "Transferência de carteira")
            transferidos.append({"cliente_id": c.id, "idcentral": c.idcentral, "cliente": c.cliente,
                                 "de_id": de_id, "de": de_nome or "", "para": nome_destino})
        return {"destino": {"id": destino.id, "nome": nome_destino},
                "transferidos": transferidos, "inelegiveis": inelegiveis}
