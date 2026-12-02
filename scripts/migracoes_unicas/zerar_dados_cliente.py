"""Zera todos os dados de cliente (clientes, implantação, migração e tudo que
depende disso) pra começar a usar a plataforma de fato com uma base pequena e
controlada. Mantém intactos: usuários/login, templates de objetivos,
credenciais autônomas, feed (só desvincula do cliente), municípios IBGE e
log_auditoria (nunca excluído — ver docstring de LogAuditoria em models.py).

Apagado via ON DELETE CASCADE de `clientes` (ver models.py): cliente_objetivos,
cliente_objetivo_itens, cliente_objetivo_impedimentos,
cliente_diagnostico_prontidao, cliente_eventos, cliente_documentos,
credenciais_cliente, migracoes, migracao_ssx_sync_jobs, migracao_veiculos,
migracao_modelos_comando, tarefas (as que tinham cliente_id).

Apagado manualmente (referência solta, sem FK de banco):
historico_cliente (cliente_id solto), wootric_avaliacoes (idcentral solto,
sem cliente nenhum pra vincular depois de zerar) e notificações que
apontavam pra cliente/tarefa que deixou de existir.

Uso:
    python -m scripts.migracoes_unicas.zerar_dados_cliente            # mostra o que seria apagado (dry-run)
    python -m scripts.migracoes_unicas.zerar_dados_cliente --confirmar  # executa de fato
"""
import sys

from sqlalchemy import delete

from db_sql import obter_sessao, obter_sessao_leitura
from models import (
    Cliente,
    HistoricoCliente,
    Notificacao,
    Tarefa,
    WootricAvaliacao,
)


def main():
    confirmar = "--confirmar" in sys.argv

    with obter_sessao_leitura() as sessao:
        total_clientes = sessao.query(Cliente).count()
        total_historico = sessao.query(HistoricoCliente).count()
        total_wootric = sessao.query(WootricAvaliacao).count()
        total_notif_cliente = sessao.query(Notificacao).filter(Notificacao.entidade_tipo == "cliente").count()

    print("Isso vai apagar (cascata inclusa: objetivos, impedimentos, diagnóstico,")
    print("eventos, documentos, credenciais do cliente, migrações, veículos de")
    print("migração, tarefas vinculadas a cliente):")
    print(f"  clientes: {total_clientes}")
    print(f"  historico_cliente: {total_historico}")
    print(f"  wootric_avaliacoes: {total_wootric}")
    print(f"  notificacoes (tipo cliente): {total_notif_cliente}")
    print()
    print("NÃO apagado: usuarios, objetivo_templates, credenciais autônomas,")
    print("feed_posts (só desvincula do cliente), municipios_ibge, log_auditoria.")

    if not confirmar:
        print()
        print("Dry-run — nada foi apagado. Rode com --confirmar pra executar de fato.")
        return

    with obter_sessao() as sessao:
        sessao.execute(delete(HistoricoCliente))
        sessao.execute(delete(WootricAvaliacao))
        sessao.execute(delete(Notificacao).where(Notificacao.entidade_tipo == "cliente"))
        sessao.execute(delete(Cliente))

    with obter_sessao() as sessao:
        ids_tarefas_vivas = {t.id for t in sessao.query(Tarefa.id).all()}
        notifs_tarefa = sessao.query(Notificacao).filter(Notificacao.entidade_tipo == "tarefa").all()
        orfas = [n.id for n in notifs_tarefa if n.entidade_id not in ids_tarefas_vivas]
        if orfas:
            sessao.execute(delete(Notificacao).where(Notificacao.id.in_(orfas)))

    print()
    print("Pronto. Base de clientes zerada.")


if __name__ == "__main__":
    main()
