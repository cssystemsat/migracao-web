"""Acesso SQL a Cliente (Postgres) — substitui a coleção "clientes" do
Firestore em app.py (ver docs/HISTORICO_DECISOES.md).

`csm`/`vendedor` eram texto livre no Firestore; aqui ganham FK de verdade
pra Usuario (nullable — nem todo CS/vendedor tem login). `resolver_responsavel`
é o ponto único que resolve nome -> (usuario_id ou None, nome denormalizado),
reusado tanto por criar/atualizar_cliente quanto pela sincronização da
planilha de CS. O dropdown da tela manda o NOME (não o id — confirmado em
static/js/implantacao.js, popularSelectUsuariosPorArea: `opt.value = u.nome`), então
hoje só o caminho "resolver por nome" é exercido de verdade.
"""
from datetime import date, datetime, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import func

import documento_endereco
import filtros_sql
import flags_sql
import objetivos_sql
import responsavel_sql
from db_sql import obter_sessao, obter_sessao_leitura
from models import Cliente, ClienteChurn, ClienteProjeto, HistoricoCliente, Migracao, Usuario


FUSO_BR = ZoneInfo("America/Sao_Paulo")
ROTULOS_FASE = {"implantacao": "Implantação", "onboarding": "Onboarding", "ongoing": "Ongoing"}


class IdCentralEmUsoError(Exception):
    """Já existe outro cliente com esse IdCentral."""


class BaseSsxEmUsoError(Exception):
    """Já existe outro cliente com essa base SSX."""


def resolver_responsavel(nome):
    nome = (nome or "").strip()
    if not nome:
        return None, ""
    # Casa sem acento/maiúscula (2026-12-01): "Joao" da planilha acha o
    # usuário "João" — senão o cliente ficava sem vínculo com o login.
    import unicodedata

    def _n(t):
        return unicodedata.normalize("NFKD", t or "").encode("ascii", "ignore").decode().strip().lower()

    alvo = _n(nome)
    with obter_sessao_leitura() as sessao:
        for usuario in sessao.query(Usuario).filter(Usuario.nome_responsavel != "").all():
            if _n(usuario.nome_responsavel) == alvo:
                return usuario.id, nome
        return None, nome


# Fases de vida, em ordem (Implantação -> Onboarding -> Ongoing). Regra pros
# dados/KPIs de cada fase: só contam clientes que ENTRARAM nela ou numa fase
# anterior — cliente antigo cadastrado direto em Ongoing não entra em
# Implantação nem em Onboarding; direto em Onboarding não entra em
# Implantação. (Implantação, hoje, já filtra por `tem_implantacao`, que
# coincide com isso pra cliente novo; usar esta função nos KPIs de
# Onboarding/Ongoing quando eles existirem.)
FASES_VIDA_ORDEM = ["implantacao", "onboarding", "ongoing"]


def fases_entrada_que_contam(fase):
    """Valores de `fase_entrada` que contam nos dados da `fase` dada."""
    return FASES_VIDA_ORDEM[: FASES_VIDA_ORDEM.index(fase) + 1]


def _filtro_ativo():
    """Cliente sem churn registrado. Usado nas listas e contagens de cliente
    ATIVO (dashboards, Implantação, carteira) — quem virou churn sai delas e
    passa a contar só na página de Churn (decisão da usuária, 2026-11-30).
    Contagens históricas (ex. tempo médio de implantação, implantações
    iniciadas no período) NÃO usam isto: o cliente passou por lá de verdade.
    Mesma regra de filtros_sql.cliente_ativo (usada pelos outros módulos)."""
    return filtros_sql.cliente_ativo()


def _cliente_para_dict(c):
    return {
        "id": c.id,
        "idcentral": c.idcentral,
        "cliente": c.cliente,
        "tem_implantacao": c.tem_implantacao,
        "data_entrada": c.data_entrada,
        "objetivo": c.objetivo,
        "descricao_implantacao": c.descricao_implantacao,
        "valor_contrato": float(c.valor_contrato),
        "valor_unitario_ur": float(c.valor_unitario_ur) if c.valor_unitario_ur is not None else None,
        # CNPJ e endereços (ver documento_endereco.py).
        **{campo: getattr(c, campo) or "" for campo in documento_endereco.CAMPOS},
        "responsavel_usuario_id": c.responsavel_usuario_id,
        "csm": c.csm_nome,
        "implantador_usuario_id": c.implantador_usuario_id,
        "implantador": c.implantador_nome,
        "vendedor_usuario_id": c.vendedor_usuario_id,
        "vendedor": c.vendedor_nome,
        "etapa": c.etapa,
        "estagio": c.estagio,
        "fase_entrada": c.fase_entrada,
        "momento": c.momento,
        "flag": c.flag,
        "flag_status": c.flag_status or "",
        "flag_problema": c.flag_problema or "",
        "flag_prazo": c.flag_prazo or "",
        "persona": c.persona,
        "decisor_nome": c.decisor_nome,
        "decisor_whatsapp": c.decisor_whatsapp,
        "estado": c.estado,
        "cidade": c.cidade,
        "implantado": c.implantado,
        "implantado_em": c.implantado_em,
        "implantado_por": c.implantado_por,
        "concluido_em": c.concluido_em,
        "concluido_por": c.concluido_por,
        "marcos_concluidos": c.marcos_concluidos,
        "marcos_concluidos_em": c.marcos_concluidos_em,
        "marcos_atualizado_em": c.marcos_atualizado_em,
        "marcos_itens_feitos": c.marcos_itens_feitos,
        "marcos_itens_extras": c.marcos_itens_extras,
        "marcos_itens_datas": c.marcos_itens_datas,
        "marcos_concluidos_manual": c.marcos_concluidos_manual,
        "objetivos_implantacao": c.objetivos_implantacao,
        "motivo_atraso": c.motivo_atraso,
        "ultima_acao": c.ultima_acao,
        "ultima_acao_data": c.ultima_acao_data,
        "codigo_idcentral": c.codigo_idcentral,
        "base_ssx": c.base_ssx,
        "dados_planilha": c.dados_planilha,
    }


def listar_clientes():
    with obter_sessao_leitura() as sessao:
        clientes = sessao.query(Cliente).all()
        lista = [_cliente_para_dict(c) for c in clientes]
        # "tem_migracoes": tem ou já teve migração (ativa ou no histórico) —
        # é o que decide se a Ficha mostra a aba Migração, e vem já na lista
        # pra lateral da Ficha nascer certa (ver abasFichaDoCliente no JS).
        com_migracao = {cid for (cid,) in sessao.query(Migracao.cliente_id).distinct()}
        # "em_churn": as telas de lista ativa (Implantação, fases, CRM →
        # Clientes) escondem esses; a busca global continua achando, pra
        # Ficha seguir acessível.
        em_churn = {cid for (cid,) in sessao.query(ClienteChurn.cliente_id)}
        # "projetos_ativos": nº de projetos ativos — vira o "Projetos (N)" da
        # aba da Ficha (que aparece pra todo cliente cadastrado).
        projetos_ativos = dict(
            sessao.query(ClienteProjeto.cliente_id, func.count(ClienteProjeto.id))
            .filter(ClienteProjeto.status.in_(("planejado", "em_andamento", "paralisado")))
            .group_by(ClienteProjeto.cliente_id)
            .all()
        )
    for c in lista:
        c["projetos_ativos"] = projetos_ativos.get(c["id"], 0)
        c["tem_migracoes"] = c["id"] in com_migracao
        c["em_churn"] = c["id"] in em_churn
    lista.sort(key=lambda c: c["ultima_acao_data"], reverse=True)
    return lista


def contar_clientes_implantacao():
    """Total de clientes com implantação e quantos ainda estão ativos (switch
    "implantado" desligado — desde 2026-12-01 não depende mais dos marcos) — usado pelo card "Implantação" do /api/dashboard.
    Substitui a contagem que lia direto do Firestore (coleção legada
    IMPLANTACAO_CLIENTES_COLLECTION, sem cliente novo desde a virada pra
    Postgres — ficava parada/errada). `tem_implantacao` filtra fora os
    clientes que só têm migração (criados pela tela de Migração, sem par em
    Implantação)."""
    with obter_sessao_leitura() as sessao:
        total = (
            sessao.query(func.count(Cliente.id))
            .filter(Cliente.tem_implantacao.is_(True), _filtro_ativo())
            .scalar() or 0
        )
        concluidos = (
            sessao.query(func.count(Cliente.id))
            .filter(Cliente.tem_implantacao.is_(True), Cliente.implantado.is_(True), _filtro_ativo())
            .scalar() or 0
        )
    return total, total - concluidos


def listar_clientes_resumo():
    """Igual a `listar_clientes`, mas só com as colunas usadas pela listagem
    de clientes em Migração (`_carregar_clientes_migracao` em app.py) — essa
    tela não precisa de `objetivo` (Text) nem dos JSON pesados (`marcos_*`,
    `dados_planilha`, linha crua da planilha de CS), então evita puxar essas
    colunas de TODOS os clientes só pra descartar na hora de montar a
    resposta."""
    with obter_sessao_leitura() as sessao:
        linhas = sessao.query(
            Cliente.id, Cliente.cliente, Cliente.idcentral, Cliente.csm_nome, Cliente.tem_implantacao,
        ).all()
    return [
        {"id": i, "cliente": nome, "idcentral": idcentral, "csm": csm, "tem_implantacao": tem_implantacao}
        for i, nome, idcentral, csm, tem_implantacao in linhas
    ]


def buscar_cliente_por_id(cliente_id):
    with obter_sessao_leitura() as sessao:
        c = sessao.get(Cliente, cliente_id)
        return _cliente_para_dict(c) if c else None


def buscar_cliente_por_idcentral(idcentral):
    with obter_sessao_leitura() as sessao:
        c = sessao.query(Cliente).filter(Cliente.idcentral == idcentral).first()
        return _cliente_para_dict(c) if c else None


# Título gravado no histórico a cada mudança da descrição. É também a chave de
# busca de quem mudou por último: trocar o texto perde o autor das antigas.
TITULO_DESCRICAO_IMPLANTACAO = "Descrição da implantação atualizada"


def autoria_descricao_implantacao(cliente_id):
    """Quem mudou a descrição da implantação por último e em que dia
    (AAAA-MM-DD, horário de Brasília). Vem do histórico do cliente; sem
    registro, os dois voltam vazios. O histórico guarda o login: aqui vale o
    nome do cadastro, quando há."""
    with obter_sessao_leitura() as sessao:
        h = (
            sessao.query(HistoricoCliente)
            .filter(HistoricoCliente.cliente_id == str(cliente_id),
                    HistoricoCliente.titulo == TITULO_DESCRICAO_IMPLANTACAO)
            .order_by(HistoricoCliente.criado_em.desc(), HistoricoCliente.id.desc())
            .first()
        )
        if not h:
            return {"descricao_implantacao_por": "", "descricao_implantacao_em": ""}
        autor = sessao.get(Usuario, h.autor_id) if h.autor_id else None
        em = h.criado_em if h.criado_em.tzinfo else h.criado_em.replace(tzinfo=timezone.utc)
        return {
            "descricao_implantacao_por": (autor.nome_responsavel if autor else "") or h.autor_nome or "",
            "descricao_implantacao_em": em.astimezone(FUSO_BR).strftime("%Y-%m-%d"),
        }


def _fase_atual_chave(c):
    """"implantacao"/"onboarding"/"ongoing" (responsavel_sql.em_implantacao)."""
    if responsavel_sql.em_implantacao(c):
        return "implantacao"
    return c.estagio or "onboarding"


# Contrato da API externa v1 (rotas/api_externa.py): (campo, tipo, descrição,
# como extrair). FONTE ÚNICA — a API monta a resposta a partir daqui e o
# painel de documentação (Configurações → Integrações → API) lista daqui,
# então a documentação nunca fica desatualizada. Campo novo: só acrescentar;
# renomear/remover exige /v2. `x` = {"fase": ..., "em_churn": ...}.
CAMPOS_API_EXTERNA = (
    ("id", "inteiro", "Id interno do cliente neste sistema.", lambda c, x: c.id),
    ("idcentral", "texto", "ID Central (único por cliente).", lambda c, x: c.idcentral),
    ("codigo_idcentral", "texto", "Código do ID Central usado por ssxdesk/Wootric (vazio se não houver).",
     lambda c, x: c.codigo_idcentral or ""),
    ("base_ssx", "texto", "Base do cliente na SSX (vazio se não houver).", lambda c, x: c.base_ssx or ""),
    ("nome", "texto", "Nome do cliente (central).", lambda c, x: c.cliente),
    ("cnpj", "texto", "CNPJ, só dígitos (vazio se não cadastrado).", lambda c, x: c.cnpj or ""),
    ("estado", "texto", "UF do cliente.", lambda c, x: c.estado),
    ("cidade", "texto", "Cidade do cliente.", lambda c, x: c.cidade),
    ("data_entrada", "texto (AAAA-MM-DD)", "Data de entrada do cliente.", lambda c, x: c.data_entrada),
    ("fase", "texto", "Fase atual: implantacao | onboarding | ongoing.", lambda c, x: x["fase"]),
    ("fase_rotulo", "texto", "Fase atual para exibir: Implantação | Onboarding | Ongoing.",
     lambda c, x: ROTULOS_FASE.get(x["fase"], x["fase"])),
    ("tem_implantacao", "booleano", "Cliente passou (ou passa) pela Implantação.",
     lambda c, x: bool(c.tem_implantacao)),
    ("implantado", "booleano", "Implantação concluída.", lambda c, x: bool(c.implantado)),
    ("implantado_em", "texto (AAAA-MM-DD)", "Data em que foi marcado como implantado (vazio se não).",
     lambda c, x: c.implantado_em),
    ("csm", "texto", "Nome do CSM responsável.", lambda c, x: c.csm_nome),
    ("implantador", "texto", "Nome do implantador.", lambda c, x: c.implantador_nome),
    ("vendedor", "texto", "Nome do consultor comercial.", lambda c, x: c.vendedor_nome),
    ("em_churn", "booleano", "Cliente cancelado (churn registrado).", lambda c, x: x["em_churn"]),
    ("ultima_atualizacao", "texto (data/hora)", "Data da última ação registrada no cliente.",
     lambda c, x: c.ultima_acao_data),
)


def campos_api_externa():
    """Campos do contrato para documentação: [{campo, tipo, descricao}]."""
    return [{"campo": n, "tipo": t, "descricao": d} for n, t, d, _ in CAMPOS_API_EXTERNA]


def _cliente_api_externa(c, em_churn):
    x = {"fase": _fase_atual_chave(c), "em_churn": em_churn}
    return {nome: extrair(c, x) for nome, _, _, extrair in CAMPOS_API_EXTERNA}


def listar_clientes_api_externa(incluir_churn=False, fase=None):
    with obter_sessao_leitura() as sessao:
        em_churn = {cid for (cid,) in sessao.query(ClienteChurn.cliente_id)}
        consulta = sessao.query(Cliente)
        if not incluir_churn:
            consulta = consulta.filter(_filtro_ativo())
        lista = [_cliente_api_externa(c, c.id in em_churn) for c in consulta.order_by(Cliente.cliente)]
    if fase:
        lista = [c for c in lista if c["fase"] == fase]
    return lista


def buscar_cliente_api_externa(idcentral):
    with obter_sessao_leitura() as sessao:
        c = sessao.query(Cliente).filter(Cliente.idcentral == idcentral).first()
        if not c:
            return None
        churn = sessao.query(ClienteChurn.cliente_id).filter(ClienteChurn.cliente_id == c.id).first()
        return _cliente_api_externa(c, churn is not None)


def buscar_cliente_por_codigo_central(codigo):
    """Acha o nosso cliente a partir do IdCentral que um sistema externo
    mandou (Wootric, Radar): tenta por `codigo_idcentral` primeiro (é o
    valor usado de fato pra consultar esses sistemas quando preenchido),
    senão por `idcentral`. Nunca cria cliente."""
    codigo = str(codigo or "").strip()
    if not codigo:
        return None
    with obter_sessao_leitura() as sessao:
        c = sessao.query(Cliente).filter(Cliente.codigo_idcentral == codigo).first()
        if not c:
            c = sessao.query(Cliente).filter(Cliente.idcentral == codigo).first()
        return _cliente_para_dict(c) if c else None


def buscar_cliente_por_idcentral_wootric(idcentral_resposta):
    """Caminho inverso de `listar_avaliacoes_wootric_cliente` (que busca na
    Wootric por `codigo_idcentral or idcentral`) — ver
    buscar_cliente_por_codigo_central."""
    return buscar_cliente_por_codigo_central(idcentral_resposta)


def idcentral_em_uso(idcentral, excluir_id=None):
    with obter_sessao_leitura() as sessao:
        consulta = sessao.query(Cliente.id).filter(Cliente.idcentral == idcentral)
        if excluir_id is not None:
            consulta = consulta.filter(Cliente.id != excluir_id)
        return consulta.first() is not None


def idcentrals_existentes():
    """Set de todos os idcentral já cadastrados — usado pela importação em
    massa (1 consulta pra validar o arquivo inteiro, em vez de 1 por linha)."""
    with obter_sessao_leitura() as sessao:
        return {idc for (idc,) in sessao.query(Cliente.idcentral).all()}


def _aplicar_campos(alvo, campos):
    campos = dict(campos)
    if "csm" in campos:
        responsavel_usuario_id, csm_nome = resolver_responsavel(campos.pop("csm"))
        campos["responsavel_usuario_id"] = responsavel_usuario_id
        campos["csm_nome"] = csm_nome
    if "implantador" in campos:
        implantador_usuario_id, implantador_nome = resolver_responsavel(campos.pop("implantador"))
        campos["implantador_usuario_id"] = implantador_usuario_id
        campos["implantador_nome"] = implantador_nome
    if "vendedor" in campos:
        vendedor_usuario_id, vendedor_nome = resolver_responsavel(campos.pop("vendedor"))
        campos["vendedor_usuario_id"] = vendedor_usuario_id
        campos["vendedor_nome"] = vendedor_nome
    valor_contrato = campos.get("valor_contrato")
    if valor_contrato is not None:
        campos["valor_contrato"] = Decimal(str(valor_contrato))
    if campos.get("valor_unitario_ur") is not None:
        campos["valor_unitario_ur"] = Decimal(str(campos["valor_unitario_ur"]))
    for campo, valor in campos.items():
        setattr(alvo, campo, valor)


def criar_cliente(campos):
    with obter_sessao() as sessao:
        if sessao.query(Cliente.id).filter(Cliente.idcentral == campos["idcentral"]).first():
            raise IdCentralEmUsoError()
        novo = Cliente(idcentral=campos["idcentral"], cliente=campos.get("cliente", ""))
        _aplicar_campos(novo, {k: v for k, v in campos.items() if k not in ("idcentral",)})
        sessao.add(novo)
        sessao.flush()  # popula novo.id (serial) antes de montar o dict
        resultado = _cliente_para_dict(novo)
        tem_implantacao = novo.tem_implantacao
    # Fora do `with` (já comitado) — cliente novo todo cliente de Implantação
    # recebe automaticamente o objetivo universal "IMPLANTAÇÃO" (ver plano
    # aprovado no histórico de decisões). Chamada única aqui cobre os 3 pontos
    # de criação de cliente (cadastro manual, sync de planilha de CS e
    # importação em lote), sem duplicar a lógica em cada um.
    if tem_implantacao:
        objetivos_sql.criar_objetivo_universal_para_cliente(resultado["id"])
    return resultado


def atualizar_cliente(cliente_id, campos, autor=None, motivo="", depois_de_aplicar=None):
    """Seta só os atributos passados em `campos` (dict com os mesmos nomes de
    chave que o dict de retorno usa — ex.: "csm"/"vendedor" como texto,
    resolvidos pra FK internamente). Levanta IdCentralEmUsoError se trocar
    pra um idcentral de outro cliente.

    Se a edição mudar o responsável principal, a flag aberta acompanha na mesma
    transação (flags_sql.alinhar_responsavel), com `autor` e `motivo` no evento.
    `depois_de_aplicar(sessao, cliente)` roda antes disso: é onde a mudança de
    fase solta o CS que não atende a fase nova, para a flag ter um evento só."""
    with obter_sessao() as sessao:
        alvo = sessao.get(Cliente, cliente_id)
        if not alvo:
            return None
        novo_idcentral = campos.get("idcentral")
        if novo_idcentral is not None and novo_idcentral != alvo.idcentral:
            conflito = (
                sessao.query(Cliente.id)
                .filter(Cliente.idcentral == novo_idcentral, Cliente.id != cliente_id)
                .first()
            )
            if conflito:
                raise IdCentralEmUsoError()
        base_ssx_mudou = False
        if "base_ssx" in campos:
            import urs_sql
            campos = {**campos, "base_ssx": urs_sql.normalizar_base_ssx(campos["base_ssx"])}
            nova_base = campos["base_ssx"]
            if nova_base and sessao.query(Cliente.id).filter(
                    Cliente.base_ssx == nova_base, Cliente.id != cliente_id).first():
                raise BaseSsxEmUsoError()
            base_ssx_mudou = nova_base != alvo.base_ssx
        antes = flags_sql.antes_da_troca(alvo)
        _aplicar_campos(alvo, campos)
        if depois_de_aplicar:
            depois_de_aplicar(sessao, alvo)
        flags_sql.alinhar_responsavel(sessao, alvo, antes, autor, motivo)
        if base_ssx_mudou:
            # Liga as medições de URs já importadas dessa base ao cliente.
            sessao.flush()
            urs_sql.ligar_base_ao_cliente(cliente_id, alvo.base_ssx, sessao=sessao)
        return _cliente_para_dict(alvo)


def contar_por_estagio(valores, padrao):
    # 1 SELECT só (ver mesmo ajuste em migracoes_sql._contar_por_coluna):
    # `estagio` nunca é NULL, então o total é a soma dos grupos.
    with obter_sessao_leitura() as sessao:
        linhas = dict(
            sessao.query(Cliente.estagio, func.count(Cliente.id))
            .filter(_filtro_ativo())
            .group_by(Cliente.estagio)
            .all()
        )
    total = sum(linhas.values())
    contagem = {v: linhas.get(v, 0) for v in valores}
    contagem[padrao] = contagem.get(padrao, 0) + sum(c for v, c in linhas.items() if v not in valores)
    return contagem, total


def estatisticas_dashboard_crm(valores_estagio, padrao_estagio):
    """Totais gerais de todos os clientes (independente de estágio) pro
    Dashboard CRM — contagem por estágio (reaproveita `contar_por_estagio`),
    por CS e por Comercial responsável, soma de `valor_contrato` e contagem
    por estado (`por_uf`, separado por estágio + "geral" com todos — mapa do
    Dashboard CRM)."""
    por_estagio, total = contar_por_estagio(valores_estagio, padrao_estagio)
    with obter_sessao_leitura() as sessao:
        por_csm = dict(
            sessao.query(Cliente.csm_nome, func.count(Cliente.id))
            .filter(_filtro_ativo()).group_by(Cliente.csm_nome).all()
        )
        por_vendedor = dict(
            sessao.query(Cliente.vendedor_nome, func.count(Cliente.id))
            .filter(_filtro_ativo()).group_by(Cliente.vendedor_nome).all()
        )
        valor_contrato_total = (
            sessao.query(func.coalesce(func.sum(Cliente.valor_contrato), 0)).filter(_filtro_ativo()).scalar() or 0
        )
        linhas_uf = (
            sessao.query(Cliente.estagio, Cliente.estado, Cliente.tem_implantacao, Cliente.implantado,
                         func.count(Cliente.id))
            .filter(_filtro_ativo())
            .group_by(Cliente.estagio, Cliente.estado, Cliente.tem_implantacao, Cliente.implantado)
            .all()
        )
        linhas_csm = (
            sessao.query(Cliente.estagio, Cliente.csm_nome, Cliente.implantador_nome, Cliente.tem_implantacao,
                         Cliente.implantado, func.count(Cliente.id))
            .filter(_filtro_ativo())
            .group_by(Cliente.estagio, Cliente.csm_nome, Cliente.implantador_nome, Cliente.tem_implantacao,
                      Cliente.implantado)
            .all()
        )
    por_csm = {(nome or "Sem CS definido"): qtd for nome, qtd in por_csm.items()}
    por_vendedor = {(nome or "Sem comercial definido"): qtd for nome, qtd in por_vendedor.items()}

    # Mapa usa a fase EXIBIDA (igual à lista do CRM): implantação em
    # andamento aparece como "implantacao", não como Onboarding.
    por_uf = {v: {} for v in ["implantacao", *valores_estagio]}
    por_uf["geral"] = {}
    for linha in linhas_uf:
        estado, qtd = linha.estado, linha[-1]
        if not estado:
            continue
        if responsavel_sql.em_implantacao(linha):
            estagio = "implantacao"
        else:
            estagio = linha.estagio if linha.estagio in valores_estagio else padrao_estagio
        por_uf.setdefault(estagio, {})
        por_uf[estagio][estado] = por_uf[estagio].get(estado, 0) + qtd
        por_uf["geral"][estado] = por_uf["geral"].get(estado, 0) + qtd

    # Carteira por CS em fases (mesma fase exibida do mapa). O nome é o
    # responsável PRINCIPAL (responsavel_sql), igual ao filtro "Responsável" da
    # CRM → Clientes: em implantação, o implantador ou a linha "Sem
    # implantador". Fora da implantação e sem CS, fica de fora (o "sem CS" do
    # dashboard vem de por_csm, que é csm_nome vazio, como o filtro "Sem CSM").
    por_csm_fase = {}
    for linha in linhas_csm:
        qtd, nome = linha[-1], responsavel_sql.nome_exibido(linha)
        if nome == responsavel_sql.SEM_RESPONSAVEL:
            continue
        if responsavel_sql.em_implantacao(linha):
            fase = "implantacao"
        else:
            fase = linha.estagio if linha.estagio in valores_estagio else padrao_estagio
        fases = por_csm_fase.setdefault(nome, {v: 0 for v in ["implantacao", *valores_estagio]})
        fases[fase] = fases.get(fase, 0) + qtd

    return dict(
        total=total,
        por_estagio=por_estagio,
        por_csm=por_csm,
        por_vendedor=por_vendedor,
        valor_contrato_total=float(valor_contrato_total),
        por_uf=por_uf,
        por_csm_fase=por_csm_fase,
    )


def contar_por_etapa_implantacao(valores, padrao):
    """Igual a `contar_por_estagio`, mas agrupando por `etapa` (marco do
    Playbook) e só entre clientes com Implantação (`tem_implantacao`) — usado
    pelo Dashboard de Implantação."""
    with obter_sessao_leitura() as sessao:
        linhas = dict(
            sessao.query(Cliente.etapa, func.count(Cliente.id))
            .filter(Cliente.tem_implantacao.is_(True), _filtro_ativo())
            .group_by(Cliente.etapa)
            .all()
        )
    total = sum(linhas.values())
    contagem = {v: linhas.get(v, 0) for v in valores}
    contagem[padrao] = contagem.get(padrao, 0) + sum(c for v, c in linhas.items() if v not in valores)
    return contagem, total


def contar_clientes_implantacao_iniciados(data_de=None, data_ate=None):
    """Clientes com Implantação cuja `data_entrada` cai dentro do período —
    "Implantações iniciadas" do Dashboard de Implantação. Sem período, conta
    todos (mesmo total de contar_clientes_implantacao)."""
    with obter_sessao_leitura() as sessao:
        consulta = sessao.query(func.count(Cliente.id)).filter(
            Cliente.tem_implantacao.is_(True), Cliente.data_entrada != "",
        )
        if data_de:
            consulta = consulta.filter(Cliente.data_entrada >= data_de.isoformat())
        if data_ate:
            consulta = consulta.filter(Cliente.data_entrada <= data_ate.isoformat())
        return consulta.scalar() or 0


def tempos_implantacao():
    """[(data do switch "Implantado", dias desde a entrada)] dos clientes já
    implantados (os dois campos são "AAAA-MM-DD" — ver Cliente). Clientes sem
    uma das duas datas (implantados antes de `concluido_em` existir, ver
    salvar_marcos_cliente em app.py) ficam fora, não zerados."""
    from datetime import date

    with obter_sessao_leitura() as sessao:
        linhas = (
            sessao.query(Cliente.data_entrada, Cliente.implantado_em)
            .filter(Cliente.tem_implantacao.is_(True), Cliente.implantado.is_(True))
            .all()
        )
    itens = []
    for data_entrada, concluido_em in linhas:
        if not data_entrada or not concluido_em:
            continue
        try:
            d1 = date.fromisoformat(data_entrada)
            d2 = date.fromisoformat(concluido_em)
        except ValueError:
            continue
        if d2 >= d1:
            itens.append((d2, (d2 - d1).days))
    return itens


def tempo_medio_implantacao():
    """Média de tempos_implantacao() (Dashboard de Implantação)."""
    dias = [d for _, d in tempos_implantacao()]
    if not dias:
        return None, 0
    return round(sum(dias) / len(dias)), len(dias)


def listar_clientes_implantacao_atrasados():
    """Clientes ativos (não concluídos) com `motivo_atraso` registrado —
    usado pelo Dashboard de Implantação. `motivo_atraso` só vale enquanto
    preso ao marco em que foi registrado (ver salvar_motivo_atraso_cliente em
    app.py); aqui só contamos quantos têm o campo preenchido, sem comparar
    marco (a comparação fina já existe no front, em motivoAtrasoAtual)."""
    with obter_sessao_leitura() as sessao:
        total = (
            sessao.query(func.count(Cliente.id))
            .filter(
                Cliente.tem_implantacao.is_(True),
                Cliente.etapa != "concluido",
                Cliente.motivo_atraso.isnot(None),
                _filtro_ativo(),
            )
            .scalar() or 0
        )
    return total


def excluir_cliente(cliente_id):
    """ON DELETE CASCADE cuida de cliente_eventos/migracoes(+veiculos/modelos)/
    credenciais_cliente/tarefas sozinho; feed_posts.cliente_id é SET NULL (o
    post sobrevive, só perde o vínculo). Ler as tarefas ANTES de chamar isso
    se precisar registrar auditoria por tarefa (ver tarefas_sql.listar_por_cliente)
    — o cascade não dispara nenhum log."""
    with obter_sessao() as sessao:
        alvo = sessao.get(Cliente, cliente_id)
        if not alvo:
            return False
        sessao.delete(alvo)
        return True


def listar_clientes_do_usuario(usuario_id):
    """Carteira de um funcionário pra página da Equipe: clientes em que ele é
    o responsável (CS) e/ou o consultor comercial (vendedor)."""
    with obter_sessao_leitura() as sessao:
        clientes = (
            sessao.query(Cliente)
            .filter(
                (Cliente.responsavel_usuario_id == usuario_id)
                | (Cliente.vendedor_usuario_id == usuario_id)
                | (Cliente.implantador_usuario_id == usuario_id)
            )
            .filter(_filtro_ativo())
            .all()
        )
        lista = []
        for c in clientes:
            papeis = []
            if c.responsavel_usuario_id == usuario_id:
                papeis.append("responsavel")
            if c.vendedor_usuario_id == usuario_id:
                papeis.append("comercial")
            if c.implantador_usuario_id == usuario_id:
                papeis.append("implantador")
            lista.append({
                "id": c.id, "idcentral": c.idcentral, "cliente": c.cliente,
                "estagio": c.estagio, "cidade": c.cidade, "estado": c.estado, "papeis": papeis,
            })
    lista.sort(key=lambda c: (c["cliente"] or "").lower())
    return lista


# --- Churn (cancelamento) do cliente ---
# Registrado pela Ficha (2026-12-05): "⋯" → "Registrar cancelamento" e a tag
# "Cancelado em …" do cabeçalho, via /api/clientes/<id>/churn (app.py), que
# faz a validação e a auditoria (registrar_acao). A página CRM → Churn lê
# daqui (listar_churns) junto com a planilha. registrar_churn/remover_churn
# avisam as flags na mesma transação (flags_sql.ao_registrar_churn /
# ao_desfazer_churn): registrar encerra a flag aberta como "virou churn";
# desfazer NÃO reabre, só anota.

CAMPOS_CHURN = (
    "data_saida", "tipo", "motivo_cancelamento", "motivo_detalhe", "motivo_cliente", "motivo_csm",
    "motivo_financeiro", "motivo_comercial", "boleto_valor",
)

# Motivo do cancelamento (2026-12-06): lista fechada, a mesma da coluna
# "Motivo" da aba CHURNS da planilha de CS (com acento e grafia corrigidos).
# O texto livre fica em `motivo_detalhe`. Ordem alfabética = ordem do select.
CHURN_MOTIVOS = (
    "Adaptação do sistema",
    "Discordância contratual (técnica)",
    "Discordância contratual (valores)",
    "Falha interna",
    "Fechamento da empresa",
    "Migração para concorrente",
    "Migração para sistema próprio",
    "Não evoluiu no mercado",
    "Não viu valor no produto",
    "Problemas pessoais/empresariais",
    "Sem contato e se torna inadimplente",
    "Venda de carteira",
)


def fase_atual_do_cliente(cliente):
    """Rótulo da fase do cliente agora ("Implantação"/"Onboarding"/"Ongoing").
    Em implantação (responsavel_sql.em_implantacao) -> Implantação; senão, o
    estagio."""
    fase = _fase_atual_chave(cliente)
    return ROTULOS_FASE.get(fase, fase)


def fase_atual_do_cliente_id(cliente_id):
    """fase_atual_do_cliente a partir do id (None se o cliente não existe)."""
    with obter_sessao_leitura() as sessao:
        cliente = sessao.get(Cliente, cliente_id)
        return fase_atual_do_cliente(cliente) if cliente else None


def _churn_para_dict(churn):
    return {
        "cliente_id": churn.cliente_id,
        "data_saida": churn.data_saida,
        "tipo": churn.tipo,
        "motivo_cancelamento": churn.motivo_cancelamento,
        "motivo_detalhe": churn.motivo_detalhe,
        "motivo_cliente": churn.motivo_cliente,
        "motivo_csm": churn.motivo_csm,
        "motivo_financeiro": churn.motivo_financeiro,
        "motivo_comercial": churn.motivo_comercial,
        "boleto_valor": float(churn.boleto_valor) if churn.boleto_valor is not None else None,
        "registrado_em": churn.registrado_em,
        "registrado_por": churn.registrado_por,
    }


def obter_churn(cliente_id):
    """Churn do cliente como dict, ou None se ele está ativo."""
    with obter_sessao_leitura() as sessao:
        churn = sessao.get(ClienteChurn, cliente_id)
        return _churn_para_dict(churn) if churn else None


def registrar_churn(cliente_id, campos, usuario_nome="", autor=None):
    """Cria ou edita o churn do cliente. `campos`: chaves de CAMPOS_CHURN
    (data_saida "AAAA-MM-DD", obrigatória só na criação; boleto_valor número
    ou None). Campo ausente numa edição fica como está.

    Na criação sem "tipo", grava a fase atual do cliente; numa edição o tipo
    se mantém (a rota nunca manda "tipo"). registrado_em/registrado_por só
    são gravados na criação.

    Devolve (churn_dict, novo), ou None se o cliente não existe (continua
    falso em `if`)."""
    with obter_sessao() as sessao:
        cliente = sessao.get(Cliente, cliente_id)
        if not cliente:
            return None
        churn = sessao.get(ClienteChurn, cliente_id)
        novo = churn is None
        if novo or "data_saida" in campos:
            date.fromisoformat(str(campos.get("data_saida") or "").strip())  # ValueError se fora do formato
        if novo:
            churn = ClienteChurn(cliente_id=cliente_id)
        for campo in CAMPOS_CHURN:
            if campo not in campos:
                continue
            valor = campos[campo]
            if campo == "boleto_valor":
                valor = Decimal(str(valor)) if valor not in (None, "") else None
            else:
                valor = str(valor or "").strip()
            setattr(churn, campo, valor)
        if novo:
            if not churn.tipo:
                churn.tipo = fase_atual_do_cliente(cliente)
            churn.registrado_em = datetime.now().isoformat(timespec="seconds")
            churn.registrado_por = usuario_nome or ""
        sessao.add(churn)
        flags_sql.ao_registrar_churn(cliente_id, autor or (None, usuario_nome), _sessao=sessao)
        sessao.flush()
        return _churn_para_dict(churn), novo


def remover_churn(cliente_id, autor=None):
    """Desfaz o churn (cliente volta a ser ativo). Devolve se havia churn."""
    with obter_sessao() as sessao:
        churn = sessao.get(ClienteChurn, cliente_id)
        if not churn:
            return False
        sessao.delete(churn)
        flags_sql.ao_desfazer_churn(cliente_id, autor, _sessao=sessao)
        return True


def _iso_para_br(iso):
    partes = str(iso or "").split("-")
    return f"{partes[2]}/{partes[1]}/{partes[0]}" if len(partes) == 3 else ""


def _meses_entre(inicio_iso, fim_iso):
    try:
        inicio, fim = date.fromisoformat(inicio_iso), date.fromisoformat(fim_iso)
    except (TypeError, ValueError):
        return 0
    meses = (fim.year - inicio.year) * 12 + (fim.month - inicio.month)
    if fim.day < inicio.day:
        meses -= 1
    return max(meses, 0)


def _formatar_brl(valor):
    texto = f"{valor:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"R$ {texto}"


def listar_churns():
    """Churns registrados no app, no MESMO formato que a página de Churn já
    usa pras linhas da planilha (ver _linha_churn_para_dict em app.py) — a
    página não precisa saber de onde veio cada linha. `origem` = "app"."""
    with obter_sessao_leitura() as sessao:
        linhas = (
            sessao.query(ClienteChurn, Cliente)
            .join(Cliente, Cliente.id == ClienteChurn.cliente_id)
            .order_by(ClienteChurn.data_saida.desc())
            .all()
        )
        registros = []
        for churn, c in linhas:
            boleto_valor = float(churn.boleto_valor) if churn.boleto_valor is not None else None
            registros.append({
                "id": f"app-{c.id}",
                "origem": "app",
                "cliente_id": c.id,
                "nome": c.cliente,
                "tipo": churn.tipo,
                "persona": c.persona,
                "situacao": "Cancelado",
                "decisor": c.decisor_nome,
                "numero": c.decisor_whatsapp,
                "data_entrada": _iso_para_br(c.data_entrada),
                "data_saida": _iso_para_br(churn.data_saida),
                "data_saida_iso": churn.data_saida,
                "meses_casa": _meses_entre(c.data_entrada, churn.data_saida),
                "objetivo": c.objetivo,
                "csm": c.csm_nome,
                "vendedor": c.vendedor_nome,
                "motivo_cancelamento": churn.motivo_cancelamento,
                "motivo_detalhe": churn.motivo_detalhe,
                "motivo_cliente": churn.motivo_cliente,
                "motivo_csm": churn.motivo_csm,
                "motivo_financeiro": churn.motivo_financeiro,
                "motivo_comercial": churn.motivo_comercial,
                "boleto": _formatar_brl(boleto_valor) if boleto_valor is not None else "",
                "boleto_valor": boleto_valor,
                "idcentral": c.idcentral,
                "codigo_idcentral": c.codigo_idcentral or "",
                "registrado_por": churn.registrado_por or "",
            })
    return registros


# Taxa de churn (2026-12-06, Fase 3 do docs/PLANO_MIGRACAO_REACT.md). A aba
# CHURNS (importada pro banco) só tem todos os cancelamentos a partir de um
# mês: antes dele a tela mostra só a contagem. Corte confirmado pela usuária
# em 2026-12-23 (jan/2025). Com a flag False a tela mostra "(a confirmar)".
CHURN_TAXA_CORTE = "2025-01"
CHURN_TAXA_CORTE_CONFIRMADO = True


def _mes_seguinte(mes):
    ano, m = int(mes[:4]), int(mes[5:7])
    return f"{ano + (m == 12)}-{1 if m == 12 else m + 1:02d}"


def base_ativa_mensal(hoje=None):
    """Base ativa no INÍCIO de cada mês, do primeiro mês com cancelamento (ou
    do corte, se for antes) até o mês de `hoje`.

    Base no início do mês M = clientes com entrada antes de M (cliente sem data
    de entrada conta como se estivesse desde sempre) e sem cancelamento, ou com
    data de saída em M ou depois. Cancelamento com saída no futuro
    ("cancelamento anunciado") ainda conta como base até a data chegar."""
    hoje = hoje or date.today()
    mes_atual = hoje.strftime("%Y-%m")
    with obter_sessao_leitura() as sessao:
        entradas = {cid: (d or "") for cid, d in sessao.query(Cliente.id, Cliente.data_entrada)}
        saidas = {cid: (d or "") for cid, d in sessao.query(ClienteChurn.cliente_id, ClienteChurn.data_saida)}
    meses_saida = [d[:7] for d in saidas.values() if len(d) >= 7 and d[:7] <= mes_atual]
    mes = min(meses_saida + [CHURN_TAXA_CORTE, mes_atual])
    sem_entrada = sum(1 for cid, d in entradas.items() if not d and cid not in saidas)
    meses = []
    while mes <= mes_atual:
        inicio = f"{mes}-01"
        base = sum(
            1 for cid, entrada in entradas.items()
            if entrada < inicio and (cid not in saidas or not saidas[cid] or saidas[cid] >= inicio)
        )
        meses.append({"mes": mes, "base": base})
        mes = _mes_seguinte(mes)
    return {
        "meses": meses,
        "sem_entrada": sem_entrada,
        "corte": CHURN_TAXA_CORTE,
        "corte_confirmado": CHURN_TAXA_CORTE_CONFIRMADO,
        "mes_atual": mes_atual,
    }

