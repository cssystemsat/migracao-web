"""Persistência do diagnóstico de prontidão do cliente (seção 7 do contexto
de negócio em docs/DOCUMENTACAO_FUNCIONAL.md) — fotografia das condições
iniciais do cliente, não um checklist de tarefas."""
from datetime import datetime, timezone

import db_sql
from models import Cliente, ClienteDiagnosticoProntidao

# Campo -> rótulo curto (auditoria e Histórico da Ficha).
ROTULOS = {
    "possui_equipamentos": "Equipamentos",
    "possui_chips": "Chips",
    "possui_operacao_definida": "Operação definida",
    "possui_clientes_proprios": "Clientes para iniciar",
    "equipe_disponivel_treinamento": "Equipe para treinar",
    "estrutura_para_operar": "Estrutura para operar",
}
CAMPOS = tuple(ROTULOS)
_TEXTO_RESPOSTA = {True: "Sim", False: "Não", None: "Não avaliado"}


class RegistroNaoEncontradoError(Exception):
    pass


def _diagnostico_dict(cliente_id, diagnostico):
    if diagnostico is None:
        return {
            "cliente_id": cliente_id,
            **{campo: None for campo in CAMPOS},
            "observacoes": "",
            "classificacao": "nao_avaliado",
            "nota": None,
            "atualizado_em": "",
            "atualizado_por": "",
        }
    valores = {campo: getattr(diagnostico, campo) for campo in CAMPOS}
    em = diagnostico.atualizado_em
    if em and em.tzinfo is None:  # o SQLite devolve sem fuso; o valor é sempre UTC
        em = em.replace(tzinfo=timezone.utc)
    return {
        "cliente_id": cliente_id,
        **valores,
        "observacoes": diagnostico.observacoes,
        "classificacao": _classificar(valores),
        "nota": _nota(valores),
        "atualizado_em": em.isoformat() if em else "",
        "atualizado_por": diagnostico.atualizado_por,
    }


def _classificar(valores):
    """"Pronto"/"parcialmente preparado"/"não preparado" (seção 7) — não
    avaliado (todo campo None) não é "não preparado": é falta de dado, não
    julgamento negativo do cliente. Pelo mesmo motivo, com 1 a 5 respostas é
    "incompleto", mesmo que haja "Não"."""
    respondidos = [v for v in valores.values() if v is not None]
    if not respondidos:
        return "nao_avaliado"
    if len(respondidos) < len(valores):
        return "incompleto"
    if all(respondidos):
        return "pronto"
    if not any(respondidos):
        return "nao_preparado"
    return "parcial"


def _nota(valores):
    """Nota de 0 a 10 — proporção de "Sim" entre as 6 perguntas. None
    enquanto faltar resposta: um "Sim" sozinho dava 10/10. Serve de apoio
    pro CS num eventual churn: mostra, com um número, que as condições de
    entrada do cliente já eram frágeis desde o diagnóstico inicial — não é
    recalculada depois, continua refletindo o que foi respondido."""
    if any(v is None for v in valores.values()):
        return None
    return round(10 * sum(valores.values()) / len(valores), 1)


def buscar(cliente_id):
    with db_sql.obter_sessao_leitura() as sessao:
        diagnostico = sessao.get(ClienteDiagnosticoProntidao, cliente_id)
        return _diagnostico_dict(cliente_id, diagnostico)


def salvar(cliente_id, dados, usuario_nome=""):
    """Devolve (diagnóstico, mudanças), as mudanças no formato do
    registrar_acao. Sem mudança, nada é gravado (autor e data ficam)."""
    with db_sql.obter_sessao() as sessao:
        if sessao.get(Cliente, cliente_id) is None:
            raise RegistroNaoEncontradoError()
        diagnostico = sessao.get(ClienteDiagnosticoProntidao, cliente_id)
        if diagnostico is None:
            diagnostico = ClienteDiagnosticoProntidao(cliente_id=cliente_id, observacoes="")
        mudancas = []
        for campo, rotulo in ROTULOS.items():
            anterior = getattr(diagnostico, campo)
            if campo in dados and dados[campo] != anterior:
                mudancas.append({"campo": campo, "rotulo": rotulo, "valor_de": _TEXTO_RESPOSTA[anterior],
                                 "valor_para": _TEXTO_RESPOSTA[dados[campo]]})
                setattr(diagnostico, campo, dados[campo])
        anterior = diagnostico.observacoes or ""
        if "observacoes" in dados and dados["observacoes"] != anterior:
            mudancas.append({"campo": "observacoes", "rotulo": "Observações", "valor_de": anterior,
                             "valor_para": dados["observacoes"]})
            diagnostico.observacoes = dados["observacoes"]
        if not mudancas:
            return buscar(cliente_id), []
        diagnostico.atualizado_por = usuario_nome
        sessao.add(diagnostico)
        sessao.flush()
        return _diagnostico_dict(cliente_id, diagnostico), mudancas
